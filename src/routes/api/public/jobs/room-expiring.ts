// Run once a day by the scheduler: reminds the estimator and brand rep of each proposal
// room that expires in three days. Only the scheduler's own credential gets in.
import { createFileRoute } from "@tanstack/react-router";

import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/jobs/room-expiring")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { roomsExpiring } = await import("@/lib/app-emails.server");
        const out = await roomsExpiring();
        const { retryPush } = await import("@/lib/push.server");
        await retryPush();
        return Response.json({ success: true, sent: out.sent });
      },
    },
  },
});
