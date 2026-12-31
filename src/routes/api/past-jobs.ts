import { createFileRoute } from '@tanstack/react-router';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
const requestSchema=z.object({action:z.enum(['review','import','preview','start','list','reviewIssue','clearRates','download','editDetails','history','recent','versionInfo','jobInfo','deleteVersion','deleteJob','restore','editVersion','render']),id:z.string().max(200).optional(),kind:z.enum(['project','version']).optional(),understood:z.boolean().optional(),job_number:z.string().optional(),label:z.string().max(200).optional(),phase:z.string().optional(),img:z.record(z.string(),z.unknown()).nullable().optional(),workbook:z.string().optional(),project:z.string().max(200).optional(),details:z.record(z.string(),z.unknown()).optional(),options:z.array(z.object({filename:z.string(),filing:z.record(z.string(),z.unknown()).optional(),details:z.object({jobNumber:z.string().max(100).optional(),client:z.string().max(300).optional(),show:z.string().max(300).optional(),width:z.number().positive().max(10000).optional(),depth:z.number().positive().max(10000).optional()}).strict().optional(),outcome:z.enum(['','Signed','Lost','Archived']).optional(),estimator:z.string().optional(),pricedMonth:z.string().optional(),signedDate:z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/).optional(),replace:z.boolean().optional(),selected:z.boolean().optional()})).max(25).optional(),updates:z.array(z.object({project_id:z.string(),outcome:z.enum(['','Signed','Lost','Archived']).optional(),signed_date:z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/).optional(),estimator:z.string().optional()}).strict()).min(1).max(60).optional(),issue:z.string().optional()});
export const Route=createFileRoute('/api/past-jobs')({server:{handlers:{POST:async({request})=>{
 const token=/^Bearer (.+)$/i.exec(request.headers.get('authorization')||'')?.[1];if(!token)return Response.json({error:'Sign in first.'},{status:401});
 const db=createClient(process.env['SUPABASE_URL']!,process.env['SUPABASE_PUBLISHABLE_KEY']!,{global:{headers:{Authorization:'Bearer '+token,'x-hub-tool':'Past job import'}},auth:{persistSession:false,autoRefreshToken:false}});
 const claims=await db.auth.getClaims(token);const userId=claims.data?.claims.sub;if(claims.error||!userId)return Response.json({error:'Sign in first.'},{status:401});
 const service=await import('@/lib/past-jobs.server');
 try{
  await service.pastAccess(db,userId);
  const multi=request.headers.get('content-type')?.includes('multipart/form-data');const form=multi?await request.formData():null;
  const input=requestSchema.parse(form?JSON.parse(String(form.get('request'))):await request.json());
  let out:unknown;
  if(['recent','versionInfo','jobInfo','deleteVersion','deleteJob','restore','editVersion','render'].includes(input.action)){const r=await db.rpc('hub_delete_restore',{_request:input});if(r.error)throw r.error;out=r.data;}else if(input.action==='review'||input.action==='import'){
   const files:import('@/lib/past-jobs.server').PastFile[]=[];
   for(const value of form?.getAll('files')||[]){if(!(value instanceof File)||value.size>15*1024*1024)throw new Error('Each workbook must be at most 15 MB.');const bytes=new Uint8Array(await value.arrayBuffer());let s='';for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768));files.push({filename:value.name,base64:btoa(s),...input.options?.find(x=>x.filename===value.name)});}
   const replace=files.some(f=>f.replace);if(replace&&!(await service.pastAdmin(db,userId)))throw new Error('Only an admin can re-import a past job version.');
   const ctx=await service.pastEngine(db);const plan=await service.reviewPast(db,files,ctx.engine,replace,input.action==='import');
   if(input.action==='review')out={rows:plan.rows};else{
    let imported=0,replaced=0;
    if(plan.records.length){await service.uploadPastSources(db,userId,files,plan.records);const save=await db.rpc('apply_past_plan',{_plan:{operation:'import',tool:'Past job import',records:plan.records}});if(save.error)throw save.error;imported=save.data.imported;}
    if(plan.replacements.length){await service.keepPastSources(db,userId,files,plan.replacements);const save=await db.rpc('apply_past_plan',{_plan:{operation:'reimport',tool:'Past job re-import',records:plan.replacements}});if(save.error)throw save.error;replaced=save.data.imported;}
    const records=[];for(const id of new Set([...plan.records,...plan.replacements].map(rec=>String(rec['project']['id'])))){const p=await db.from('projects').select('doc').eq('dataset','live').eq('id',id).single();const w=await db.from('workbooks').select('doc').eq('dataset','live').eq('project_id',id).order('vno');if(p.error||w.error)throw new Error('Saved history could not be refreshed. Reload Archive before retrying.');records.push({project:p.data.doc,workbooks:w.data.map(x=>x.doc)});}out={imported,replaced,rows:plan.rows,records};
   }
  }else if(input.action==='editDetails'){const r=await db.rpc('update_past_job_details',{_updates:input.updates||[]});if(r.error)throw r.error;out=r.data;}else if(input.action==='history'){const r=await db.rpc('past_job_imports',{_project:input.project||''});if(r.error)throw r.error;out={imports:r.data||[]};}else if(input.action==='preview')out=await service.previewPast(db,input.workbook||'');
  else if(input.action==='start'){const plan=await service.startPastPlan(db,input.workbook||'',input.details||{});const save=await db.rpc('apply_past_plan',{_plan:{operation:'start',tool:'Start from past job',records:plan.records}});if(save.error)throw save.error;out=save.data;}
  else if(input.action==='clearRates')out=await service.clearPastRates(db,userId,input.workbook||'');
  else if(input.action==='reviewIssue'){const source=await service.getPastSource(db,input.workbook||'');if(!source.doc.past||!source.doc.importDifferences?.some((x:{key:string})=>x.key===input.issue))throw new Error('That import difference does not exist.');const r=await db.from('past_job_reviews').upsert({workbook_id:input.workbook!,issue_key:input.issue!,reviewed_by:userId});if(r.error)throw r.error;out={ok:true};}
  else if(input.action==='download'){const source=await service.getPastSource(db,input.workbook||'');const r=await db.storage.from('past-jobs').createSignedUrl(source.doc.past?.sourcePath||'',60);if(r.error)throw r.error;out={url:r.data.signedUrl};}
  else{const r=await db.from('projects').select('id,job_no,client,show,doc').eq('dataset','live').not('doc->past','is',null);if(r.error)throw r.error;out={projects:r.data};}
  return Response.json(out,{headers:{'cache-control':'no-store'}});
 }catch(e){return Response.json({error:e instanceof Error?e.message:(e as {message?:string}).message||'Past job request failed.'},{status:400,headers:{'cache-control':'no-store'}});}
}}}});
