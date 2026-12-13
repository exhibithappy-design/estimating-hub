import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { EmailKind, Person } from "./app-email-rules";
import { deliveryState, pushBody, pushEndpoint, pushTarget, pushWants, PUSH_TITLES } from "./push-rules";
import { sendPush } from "./push-crypto.server";
const admin = supabaseAdmin as unknown as SupabaseClient;
type Doc = Record<string, unknown>;
export async function dispatchPush(kind: EmailKind, key: string, people: readonly (Person|null)[], data: (to: Person)=>Doc): Promise<void> {
  for (const to of new Map(people.filter((p):p is Person=>Boolean(p?.account)).map(p=>[p.ref,p])).values()) {
    const pref = await admin.from("push_preferences").select("choices").eq("user_id",to.ref).maybeSingle();
    if (pref.error) throw pref.error;
    if (!pushWants(to,pref.data?.choices ?? {},kind)) continue;
    const devices = await admin.from("push_subscriptions").select("id").eq("user_id",to.ref).limit(10);
    if (devices.error) throw devices.error;
    const details=data(to);
    const payload={title:PUSH_TITLES[kind],body:pushBody(details),url:pushTarget(details["link"]),tag:key.slice(0,160)};
    for (const device of devices.data) {
      const saved=await admin.from("push_deliveries").upsert({subscription_id:device.id,user_id:to.ref,event_key:key,kind,payload}, {onConflict:"subscription_id,event_key",ignoreDuplicates:true});
      if(saved.error) throw saved.error;
    }
  }
  await retryPush();
}
export async function retryPush(key?: string): Promise<number> {
  let query=admin.from("push_deliveries").select("id").in("status",["pending","sending"]).lte("next_at",new Date().toISOString()).gt("expires_at",new Date().toISOString()).lt("attempts",5).order("next_at").limit(30);
  if(key) query=query.eq("event_key",key);
  const due=await query; if(due.error) throw due.error;
  let sent=0;
  // Sequential sends stay below the Worker's outbound-connection limit.
  for(const row of due.data) {
    const claimed=await admin.rpc("claim_push_delivery",{_id:row.id}); if(claimed.error) throw claimed.error;
    const d=claimed.data?.[0]; if(!d) continue;
    const sub=await admin.from("push_subscriptions").select("*").eq("id",d.subscription_id).maybeSingle();
    if(sub.error) throw sub.error; if(!sub.data) continue;
    const roles=await admin.from("user_roles").select("role").eq("user_id",d.user_id);
    const pref=await admin.from("push_preferences").select("choices").eq("user_id",d.user_id).maybeSingle();
    if(roles.error || pref.error) throw roles.error ?? pref.error;
    if(!roles.data.length || (d.kind!=="test" && pref.data?.choices?.[d.kind]!==true) || (d.kind==="approval" && !roles.data.some(r=>r.role==="admin"))) {
      await admin.from("push_deliveries").update({status:"dead"}).eq("id",d.id); continue;
    }
    let status=0;
    try {
      if(!pushEndpoint(sub.data.endpoint)) status=410;
      else {
        const out=await sendPush({endpoint:sub.data.endpoint,expirationTime:null,keys:{p256dh:sub.data.p256dh,auth:sub.data.auth}},d.payload);
        status=out.status;
      }
    } catch { /* A transient error leaves a bounded retry, never logs device keys. */ }
    const state=deliveryState(status,d.attempts);
    if(status===404 || status===410) {
      const removed=await admin.from("push_subscriptions").delete().eq("id",sub.data.id); if(removed.error) throw removed.error;
    } else {
      const saved=await admin.from("push_deliveries").update({status:state,last_status:status,next_at:new Date(Date.now()+Math.min(3600,60*2**d.attempts)*1000).toISOString()}).eq("id",d.id);
      if(saved.error) throw saved.error;
    }
    if(state==="sent") {sent++; await admin.from("push_subscriptions").update({last_used_at:new Date().toISOString()}).eq("id",sub.data.id);}
  }
  return sent;
}
