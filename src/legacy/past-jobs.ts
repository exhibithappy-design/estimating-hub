import { supabase } from '@/integrations/supabase/client';
import { parsePastFile, pastTotals, type PastDoc } from '@/lib/past-jobs';
import type { V25Engine } from '@/lib/v25';
import { openPastCalendar } from './past-calendar';
import { matchPastEditor } from '@/lib/past-import-rules';
export const parseBrowserPast=(bytes:Uint8Array,filename:string,engine:V25Engine)=>parsePastFile(bytes,filename,engine);
export const PAST_FILE_ACCESS_ERROR="Couldn't open this file. If it's open in Excel, close it and try again.";
export function pastFileError(error:unknown){const message=error instanceof Error?error.message:'Could not read file';return error instanceof Error&&(error.name==='NotReadableError'||/permission|requested file could not be read|access.*denied/i.test(message))?PAST_FILE_ACCESS_ERROR:message;}
export const PAST_XLSX_TYPE='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export type PastBytes={filename:string;bytes:Uint8Array};
type CaptureResult={bytes:Uint8Array;error?:never}|{bytes?:never;error:string};
export type PastCapture={filename:string;ready:Promise<CaptureResult>};
const pauseRead=()=>new Promise<void>(resolve=>setTimeout(resolve,1500));
// Called synchronously by the picker/drop handler: every first read starts before returning.
export function capturePastFiles(files:ArrayLike<File>):PastCapture[]{
 return Array.from(files,f=>{const filename=f.name;let file:File|undefined=f;
  const attempt=(n:number):Promise<ArrayBuffer>=>{try{return file!.arrayBuffer().catch(async e=>{if(n===2)throw e;await pauseRead();return attempt(n+1);});}catch(e){return n===2?Promise.reject(e):pauseRead().then(()=>attempt(n+1));}};
  const ready=attempt(0).then< CaptureResult>(buffer=>({bytes:new Uint8Array(buffer)})).catch(()=>({error:PAST_FILE_ACCESS_ERROR})).finally(()=>{file=undefined;});
  return {filename,ready};
 });
}
export async function readBrowserPastRow(f:PastCapture,engine:V25Engine){const captured=await f.ready;try{if(captured.error)throw new Error(captured.error);const bytes=captured.bytes!;const result=parseBrowserPast(bytes,f.filename,engine);return {bytes,filename:f.filename,details:result.parsed.details,revision:result.parsed.revision,report:result.report,status:result.report.status,...pastTotals(result.report),outcome:'',estimator:'',pricedMonth:result.parsed.details['pricedMonth'],blocked:result.report.blocked||'',futureShow:!!result.report.futureShow,selected:false};}catch(e){return {filename:f.filename,status:'Not a V2.5 workbook',error:pastFileError(e),selected:false};}}
export function appendPastFiles(form:FormData,files:PastBytes[]){files.forEach(f=>form.append('files',new Blob([new Uint8Array(f.bytes)],{type:PAST_XLSX_TYPE}),f.filename));}
export function installPastJobs(){
 const w=window as unknown as {EH_past:unknown;EH_pastEngine:V25Engine};
 const script=document.createElement('script');script.textContent='window.EH_pastEngine={makeW,compute,clone,RC0,GFX_CUSTOM};';document.body.append(script);script.remove();
 const call=async(input:PastDoc,files:PastBytes[]=[])=>{const {data:{session}}=await supabase.auth.getSession();if(!session)throw new Error('Sign in first.');let body:BodyInit;const headers:Record<string,string>={Authorization:'Bearer '+session.access_token};if(files.length){const form=new FormData();form.set('request',JSON.stringify(input));appendPastFiles(form,files);body=form;}else{body=JSON.stringify(input);headers['content-type']='application/json';}const response=await fetch('/api/past-jobs',{method:'POST',headers,body});const out=await response.json();if(!response.ok)throw new Error(out.error||'Request failed.');return out;};
 void supabase.from('past_job_reviews').select('workbook_id,issue_key').then(({data})=>{const script=document.createElement('script');script.textContent='window.EH_pastReviewed='+JSON.stringify(data||[])+';render();';document.body.append(script);script.remove();});
 w.EH_past={capture:capturePastFiles,calendar:openPastCalendar,matchEditor:matchPastEditor,read:async(files:PastCapture[],progress?:(row:Awaited<ReturnType<typeof readBrowserPastRow>>,index:number)=>void)=>{if(!files.length||files.length>25)throw new Error('Select 1 to 25 workbooks.');await Promise.all(files.map(f=>f.ready));const rows=[];for(const [i,f] of files.entries()){const row=await readBrowserPastRow(f,w.EH_pastEngine);rows.push(row);progress?.(row,i);}return rows;},call};
}
