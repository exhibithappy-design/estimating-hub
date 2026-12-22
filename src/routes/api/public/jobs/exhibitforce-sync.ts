// Called by the scheduler on Monday mornings: brings the rental inventory in from ExhibitForce
// at 5:00 AM Pacific, and tries once more an hour later if that run failed. The schedule ticks
// in UTC, so it calls three times and only the right hour does anything.
// Only the scheduler's own credential gets in.
import { createFileRoute } from "@tanstack/react-router";

import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/jobs/exhibitforce-sync")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const headers = { "cache-control": "no-store" };
        const [{ supabaseAdmin }, { efDue, EF_STATE_KEY }] = await Promise.all([
          import("@/integrations/supabase/client.server"),
          import("@/lib/exhibitforce-rules"),
        ]);
        const row = await supabaseAdmin
          .from("sync_state")
          .select("doc")
          .eq("key", EF_STATE_KEY)
          .maybeSingle();
        const due = efDue(new Date(), (row.data?.doc as Record<string, unknown> | null) ?? null);
        if (!due) return Response.json({ ok: true, ran: false }, { headers });
        const { syncExhibitForce } = await import("@/lib/exhibitforce.server");
        const out = await syncExhibitForce(null, { retry: due === "retry" });
        return Response.json(
          { ok: out.ok, ran: true, items: out.items, added: out.added, version: out.version },
          { headers },
        );
      },
    },
  },
});
