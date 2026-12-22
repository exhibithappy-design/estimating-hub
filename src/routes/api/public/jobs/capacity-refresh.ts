// Run every hour by the scheduler (and asked for after a save or when the public page opens): refreshes the public capacity page when live data it
// shows has changed, or the day has turned. The sample page takes a run of its own, when the
// live page had nothing to do, so one run never does both. Only the scheduler's own credential gets in.
import { createFileRoute } from "@tanstack/react-router";

import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/jobs/capacity-refresh")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { refreshCapacityIfDue, refreshSampleCapacityIfDue } = await import("@/lib/capacity.server");
        const headers = { "cache-control": "no-store" };
        try {
          const refreshed = await refreshCapacityIfDue();
          const sample = refreshed ? false : await refreshSampleCapacityIfDue();
          return Response.json({ ok: true, refreshed, sample }, { headers });
        } catch (error) {
          console.error("Capacity page refresh failed:", error instanceof Error ? error.message : error);
          return Response.json({ ok: false }, { status: 500, headers });
        }
      },
    },
  },
});
