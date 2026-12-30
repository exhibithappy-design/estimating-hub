import { supabaseAdmin } from '@/integrations/supabase/client.server';
// At most ten versions per run. Originals shared by another retained version stay in storage.
export async function purgeExpiredHubVersions(){
 const due=await supabaseAdmin.rpc('hub_expired_versions');if(due.error)throw due.error;
 const rows=due.data as {id:string;source_path:string|null;render_path:string|null}[];let removed=0;
 for(const row of rows){
  for(const [bucket,path,key] of [['past-jobs',row.source_path,'past'],['renders',row.render_path,'img']] as const){
   if(!path)continue;const field=key==='past'?'doc->past->>sourcePath':'doc->img->>path';
   const shared=await supabaseAdmin.from('workbooks').select('id',{count:'exact',head:true}).eq(field,path).neq('id',row.id);if(shared.error)throw shared.error;
   if(!shared.count){const gone=await supabaseAdmin.storage.from(bucket).remove([path]);if(gone.error)throw gone.error;}
  }
  const r=await supabaseAdmin.rpc('hub_purge_expired_version',{_id:row.id});if(r.error)throw r.error;if(r.data)removed++;
 }
 return removed;
}
