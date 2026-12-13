// BambooHR time-off sync: what is taken from BambooHR and what the Hub does with it.
// Pure decisions, tested in src/test/bamboo-rules.test.ts. Only approved requests of people on
// the Hub team are read, and of those only the request id, the dates and the amount: never the
// time-off type or a note (sick leave is health information).

export const BAMBOO_TOOL = "BambooHR sync";
export const BAMBOO_STATE_KEY = "bamboohr";
export const BAMBOO_FAILED = "BambooHR sync failed. Time off may be out of date.";
export const DAYS_BACK = 7;
export const DAYS_AHEAD = 120;

type Doc = Record<string, unknown>;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isDoc = (v: unknown): v is Doc => typeof v === "object" && v !== null && !Array.isArray(v);

/** A calendar day moved by whole days. */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** From 7 days ago to 120 days ahead. */
export function syncWindow(today: string): { start: string; end: string } {
  return { start: addDays(today, -DAYS_BACK), end: addDays(today, DAYS_AHEAD) };
}

export interface HubPerson {
  name: string;
  email: string;
}
export interface Matched {
  name: string;
  employeeId: string;
}

/** Hub people matched to BambooHR employees by work email; nothing else of an employee is kept. */
export function matchPeople(
  people: readonly HubPerson[],
  employees: readonly unknown[],
): { matched: Matched[]; unmatched: string[] } {
  const byEmail = new Map<string, string>();
  for (const e of employees) {
    if (!isDoc(e)) continue;
    const email = typeof e["workEmail"] === "string" ? e["workEmail"].trim().toLowerCase() : "";
    const id = e["id"] == null ? "" : String(e["id"]);
    if (email && id && !byEmail.has(email)) byEmail.set(email, id);
  }
  const matched: Matched[] = [];
  const unmatched: string[] = [];
  const seen = new Set<string>();
  for (const p of people) {
    const email = p.email.trim().toLowerCase();
    if (!p.name || !email || seen.has(email)) continue;
    seen.add(email);
    const employeeId = byEmail.get(email);
    if (employeeId) matched.push({ name: p.name, employeeId });
    else unmatched.push(p.name);
  }
  return { matched, unmatched };
}

export interface BambooEntry {
  requestId: string;
  person: string;
  from: string;
  to: string;
  half: boolean;
}

/** A single day recorded as less than a full day (8 hours, or 1 day) is a half day. */
function isHalf(request: Doc, from: string, to: string): boolean {
  if (from !== to) return false;
  const amount = isDoc(request["amount"]) ? request["amount"] : {};
  const dates = isDoc(request["dates"]) ? request["dates"] : {};
  const value = Number(dates[from] ?? amount["amount"]);
  const full = amount["unit"] === "days" ? 1 : 8;
  return Number.isFinite(value) && value > 0 && value < full;
}

/**
 * Approved requests of matched people that touch the window, one entry per request with its
 * first and last day. Anything else in the answer is ignored. Throws when the answer is not a
 * list, so a broken answer never reads as "everything was cancelled".
 */
export function entriesFrom(
  requests: unknown,
  matched: readonly Matched[],
  window: { start: string; end: string },
): BambooEntry[] {
  if (!Array.isArray(requests)) throw new Error("BambooHR did not return a list of requests");
  const nameOf = new Map(matched.map((m) => [m.employeeId, m.name]));
  const out = new Map<string, BambooEntry>();
  for (const r of requests) {
    if (!isDoc(r)) continue;
    const status = isDoc(r["status"]) ? r["status"]["status"] : r["status"];
    if (status !== "approved") continue;
    const person = nameOf.get(String(r["employeeId"] ?? ""));
    const requestId = r["id"] == null ? "" : String(r["id"]);
    const from = String(r["start"] ?? "");
    const to = String(r["end"] ?? "");
    if (!person || !requestId || !DAY.test(from) || !DAY.test(to) || to < from) continue;
    if (to < window.start || from > window.end) continue;
    out.set(requestId, { requestId, person, from, to, half: isHalf(r, from, to) });
  }
  return [...out.values()].sort(
    (a, b) => a.from.localeCompare(b.from) || a.requestId.localeCompare(b.requestId),
  );
}

export interface TimeOffStored {
  id: string;
  person: string;
  date_from: string;
  date_to: string;
  half_day: boolean;
  source: string;
  bamboohr_request_id: string | null;
  created_at?: string | null;
}

export const bambooId = (requestId: string): string => `bh-${requestId}`;

/** The row and the prototype's own entry for a synced request: "Out", source BambooHR, no reason. */
export function bambooRow(e: BambooEntry, at: string) {
  const id = bambooId(e.requestId);
  return {
    id,
    person: e.person,
    date_from: e.from,
    date_to: e.to,
    half_day: e.half,
    source: "bamboohr",
    bamboohr_request_id: e.requestId,
    created_by_name: "BambooHR",
    created_at: at,
    doc: {
      id,
      name: e.person,
      from: e.from,
      to: e.to,
      half: e.half,
      reason: "",
      src: "bamboo",
      by: "BambooHR",
      at,
    },
  };
}

export interface Plan {
  add: BambooEntry[];
  change: { entry: BambooEntry; before: TimeOffStored }[];
  remove: TimeOffStored[];
}

/**
 * What a sync does. Manual entries are never part of it. A synced entry whose request is no
 * longer approved in BambooHR is removed only when it touches the window that was asked for:
 * one that ended before it is history BambooHR was not asked about.
 */
export function planSync(
  entries: readonly BambooEntry[],
  stored: readonly TimeOffStored[],
  window: { start: string; end: string },
): Plan {
  const synced = stored.filter((r) => r.source === "bamboohr" && r.bamboohr_request_id);
  const byRequest = new Map(synced.map((r) => [String(r.bamboohr_request_id), r]));
  const wanted = new Set(entries.map((e) => e.requestId));
  const plan: Plan = { add: [], change: [], remove: [] };
  for (const entry of entries) {
    const before = byRequest.get(entry.requestId);
    if (!before) plan.add.push(entry);
    else if (
      before.person !== entry.person ||
      before.date_from !== entry.from ||
      before.date_to !== entry.to ||
      before.half_day !== entry.half
    )
      plan.change.push({ entry, before });
  }
  for (const r of synced) {
    if (wanted.has(String(r.bamboohr_request_id))) continue;
    if (r.date_to < window.start || r.date_from > window.end) continue;
    plan.remove.push(r);
  }
  return plan;
}

/** One notice per run of failures, not one an hour. */
export function shouldNotifyFailure(previous: unknown): boolean {
  return !(isDoc(previous) && previous["ok"] === false);
}
