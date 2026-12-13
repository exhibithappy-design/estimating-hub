// The app's existing Settings card, with explicit per-device permission and own devices only.
import { getPushSettings, registerPushDevice, removePushDevice, savePushChoices, testPushDevice } from "@/lib/push.functions";
import { EMAIL_KINDS, type EmailKind } from "@/lib/app-email-rules";
import { pushSupport, PUSH_TITLES } from "@/lib/push-rules";
import { supabase } from "@/integrations/supabase/client";
const SCOPE="/device-push/";
type Device={id:string;endpoint:string;device_name:string};
let devices:Device[]=[], choices:Record<string,boolean>={}, publicKey="", busy=false, loaded=false, message="", currentEndpoint="";
const escape=(s:string):string=>s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c] ?? c));
function unavailable():string {
  return pushSupport({host:location.hostname,supported:"serviceWorker" in navigator && "PushManager" in window && "Notification" in window,
    ios:/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1),
    standalone:matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & {standalone?:boolean}).standalone===true});
}
function permission():string {return "Notification" in window ? Notification.permission : "unsupported";}
function panel():string {
  const why=unavailable(), permitted=permission(), own=devices.find(d=>d.endpoint===currentEndpoint);
  const rows=EMAIL_KINDS;
  // Admin-only delivery is enforced on the server even if a person enables the preference.
  return `<div class="card" id="eh-push-card" style="margin-top:14px"><h3>Device alerts</h3><p class="mut sm">Optional alerts on your phone or computer. Email choices below stay separate. Job alerts use live data only.</p>
    <p class="mut sm">${escape(why || (permitted==="denied" ? 'Notifications are blocked in this browser. Allow them in its site settings, then reload.' : own ? 'This device is connected.' : 'Enable alerts on each device you want to notify.'))}</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn ink" onclick="window.EH_push.enable()" ${why || permitted==="denied" || busy || !loaded || own?'disabled':''}>Enable push notifications on this device</button><button class="btn" onclick="window.EH_push.refresh()" ${busy?'disabled':''}>Refresh devices</button></div>
    <p role="status" class="mut sm" id="eh-push-status">${escape(message || (!loaded ? 'Loading your devices…' : ''))}</p>
    <div class="setlist">${rows.map(k=>`<label class="setrow"><span><b>${PUSH_TITLES[k]}</b><small class="mut">Push alerts${k==='approval'?' for admins only':''}</small></span><span class="tgl"><input type="checkbox" aria-label="Push: ${PUSH_TITLES[k]}" ${choices[k]===true?'checked':''} ${busy || !loaded?'disabled':''} onchange="window.EH_push.choose('${k}',this.checked)"><i></i></span></label>`).join('')}</div>
    <h3 style="margin-top:16px">Your devices</h3>${devices.length?devices.map(d=>`<div class="setrow"><span><b>${escape(d.device_name)}</b><small class="mut">${d.endpoint===currentEndpoint?'This device':'Registered device'}</small></span><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm" onclick="window.EH_push.test('${d.id}')" ${busy?'disabled':''}>Test notification</button><button class="btn sm" onclick="window.EH_push.remove('${d.id}')" ${busy?'disabled':''}>Remove</button></div></div>`).join(''):'<p class="mut sm">No devices connected yet.</p>'}
    <p class="mut sm">Delivery depends on browser permission and device settings. No prices or internal reasons appear in lock-screen alerts.</p></div>`;
}
function paint():void {const card=document.getElementById("eh-push-card"); if(card) card.outerHTML=panel();}
async function refresh():Promise<void> {
  busy=true;paint();
  try {
    const settings=await getPushSettings(); devices=settings.devices as Device[]; choices=settings.choices; publicKey=settings.publicKey; loaded=true;
    if("serviceWorker" in navigator) {const r=await navigator.serviceWorker.getRegistration(SCOPE); currentEndpoint=(await r?.pushManager.getSubscription())?.endpoint ?? "";}
    message="";
  } catch {message="Your device settings could not be loaded. Refresh devices to try again.";loaded=false;}
  finally {busy=false;paint();}
}
async function action(work:()=>Promise<void>):Promise<void> {if(busy) return; busy=true;paint();try {await work();}catch(error) {message=error instanceof Error?error.message:"That change could not be saved. Try again.";}finally{busy=false;paint();}}
async function enable():Promise<void> {
  if(unavailable() || !loaded) return;
  // Only a deliberate click asks permission, including iOS's user-gesture requirement.
  const allowed=await Notification.requestPermission(); if(allowed!=="granted") {message="Device alerts were not enabled.";paint();return;}
  await action(async()=>{
    const registration=await navigator.serviceWorker.register('/push-worker.js',{scope:SCOPE});
    if(!registration.active) await new Promise<void>((resolve,reject)=>{
      const worker=registration.installing ?? registration.waiting; if(!worker) {reject(new Error('The notification worker did not start. Reload and try again.'));return;}
      worker.addEventListener('statechange',()=>{if(worker.state==='activated') resolve();if(worker.state==='redundant') reject(new Error('The notification worker did not start.'));});
    });
    const bytes=Uint8Array.from(atob(publicKey.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
    const subscription=await registration.pushManager.getSubscription() ?? await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});
    const json=subscription.toJSON(); if(!json.endpoint || !json.keys?.['p256dh'] || !json.keys['auth']) throw new Error('This device did not return a subscription.');
    const platform=/iPhone|iPad/.test(navigator.userAgent)?'iPhone / iPad':/Android/.test(navigator.userAgent)?'Android':/Mac/.test(navigator.platform)?'Mac':'Computer';
    const browser=/Edg\//.test(navigator.userAgent)?'Edge':/Chrome\//.test(navigator.userAgent)?'Chrome':/Firefox\//.test(navigator.userAgent)?'Firefox':'Safari';
    await registerPushDevice({data:{endpoint:json.endpoint,keys:{p256dh:json.keys['p256dh'],auth:json.keys['auth']},deviceName:`${platform} — ${browser}`}});
    // Enrollment does not silently change any event choices.
    currentEndpoint=json.endpoint; await refresh(); message='Device connected. Choose which alerts you want below.';
  });
}
async function remove(id:string):Promise<void> {await action(async()=>{
  const device=devices.find(d=>d.id===id); await removePushDevice({data:{id}});
  if(device?.endpoint===currentEndpoint) {const r=await navigator.serviceWorker.getRegistration(SCOPE); await (await r?.pushManager.getSubscription())?.unsubscribe();currentEndpoint='';}
  devices=devices.filter(d=>d.id!==id); message='Device removed.';
});}
async function disconnect():Promise<void> {
  if(!('serviceWorker' in navigator)) return;
  const registration=await navigator.serviceWorker.getRegistration(SCOPE); const sub=await registration?.pushManager.getSubscription();
  if(!sub) return;
  // Unsubscribing first ensures a signed-out device receives no further alerts, even offline.
  await sub.unsubscribe();
  const settings=await getPushSettings(); const own=settings.devices.find((d:Device)=>d.endpoint===sub.endpoint); if(own) await removePushDevice({data:{id:own.id}});
}
export function installPush():void {
  Object.assign(window,{EH_push:{panel,enable,refresh,
    choose:(kind:EmailKind,on:boolean)=>action(async()=>{const next=Object.fromEntries(EMAIL_KINDS.map(k=>[k,k===kind?on:choices[k]===true]));await savePushChoices({data:next});choices=next;message='Push choices saved.';}),
    test:(id:string)=>action(async()=>{const result=await testPushDevice({data:{id}});message=result.sent?'Test alert accepted by the push service.':'Test queued or already sent this minute. Check this device’s notification settings.';}),remove,disconnect}});
  // The card is legacy markup. Observe only page replacements, never mutate other screens.
  const main=document.getElementById('main'); if(!main) return;
  const observer=new MutationObserver(()=>{const card=document.getElementById('eh-push-card');if(card && !loaded && !busy) void refresh();});
  observer.observe(main,{childList:true});
  if(document.getElementById('eh-push-placeholder')) (window as unknown as {render:()=>void}).render();
  if(document.getElementById('eh-push-card')) void refresh();
  // Remote sign-out also revokes this browser's native subscription.
  supabase.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT') void navigator.serviceWorker?.getRegistration(SCOPE).then(async r=>{await (await r?.pushManager.getSubscription())?.unsubscribe();}).catch(()=>undefined);});
}
