// Run every hour by the scheduler: brings approved BambooHR time off into Out of office.
// Only the scheduler's own credential gets in.
import { createFileRoute } from "@tanstack/react-router";

import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/jobs/bamboo-sync")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { syncBamboo } = await import("@/lib/bamboo.server");
        const out = await syncBamboo(null);
        return Response.json(
          { ok: out.ok, added: out.added, changed: out.changed, removed: out.removed },
          { headers: { "cache-control": "no-store" } },
        );
      },
    },
  },
});
