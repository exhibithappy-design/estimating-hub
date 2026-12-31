// Builds and saves the summary of a past version that has none, with the Hub's own engine.
// Staff only: called from the signed-in Hub (/api/past-jobs) and from connector calls, never from a public page.
// It reads the stored workbook and writes one summary row; the workbook, its prices, lines and original file are never changed.
import type {SupabaseClient} from '@supabase/supabase-js';
import {buildPastSummary,summaryWorkbook,type PastRef,type PastRebuild} from './past-summary';
import type {PastDoc} from './past-jobs';
import {todayIn} from '../legacy/today';
export const REBUILD_LIMIT=40;
export async function rebuildPastSummaries(db:SupabaseClient,refs:PastRef[],save:((row:PastDoc)=>Promise<void>)|null=saveSummary):Promise<{rows:PastDoc[];saved:number;failed:string[]}> {
 const staff=await db.rpc('is_staff');if(staff.error||staff.data!==true)throw new Error('Only staff can refresh a past job summary.');
 const rows:PastDoc[]=[],failed:string[]=[];let saved=0;if(!refs.length)return {rows,saved,failed};
 const {startEngine}=await import('./mcp/engine');const engine=await startEngine(todayIn(new Date()),{});
 for(const ref of refs.slice(0,REBUILD_LIMIT)){
  try{
   const r=await db.from('workbooks').select('dataset,id,project_id,vno,phase,round,status,rate_card_version,concept,doc,updated_at').eq('dataset',ref.dataset).eq('id',ref.id).is('deleted_at',null).single();if(r.error)throw r.error;
   const doc=r.data.doc as PastDoc;if(!doc?.['past'])throw new Error('Not a past job');
   const row:PastDoc={dataset:r.data.dataset,id:r.data.id,project_id:r.data.project_id,vno:r.data.vno,phase:r.data.phase,round:r.data.round,status:r.data.status,rate_card_version:r.data.rate_card_version,concept:r.data.concept,past_summary:buildPastSummary(doc,engine),past_meta:doc['past'],created:doc['created']??null,issued_at:doc['issuedAt']??null,signed_at:doc['signedAt']??null,updated_at:r.data.updated_at,deleted_at:null};
   summaryWorkbook(row);rows.push(row);
   // A failed save never withholds the figures: the caller still gets the rebuilt summary for this session.
   if(save)try{await save(row);saved++;}catch(e){console.error('[past-summary] save failed',ref.id,e instanceof Error?e.message:e);}
  }catch(e){failed.push(ref.id);console.error('[past-summary] rebuild failed',ref.id,e instanceof Error?e.message:e);}
 }
 return {rows,saved,failed};
}
async function saveSummary(row:PastDoc){const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const w=await (supabaseAdmin as unknown as SupabaseClient).from('past_workbook_summaries').upsert(row,{onConflict:'dataset,id'});if(w.error)throw new Error(w.error.message);}
/** For connector calls: the signed-in person's own reads, the staff check, then the save. */
export const serverRebuild=(db:SupabaseClient):PastRebuild=>async refs=>(await rebuildPastSummaries(db,refs)).rows;
