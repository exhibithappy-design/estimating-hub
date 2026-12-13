import { z } from "zod";
import { EMAIL_KINDS, type EmailKind, type Person } from "./app-email-rules";

export const PUSH_TITLES: Record<EmailKind, string> = {
  assigned: "Show assigned to you", approval: "Needs your approval", room: "Proposal room published",
  confirmed: "Client confirmed options", expiring: "Room expires in 3 days",
};
export function pushEndpoint(endpoint: string): boolean {
  try {
    const u = new URL(endpoint), h = u.hostname.toLowerCase();
    return u.protocol === "https:" && !u.username && !u.password && (!u.port || u.port === "443") &&
      (h === "fcm.googleapis.com" || h === "updates.push.services.mozilla.com" ||
       h === "web.push.apple.com" || h.endsWith(".push.apple.com") || h.endsWith(".notify.windows.com"));
  } catch { return false; }
}
export const subscriptionInput = z.object({
  endpoint: z.string().max(2048).refine(pushEndpoint, "Not a supported push service"),
  keys: z.object({ p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}$/), auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/) }),
  deviceName: z.string().trim().min(1).max(80),
});
export const preferenceInput = z.object(Object.fromEntries(EMAIL_KINDS.map(k => [k, z.boolean()])));
export function pushWants(person: Person, choices: Record<string, unknown>, kind: EmailKind): boolean {
  return person.account && choices[kind] === true && (kind !== "approval" || person.admin);
}
export function pushTarget(link: unknown): string {
  try {
    const u = new URL(typeof link === "string" ? link : "", "https://estimating.exhibithappy.com");
    if (u.origin === "https://estimating.exhibithappy.com" && u.pathname === "/" &&
        /^#(?:project-p\d+|wb-w\d+-[a-z-]+|settings-notifications)$/.test(u.hash)) return `/${u.hash}`;
  } catch { /* Fall back to own notification settings, never an outside URL. */ }
  return "/#settings-notifications";
}
export function pushBody(data: Record<string, unknown>): string {
  // Lock-screen alerts contain no price, internal reason, or client's contact details.
  const words = [data["show"], data["client"]].filter((v): v is string => typeof v === "string" && Boolean(v));
  return words.join(" · ").slice(0, 160) || "Open Estimating Hub to see the update.";
}
export function deliveryState(status: number, attempts: number): "sent" | "dead" | "pending" {
  if (status >= 200 && status < 300) return "sent";
  if (status === 404 || status === 410 || attempts >= 5) return "dead";
  return "pending";
}
export function pushSupport(at: { host: string; supported: boolean; ios: boolean; standalone: boolean }): string {
  if (at.host !== "estimating.exhibithappy.com") return "Enable device alerts on estimating.exhibithappy.com.";
  if (at.ios && !at.standalone) return "Add Estimating Hub to your Home Screen, then open it there to enable alerts (iOS 16.4 or later).";
  if (!at.supported) return "This browser does not support device alerts. The bell and email still work.";
  return "";
}
