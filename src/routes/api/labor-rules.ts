// The I&D step's "Check with Chip": signed-in staff only. A check counts as one of the
// person's 60 Chip questions an hour and is logged without the schedule or the answer.
import { createClient } from "@supabase/supabase-js";
import { createFileRoute } from "@tanstack/react-router";

import { chipAllowed, CHIP_LIMIT_TEXT } from "@/lib/chip-rules";
import { rulesRequest, type RulesEvent } from "@/lib/labor-rules";

const json = (status: number, message: string): Response =>
  Response.json({ error: message }, { status, headers: { "cache-control": "no-store" } });
const DOWN = "Chip could not check the labor rules. Try again in a minute.";

export const Route = createFileRoute("/api/labor-rules")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = /^Bearer (.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
        const url = process.env["SUPABASE_URL"];
        const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
        if (!token || !url || !key) return json(401, "Sign in to use Chip.");
        const asUser = createClient(url, key, {
          global: { headers: { Authorization: `Bearer ${token}` } },
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const userId = await asUser.auth
          .getClaims(token)
          .then(({ data, error }) => (error ? undefined : data?.claims.sub))
          .catch(() => undefined);
        if (!userId) return json(401, "Sign in to use Chip.");
        const staff = await asUser.rpc("is_staff");
        if (staff.error || staff.data !== true) return json(403, "Chip is for company staff.");

        const parsed = rulesRequest.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return json(400, "That schedule could not be read.");
        const body = parsed.data;

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { CHIP_MODEL } = await import("@/lib/chip.server");
        const { reviewLaborRules } = await import("@/lib/labor-rules.server");
        const since = new Date(Date.now() - 3_600_000).toISOString();
        const recent = await supabaseAdmin
          .from("chip_usage")
          .select("turn_id")
          .eq("user_id", userId)
          .gte("created_at", since);
        if (recent.error) return json(500, DOWN);
        const turns = recent.data.map((r) => r.turn_id);
        // One check is one model call: a turn id seen before is a repeat, not a new question.
        if (turns.includes(body.turn) || !chipAllowed(turns, body.turn))
          return json(429, CHIP_LIMIT_TEXT);

        const profile = await asUser.from("profiles").select("name").eq("user_id", userId);
        const logged = await supabaseAdmin
          .from("chip_usage")
          .insert({
            user_id: userId,
            user_name: profile.data?.[0]?.name ?? null,
            turn_id: body.turn,
            kind: "labor-rules",
            model: CHIP_MODEL,
          })
          .select("id");
        const logId = logged.data?.[0]?.id;
        if (logged.error || logId === undefined) return json(500, DOWN);

        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            const send = (event: RulesEvent): void => {
              try {
                controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
              } catch {
                // The person left the page; the check still runs to its end.
              }
            };
            try {
              const run = await reviewLaborRules(body, () => send({ t: "tick" }));
              await supabaseAdmin
                .from("chip_usage")
                .update({ input_tokens: run.input, output_tokens: run.output })
                .eq("id", logId);
              send({ t: "done", review: run.review });
            } catch (error) {
              console.error("[labor-rules]", error instanceof Error ? error.message : "failed");
              send({ t: "error", message: DOWN });
            }
            try {
              controller.close();
            } catch {
              // Already closed by the browser.
            }
          },
        });
        return new Response(stream, {
          headers: { "content-type": "text/event-stream", "cache-control": "no-store" },
        });
      },
    },
  },
});
