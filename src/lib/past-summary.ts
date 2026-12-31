// Stored once from the Hub engine; never compute a lightweight workbook.
import type {V25Engine} from './v25';
import type {PastDoc} from './past-jobs';
export function buildPastSummary(w:PastDoc,engine:V25Engine):PastDoc {
 const R=engine.compute(engine.clone(w)),M=R['main'],gc=R['gc']?.['total']||0,list=M['rows'].reduce((s:number,r:PastDoc)=>s+r['adj'],0);
 const result={main:M,gc:{total:gc},id:{ph:R['id']['ph'],inst:R['id']['inst'],dm:R['id']['dm']},labor:{roles:R['labor']['roles'].map((r:PastDoc)=>({h:r['h'],excl:r['excl']}))},sqft:R['sqft'],idTarget:R['idTarget'],dmTarget:R['dmTarget']};
 const d=w['v25Source']?.['details']||{};
 return {format:1,R:result,sum:{sub:M['sub'],margin:M['margin'],list,listMargin:list?1-M['cost']/list:0},figures:{total:M['withTax']+gc,sub:M['sub']+gc,margin:M['margin'],captured:!M['notCaptured'],hub:M['hub']},showDate:d['showOpen']||'',showDates:d['showDates']||'',year:String(d['showOpen']||d['show']?.match(/\b(?:19|20)\d{2}\b/)?.[0]||d['showDates']?.match(/\b(?:19|20)\d{2}\b/)?.[0]||'').slice(0,4),details:{fileLastEditor:d['fileLastEditor']||'',fileLastEditorEmail:d['fileLastEditorEmail']||''},hasFile:!!w['past']?.['sourcePath'],crew:w['idd']?.['days']||[],booth:w['job'],issuedValues:w['issuedValues']||null};
}
export function summaryWorkbook(row:PastDoc):PastDoc {
 const s=row['past_summary'];if(!s||s['format']!==1)throw new Error('Past job summary could not be read. Try again.');
 return {id:row['id'],pid:row['project_id'],vno:row['vno'],version:{phase:row['phase'],round:row['round'],status:'Issued'},concept:row['concept'],rcv:row['rate_card_version'],past:row['past_meta'],created:row['created'],issuedAt:row['issued_at'],signedAt:row['signed_at'],job:s['booth'],issuedValues:s['issuedValues'],v25Source:{details:s['details']},_summary:true,pastSummary:s,deck:'',idd:{days:s['crew']||[]},time:[]};
}
export const PAST_LIGHT_COLUMNS='dataset,id,project_id,vno,phase,round,status,rate_card_version,concept,past_summary,past_meta,created,issued_at,signed_at,updated_at';
// Advance by the actual response length: the service may cap below the requested page size.
export async function allPages<T>(query:(offset:number)=>PromiseLike<{data:T[]|null;error:any}>,size=200):Promise<{data:T[];error:any}> {
 const data:T[]=[];for(let offset=0;;){const r=await query(offset);if(r.error)return {data:[],error:r.error};if(!r.data?.length)return {data,error:null};data.push(...r.data);offset+=r.data.length;if(size<1)throw new Error('Invalid page size');}
}
export async function loadLightWorkbooks(db:import('@supabase/supabase-js').SupabaseClient,sets:string[],ids?:string[]):Promise<{data:{dataset:"live"|"sample";id:string;doc:PastDoc;updated_at:string}[];error:any}> {
 const full=await allPages<PastDoc>(o=>{let q=db.from('workbooks').select('dataset,id,doc,updated_at').is('deleted_at',null).in('dataset',sets).eq('is_past',false).order('dataset').order('id');if(ids)q=q.in('id',ids);return q.range(o,o+199);});if(full.error)return {data:[],error:full.error};
 const count=await db.from('workbooks').select('id',{count:'exact',head:true}).is('deleted_at',null).in('dataset',sets).eq('is_past',true);if(count.error)return {data:[],error:count.error};
 const light=await allPages<PastDoc>(o=>{let q=db.from('past_workbook_summaries').select(PAST_LIGHT_COLUMNS).is('deleted_at',null).in('dataset',sets).order('dataset').order('id');if(ids)q=q.in('id',ids);return q.range(o,o+199);});if(light.error)return {data:[],error:light.error};if(!ids&&count.count!=null&&count.count!==light.data.length)return {data:[],error:{message:'A past job summary is missing. Try again after its history summary is refreshed.'}};
 return {data:[...full.data,...light.data.map(r=>({dataset:r['dataset'],id:r['id'],doc:summaryWorkbook(r),updated_at:r['updated_at']}))] as {dataset:"live"|"sample";id:string;doc:PastDoc;updated_at:string}[],error:null};
}

export const pagedQuery=<T>(q:any):Promise<{data:T[];error:any}>=>allPages<T>(o=>q.range(o,o+199));
