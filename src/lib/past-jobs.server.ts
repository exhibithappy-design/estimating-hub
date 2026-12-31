import {checkFiling} from './archive-names.server';
import {allPages,PAST_LIGHT_COLUMNS} from './past-summary';
import type { SupabaseClient } from '@supabase/supabase-js';
import { parsePastFile, makePastRecord, pastPreview, derivedProject, pastRole, pastTotals, pastMissingDetails, PAST_RATES_REVIEW, type PastDoc, type Outcome } from './past-jobs';
import { startEngine, type HubEngine } from './mcp/engine';
import { v25Revision, V25_BLOCKED, V25_FUTURE_SHOW } from './v25';
import { matchPastEditor } from './past-import-rules';
import { todayIn } from '../legacy/today';
export interface PastFile { filing?:PastDoc|undefined; details?:{jobNumber?:string|undefined;client?:string|undefined;show?:string|undefined;width?:number|undefined;depth?:number|undefined}|undefined; filename:string; base64:string; outcome?:Outcome|undefined; estimator?:string|undefined; pricedMonth?:string|undefined; signedDate?:string|undefined; replace?:boolean|undefined; selected?:boolean|undefined }
export const decodePast=(base64:string)=>Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
export async function pastEngine(db:SupabaseClient):Promise<{engine:HubEngine;card:PastDoc;version:string}> {
 const rates=await db.from('rate_cards').select('version,doc,published_at').eq('status','published').order('published_at',{ascending:false}).order('updated_at',{ascending:false}).limit(1).single();if(rates.error)throw new Error('The published rate card could not be read.');
 return {engine:await startEngine(todayIn(new Date()),{}),card:rates.data.doc,version:rates.data.version};
}
export async function reviewPast(db:SupabaseClient,files:PastFile[],engine:HubEngine,allowReplace=false,commitFiling=false) {
 if(!files.length||files.length>25)throw new Error('Select 1 to 25 workbooks.');
 const projects:PastDoc[]=[],versions:PastDoc[]=[];
 for(let offset=0;;){const page=await db.from('projects').select('id,job_no,client_id,doc').is("deleted_at",null).eq('dataset','live').order('id').range(offset,offset+199);if(page.error)throw page.error;if(!page.data.length)break;projects.push(...page.data);offset+=page.data.length;}
 for(let offset=0;;){const page=await db.from('workbooks').select('id,project_id,vno,past_meta:doc->past').is("deleted_at",null).eq('dataset','live').eq('is_past',true).order('id').range(offset,offset+199);if(page.error)throw page.error;if(!page.data.length)break;versions.push(...page.data.map(x=>({...x,doc:{past:x.past_meta||(x as PastDoc)['doc']?.past}})));offset+=page.data.length;}
 const teamResult=await db.from('team').select('doc').eq('dataset','live').eq('active',true).order('sort_order');const team=(teamResult.data||[]).map(x=>x.doc);
 const existing={data:projects},wb={data:versions};
 const rows:PastDoc[]=[],records:PastDoc[]=[],replacements:PastDoc[]=[];const seen=new Set<string>();
 const today=todayIn(new Date());
 const parsedFiles=new Map<PastFile,ReturnType<typeof parsePastFile>>();const clients=new Map<string,Set<string>>();for(const f of files){try{const parsedFile=parsePastFile(decodePast(f.base64),f.filename,engine,today);parsedFiles.set(f,parsedFile);if(f.details){Object.assign(parsedFile.parsed.details,f.details);Object.assign(parsedFile.workbook['job'],{client:parsedFile.parsed.details['client'],show:parsedFile.parsed.details['show'],jobno:parsedFile.parsed.details['jobNumber'],w:parsedFile.parsed.details['width'],d:parsedFile.parsed.details['depth']});}const d=parsedFile.parsed.details;const job=String(d['jobNumber']||'');if(job){const set=clients.get(job)||new Set<string>();set.add(String(d['client']||'').trim().toLowerCase());clients.set(job,set);}}catch{}}
 for(const f of [...files].sort((a,b)=>v25Revision(a.filename)-v25Revision(b.filename))) {
  let result:ReturnType<typeof parsePastFile>;
  try {result=parsedFiles.get(f)||parsePastFile(decodePast(f.base64),f.filename,engine,today);}
  catch(e){rows.push({filename:f.filename,status:'Not a V2.5 workbook',error:e instanceof Error?e.message:'Unable to read file'});continue;}
  if(result.report.futureShow&&f.outcome==='Signed')throw new Error(`${V25_FUTURE_SHOW} Future shows can only be imported as Lost or Archived, never Signed.`);
  try {const parsed=result.parsed;const filing=await checkFiling(db,parsed.details,parsed.workbook['idd']?.['days']||[],f.filing,commitFiling);const job=parsed.details['jobNumber'];const same=job?existing.data.filter(x=>x['job_no']===job):[];
   const p=same[0];const prior=wb.data.filter(x=>x['project_id']===p?.['id']);const old=prior.find(x=>x['doc']['past'].revision===parsed.revision),again=!!job&&seen.has(job+':'+parsed.revision);const exact=!!old||again;seen.add(job+':'+parsed.revision);
   // An admin may read the same file again into the version it already is; never a new version.
   const conflict=!!job&&((clients.get(job)?.size||0)>1||!!p&&(filing['client_id']&&p['client_id']?filing['client_id']!==p['client_id']:String(p['doc']['client']||'').trim().toLowerCase()!==String(parsed.details['client']||'').trim().toLowerCase()));const namePending=filing['questions'].length>0;const collision=same.length>1?'Several projects have this job number; correct it':conflict?'Same job number, different client':p&&!p['doc']['past']?'Existing active job number':'';const missing=pastMissingDetails(parsed.details,f.pricedMonth);const blocked=result.report.blocked;const replacing=!!old&&!again&&allowReplace&&f.replace===true&&!blocked&&!collision&&!missing.length;
   const status=replacing?'Re-import as the same version':exact?'Already in the Hub':p&&!p['doc']['past']?'Existing active job number':result.report.status;
   const id=p?.['id']||'past-'+(job?job.replace(/[^a-zA-Z0-9_-]/g,'-'):crypto.randomUUID());const wid=id+'-r'+parsed.revision;
   rows.push({filename:f.filename,jobNumber:job,projectId:id,revision:parsed.revision,version:parsed.version,details:parsed.details,status:blocked&&!exact?V25_BLOCKED:collision||missing.length||namePending?'Needs an answer':status,missing,filing,...(collision?{conflict:collision}:{}),ratesToReview:result.workbook['past']['ratesToReview'],report:result.report,...pastTotals(result.report),outcome:f.outcome||'',estimator:f.estimator||'',pricedMonth:f.pricedMonth||parsed.details['pricedMonth'],signedDate:f.signedDate||parsed.details['signedDate']||'',futureShow:result.report.futureShow,...(result.report.futureShow?{futureNotice:V25_FUTURE_SHOW}:{}),...(blocked?{blocked}:{})});
   if(replacing&&old&&f.selected!==false){const rec=makePastRecord(result,id,old['id'],f.outcome||'','',f.pricedMonth||'',f.signedDate||'',today);rec.workbook['vno']=old['vno'];rec.workbook['past']['sourcePath']=old['doc']['past'].sourcePath;if(old['doc']['time'])rec.workbook['time']=old['doc']['time'];replacements.push(rec);}
   // A workbook that did not read properly is never written, whatever the caller selected.
   if(!blocked&&!collision&&!missing.length&&!namePending&&!exact&&(!p||p['doc']['past'])&&f.selected!==false){const rec=makePastRecord(result,id,wid,(p?String(p['doc']['outcome']||'').replace(/^./,c=>c.toUpperCase()):f.outcome||'') as Outcome,p?p['doc']['est']:f.estimator??matchPastEditor(String(parsed.details['fileLastEditor']||''),team,String(parsed.details['fileLastEditorEmail']||''))?.name??'',f.pricedMonth||'',f.signedDate||'',today);rec.workbook['vno']=Math.max(parsed.version,...prior.map(x=>(x['vno']||0)+1));rec.project['filingYear']=filing['year'];rec.project['clientId']=filing['client_id'];rec.project['showId']=filing['show_id'];records.push(rec);}
  } catch(e){rows.push({filename:f.filename,status:'Not a V2.5 workbook',error:e instanceof Error?e.message:'Unable to read file'});}
 }
 return {rows,records,replacements};
}
export async function uploadPastSources(db:SupabaseClient,userId:string,files:PastFile[],records:PastDoc[]) {
 for(const rec of records){const w=rec['workbook'];const file=files.find(f=>f.filename===w['past']['filename']);if(!file)throw new Error('Source workbook missing.');const path=`${userId}/${w['id']}-${crypto.randomUUID()}.xlsx`;const out=await db.storage.from('past-jobs').upload(path,decodePast(file.base64),{contentType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',upsert:false});if(out.error)throw new Error('Original spreadsheet could not be kept in private storage.');w['past']['sourcePath']=path;}
}
// A re-import keeps the stored original when the file is the same, byte for byte; otherwise the new file is kept beside it.
export async function keepPastSources(db:SupabaseClient,userId:string,files:PastFile[],records:PastDoc[]) {
 for(const rec of records){const w=rec['workbook'];const file=files.find(f=>f.filename===w['past']['filename']);if(!file)throw new Error('Source workbook missing.');const bytes=decodePast(file.base64);const have=w['past']['sourcePath']?await db.storage.from('past-jobs').download(w['past']['sourcePath']):null;
  if(have?.data){const kept=new Uint8Array(await have.data.arrayBuffer());if(kept.length===bytes.length&&kept.every((b,i)=>b===bytes[i]))continue;}
  await uploadPastSources(db,userId,[file],[rec]);}
}
export async function pastAdmin(db:SupabaseClient,userId:string){const roles=await db.from('user_roles').select('role').eq('user_id',userId);return !roles.error&&roles.data.some(r=>r.role==='admin');}
export async function getPastSource(db:SupabaseClient,id:string){const r=await db.from('workbooks').select('doc,updated_at').is("deleted_at",null).eq('dataset','live').eq('id',id).single();if(r.error)throw new Error('That version could not be found.');return r.data;}
export async function clearedPastSource(db:SupabaseClient,id:string){const source=await getPastSource(db,id);if(source.doc.past?.ratesToReview){const review=await db.from('past_job_reviews').select('issue_key').eq('workbook_id',id).eq('issue_key',PAST_RATES_REVIEW).maybeSingle();if(review.error||!review.data)throw new Error('Clear Rates to review on the past job before repricing.');source.doc=structuredClone(source.doc);source.doc.past.ratesToReview=false;}return source;}
export async function clearPastRates(db:SupabaseClient,userId:string,id:string){await pastAccess(db,userId);const source=await getPastSource(db,id);if(!source.doc.past?.ratesToReview)throw new Error('No Rates to review tag on this version.');const r=await db.from('past_job_reviews').upsert({workbook_id:id,issue_key:PAST_RATES_REVIEW,reviewed_by:userId},{onConflict:'workbook_id,issue_key',ignoreDuplicates:true}).select('workbook_id,issue_key,reviewed_by,reviewed_at').single();if(r.error)throw r.error;return r.data;}
export async function previewPast(db:SupabaseClient,id:string){const source=await clearedPastSource(db,id);const ctx=await pastEngine(db);return {...pastPreview(source.doc,ctx.card,ctx.version,ctx.engine),sourceUpdatedAt:source.updated_at};}
export async function startPastPlan(db:SupabaseClient,id:string,details:PastDoc){const source=await clearedPastSource(db,id);const old=await db.from('projects').select('doc').is("deleted_at",null).eq('dataset','live').eq('id',source.doc.pid).single();if(old.error)throw old.error;const ctx=await pastEngine(db);const rec=derivedProject(source.doc,old.data.doc,details,ctx.card,ctx.version,ctx.engine,'p-'+crypto.randomUUID(),'w-'+crypto.randomUUID(),todayIn(new Date()));return {records:[rec],preview:pastPreview(source.doc,ctx.card,ctx.version,ctx.engine),sourceUpdatedAt:source.updated_at};}
export async function pastAccess(db:SupabaseClient,userId:string){const roles=await db.from('user_roles').select('role').eq('user_id',userId);if(roles.error||!roles.data.some(r=>pastRole(r.role==='admin'?'Admin':r.role==='estimator'?'Estimator':'')))throw new Error('Only admins and estimators can import or reprice past jobs.');}
