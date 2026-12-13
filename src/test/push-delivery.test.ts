// @vitest-environment node
import {beforeEach,describe,expect,it,vi} from 'vitest';
type Row=Record<string,any>;
const db:Record<string,Row[]>={};
const sender=vi.hoisted(()=>vi.fn(async()=>({status:201})));
vi.mock('@/lib/push-crypto.server',()=>({sendPush:sender}));
vi.mock('@/integrations/supabase/client.server',()=>({supabaseAdmin:{
  from:(table:string)=>{let filters:((r:Row)=>boolean)[]=[], limit=100,patch:Row|null=null,remove=false;
    const selected=()=> (db[table]??[]).filter(r=>filters.every(f=>f(r))).slice(0,limit);
    const q:any={select:()=>q,order:()=>q,eq:(k:string,v:unknown)=>{filters.push(r=>r[k]===v);return q;},in:(k:string,v:unknown[])=>{filters.push(r=>v.includes(r[k]));return q;},lte:(k:string,v:any)=>{filters.push(r=>r[k]<=v);return q;},gt:(k:string,v:any)=>{filters.push(r=>r[k]>v);return q;},lt:(k:string,v:any)=>{filters.push(r=>r[k]<v);return q;},limit:(n:number)=>{limit=n;return q;},maybeSingle:async()=>({data:selected()[0]??null,error:null}),
      upsert:async(row:Row)=>{const rows=db[table]??=[];if(!rows.some(r=>r['subscription_id']===row['subscription_id']&&r['event_key']===row['event_key']))rows.push({id:'delivery-'+rows.length,status:'pending',attempts:0,next_at:'2000',expires_at:'2099',...row});return {error:null};},
      update:(row:Row)=>{patch=row;return q;},delete:()=>{remove=true;return q;},
      then:(done:any)=>{const rows=selected();if(patch)rows.forEach(r=>Object.assign(r,patch));if(remove)db[table]=(db[table]??[]).filter(r=>!rows.includes(r));return Promise.resolve({data:rows,error:null}).then(done);}
    };return q;
  },rpc:async(_name:string,args:Row)=>{const row=db['push_deliveries']?.find(r=>r['id']===args['_id']);if(!row||!['pending','sending'].includes(row['status'])||row['next_at']>new Date().toISOString())return {data:[],error:null};row['status']='sending';row['attempts']++;return {data:[row],error:null};}
}}));
const {dispatchPush,retryPush}=await import('@/lib/push.server');
const p={ref:'staff',name:'Staff',email:'staff@exhibithappy.com',account:true,admin:false,notify:{em_assigned:false}};
beforeEach(()=>{sender.mockReset();sender.mockResolvedValue({status:201});db['push_preferences']=[{user_id:'staff',choices:{assigned:true}}];db['push_subscriptions']=[{id:'device',user_id:'staff',endpoint:'https://fcm.googleapis.com/wp/test',p256dh:'test',auth:'test'}];db['user_roles']=[{user_id:'staff',role:'estimator'}];db['push_deliveries']=[];});
describe('push delivery against in-memory records only',()=>{
  it('sends an opted-in event independently of email and once per device',async()=>{const data=()=>({show:'CES',client:'Sony',link:'https://estimating.exhibithappy.com/#project-p101'});await dispatchPush('assigned','event',[p,p],data);await dispatchPush('assigned','event',[p],data);expect(sender).toHaveBeenCalledTimes(1);expect(db['push_deliveries']).toHaveLength(1);expect(db['push_deliveries']?.[0]?.['status']).toBe('sent');});
  it('keeps a transient failure for retry without duplicating its record',async()=>{sender.mockResolvedValueOnce({status:503});await dispatchPush('assigned','event',[p],()=>({show:'CES'}));expect(db['push_deliveries']?.[0]?.['status']).toBe('pending');db['push_deliveries']![0]!['next_at']='2000';await retryPush();expect(sender).toHaveBeenCalledTimes(2);expect(db['push_deliveries']?.[0]?.['status']).toBe('sent');});
  it('removes only the device rejected as expired',async()=>{sender.mockResolvedValue({status:410});db['push_subscriptions']!.push({id:'other',user_id:'other',endpoint:'https://fcm.googleapis.com/wp/other'});await dispatchPush('assigned','event',[p],()=>({}));expect(db['push_subscriptions']?.map(d=>d['id'])).toEqual(['other']);});
  it('rechecks preferences before a pending alert is sent',async()=>{sender.mockResolvedValueOnce({status:503});await dispatchPush('assigned','event',[p],()=>({}));db['push_deliveries']![0]!['next_at']='2000';db['push_preferences']![0]!['choices']={assigned:false};await retryPush();expect(sender).toHaveBeenCalledTimes(1);expect(db['push_deliveries']?.[0]?.['status']).toBe('dead');});
  it('does not enroll clients or send a disabled kind',async()=>{await dispatchPush('room','event',[p,{...p,ref:'client',account:false}],()=>({}));expect(sender).not.toHaveBeenCalled();expect(db['push_deliveries']).toHaveLength(0);});
});
