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
export type PastRef={dataset:string;id:string};
/** Builds the summaries that are missing. Only signed-in Hub use and connector calls pass one; the public page never does. */
export type PastRebuild=(refs:PastRef[])=>Promise<PastDoc[]>;
const PAST_ROW_COLUMNS='dataset,id,project_id,vno,phase,round,status,rate_card_version,concept,updated_at,past_meta:doc->past,created:doc->>created,issued_at:doc->>issuedAt,signed_at:doc->>signedAt';
const NO_SUMMARY={format:1,unavailable:true,R:{main:{rows:[],sub:0,margin:0,cost:0,tax:0,withTax:0},gc:{total:0},id:{ph:0,inst:0,dm:0},labor:{roles:[]},sqft:0,idTarget:0,dmTarget:0},sum:{sub:0,margin:0,list:0,listMargin:0},figures:{total:0,sub:0,margin:0,captured:true,hub:null},showDate:'',showDates:'',year:'',details:{},hasFile:false,crew:[],booth:{},issuedValues:null};
/** A past version whose summary could not be read or rebuilt: listed, marked, and left out of every total. Never a $0 job. */
export function unavailableWorkbook(row:PastDoc):PastDoc {
 return {id:row['id'],pid:row['project_id'],vno:row['vno'],version:{phase:row['phase'],round:row['round'],status:'Issued'},concept:row['concept'],rcv:row['rate_card_version'],past:row['past_meta'],created:row['created'],issuedAt:row['issued_at'],signedAt:row['signed_at'],job:{},issuedValues:null,v25Source:{details:{}},_summary:true,summaryUnavailable:true,pastSummary:structuredClone(NO_SUMMARY),deck:'',idd:{days:[]},time:[]};
}
// Past versions and their summaries are matched by id, never by two counts. A version without a readable
// summary is rebuilt when the caller may (rebuild); one that still has none is marked, and the Hub opens anyway.
export async function loadLightWorkbooks(db:import('@supabase/supabase-js').SupabaseClient,sets:string[],ids?:string[],rebuild?:PastRebuild):Promise<{data:{dataset:"live"|"sample";id:string;doc:PastDoc;updated_at:string}[];error:any}> {
 const full=await allPages<PastDoc>(o=>{let q=db.from('workbooks').select('dataset,id,doc,updated_at').is('deleted_at',null).in('dataset',sets).eq('is_past',false).order('dataset').order('id');if(ids)q=q.in('id',ids);return q.range(o,o+199);});if(full.error)return {data:[],error:full.error};
 const past=await allPages<PastDoc>(o=>{let q=db.from('workbooks').select(PAST_ROW_COLUMNS).is('deleted_at',null).in('dataset',sets).eq('is_past',true).order('dataset').order('id');if(ids)q=q.in('id',ids);return q.range(o,o+199);});if(past.error)return {data:[],error:past.error};
 const light=await allPages<PastDoc>(o=>{let q=db.from('past_workbook_summaries').select(PAST_LIGHT_COLUMNS).is('deleted_at',null).in('dataset',sets).order('dataset').order('id');if(ids)q=q.in('id',ids);return q.range(o,o+199);});if(light.error)return {data:[],error:light.error};
 const key=(r:PastDoc)=>r['dataset']+'/'+r['id'],stored=new Map(light.data.map(r=>[key(r),r])),docs=new Map<string,PastDoc>(),missing:PastDoc[]=[];
 const read=(r:PastDoc|undefined)=>{if(!r)return false;try{docs.set(key(r),summaryWorkbook(r));return true;}catch{return false;}};
 for(const row of past.data)if(!read(stored.get(key(row))))missing.push(row);
 if(missing.length&&rebuild){let built:PastDoc[]=[];try{built=await rebuild(missing.map(r=>({dataset:r['dataset'],id:r['id']})));}catch{built=[];}const wanted=new Set(missing.map(key));for(const r of built)if(wanted.has(key(r)))read(r);}
 return {data:[...full.data,...past.data.map(r=>({dataset:r['dataset'],id:r['id'],doc:docs.get(key(r))||unavailableWorkbook(r),updated_at:r['updated_at']}))] as {dataset:"live"|"sample";id:string;doc:PastDoc;updated_at:string}[],error:null};
}

export const pagedQuery=<T>(q:any):Promise<{data:T[];error:any}>=>allPages<T>(o=>q.range(o,o+199));
