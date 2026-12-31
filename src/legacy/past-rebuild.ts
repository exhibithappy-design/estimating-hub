// The signed-in Hub asks the server to build a past version's missing summary. The public pages never import this.
import {supabase} from '@/integrations/supabase/client';
import type {PastRebuild} from '@/lib/past-summary';
import type {PastDoc} from '@/lib/past-jobs';
// Well inside the Hub's own load limit: a slow rebuild leaves the version marked, it never stops the Hub opening.
const LIMIT_MS=12_000;
export const rebuildPast:PastRebuild=async refs=>{
 const {data:{session}}=await supabase.auth.getSession();if(!session)return [];
 const rows:PastDoc[]=[],stop=AbortSignal.timeout(LIMIT_MS);
 for(let i=0;i<refs.length;i+=20){
  try{const r=await fetch('/api/past-jobs',{method:'POST',signal:stop,headers:{Authorization:'Bearer '+session.access_token,'content-type':'application/json'},body:JSON.stringify({action:'rebuildSummaries',refs:refs.slice(i,i+20)})});if(!r.ok)break;rows.push(...((await r.json()).rows||[]));}catch{break;}
 }
 return rows;
};
