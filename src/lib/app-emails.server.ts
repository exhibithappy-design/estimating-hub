import {pagedQuery} from './past-summary';
// The app's five internal emails: who is told, with what, and that each event is told once.
// Everything an email says and everyone it goes to is read here from the database; the
// browser only names the show, version or room an event is about. Live data only: the sample
// set never sends an email. No client is ever emailed (see heldWhy in app-email-rules.ts).
import { dispatchPush } from "./push.server";

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendTemplateEmail } from "@/lib/email-templates/send-email";
import { isRoomSlug } from "@/legacy/storage-rules";
import { todayIn } from "@/legacy/today";

import {
  belowLowest,
  daysAfter,
  dayText,
  dealLink,
  EMAIL_ESSENTIAL,
  EMAIL_TEAM,
  EMAIL_TEMPLATE,
  EXPIRY_NOTICE_DAYS,
  jobTeam,
  mark,
  moneyText,
  monthText,
  recipients,
  roomLink,
  roomTarget,
  showLink,
  type EmailKind,
  type Person,
} from "./app-email-rules";

type Doc = Record<string, unknown>;
const asDoc = (v: unknown): Doc =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Doc) : {};
const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

export interface Caller {
  id: string;
  name: string;
  admin: boolean;
}

export type Outcome = { sent: number; why?: string };
const nothing = (why: string): Outcome => ({ sent: 0, why });

interface Directory {
  byName: (name: string) => Person | null;
  admins: Person[];
}

/** Everyone the app knows: accounts first, then the cross-department people (one live list). */
async function directory(): Promise<Directory> {
  const [profiles, roles, contacts] = await Promise.all([
    supabaseAdmin.from("profiles").select("user_id,name,email,notify"),
    supabaseAdmin.from("user_roles").select("user_id,role"),
    pagedQuery<any>(supabaseAdmin.from("contacts").select("id,name,doc").eq("dataset", "live").order("id")),
  ]);
  if (profiles.error) throw profiles.error;
  if (roles.error) throw roles.error;
  if (contacts.error) throw contacts.error;
  const adminIds = new Set(roles.data.filter((r) => r.role === "admin").map((r) => r.user_id));
  const staffIds = new Set(roles.data.map((r) => r.user_id));
  // An account without a role has no access, so it gets no email either.
  const accounts: Person[] = profiles.data
    .filter((p) => staffIds.has(p.user_id))
    .map((p) => ({
      ref: p.user_id,
      name: p.name,
      email: p.email,
      account: true,
      admin: adminIds.has(p.user_id),
      notify: asDoc(p.notify),
    }));
  const byEmail = new Map(accounts.map((a) => [a.email.trim().toLowerCase(), a]));
  const names = new Map<string, Person>();
  for (const c of contacts.data) {
    const doc = asDoc(c.doc);
    if (doc["active"] === false) continue;
    const email = text(doc["email"]);
    // The "Emails" switch on the person in Settings > Cross-department: off stops every email.
    const emailsOff = doc["emails"] === false;
    // A cross-department person who also has an account is that account, toggles included.
    const account = byEmail.get(email.toLowerCase());
    names.set(
      c.name,
      account
        ? { ...account, emailsOff }
        : {
            ref: `c-${c.id}`,
            name: c.name,
            email,
            account: false,
            admin: false,
            notify: {},
            emailsOff,
          },
    );
  }
  // An account goes by its own name; an Emails switch set on that name's row still holds.
  for (const a of accounts)
    names.set(a.name, { ...a, emailsOff: names.get(a.name)?.emailsOff === true });
  return {
    byName: (name) => (name ? (names.get(name) ?? null) : null),
    admins: accounts.filter((a) => a.admin),
  };
}

/**
 * Sends one event's email to the people it is for, once. The event's key is written to the
 * audit log with who was sent it and who was held back; an event already there is not sent
 * again, whoever asks and however often.
 */
async function deliver(
  kind: EmailKind,
  key: string,
  people: readonly (Person | null)[],
  data: (to: Person) => Record<string, unknown>,
  by: Caller | null,
): Promise<Outcome> {
  // Push has its own preferences and durable deduplication; email holds never suppress it.
  try { await dispatchPush(kind, key, people, data); }
  catch { console.error("A device alert could not be queued; the event can be retried."); }
  const before = await supabaseAdmin
    .from("audit_log")
    .select("id")
    .eq("table_name", "email")
    .eq("record_id", key)
    .limit(1);
  if (before.error) throw before.error;
  if (before.data.length) return nothing("already sent");

  const { send, held } = recipients(kind, people);
  const sent: string[] = [];
  const skipped: { name: string; why: string }[] = [...held];
  let failed = false;
  for (const to of send) {
    try {
      const result = await sendTemplateEmail(EMAIL_TEMPLATE[kind], to.email, {
        // Only someone with an account can open Settings > Notifications.
        templateData: { ...data(to), settings: to.account },
        idempotencyKey: `${key}:${to.ref}`,
        essential: EMAIL_ESSENTIAL[kind],
      });
      if (result.sent) sent.push(to.name);
      else skipped.push({ name: to.name, why: result.reason });
    } catch (error) {
      failed = true;
      console.error(`App email "${kind}" was not sent`, error);
    }
  }
  // A failed send is left unrecorded so the next call tries again; those already sent are
  // not sent twice, because each person's send carries the same key.
  if (failed) return { sent: sent.length, why: "some failed" };
  const logged = await supabaseAdmin.from("audit_log").insert({
    table_name: "email",
    record_id: key,
    action: "insert",
    tool: "email",
    dataset: "live",
    actor: by?.id ?? null,
    actor_name: by?.name ?? "Estimating Hub",
    after: { kind, sent, held: skipped },
  });
  if (logged.error) throw logged.error;
  return { sent: sent.length };
}

async function liveProject(id: string): Promise<{ doc: Doc; at: string } | null> {
  const found = await supabaseAdmin
    .from("projects")
    .select("doc,updated_at")
    .is("deleted_at",null)
    .eq("dataset", "live")
    .eq("id", id)
    .maybeSingle();
  if (found.error) throw found.error;
  return found.data ? { doc: asDoc(found.data.doc), at: found.data.updated_at } : null;
}

const team = (
  dir: Directory,
  project: Doc,
  kind: Exclude<EmailKind, "approval">,
): (Person | null)[] => {
  const names = jobTeam(project);
  return EMAIL_TEAM[kind].map((role) => dir.byName(names[role]));
};

/** 1. Show assigned to you: to the show's estimator, unless they took it themselves. */
export async function showAssigned(projectId: string, by: Caller): Promise<Outcome> {
  const project = await liveProject(projectId);
  if (!project) return nothing("no such show");
  const estimator = jobTeam(project.doc).estimator;
  if (!estimator || estimator === by.name) return nothing("nobody to tell");
  const dir = await directory();
  const p2e = asDoc(project.doc["p2e"]);
  return deliver(
    "assigned",
    `assigned:${projectId}:${mark([estimator, project.at])}`,
    [dir.byName(estimator)],
    () => ({
      show: text(project.doc["show"]),
      client: text(project.doc["client"]),
      due: dayText(project.doc["due"]),
      p2e: dayText(p2e["date"]),
      by: by.name,
      link: showLink(projectId),
    }),
    by,
  );
}

/**
 * 2. Needs your approval: to every admin but the one who set the price, once per version and
 * price. The two prices come from the pricing engine in the estimator's browser; the show,
 * the version and the reason are read here.
 */
export async function needsApproval(
  ask: { versionId: string; quoted: number; lowest: number },
  by: Caller,
): Promise<Outcome> {
  if (!belowLowest(ask.quoted, ask.lowest)) return nothing("not below the lowest");
  const found = await supabaseAdmin
    .from("workbooks")
    .select("doc,status,project_id")
    .is("deleted_at",null)
    .eq("dataset", "live")
    .eq("id", ask.versionId)
    .maybeSingle();
  if (found.error) throw found.error;
  if (!found.data || found.data.status !== "draft") return nothing("no such draft");
  const version = asDoc(found.data.doc);
  const reason = text(asDoc(version["deal"])["note"]);
  if (!reason) return nothing("no reason yet");
  const project = await liveProject(found.data.project_id);
  if (!project) return nothing("no such show");
  const estimator = jobTeam(project.doc).estimator;
  if (!by.admin && estimator !== by.name) return nothing("not their show");
  const dir = await directory();
  return deliver(
    "approval",
    `approval:${ask.versionId}:${Math.round(ask.quoted * 100)}`,
    dir.admins.filter((a) => a.ref !== by.id),
    () => ({
      show: text(project.doc["show"]),
      client: text(project.doc["client"]),
      version: `v${String(version["vno"] ?? "")}`,
      estimator: by.name,
      quoted: moneyText(ask.quoted),
      lowest: moneyText(ask.lowest),
      month: monthText(asDoc(version["job"])["showOpen"]),
      reason,
      link: dealLink(ask.versionId),
    }),
    by,
  );
}

interface Room {
  slug: string;
  concept: string;
  project_id: string;
  valid_until: string;
  head: Doc;
  body: Doc;
  confirmed: Doc | null;
}

async function rooms(filter: {
  projectId?: string;
  slug?: string;
  validUntil?: string;
}): Promise<Room[]> {
  let query = supabaseAdmin
    .from("rooms")
    .select("slug,concept,project_id,valid_until,head,body,confirmed")
    .eq("dataset", "live");
  if (filter.projectId) query = query.eq("project_id", filter.projectId);
  if (filter.slug) query = query.eq("slug", filter.slug);
  if (filter.validUntil) query = query.eq("valid_until", filter.validUntil);
  const found = await pagedQuery<any>(query.order("slug").order("concept"));
  if (found.error) throw found.error;
  return found.data.map((r) => ({
    slug: r.slug,
    concept: r.concept,
    project_id: r.project_id,
    valid_until: r.valid_until,
    head: asDoc(r.head),
    body: asDoc(r.body),
    confirmed: r.confirmed ? asDoc(r.confirmed) : null,
  }));
}

const roomShow = (r: Room, project: Doc): { show: string; client: string } => ({
  show: text(r.head["show"]) || text(project["show"]),
  client: text(r.head["client"]) || text(project["client"]),
});

/** 3. Proposal room published: to the job team, once per publish of each concept. */
export async function roomPublished(projectId: string, by: Caller): Promise<Outcome> {
  const project = await liveProject(projectId);
  if (!project) return nothing("no such show");
  const published = await rooms({ projectId });
  if (!published.length) return nothing("no room");
  const dir = await directory();
  let sent = 0;
  for (const r of published) {
    const pub = asDoc(r.body["pub"]);
    const at = text(pub["at"]);
    if (!at) continue;
    const out = await deliver(
      "room",
      `room:${r.slug}:${r.concept}:${mark(at)}`,
      team(dir, project.doc, "room"),
      () => ({
        ...roomShow(r, project.doc),
        concept: r.concept,
        validUntil: dayText(r.valid_until),
        by: text(pub["by"]) || by.name,
        update: Number(pub["n"]) > 1,
        link: roomLink(r.slug),
      }),
      by,
    );
    sent += out.sent;
  }
  return { sent };
}

/**
 * 4. Client confirmed options: to the estimator, brand rep and account manager. Called from
 * the room itself, which has no account: the address is checked, and everything told is what
 * the room now holds, so calling it again or with made-up values sends nothing new.
 */
export async function clientConfirmed(slug: string, concept: string): Promise<Outcome> {
  if (!isRoomSlug(slug)) return nothing("no such room");
  const room = (await rooms({ slug })).find((r) => r.concept === concept);
  const confirmed = room?.confirmed;
  if (!room || !confirmed || confirmed["carried"]) return nothing("nothing confirmed");
  if (room.valid_until < todayIn(new Date())) return nothing("expired");
  const project = await liveProject(room.project_id);
  if (!project) return nothing("no such show");
  const dir = await directory();
  const picks = Array.isArray(confirmed["names"])
    ? confirmed["names"].filter((n): n is string => typeof n === "string")
    : [];
  return deliver(
    "confirmed",
    `confirmed:${slug}:${concept}:${mark([confirmed["sel"], confirmed["at"]])}`,
    team(dir, project.doc, "confirmed"),
    (to) => ({
      ...roomShow(room, project.doc),
      picks,
      total: moneyText(confirmed["total"]),
      ...roomTarget(to, room.project_id, slug),
    }),
    null,
  );
}

/**
 * 5. Room expires in 3 days: to the estimator and the brand rep, one email per room, on the
 * day that is three days before its valid-until date (Los Angeles). Run once a day.
 */
export async function roomsExpiring(now: Date = new Date()): Promise<Outcome> {
  const validUntil = daysAfter(todayIn(now), EXPIRY_NOTICE_DAYS);
  const due = await rooms({ validUntil });
  if (!due.length) return nothing("none due");
  const dir = await directory();
  let sent = 0;
  const done = new Set<string>();
  for (const r of due) {
    if (done.has(r.slug)) continue;
    done.add(r.slug);
    // A signed proposal needs no reminder.
    if (text(asDoc(r.body["wb"])["signedAt"])) continue;
    const project = await liveProject(r.project_id);
    if (!project) continue;
    const out = await deliver(
      "expiring",
      `expiring:${r.slug}:${validUntil}`,
      team(dir, project.doc, "expiring"),
      (to) => ({
        ...roomShow(r, project.doc),
        validUntil: dayText(validUntil),
        ...roomTarget(to, r.project_id, r.slug),
      }),
      null,
    );
    sent += out.sent;
  }
  return { sent };
}

/** The signed-in person behind a request, or null when they are not company staff. */
export async function callerOf(userId: string): Promise<Caller | null> {
  const [profile, roles] = await Promise.all([
    supabaseAdmin.from("profiles").select("name").eq("user_id", userId).maybeSingle(),
    supabaseAdmin.from("user_roles").select("role").eq("user_id", userId),
  ]);
  if (profile.error) throw profile.error;
  if (roles.error) throw roles.error;
  if (!profile.data || roles.data.length === 0) return null;
  return {
    id: userId,
    name: profile.data.name,
    admin: roles.data.some((r) => r.role === "admin"),
  };
}
