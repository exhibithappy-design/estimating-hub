// Bounded retries for device alerts; only Lovable Cloud's signed scheduler gets in.
import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
export const Route = createFileRoute("/api/public/jobs/push-retry")({
  server: { handlers: { POST: async ({ request }) => {
    const denied=await authenticateCronRequest(request); if(denied) return denied;
    const {retryPush}=await import("@/lib/push.server");
    await retryPush();
    return Response.json({ok:true},{headers:{"cache-control":"no-store"}});
  } } },
});
