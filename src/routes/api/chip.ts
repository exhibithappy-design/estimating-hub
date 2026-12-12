// Chip AI's server endpoint: the app's own Chip panel and meeting summaries call it. Signed-in
// staff only, 60 questions an hour each, and every request is logged without its content.
import { createClient } from "@supabase/supabase-js";
import { createFileRoute } from "@tanstack/react-router";

import { chipAllowed, chipRequest, CHIP_LIMIT_TEXT, type ChipEvent } from "@/lib/chip-rules";

const json = (status: number, message: string): Response =>
  Response.json({ error: message }, { status, headers: { "cache-control": "no-store" } });

export const Route = createFileRoute("/api/chip")({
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
        // A token that is not one of ours can make the check throw; either way, no entry.
        const userId = await asUser.auth
          .getClaims(token)
          .then(({ data, error }) => (error ? undefined : data?.claims.sub))
          .catch(() => undefined);
        if (!userId) return json(401, "Sign in to use Chip.");
        const staff = await asUser.rpc("is_staff");
        if (staff.error || staff.data !== true) return json(403, "Chip is for company staff.");

        const parsed = chipRequest.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return json(400, "That request could not be read.");
        const body = parsed.data;

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { CHIP_MODEL, runChipTurn } = await import("@/lib/chip.server");
        const since = new Date(Date.now() - 3_600_000).toISOString();
        const recent = await supabaseAdmin
          .from("chip_usage")
          .select("turn_id")
          .eq("user_id", userId)
          .gte("created_at", since);
        if (recent.error) return json(500, "Chip could not be reached. Try again in a minute.");
        if (
          !chipAllowed(
            recent.data.map((r) => r.turn_id),
            body.turn,
          )
        )
          return json(429, CHIP_LIMIT_TEXT);

        const profile = await asUser.from("profiles").select("name").eq("user_id", userId);
        const logged = await supabaseAdmin
          .from("chip_usage")
          .insert({
            user_id: userId,
            user_name: profile.data?.[0]?.name ?? null,
            turn_id: body.turn,
            kind: body.kind,
            model: CHIP_MODEL,
          })
          .select("id");
        const logId = logged.data?.[0]?.id;
        if (logged.error || logId === undefined)
          return json(500, "Chip could not be reached. Try again in a minute.");

        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            const send = (event: ChipEvent): void => {
              try {
                controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
              } catch {
                // The person pressed Stop or left; nothing more to send.
              }
            };
            const usage = await runChipTurn(body, request.signal, send);
            await supabaseAdmin
              .from("chip_usage")
              .update({ input_tokens: usage.input, output_tokens: usage.output })
              .eq("id", logId);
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
