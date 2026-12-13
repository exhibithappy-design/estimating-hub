// Web-standard encryption and signing: safe on the published Worker runtime.
import { p256 } from "@noble/curves/nist.js";
import { buildPushPayload, type PushSubscription } from "@block65/webcrypto-web-push";
export const base64url = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
export async function pushKeys(seed = process.env["PUSH_SIGNING_SEED"]) {
  if (!seed) throw new Error("Device alerts are not configured yet.");
  const privateBytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`Estimating Hub Web Push:${seed}`)));
  const publicBytes = p256.getPublicKey(privateBytes, false);
  return { publicKey: base64url(publicBytes), privateKey: base64url(privateBytes), subject: "mailto:alexl@exhibithappy.com" };
}
export async function sendPush(subscription: PushSubscription, data: Record<string, string>, seed?: string) {
  const payload = await buildPushPayload({data, options:{ttl:3600,urgency:"normal"}}, subscription, await pushKeys(seed));
  return fetch(subscription.endpoint, { ...payload, redirect:"error", signal:AbortSignal.timeout(10_000) });
}
