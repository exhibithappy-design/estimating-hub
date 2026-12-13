// Run every minute by the scheduler: refreshes the public capacity page when live data it
// shows has changed, or the day has turned. Only the scheduler's own credential gets in.
import { createFileRoute } from "@tanstack/react-router";

import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/jobs/capacity-refresh")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { refreshCapacityIfDue } = await import("@/lib/capacity.server");
        const headers = { "cache-control": "no-store" };
        try {
          return Response.json({ ok: true, refreshed: await refreshCapacityIfDue() }, { headers });
        } catch (error) {
          console.error("Capacity page refresh failed:", error instanceof Error ? error.message : error);
          return Response.json({ ok: false }, { status: 500, headers });
        }
      },
    },
  },
});
