// @vitest-environment node
import { describe, expect, it } from "vitest";
import { deliveryState, pushBody, pushEndpoint, pushSupport, pushTarget, pushWants, subscriptionInput } from "@/lib/push-rules";
import { pushKeys } from "@/lib/push-crypto.server";
import { buildPushPayload } from "@block65/webcrypto-web-push";
import type { Person } from "@/lib/app-email-rules";
const person:Person={ref:'staff',name:'Staff',email:'staff@exhibithappy.com',account:true,admin:false,notify:{em_assigned:false}};
describe('device push rules',()=>{
  it('is opt-in and independent of email',()=>{expect(pushWants(person,{},'assigned')).toBe(false);expect(pushWants(person,{assigned:true},'assigned')).toBe(true);});
  it('never sends clients or non-admins approval alerts',()=>{expect(pushWants({...person,account:false},{assigned:true},'assigned')).toBe(false);expect(pushWants(person,{approval:true},'approval')).toBe(false);expect(pushWants({...person,admin:true},{approval:true},'approval')).toBe(true);});
  it('rejects arbitrary network destinations',()=>{for(const endpoint of ['https://localhost/a','http://fcm.googleapis.com/a','https://fcm.googleapis.com.evil.test/a','https://fcm.googleapis.com:8443/a','https://user:pw@fcm.googleapis.com/a']) expect(pushEndpoint(endpoint)).toBe(false);expect(pushEndpoint('https://fcm.googleapis.com/wp/a')).toBe(true);expect(pushEndpoint('https://web.push.apple.com/a')).toBe(true);});
  it('validates subscription keys before storing',()=>{expect(subscriptionInput.safeParse({endpoint:'https://fcm.googleapis.com/a',deviceName:'Mac',keys:{p256dh:'bad',auth:'bad'}}).success).toBe(false);});
  it('opens only an app show or step',()=>{expect(pushTarget('https://estimating.exhibithappy.com/#wb-w33-deal')).toBe('/#wb-w33-deal');expect(pushTarget('https://evil.test/#project-p101')).toBe('/#settings-notifications');});
  it('keeps prices and reasons off lock screens',()=>{expect(pushBody({show:'CES',client:'Sony',quoted:'$58,200',reason:'private'})).toBe('CES · Sony');});
  it('removes expired endpoints and caps retries',()=>{expect(deliveryState(201,1)).toBe('sent');expect(deliveryState(410,1)).toBe('dead');expect(deliveryState(404,1)).toBe('dead');expect(deliveryState(503,1)).toBe('pending');expect(deliveryState(503,5)).toBe('dead');});
  it('requires the iOS Home Screen app and app domain',()=>{expect(pushSupport({host:'estimating.exhibithappy.com',supported:true,ios:true,standalone:false})).toContain('Home Screen');expect(pushSupport({host:'proposal.exhibithappy.com',supported:true,ios:false,standalone:true})).toContain('estimating.exhibithappy.com');});
  it('derives stable keys and encrypts RFC8291 payloads without sending',async()=>{
    const vapid=await pushKeys('test seed only, never a credential');expect((await pushKeys('test seed only, never a credential')).publicKey).toBe(vapid.publicKey);
    const key=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
    const {base64url}=await import('@/lib/push-crypto.server');
    const pub=new Uint8Array(await crypto.subtle.exportKey('raw',key.publicKey));
    const payload=await buildPushPayload({data:{title:'Estimating Hub'},options:{ttl:60}},{endpoint:'https://fcm.googleapis.com/wp/test',expirationTime:null,keys:{p256dh:base64url(pub),auth:base64url(new Uint8Array(16).fill(1))}},vapid);
    expect(payload.headers['content-encoding']).toBe('aes128gcm');expect(payload.headers['authorization']).toContain('vapid t=');expect(payload.body.length).toBeGreaterThan(0);
  });
});
