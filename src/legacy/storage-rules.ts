// Pure rules for moving the prototype's saved state to and from Lovable Cloud.
// No browser or network access here, so they are tested (src/test/storage-rules.test.ts).

export type Dataset = "sample" | "live";
export type Mode = "sample" | "clean"; // the prototype's DMODE

type Doc = Record<string, unknown>;

export const datasetOf = (mode: Mode): Dataset => (mode === "sample" ? "sample" : "live");
export const modeOf = (dataset: Dataset): Mode => (dataset === "sample" ? "sample" : "clean");
export const otherDataset = (dataset: Dataset): Dataset =>
  dataset === "sample" ? "live" : "sample";

/** Everyone opens on live data; the sample set shows only when this browser was left on it. */
/** The set a browser opens on: live unless it was left on sample, and always live while sample data is hidden. */
export const startMode = (saved: string | null, hideSample = false): Mode =>
  saved === "sample" && !hideSample ? "sample" : "clean";

/** The shared Hub settings row as a plain record; anything else reads as no settings. */
export function hubDoc(doc: unknown): Record<string, unknown> {
  return doc && typeof doc === "object" && !Array.isArray(doc)
    ? { ...(doc as Record<string, unknown>) }
    : {};
}

/** True when an open browser must leave the sample set: hidden for everyone, showing it, and not in a tour. */
export const hideSampleNow = (
  hub: Record<string, unknown>,
  mode: Mode,
  tourBack: string | undefined,
): boolean => hub["hideSample"] === true && mode === "sample" && !tourBack;

/**
 * Only admins save the sample set. For everyone else it is there to look at and practise on:
 * nothing done in it is sent, and nothing from it reaches the live set.
 */
export const maySave = (dataset: Dataset, admin: boolean): boolean => admin || dataset === "live";

const text = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const int = (v: unknown): number | null =>
  typeof v === "number" && Number.isInteger(v) ? v : null;
const isoDate = (v: unknown): string | null =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
const obj = (v: unknown): Doc => (v && typeof v === "object" ? (v as Doc) : {});

/** A project as the prototype keeps it (PROJ), with the columns the database filters on. */
export function projectRow(dataset: Dataset, p: Doc) {
  return {
    dataset,
    id: String(p["id"]),
    job_no: text(p["jobno"]),
    client: text(p["client"]),
    show: text(p["show"]),
    estimator: text(p["est"]),
    status: text(p["status"]),
    show_open: isoDate(p["showOpen"]),
    due: isoDate(p["due"]),
    doc: p,
  };
}

/** Signed wins over issued; anything else is a draft. Issued and signed rows are read only. */
export function workbookStatus(w: Doc): "draft" | "issued" | "signed" {
  if (w["signedAt"]) return "signed";
  return obj(w["version"])["status"] === "Issued" ? "issued" : "draft";
}

/** A version as the prototype keeps it (WBK), with the columns the database filters on. */
export function workbookRow(dataset: Dataset, w: Doc) {
  const version = obj(w["version"]);
  return {
    dataset,
    id: String(w["id"]),
    project_id: String(w["pid"]),
    vno: int(w["vno"]),
    phase: text(version["phase"]),
    round: int(version["round"]),
    status: workbookStatus(w),
    rate_card_version: text(w["rcv"]),
    concept: text(w["concept"]),
    doc: w,
  };
}

export interface Changes {
  /** Not on the server yet. */
  added: string[];
  /** On the server, different here. */
  changed: string[];
  /** On the server, gone here. */
  removed: string[];
}

/** What a save has to send: only records that differ from what the server last had. */
export function diff(
  baseline: ReadonlyMap<string, string>,
  current: ReadonlyMap<string, string>,
): Changes {
  const added: string[] = [];
  const changed: string[] = [];
  for (const [key, json] of current) {
    const before = baseline.get(key);
    if (before === undefined) added.push(key);
    else if (before !== json) changed.push(key);
  }
  const removed = [...baseline.keys()].filter((key) => !current.has(key));
  return { added, changed, removed };
}

export type RemoteAction = "ignore" | "take" | "keep-mine";

/**
 * Someone else's save arrived for a record. An echo of our own save is ignored; otherwise their
 * copy is taken, unless this person has unsaved edits on it, in which case theirs stays on the
 * server, this screen is left alone and a notice is shown.
 */
export function onRemoteSave(
  known: string | undefined,
  remoteAt: string,
  dirty: boolean,
): RemoteAction {
  if (known !== undefined && known === remoteAt) return "ignore";
  return dirty ? "keep-mine" : "take";
}

export type SaveOutcome = "saved" | "newer-on-server" | "not-allowed" | "gone";

/**
 * A save only goes through when the server still holds the copy this person started from
 * (the update is filtered on that updated_at). When no row was written, the server's current
 * updated_at says why: older never overwrites newer.
 */
export function saveOutcome(
  rowsWritten: number,
  startedFrom: string,
  serverNow: string | null,
): SaveOutcome {
  if (rowsWritten > 0) return "saved";
  if (serverNow === null) return "gone";
  return serverNow === startedFrom ? "not-allowed" : "newer-on-server";
}

export interface RateCardRow {
  version: string;
  status: string;
  published_at: string | null;
  published_by: string | null;
  note: string | null;
  doc: unknown;
  meta: unknown;
}

/** RCS as the prototype keeps it, from the rate card rows (published ones oldest first). */
export function buildRCS(rows: RateCardRow[]): Doc | null {
  const versions = rows
    .filter((r) => r.status === "published")
    .map((r) => ({
      v: r.version,
      date: r.published_at,
      by: r.published_by,
      note: r.note,
      ...obj(r.meta),
      data: r.doc,
    }));
  const latest = versions.at(-1);
  if (!latest) return null;
  const draft = rows.find((r) => r.status === "draft");
  const log = draft ? obj(draft.meta)["log"] : undefined;
  return {
    versions,
    // With no saved draft, the draft is the latest version, as after "Discard draft".
    draft: draft ? draft.doc : structuredClone(latest.data),
    log: Array.isArray(log) ? log : [],
  };
}

export interface NoteRow {
  id: string;
  doc: unknown;
}

/**
 * NOTES for one data set: newest first, at most 80, with this person's own read state. Someone
 * who has no read list yet starts from the note's own value, which for the sample set is the
 * prototype's seeded one.
 */
export function buildNotes(rows: NoteRow[], read: ReadonlySet<string> | null): Doc[] {
  const cleared = clearedAt(read ? [...read] : []);
  return rows
    .map((r) => ({ id: r.id, note: obj(r.doc) }))
    .filter(({ note }) => !clearedNote(note, cleared))
    .slice(0, 80)
    .map(({ id, note }) => ({ ...note, read: read ? read.has(id) : note["read"] === true }));
}

const CLEARED = "cleared:";

/** When this person last pressed Clear all, kept as one entry in their read list. */
export function clearedAt(readList: readonly unknown[]): string | null {
  const entry = readList.find((x): x is string => typeof x === "string" && x.startsWith(CLEARED));
  return entry ? entry.slice(CLEARED.length) : null;
}

/** Was this note already there when the person cleared their notifications? */
export function clearedNote(note: Doc, cleared: string | null): boolean {
  if (!cleared) return false;
  const at = Date.parse(String(note["at"] ?? ""));
  return Number.isFinite(at) && at <= Date.parse(cleared);
}

/** A person's read list as it is saved: the ids they have read, and when they last cleared. */
export function readList(notes: readonly Doc[], cleared: string | null): string[] {
  const ids = notes.filter((n) => n["read"] === true).map((n) => String(n["id"]));
  return cleared ? [...ids, CLEARED + cleared] : ids;
}

/**
 * Feedback, Chip and rate card notifications are for admins only. (The prototype files
 * feedback and Chip's rate changes under "assistant", rate card publishing under "rates".)
 */
export function adminOnlyNote(kind: unknown): boolean {
  return kind === "assistant" || kind === "rates";
}

export interface TimeOffRow {
  id: string;
  doc: unknown;
}

/** TCFG.ooo entries; a reason this person may not read comes back blank, in its place. */
export function buildTimeOff(rows: TimeOffRow[], reasons: ReadonlyMap<string, string>): Doc[] {
  return rows.map((r) => ({ ...obj(r.doc), reason: reasons.get(r.id) ?? "" }));
}

export function timeOffRow(entry: Doc) {
  const from = isoDate(entry["from"]);
  if (!from) return null;
  return {
    id: String(entry["id"]),
    person: String(entry["name"] ?? ""),
    date_from: from,
    date_to: isoDate(entry["to"]) ?? from,
    half_day: entry["half"] === true,
    source: entry["src"] === "bamboo" ? "bamboohr" : "manual",
    created_by_name: text(entry["by"]),
    // The reason lives in its own, more restricted table; its place in the entry is kept.
    doc: { ...entry, reason: "" },
  };
}

export interface SetData {
  PROJ: unknown[];
  WBK: Record<string, unknown>;
  NOTES: unknown[] | null;
  MARKS: unknown;
}

export interface BlobParts {
  RCS: unknown;
  mode: Mode;
  current: SetData;
  /** The other data set, or null when there is nothing in it. */
  alt: SetData | null;
  /** When this data set was last saved, by anyone; the prototype shows it as "Saved 3:04 PM". */
  at?: string | null;
  TEAM: unknown[] | null;
  DIR: unknown;
  TCFG: unknown;
}

/** The exact shape the prototype's saveNow() writes and load() reads. */
export function buildBlob(parts: BlobParts): Doc {
  return {
    RCS: parts.RCS,
    PROJ: parts.current.PROJ,
    WBK: parts.current.WBK,
    ...(parts.TEAM ? { TEAM: parts.TEAM } : {}),
    NOTES: parts.current.NOTES,
    DIR: parts.DIR ?? null,
    MARKS: parts.current.MARKS ?? null,
    mode: parts.mode,
    alt: parts.alt,
    ...(parts.TCFG ? { TCFG: parts.TCFG } : {}),
    ...(parts.at ? { at: parts.at } : {}),
  };
}

/** A time entry is one sitting by one person: who, and when it started. */
const timeKey = (t: Doc): string => `${String(t["u"])}|${String(t["s"])}`;
const timeList = (doc: Doc): Doc[] => (Array.isArray(doc["time"]) ? (doc["time"] as Doc[]) : []);

/** The sittings the server's copy of a version already holds. */
export function timeKeys(doc: Doc): Set<string> {
  return new Set(timeList(doc).map(timeKey));
}

/**
 * Time someone spent in a version that is not theirs to change is kept beside the version, not
 * in it. Shown to everyone, it is added to the version's own list, each sitting once.
 */
export function withViewTime(doc: Doc, extras: readonly Doc[]): Doc {
  const have = timeKeys(doc);
  const missing = extras.filter((t) => {
    const key = timeKey(t);
    if (have.has(key)) return false;
    have.add(key);
    return true;
  });
  return missing.length ? { ...doc, time: [...timeList(doc), ...missing] } : doc;
}

/** This person's sittings on a version that the server's copy of it does not hold. */
export function ownViewTime(local: Doc, server: ReadonlySet<string>, name: string): Doc[] {
  return timeList(local).filter((t) => t["u"] === name && !server.has(timeKey(t)));
}

// ---------- keeping the sample set current ----------

/** The day the sample set was built around: every date in it is stored as of this day. */
export const SAMPLE_DAY = "2026-11-06";

const DAY_MS = 86_400_000;
const DATED = /^(\d{4})-(\d{2})-(\d{2})(T\d{2}:\d{2}.*)?$/;

function dayNumber(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const at = new Date(Date.UTC(y, mo - 1, d));
  // 2026-02-30 is not a date; it must not come back as March 2.
  if (at.getUTCFullYear() !== y || at.getUTCMonth() !== mo - 1 || at.getUTCDate() !== d)
    return null;
  return at.getTime() / DAY_MS;
}

/** Whole days from one calendar day to another; 0 when either is not a date. */
export function daysBetween(from: string, to: string): number {
  const a = dayNumber(from);
  const b = dayNumber(to);
  return a === null || b === null ? 0 : b - a;
}

/**
 * A date (2026-11-06) or a date with a time (2026-11-06T09:00…) moved by whole days; the time
 * of day stays. Anything else comes back untouched. Moving back by the same days undoes it.
 */
export function shiftDate(value: string, days: number): string {
  if (days === 0 || value.length > 40) return value;
  const m = DATED.exec(value);
  if (!m) return value;
  const day = dayNumber(value.slice(0, 10));
  if (day === null) return value;
  const moved = new Date((day + days) * DAY_MS);
  const year = moved.getUTCFullYear();
  if (year < 1000 || year > 9999) return value;
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${year}-${pad(moved.getUTCMonth() + 1)}-${pad(moved.getUTCDate())}${m[4] ?? ""}`;
}

/**
 * A copy of a record with every date in it moved by whole days: keys, their order and every
 * other value stay exactly as they were. The sample set is stored as of SAMPLE_DAY and shown
 * as of today, so it is moved forward when read and back by the same days when an admin saves.
 */
export function shiftDates<T>(value: T, days: number): T {
  if (days === 0) return value;
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") return shiftDate(v, days);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") {
      const out: Doc = {};
      for (const [key, inner] of Object.entries(v)) out[key] = walk(inner);
      return out;
    }
    return v;
  };
  return walk(value) as T;
}

/** How far the stored sample set is moved for a person whose today is `today`. */
export const sampleShift = (dataset: Dataset, today: string): number =>
  dataset === "sample" ? daysBetween(SAMPLE_DAY, today) : 0;

// ---------- what an admin's own edit is ----------

export type DrawnChange = "none" | "drawn" | "edit";

/**
 * The prototype fills in fields and logs viewing time on whatever it shows. In the sample set
 * that must never be saved on its own: only a change a person made is. A version can only have
 * been edited by a person once it has been drawn on screen.
 */
export function drawnOrEdit(
  before: string,
  now: string,
  sameButTime: boolean,
  couldBeEdited: boolean,
): DrawnChange {
  if (before === now) return "none";
  return sameButTime || !couldBeEdited ? "drawn" : "edit";
}

// ---------- public pages ----------

/** The address a proposal room is published at, as the prototype's cpLink() builds it. */
export function roomSlug(client: string, jobNo: string, key = ""): string {
  const name = client
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${name}-${jobNo.replace(/\D/g, "")}${key ? `-${key}` : ""}`;
}

/** Only letters, digits and dashes reach the database as a room address. */
export const isRoomSlug = (value: string): boolean =>
  /^[a-z0-9][a-z0-9-]{0,120}-[0-9]+-[abcdefghjkmnpqrstuvwxyz23456789]{10}$/.test(value);

/** Only a complete calendar date can become the shared inventory refresh date. */
export const inventoryDate = (value: unknown): string | null =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && dayNumber(value) !== null
    ? value
    : null;

/** A room is open through its valid-until day, and closed from the day after. */
export const roomOpen = (validUntil: string, today: string): boolean =>
  daysBetween(today, validUntil) >= 0 &&
  dayNumber(validUntil) !== null &&
  dayNumber(today) !== null;

export const ESTIMATING_HOST = "estimating.exhibithappy.com";
export const PROPOSAL_HOST = "proposal.exhibithappy.com";

// The app's own one-segment pages; never a room address.
const APP_PAGES = ["reset-password", "capacity", "room", "login", "mcp"];
const SERVED_ON_PROPOSAL =
  /^\/(legacy|assets|_serverFn|_build|api|@|src|node_modules)(\/|$)|^\/[^/]+\.[a-z0-9]+$/i;

/**
 * The proposal domain serves proposal rooms only: one path segment is a room, the files a page
 * needs are served, and everything else goes to the same path on the estimating domain.
 * Returns the address to send the visitor to, or null to serve the request.
 */
export function proposalHostRedirect(host: string, path: string, search = ""): string | null {
  if (host.toLowerCase().split(":")[0] !== PROPOSAL_HOST) return null;
  if (SERVED_ON_PROPOSAL.test(path)) return null;
  const segment = path.replace(/\//g, "");
  // Old and mistyped room addresses still show the unavailable page, never the staff app.
  if (
    /^\/[^/]+\/?$/.test(path) &&
    /^[a-z0-9][a-z0-9-]*-\d+(?:-[a-z0-9]+)?$/.test(segment) &&
    !APP_PAGES.includes(segment)
  )
    return null;
  if (/^\/room\/[^/]+\/?$/.test(path)) return null;
  return `https://${ESTIMATING_HOST}${path}${search}`;
}

/**
 * What a project has published, as one comparable value: its room address and when each
 * concept was last published. Null when nothing is published.
 */
export function roomStamp(project: Doc): string | null {
  const concepts =
    Array.isArray(project["concepts"]) && project["concepts"].length > 1
      ? (project["concepts"] as string[])
      : null;
  const single = obj(project["pub"]);
  const perConcept = project["pubc"] ? obj(project["pubc"]) : null;
  const at = (v: unknown): string => String(obj(v)["at"] ?? "");
  const pubs: [string, string][] = [];
  if (!concepts) {
    if (project["pub"]) pubs.push(["", at(single)]);
  } else {
    for (const c of concepts) {
      const pub = perConcept?.[c] ?? (c === "A" && project["pub"] && !perConcept ? single : null);
      if (pub) pubs.push([c, at(pub)]);
    }
  }
  if (pubs.length === 0) return null;
  const slug = roomSlug(
    String(project["client"] ?? ""),
    String(project["jobno"] ?? ""),
    String(project["roomKey"] ?? ""),
  );
  return JSON.stringify([slug, pubs.sort((a, b) => a[0].localeCompare(b[0]))]);
}

// ---------- lists a person edits in place: team, contacts, settings, feedback, time off ----------

export interface Tracked<T> {
  json: string;
  row: T;
}

/**
 * What a person changed in a list since it was last looked at: rows that are new or differ
 * are queued to be saved, and a row that was there and is now gone is queued to be removed
 * (null). Rows this browser never held are not in `seen`, so they can never be queued for
 * removal. Returns the keys that changed.
 */
export function notePersonEdits<T>(
  seen: ReadonlyMap<string, string>,
  now: ReadonlyMap<string, Tracked<T>>,
  outbox: Map<string, T | null>,
  inCloud: (key: string) => boolean,
): string[] {
  const changed: string[] = [];
  for (const [key, x] of now) {
    if (seen.get(key) === x.json) continue;
    outbox.set(key, x.row);
    changed.push(key);
  }
  for (const key of seen.keys()) {
    if (now.has(key)) continue;
    changed.push(key);
    // Something added and removed again before it was ever saved needs no delete.
    if (inCloud(key)) outbox.set(key, null);
    else outbox.delete(key);
  }
  return changed;
}

/**
 * The first time a person changes a list that has nothing saved yet, the rows the app built
 * at start-up go with the change (the prototype keeps them from then on). Once anything of
 * the list is saved, only the rows the person changed are sent.
 */
export function withUnsaved<T>(
  now: ReadonlyMap<string, Tracked<T>>,
  outbox: Map<string, T | null>,
  inCloud: (key: string) => boolean,
): string[] {
  if ([...now.keys()].some(inCloud)) return [];
  const along: string[] = [];
  for (const [key, x] of now) {
    if (outbox.has(key)) continue;
    outbox.set(key, x.row);
    along.push(key);
  }
  return along;
}

/**
 * The id of a contact the app built from the shows at start-up. The prototype gives those a
 * random id in each browser; the same person must be the same row from every browser, or two
 * people opening the app would each save their own copy.
 */
export function seedId(name: string, role: string): string {
  let h = 2166136261;
  for (const ch of `${role}|${name}`) {
    h ^= ch.codePointAt(0) ?? 0;
    h = Math.imul(h, 16777619) >>> 0;
  }
  return `cs${h.toString(36)}`;
}

/**
 * Rows that were in memory at the last look and are gone now. A person removes one thing at
 * a time; several vanishing at once (more than `most` groups) is not taken as a person's doing.
 */
export function removedByPerson(
  seen: ReadonlyMap<string, string>,
  now: ReadonlyMap<string, string>,
  most = 1,
): { removed: string[]; refused: boolean } {
  const gone = [...seen.keys()].filter((key) => !now.has(key));
  const groups = new Set(gone.map((key) => seen.get(key)));
  if (groups.size > most) return { removed: [], refused: true };
  return { removed: gone, refused: false };
}

const TC_MAIN = "tc";
const TC_VERSION = "tc:version:";
const TC_VAR = "tc:var:";
export const isTcKey = (key: string): boolean => key === TC_MAIN || key.startsWith(TC_MAIN + ":");

/** The T&C setup as settings rows: one for the template itself, one per company version, one per saved template. */
export function tcRows(tc: unknown): Map<string, Doc> {
  const out = new Map<string, Doc>();
  if (!tc || typeof tc !== "object") return out;
  const { versions, vars, ...main } = tc as Doc;
  out.set(TC_MAIN, main);
  for (const v of Array.isArray(versions) ? (versions as Doc[]) : [])
    out.set(TC_VERSION + String(v["n"]), v);
  for (const v of Array.isArray(vars) ? (vars as Doc[]) : [])
    out.set(TC_VAR + String(v["id"] ?? v["name"]), v);
  return out;
}

/** The T&C setup from its settings rows (in the order they were added), or undefined when none is saved. */
export function buildTc(rows: readonly { key: string; doc: Doc }[]): Doc | undefined {
  const versions = rows
    .filter((r) => r.key.startsWith(TC_VERSION))
    .map((r) => r.doc)
    .sort((a, b) => Number(a["n"]) - Number(b["n"]));
  if (versions.length === 0) return undefined;
  const vars = rows.filter((r) => r.key.startsWith(TC_VAR)).map((r) => r.doc);
  const main = rows.find((r) => r.key === TC_MAIN)?.doc ?? {};
  return { versions, ...main, ...(vars.length ? { vars } : {}) };
}

/**
 * Team rows keep their saved order numbers; removing someone changes nobody else's row. Only
 * when the saved numbers no longer run in the order shown (someone was moved or put in the
 * middle) are the rows that are out of place renumbered.
 */
export function sortOrderFix(
  order: readonly string[],
  saved: ReadonlyMap<string, number>,
): Map<string, number> {
  const known = order.filter((id) => saved.has(id));
  const rising = known.every((id, i) => i === 0 || saved.get(known[i - 1] ?? "")! < saved.get(id)!);
  const out = new Map<string, number>();
  if (rising) return out;
  order.forEach((id, i) => {
    if (saved.has(id) && saved.get(id) !== i) out.set(id, i);
  });
  return out;
}

// ---------- which lists belong to a data set ----------
export type SharedList = "team" | "contacts" | "settings" | "feedback" | "timeOff";

/**
 * Feedback, time off and the cross-department people (designers, account managers, brand
 * reps) are real, whichever data set is on screen: one live list each, never a sample copy.
 */
export function oneList(list: SharedList): boolean {
  return list === "feedback" || list === "timeOff" || list === "contacts";
}

/**
 * Is a person's edit to this list sent to Cloud from the set on screen? Feedback and time off
 * always are. The people list is the live one in both sets, but with Sample data on only an
 * admin's edit is sent; team and settings follow the set's own rule (admins only in sample).
 */
export function listSaves(list: SharedList, onScreen: "sample" | "live", admin: boolean): boolean {
  if (list === "feedback" || list === "timeOff") return true;
  return onScreen === "live" || admin;
}

/**
 * Team photos are one live set: with Sample data on, each team record shows the photo of the
 * live team record with the same name. Someone who is not on the live team keeps their own.
 * Returns the photo to show for each name that has a live record ("" when it has none).
 */
export function liveTeamPhotos(liveTeam: readonly Record<string, unknown>[]): Map<string, string> {
  const photos = new Map<string, string>();
  for (const t of liveTeam) {
    const name = String(t["name"] ?? "");
    if (name) photos.set(name, typeof t["avatar"] === "string" ? t["avatar"] : "");
  }
  return photos;
}

// ---------- ExhibitForce inventory (Dec 22 2026) ----------
// The live rental inventory comes from ExhibitForce and sits in the rate cards the sync wrote
// into. The sample set keeps its own inventory: the one the last card before the first sync
// holds (`sampleVersion`, recorded by the sync).

type Card = Record<string, unknown>;
const LIVE = "__live";
const own = (d: Card, k: string): boolean => Object.prototype.hasOwnProperty.call(d, k);
const cardsAfter = (RCS: Doc, sampleVersion: string | null): { stock: unknown; cards: Card[] } | null => {
  const versions = Array.isArray(RCS["versions"]) ? (RCS["versions"] as Doc[]) : [];
  const at = versions.findIndex((v) => v["v"] === sampleVersion);
  const base = at < 0 ? null : (versions[at]?.["data"] as Card | undefined);
  if (!base || !Array.isArray(base["inventory"])) return null;
  const cards = versions.slice(at + 1).map((v) => v["data"] as Card);
  if (RCS["draft"]) cards.push(RCS["draft"] as Card);
  return { stock: base["inventory"], cards: cards.filter(Boolean) };
};

/** For the server: the rate cards as the sample set sees them. Nothing here is ever saved. */
export function sampleRCS(RCS: Doc, sampleVersion: string | null): Doc {
  const found = cardsAfter(RCS, sampleVersion);
  if (!found) return RCS;
  for (const d of found.cards) d["inventory"] = found.stock;
  return RCS;
}

/**
 * In the browser, where sets are switched in place: on the sample set every card the sync wrote
 * into shows the sample inventory, and keeps the live one aside (not enumerable, so it is never
 * copied into the browser's own storage); back on live it is put back.
 */
export function stockRCS(RCS: Doc, dataset: Dataset, sampleVersion: string | null): void {
  const found = cardsAfter(RCS, sampleVersion);
  if (!found) return;
  for (const d of found.cards) {
    if (dataset === "sample") {
      if (own(d, LIVE)) continue;
      Object.defineProperty(d, LIVE, {
        value: d["inventory"],
        enumerable: false,
        configurable: true,
        writable: true,
      });
      // The draft can be edited: it gets a copy of its own.
      d["inventory"] = d === RCS["draft"] ? structuredClone(found.stock) : found.stock;
    } else if (own(d, LIVE)) {
      d["inventory"] = (d as Record<string, unknown>)[LIVE];
      delete (d as Record<string, unknown>)[LIVE];
    }
  }
}

/**
 * A rate card as it is saved: always with the live inventory. A card made while the sample set
 * was showing (a publish, or a discarded draft) takes the live inventory of the newest card.
 */
export function savedCard(RCS: Doc, d: Card, dataset: Dataset, sampleVersion: string | null): Card {
  if (own(d, LIVE)) return { ...d, inventory: (d as Record<string, unknown>)[LIVE] };
  if (dataset !== "sample") return d;
  const found = cardsAfter(RCS, sampleVersion);
  if (!found || !found.cards.includes(d)) return d;
  const live = found.cards.map((c) => (c as Record<string, unknown>)[LIVE]).filter(Array.isArray).at(-1);
  return live ? { ...d, inventory: live } : d;
}

/**
 * The same space saving the prototype's own packRCS does (invDelta in hub-app.js): a card whose
 * inventory is the card before it with a few rows changed stores only those rows. The browser's
 * storage would not hold several full copies of the ExhibitForce inventory.
 */
export function packInventories(RCS: Doc): Doc {
  const versions = Array.isArray(RCS["versions"]) ? (RCS["versions"] as Doc[]) : [];
  const delta = (a: unknown, b: unknown): unknown => {
    if (!Array.isArray(a) || !Array.isArray(b) || !b.length || a.length < b.length) return null;
    const ch: [number, unknown][] = [];
    for (let i = 0; i < b.length; i++)
      if (a[i] !== b[i] && JSON.stringify(a[i]) !== JSON.stringify(b[i])) {
        ch.push([i, a[i]]);
        if (ch.length > b.length * 0.2) return null;
      }
    return { __delta: 1, ch, add: a.slice(b.length) };
  };
  const pack = (d: Card | undefined, before: Card | undefined): Card | undefined => {
    if (!d || !before) return d;
    const dl = delta(d["inventory"], before["inventory"]);
    return dl ? { ...d, inventory: dl } : d;
  };
  const last = versions.at(-1)?.["data"] as Card | undefined;
  return {
    ...RCS,
    versions: versions.map((v, i) => ({
      ...v,
      data: pack(v["data"] as Card, i ? (versions[i - 1]?.["data"] as Card) : undefined),
    })),
    draft: pack(RCS["draft"] as Card | undefined, last),
  };
}
