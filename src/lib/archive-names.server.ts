import type {SupabaseClient} from '@supabase/supabase-js';
import {filingYear} from './archive-rules';
import type {PastDoc} from './past-jobs';
export async function checkFiling(db:SupabaseClient,details:PastDoc,days:PastDoc[]=[],answer?:PastDoc,commit=false){
 const output:PastDoc={questions:[],client_id:null,show_id:null,year:''};
 for(const [kind,field] of [['client','client'],['show','show']] as const){const name=String(details[field]||'').trim();if(!name){if(kind==='client')output['questions'].push({kind,name,missing:true});continue;}
 const check=await db.rpc('hub_name_check',{k:kind,n:name});if(check.error)throw check.error;const r=check.data as PastDoc;
 const chosen=answer?.[kind];if(r['status']==='question'&&!chosen){output['questions'].push({kind,name,candidates:r['candidates']});continue;}
 if(commit&&(chosen||r['status']==='new')){const save=await db.rpc('hub_answer_name',{k:kind,n:name,target:chosen?.['id']||null,separate:chosen?.['separate']===true});if(save.error)throw save.error;output[kind+'_id']=save.data;}
 else output[kind+'_id']=chosen?.['id']||r['id'];
 output[kind+'_status']=r['status'];
 }
 const year=filingYear(details,days);output['year']=String(answer?.['year']||year.year);if(!output['year']||!/^\d{4}$/.test(output['year']))output['questions'].push({kind:'year',candidates:year.candidates});return output;
}
