import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { preferenceInput, subscriptionInput } from "./push-rules";
async function staff(db:SupabaseClient) {const check=await db.rpc("is_staff"); if(check.error || check.data!==true) throw new Error("Device alerts are for company staff.");}
export const getPushSettings=createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).handler(async({context})=>{
  await staff(context.supabase);
  const db=context.supabase as unknown as SupabaseClient;
  const [devices,pref]=await Promise.all([db.from("push_subscriptions").select("id,endpoint,device_name,created_at,last_used_at").eq("user_id",context.userId).order("created_at",{ascending:false}).limit(10),db.from("push_preferences").select("choices").eq("user_id",context.userId).maybeSingle()]);
  if(devices.error || pref.error) throw devices.error ?? pref.error;
  const {pushKeys}=await import("./push-crypto.server");
  return {devices:devices.data,choices:pref.data?.choices ?? {},publicKey:(await pushKeys()).publicKey};
});
export const registerPushDevice=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(d=>subscriptionInput.parse(d)).handler(async({data,context})=>{
  await staff(context.supabase); const db=context.supabase as unknown as SupabaseClient;
  const count=await db.from("push_subscriptions").select("id,endpoint").eq("user_id",context.userId).limit(11);
  if(count.error) throw count.error; if(count.data.length>=10 && !count.data.some(s=>s.endpoint===data.endpoint)) throw new Error("Remove a device before adding another (10 maximum).");
  const saved=await db.from("push_subscriptions").upsert({user_id:context.userId,endpoint:data.endpoint,p256dh:data.keys.p256dh,auth:data.keys.auth,device_name:data.deviceName},{onConflict:"endpoint"});
  if(saved.error) throw new Error("That device could not be registered. Disable its alerts first if another account used this browser.");
  return {ok:true};
});
export const savePushChoices=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(d=>preferenceInput.parse(d)).handler(async({data,context})=>{
  await staff(context.supabase); const db=context.supabase as unknown as SupabaseClient;
  const saved=await db.from("push_preferences").upsert({user_id:context.userId,choices:data}); if(saved.error) throw saved.error; return {ok:true};
});
export const removePushDevice=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(d=>z.object({id:z.string().uuid()}).parse(d)).handler(async({data,context})=>{
  await staff(context.supabase); const db=context.supabase as unknown as SupabaseClient;
  const removed=await db.from("push_subscriptions").delete().eq("id",data.id).eq("user_id",context.userId); if(removed.error) throw removed.error; return {ok:true};
});
export const testPushDevice=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(d=>z.object({id:z.string().uuid()}).parse(d)).handler(async({data,context})=>{
  await staff(context.supabase); const db=context.supabase as unknown as SupabaseClient;
  const own=await db.from("push_subscriptions").select("id").eq("id",data.id).eq("user_id",context.userId).maybeSingle(); if(own.error || !own.data) throw new Error("This device is not on your account.");
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  const admin=supabaseAdmin as unknown as SupabaseClient;
  const key=`test:${context.userId}:${data.id}:${Math.floor(Date.now()/60_000)}`;
  const saved=await admin.from("push_deliveries").upsert({subscription_id:data.id,user_id:context.userId,event_key:key,kind:"test",payload:{title:"Estimating Hub",body:"Device alerts are connected. Open your notification settings.",url:"/#settings-notifications",tag:"estimating-hub-test"}},{onConflict:"subscription_id,event_key",ignoreDuplicates:true}); if(saved.error) throw saved.error;
  const {retryPush}=await import("./push.server"); const sent=await retryPush(key);
  return {sent};
});
