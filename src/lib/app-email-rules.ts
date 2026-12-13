// Who gets which of the app's five emails, and what they say. Pure rules, tested in
// src/test/app-email-rules.test.ts; the sending is in app-emails.server.ts.

export const EMAIL_KINDS = ["assigned", "approval", "room", "confirmed", "expiring"] as const;
export type EmailKind = (typeof EMAIL_KINDS)[number];

/** The template each kind is sent with (src/lib/email-templates/registry.ts). */
export const EMAIL_TEMPLATE: Record<EmailKind, string> = {
  assigned: "show-assigned",
  approval: "needs-approval",
  room: "room-published",
  confirmed: "client-confirmed",
  expiring: "room-expiring",
};

/** The toggle in Settings > Notifications (the prototype's ME.np) that turns each kind off. */
export const EMAIL_TOGGLE: Record<EmailKind, string> = {
  assigned: "em_assigned",
  approval: "em_approval",
  room: "em_room",
  confirmed: "em_confirmed",
  expiring: "em_expiring",
};

/**
 * Emails sent without the email service's unsubscribe link and header. The service allows that
 * only for an email its reader needs in order to complete, or keep a record of, something they
 * or the person they deal with started: an admin's approval of a price, and what the client
 * confirmed. Notices and reminders keep the link; that is the service's rule, not a choice here.
 * The person's own switch in Settings > Notifications still stops any of the five.
 */
export const EMAIL_ESSENTIAL: Record<EmailKind, boolean> = {
  assigned: false,
  approval: true,
  room: false,
  confirmed: true,
  expiring: false,
};

/**
 * While this is a list, nobody outside it is emailed. Alex (Dec 12, 2026): only him until he
 * says so. Set it to null to let the emails go to the team.
 */
export const EMAIL_ONLY_TO: readonly string[] | null = ["alexl@exhibithappy.com"];

const COMPANY = /^[^@\s]+@exhibithappy\.com$/i;

export interface Person {
  /** The account's user id, or `c-<contact id>` for someone without an account. Never an address. */
  ref: string;
  name: string;
  email: string;
  account: boolean;
  admin: boolean;
  /** Their saved choices; a key set to false is off. People without an account have none. */
  notify: Record<string, unknown>;
  /** An admin switched this person's emails off in Settings > Cross-department. */
  emailsOff?: boolean;
}

export type HeldWhy = "off" | "no-email" | "not-company" | "held";

export function wants(
  notify: Record<string, unknown> | null | undefined,
  kind: EmailKind,
): boolean {
  return notify?.[EMAIL_TOGGLE[kind]] !== false;
}

/** Why this person does not get this email, or null when they do. No client is ever emailed. */
export function heldWhy(
  person: Person,
  kind: EmailKind,
  onlyTo: readonly string[] | null = EMAIL_ONLY_TO,
): HeldWhy | null {
  const email = person.email.trim().toLowerCase();
  if (!email) return "no-email";
  if (!COMPANY.test(email)) return "not-company";
  if (person.emailsOff || !wants(person.notify, kind)) return "off";
  if (onlyTo && !onlyTo.some((a) => a.toLowerCase() === email)) return "held";
  return null;
}

/** One email per address: the people to send to, and those held back with the reason. */
export function recipients(
  kind: EmailKind,
  people: readonly (Person | null | undefined)[],
  onlyTo: readonly string[] | null = EMAIL_ONLY_TO,
): { send: Person[]; held: { name: string; why: HeldWhy }[] } {
  const send: Person[] = [];
  const held: { name: string; why: HeldWhy }[] = [];
  const seen = new Set<string>();
  for (const p of people) {
    if (!p) continue;
    const id = p.email.trim().toLowerCase() || p.ref;
    if (seen.has(id)) continue;
    seen.add(id);
    const why = heldWhy(p, kind, onlyTo);
    if (why) held.push({ name: p.name, why });
    else send.push(p);
  }
  return { send, held };
}

type Doc = Record<string, unknown>;
const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const named = (v: unknown): string => {
  const name = text(v);
  return name && name !== "Unassigned" ? name : "";
};

/** The people on a show, by name, as the prototype keeps them on the project. */
export function jobTeam(project: Doc): {
  estimator: string;
  brandRep: string;
  accountManager: string;
  designer: string;
} {
  return {
    estimator: named(project["est"]),
    brandRep: named(project["brandRep"]),
    // The prototype's older shows name the account manager under `rep`.
    accountManager: named(project["am"]) || named(project["rep"]),
    designer: named(project["designer"]),
  };
}

export type TeamRole = keyof ReturnType<typeof jobTeam>;

/** Which of the job team each email goes to ("approval" goes to the admins instead). */
export const EMAIL_TEAM: Record<Exclude<EmailKind, "approval">, TeamRole[]> = {
  assigned: ["estimator"],
  room: ["brandRep", "accountManager", "designer"],
  confirmed: ["estimator", "brandRep", "accountManager"],
  expiring: ["estimator", "brandRep"],
};

/**
 * The person a save has just made the show's estimator, or null: nobody is told when the show
 * stays theirs, loses its estimator, or when they took it themselves.
 */
export function newlyAssigned(before: unknown, after: unknown, me: string): string | null {
  const now = named(after);
  if (!now || now === named(before) || now === me) return null;
  return now;
}

/** The app's own rule for "Below the lowest price" on the Deal step. */
export function belowLowest(quoted: number, lowest: number): boolean {
  return Number.isFinite(quoted) && Number.isFinite(lowest) && quoted > 0 && quoted < lowest - 0.5;
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})/;

/** "Dec 18, 2026" from "2026-12-18"; an empty string when there is no date. */
export function dayText(iso: unknown): string {
  const m = DAY.exec(text(iso));
  if (!m) return "";
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** "January 2027" from a show's opening date. */
export function monthText(iso: unknown): string {
  const m = DAY.exec(text(iso));
  if (!m) return "";
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1));
  return d.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

export function moneyText(amount: unknown): string {
  const n = typeof amount === "number" ? amount : Number.NaN;
  if (!Number.isFinite(n)) return "";
  return n.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

/** The date `days` after `today` (both YYYY-MM-DD). */
export function daysAfter(today: string, days: number): string {
  const m = DAY.exec(today);
  if (!m) return "";
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
  return d.toISOString().slice(0, 10);
}

/** A room's reminder goes out on the day that is exactly three days before its valid-until date. */
export const EXPIRY_NOTICE_DAYS = 3;

const HUB = "https://estimating.exhibithappy.com";
/** Settings > Notifications, where a person with an account switches each email on or off. */
export const SETTINGS_LINK = `${HUB}/#settings-notifications`;

/** The line under every app email that says why it came. Opting out stays in the app. */
export function whyLine(kind: EmailKind, show: string | undefined): string {
  const name = show?.trim() || "this show";
  return kind === "approval"
    ? `You're getting this because you're an admin and ${name} needs an approval.`
    : `You're getting this because you're on the job team for ${name}.`;
}
export const showLink = (projectId: string): string => `${HUB}/#project-${projectId}`;
export const dealLink = (versionId: string): string => `${HUB}/#wb-${versionId}-deal`;
export const roomLink = (slug: string): string => `https://proposal.exhibithappy.com/${slug}`;

/**
 * Where an email about a room takes its reader: someone with an account goes to the show in
 * the app, anyone else to the room, which needs no sign-in.
 */
export function roomTarget(
  p: Person,
  projectId: string,
  slug: string,
): { link: string; linkLabel: string } {
  return p.account
    ? { link: showLink(projectId), linkLabel: "Open the show" }
    : { link: roomLink(slug), linkLabel: "Open the proposal room" };
}

/** A short, stable mark of a value, for telling one event from the next. Not a secret. */
export function mark(value: unknown): string {
  const s = JSON.stringify(value) ?? "";
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
