import { createFileRoute } from '@tanstack/react-router';
import { authenticateCronRequest } from '@/integrations/supabase/cron-auth';
export const Route=createFileRoute('/api/public/jobs/hub-cleanup')({server:{handlers:{POST:async({request})=>{
 const failure=await authenticateCronRequest(request);if(failure)return failure;
 try{const {purgeExpiredHubVersions}=await import('@/lib/hub-cleanup.server');await purgeExpiredHubVersions();return Response.json({ok:true},{headers:{'cache-control':'no-store'}});}catch(e){console.error('Expired Hub copy cleanup failed',e instanceof Error?e.message:'Cleanup failed');return Response.json({ok:false},{status:500,headers:{'cache-control':'no-store'}});}
}}}});
