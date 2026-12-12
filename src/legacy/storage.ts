// Storage for the legacy screens, on Lovable Cloud.
// The prototype keeps everything in one browser entry (eh-pw-v3-state-11) that load() reads
// and saveNow() writes. Before its scripts run, that entry is written from the database in
// the same shape; after they run, saveNow() is wrapped so each save also sends the records
// that changed. Nothing in public/legacy is edited. With no session (Bypass login) none of
// this is active and the prototype keeps working from the browser alone.
import type { SupabaseClient } from "@supabase/supabase-js";

import { supabase } from "@/integrations/supabase/client";

import type { HubUser, SessionState } from "./auth-rules";
import {
  buildBlob,
  buildNotes,
  buildRCS,
  buildTimeOff,
  datasetOf,
  diff,
  drawnOrEdit,
  inventoryDate,
  maySave,
  onRemoteSave,
  otherDataset,
  ownViewTime,
  projectRow,
  roomStamp,
  sampleShift,
  saveOutcome,
  shiftDates,
  startMode,
  timeKeys,
  timeOffRow,
  withViewTime,
  workbookRow,
  workbookStatus,
  type Dataset,
  type Mode,
  type RateCardRow,
  type SetData,
} from "./storage-rules";
import { todayIn } from "./today";

const STORE_KEY = "eh-pw-v3-state-11"; // the prototype's STORE_KEY
const LOCAL_KEY = "eh-pw-v3-state-11.local"; // the browser-only copy, set aside while signed in
const OWNER_KEY = "eh-cloud-owner";
const INVENTORY_KEY = "eh-inv-at";
let sharedInventory: string | null = null;
/** Which data set this browser was left on; cleared at sign-in, so that opens on live data. */
export const MODE_KEY = "eh-hub-data-mode";
const DATASETS: Dataset[] = ["sample", "live"];
const CHUNK = 25;

const NEWER =
  "Someone else saved a newer copy of this while you were editing. Reload to see theirs. Your changes to it are not being saved.";
const DENIED =
  "Only the assigned estimator or an admin can change this one. Your changes to it are not saved.";
const LOCKED = "Issued and signed versions are read only. That change was not saved.";
const FAILED = "Some changes could not be saved. Check your connection, then reload.";
const PRACTICE = "Sample data is on, for practice. Changes you make here are not saved.";
const NOT_LOADED =
  "Your work could not be loaded from Lovable Cloud. Reload to try again. Nothing in this session is saved.";

// The generated client is typed per table; the adapter moves whole JSON documents.
const db = supabase as unknown as SupabaseClient;

type Doc = Record<string, unknown>;
type Table = "projects" | "workbooks";

interface DataSet {
  PROJ: Doc[];
  WBK: Record<string, Doc>;
  NOTES: Doc[] | null;
  MARKS: Record<string, unknown> | null;
}

interface Store extends DataSet {
  RCS: { versions: Doc[]; draft: unknown; log: unknown[] };
  TEAM: Doc[];
  DIR: { contacts: Doc[]; feedback: Doc[] } | null;
  DMODE: Mode;
  ALT: DataSet | null;
  TCFG: Doc;
  W: Doc | null;
  S: Doc;
  SAVE: { status: string };
  DECKS: Record<string, { buf: ArrayBuffer } | undefined>;
  PC: Map<string, unknown>;
  AVATARS: Record<string, string>;
  armed: boolean;
}

/** One published proposal room, per concept, as the public page reads it. */
interface RoomRow {
  slug: string;
  concept: string;
  valid_until: string;
  head: Doc;
  body: Doc;
  confirmed: Doc | null;
}

interface Bridge {
  get: () => Store;
  setW: (w: Doc | null) => void;
  setDir: (dir: Store["DIR"], feedback: Doc[] | null) => void;
  fresh: () => void;
  repair: () => boolean;
  capToken: () => string;
  capSnap: () => { doc: Doc; photos: Doc } | null;
  roomRows: (projectId: string) => RoomRow[];
}

interface LegacyWindow {
  __ehStore?: Bridge;
  saveNow: () => void;
  scheduleSave: () => void;
  paintSave: () => void;
  resetAll: () => void;
  setDataMode: (mode: Mode) => void;
  render: () => void;
  home: (page: string) => void;
  setInvAt: () => void;
  normW: (w: Doc) => void;
  toast: (message: string) => void;
  deckPut: (id: string, buf: ArrayBuffer) => Promise<void>;
  deckGet: (id: string) => Promise<{ buf: ArrayBuffer } | null>;
  deckDel: (id: string) => Promise<void>;
}

interface Ctx {
  userId: string;
  self: HubUser;
  admin: boolean;
  teamAdmin: boolean;
  mode: Mode;
}

type PerSet<T> = Record<Dataset, T>;
const perSet = <T>(make: () => T): PerSet<T> => ({ sample: make(), live: make() });

// What the server held when this page last heard from it, per record.
const base = {
  projects: perSet(() => new Map<string, string>()),
  workbooks: perSet(() => new Map<string, string>()),
  notes: perSet(() => new Set<string>()),
  marks: perSet<string | undefined>(() => undefined),
  team: new Map<string, string>(),
  contacts: new Map<string, string>(),
  feedback: new Map<string, string>(),
  timeOff: new Map<string, string>(),
  viewTime: new Map<string, string>(),
  versions: new Set<string>(),
  // Published proposal rooms: what was last published per project, and each room's
  // confirmed options as the server last had them.
  rooms: new Map<string, string>(),
  confirmed: new Map<string, string>(),
  capacity: "",
  draft: "",
  tcfg: undefined as string | undefined,
};
const known = {
  projects: perSet(() => new Map<string, string>()),
  workbooks: perSet(() => new Map<string, string>()),
};
// The server's own copy of each issued or signed version. Those are read only: the prototype
// still normalises them in memory and logs time on them, so a save sends the server's copy
// with only the tracked time replaced, and nothing at all when the time has not changed.
const lockedDocs = perSet(() => new Map<string, Doc>());
// Who the server says owns each project: only that estimator, or an admin, may change it
// and its versions.
const owners = perSet(() => new Map<string, string | null>());
// Live versions only. Time spent in a version that is someone else's to change is kept beside
// it: everyone's such sittings, and the sittings the server's own copy of each version holds.
const viewExtras = new Map<string, Doc[]>();
const serverTime = new Map<string, Set<string>>();
// Records this page stopped saving: someone else has a newer copy, or it is not ours to change.
const blocked = new Set<string>();
// A data set that was reset in this browser; the saved copy is left alone.
const frozen = new Set<Dataset>();

let ctx: Ctx | null = null;
let failed = false;
// The stored sample set reads as of SAMPLE_DAY; it is shown moved forward to today, and moved
// back by the same days when an admin saves it. The stored rows never change because of it.
let sampleDays = 0;
const outOf = <T>(d: Dataset, doc: T): T => (d === "sample" ? shiftDates(doc, sampleDays) : doc);
const backTo = <T>(d: Dataset, doc: T): T => (d === "sample" ? shiftDates(doc, -sampleDays) : doc);
// Everyone's saved profile photo, by name. A team record shows it in place of its own photo,
// which is what gets saved (see teamDoc).
let profilePhotos = new Map<string, string>();
const ownAvatar = new Map<string, unknown>();
// Sample records an admin has really edited since the last save. Everything else that differs
// in the sample set was filled in by the screens and is never sent.
const touched = new Set<string>();
// Published rooms by address and concept: where their confirmed options live in memory.
interface RoomRef {
  slug: string;
  concept: string;
  projectId: string;
  versionId: string;
}
let roomRefs: RoomRef[] = [];
let draftId: string | null = null;
let liveOoo: Doc[] = [];
// The live set's directory while the sample set is on screen. Feedback is shared by both.
let liveDir: Store["DIR"] = null;
let hadSampleProjects = false;
let writtenIds = "";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function quiet(action: () => void): void {
  try {
    action();
  } catch {
    // Storage can be blocked or full; the prototype ignores that too.
  }
}

function trackLock(d: Dataset, id: string, serverDoc: Doc): void {
  if (workbookStatus(serverDoc) === "draft") lockedDocs[d].delete(id);
  else lockedDocs[d].set(id, serverDoc);
}

function trackOwner(d: Dataset, project: Doc): void {
  owners[d].set(String(project["id"]), typeof project["est"] === "string" ? project["est"] : null);
}

/**
 * Admins change anything; an estimator changes their own projects and those projects' versions.
 * The sample set is never sent by an estimator, so anything in it may be tried out.
 */
function editable(table: Table, d: Dataset, doc: Doc): boolean {
  if (!ctx || ctx.admin || d === "sample") return true;
  const pid = String(table === "projects" ? doc["id"] : doc["pid"]);
  return !owners[d].has(pid) || owners[d].get(pid) === ctx.self.name;
}

const withoutTime = (doc: Doc): string => JSON.stringify({ ...doc, time: undefined });

const timeOf = (doc: Doc): string => JSON.stringify(doc["time"] ?? null);

/**
 * What to send for a record that differs from the server's copy: the record itself, or for a
 * version that is and stays issued or signed, the server's copy with the new tracked time.
 * Null when there is nothing to send.
 */
function toSend(table: Table, d: Dataset, id: string, local: Doc): Doc | null {
  const server = table === "workbooks" ? lockedDocs[d].get(id) : undefined;
  if (!server || workbookStatus(local) !== workbookStatus(server)) return local;
  return timeOf(local) === timeOf(server) ? null : { ...server, time: local["time"] };
}

/** Signed out: the browser-only copy comes back, and nothing from the database stays behind. */
function restoreLocal(): void {
  if (read(OWNER_KEY) === null) return;
  const local = read(LOCAL_KEY);
  quiet(() => {
    if (local === null) localStorage.removeItem(STORE_KEY);
    else localStorage.setItem(STORE_KEY, local);
    localStorage.removeItem(LOCAL_KEY);
    localStorage.removeItem(OWNER_KEY);
  });
}

function setAsideLocal(userId: string): void {
  if (read(OWNER_KEY) === null) {
    const local = read(STORE_KEY);
    quiet(() => localStorage.removeItem(LOCAL_KEY));
    // If it does not fit beside the database copy, the browser-only copy is dropped.
    if (local !== null) quiet(() => localStorage.setItem(LOCAL_KEY, local));
  }
  // The database copy must never be left readable without this marker.
  localStorage.setItem(OWNER_KEY, userId);
}

interface Rows<T> {
  data: T[] | null;
  error: { message: string; code?: string } | null;
}

function rows<T>(result: Rows<T>): T[] {
  if (result.error) throw new Error(result.error.message);
  return result.data ?? [];
}

const asDoc = (v: unknown): Doc => (v && typeof v === "object" ? (v as Doc) : {});
const hasKeys = (v: unknown): boolean => Object.keys(asDoc(v)).length > 0;

interface RecordRow {
  dataset: Dataset;
  id: string;
  doc: Doc;
  updated_at: string;
}

async function fetchState(state: SessionState, userId: string): Promise<string> {
  const admin = state.self.role === "Admin";
  // Everyone reads both sets; who may save which is decided in maySave and by the database.
  const sets: Dataset[] = DATASETS;
  const [
    projects,
    workbooks,
    rates,
    team,
    contacts,
    feedback,
    notes,
    marks,
    settings,
    off,
    reasons,
    viewed,
    published,
    capacity,
  ] = await Promise.all([
    db.from("projects").select("dataset,id,doc,updated_at").in("dataset", sets).order("seq"),
    db.from("workbooks").select("dataset,id,doc,updated_at").in("dataset", sets).order("seq"),
    db
      .from("rate_cards")
      .select("id,version,status,published_at,published_by,note,doc,meta")
      .order("updated_at"),
    db.from("team").select("name,doc").order("sort_order"),
    db.from("contacts").select("id,doc").order("seq"),
    db
      .from("feedback")
      .select("id,doc")
      .order("created_at", { ascending: false })
      .order("seq", { ascending: false }),
    db
      .from("notifications")
      .select("dataset,id,doc")
      .in("dataset", sets)
      .order("created_at", { ascending: false })
      .order("seq")
      .limit(400),
    db.from("user_marks").select("dataset,doc,read_notes").eq("user_id", userId),
    db.from("settings").select("key,doc").in("key", ["TCFG", INVENTORY_KEY]),
    db.from("time_off").select("id,doc").order("created_at").order("id"),
    db.from("time_off_reasons").select("time_off_id,reason"),
    db.from("view_time").select("workbook_id,user_id,entries").eq("dataset", "live"),
    db
      .from("rooms")
      .select("slug,concept,project_id,confirmed,at:body->pub->>at,version_id:body->pub->>wbId"),
    db.from("capacity_page").select("doc"),
  ]);
  sampleDays = sampleShift("sample", todayIn(new Date()));
  const shown = <T extends { dataset: Dataset; doc: Doc }>(r: T): T => ({
    ...r,
    doc: outOf(r.dataset, r.doc),
  });

  const projectRows = rows<RecordRow>(projects).map(shown);
  const workbookRows = rows<RecordRow>(workbooks).map(shown);
  const noteRows = rows<{ dataset: Dataset; id: string; doc: Doc }>(notes).map(shown);
  const roomRows = rows<{
    slug: string;
    concept: string;
    project_id: string;
    confirmed: Doc | null;
    at: string | null;
    version_id: string | null;
  }>(published);
  base.capacity = JSON.stringify(rows<{ doc: Doc }>(capacity)[0]?.doc ?? null);
  const markRows = rows<{ dataset: Dataset; doc: unknown; read_notes: unknown }>(marks);
  const rateRows = rows<RateCardRow & { id: string }>(rates);
  const teamRows = rows<{ name: string; doc: Doc }>(team);
  const contactRows = rows<{ id: string; doc: Doc }>(contacts);
  const feedbackRows = rows<{ id: string; doc: Doc }>(feedback);
  const settingRows = rows<{ key: string; doc: Doc }>(settings);
  sharedInventory = inventoryDate(settingRows.find((r) => r.key === INVENTORY_KEY)?.doc["date"]);
  if (sharedInventory) localStorage.setItem(INVENTORY_KEY, sharedInventory);
  else localStorage.removeItem(INVENTORY_KEY);
  const offRows = rows<{ id: string; doc: Doc | null }>(off);
  const reasonRows = rows<{ time_off_id: string; reason: string }>(reasons);
  const viewRows = rows<{ workbook_id: string; user_id: string; entries: unknown }>(viewed);
  for (const r of viewRows) {
    const entries = Array.isArray(r.entries) ? (r.entries as Doc[]) : [];
    viewExtras.set(r.workbook_id, [...(viewExtras.get(r.workbook_id) ?? []), ...entries]);
    if (r.user_id === userId) base.viewTime.set(r.workbook_id, JSON.stringify(entries));
  }

  const RCS = buildRCS(rateRows);
  if (!RCS) throw new Error("No published rate card in the database");
  draftId = rateRows.find((r) => r.status === "draft")?.id ?? null;
  rateRows.filter((r) => r.status === "published").forEach((r) => base.versions.add(r.version));

  // What a client confirmed in a published room is kept with the room; the version shows it.
  const confirmedOn = new Map<string, Doc>();
  roomRefs = [];
  const pubs = new Map<string, { slug: string; at: [string, string][] }>();
  for (const r of roomRows) {
    const key = `${r.slug}|${r.concept}`;
    base.confirmed.set(key, JSON.stringify(r.confirmed ?? null));
    if (r.version_id) {
      roomRefs.push({
        slug: r.slug,
        concept: r.concept,
        projectId: r.project_id,
        versionId: r.version_id,
      });
      if (r.confirmed) confirmedOn.set(r.version_id, r.confirmed);
    }
    const seen = pubs.get(r.project_id) ?? { slug: r.slug, at: [] };
    seen.at.push([r.concept, r.at ?? ""]);
    pubs.set(r.project_id, seen);
  }
  for (const [pid, seen] of pubs)
    base.rooms.set(
      pid,
      JSON.stringify([seen.slug, seen.at.sort((a, b) => a[0].localeCompare(b[0]))]),
    );

  const setFor = (d: Dataset): SetData & { empty: boolean } => {
    const PROJ = projectRows.filter((r) => r.dataset === d).map((r) => r.doc);
    const WBK: Record<string, Doc> = {};
    workbookRows
      .filter((r) => r.dataset === d)
      .forEach((r) => {
        const extras = d === "live" ? viewExtras.get(r.id) : undefined;
        const confirmed = d === "live" ? confirmedOn.get(r.id) : undefined;
        const doc = extras ? withViewTime(r.doc, extras) : r.doc;
        WBK[r.id] = confirmed ? { ...doc, ve: { ...asDoc(doc["ve"]), confirmed } } : doc;
      });
    const mine = markRows.find((r) => r.dataset === d);
    const readIds = mine
      ? new Set(Array.isArray(mine.read_notes) ? (mine.read_notes as string[]) : [])
      : null;
    const list = noteRows.filter((r) => r.dataset === d);
    const some = PROJ.length > 0 || list.length > 0;
    return {
      PROJ,
      WBK,
      // With nothing saved, the sample set starts from the prototype's own seeded notes.
      NOTES: some || d === "live" ? buildNotes(list, readIds) : null,
      MARKS: mine && hasKeys(mine.doc) ? { [state.self.key]: mine.doc } : null,
      empty: !some && Object.keys(WBK).length === 0 && !mine,
    };
  };

  const saved = read(MODE_KEY);
  const mode: Mode = startMode(saved);
  const current = setFor(datasetOf(mode));
  const other = setFor(otherDataset(datasetOf(mode)));
  const alt: SetData | null = !other.empty
    ? { PROJ: other.PROJ, WBK: other.WBK, NOTES: other.NOTES, MARKS: other.MARKS }
    : null;

  const reasonOf = new Map(reasonRows.map((r) => [r.time_off_id, r.reason]));
  liveOoo = buildTimeOff(
    offRows.filter((r) => r.doc).map((r) => ({ id: r.id, doc: r.doc })),
    reasonOf,
  );
  const tcfg = settingRows.find((r) => r.key === "TCFG")?.doc;
  const TCFG = mode === "clean" ? { ...(tcfg ?? { weekHrs: 30 }), ooo: liveOoo } : tcfg;

  for (const r of projectRows) {
    known.projects[r.dataset].set(r.id, r.updated_at);
    trackOwner(r.dataset, r.doc);
  }
  for (const r of workbookRows) {
    known.workbooks[r.dataset].set(r.id, r.updated_at);
    // r.doc is not the object the prototype gets: load() parses its own copy from the entry.
    trackLock(r.dataset, r.id, r.doc);
    if (r.dataset === "live") serverTime.set(r.id, timeKeys(r.doc));
  }
  for (const r of noteRows) base.notes[r.dataset].add(r.id);
  for (const r of markRows) base.marks[r.dataset] = "";
  teamRows.forEach((r) => base.team.set(r.name, ""));
  contactRows.forEach((r) => base.contacts.set(r.id, ""));
  feedbackRows.forEach((r) => base.feedback.set(r.id, ""));
  liveOoo.forEach((e) => base.timeOff.set(String(e["id"]), JSON.stringify(e)));
  if (tcfg) base.tcfg = "";
  hadSampleProjects = projectRows.some((r) => r.dataset === "sample");
  writtenIds = current.PROJ.map((p) => String(asDoc(p)["id"])).join(",");

  liveDir =
    contactRows.length || feedbackRows.length
      ? { contacts: contactRows.map((r) => r.doc), feedback: feedbackRows.map((r) => r.doc) }
      : null;

  ctx = {
    userId,
    self: state.self,
    admin,
    teamAdmin: admin || state.self.role === "Team lead",
    mode,
  };
  return JSON.stringify(
    buildBlob({
      RCS,
      mode,
      current: { PROJ: current.PROJ, WBK: current.WBK, NOTES: current.NOTES, MARKS: current.MARKS },
      alt,
      TEAM: teamRows.length ? teamRows.map((r) => r.doc) : null,
      // The directory belongs to the live set; the sample set builds its own from its shows.
      DIR: mode === "clean" ? liveDir : null,
      TCFG,
      at: [...projectRows, ...workbookRows]
        .filter((r) => r.dataset === datasetOf(mode))
        .reduce<string | null>(
          (latest, r) =>
            latest === null || Date.parse(r.updated_at) > Date.parse(latest)
              ? r.updated_at
              : latest,
          null,
        ),
    }),
  );
}

/** Before the legacy scripts run: the entry load() reads is written from the database. */
export async function prepareStorage(
  state: SessionState | null,
  userId: string | null,
  photos: Map<string, string> = new Map(),
): Promise<void> {
  profilePhotos = photos;
  if (!state || !userId) {
    restoreLocal();
    return;
  }
  try {
    const blob = await fetchState(state, userId);
    setAsideLocal(userId);
    localStorage.setItem(STORE_KEY, blob);
  } catch (error) {
    console.error(error);
    ctx = null;
    failed = true;
    restoreLocal();
  }
}

// What the two public pages are made from, built by the prototype's own functions from the
// live set. Only named fields leave: no prices on the capacity page, no reasons for time off,
// and of a version only what its published room draws.
const PUBLIC_BRIDGE =
  " capToken: function () { return capCfg().token; }," +
  " capSnap: function () { if (DMODE !== 'clean' || !TCFG.cap || !TCFG.cap.token) return null;" +
  " var c = TCFG.cap, keys = {}, photos = {}, n = 0;" +
  " var face = function (name) { var s = avSrc(name); if (!s) return ''; if (!keys[s]) { keys[s] = 'f' + (n++); photos[keys[s]] = s; } return keys[s]; };" +
  " var rows = capRows().map(function (q) { var p = q.p, v = q.cur, r = q.req; return {" +
  " p: { id: p.id, client: p.client, show: p.show, w: p.w, d: p.d, city: p.city || '', jobno: c.names ? p.jobno || '' : '', efNo: c.names ? p.efNo || '' : ''," +
  " due: p.due, est: p.est, status: p.status, p2e: { date: p.p2e.date || '', status: p.p2e.status || '' } }," +
  " style: q.style, state: q.state, start: q.start, due: q.due, est: q.est," +
  " cur: v ? { id: v.id, vno: v.vno, created: v.created || '', issuedAt: v.issuedAt || null, version: { status: v.version.status, phase: v.version.phase } } : null," +
  " req: r ? { style: r.style, n: r.n, at: r.at } : null, plan: qPlan(q) }; });" +
  " var team = TEAM.map(function (t) { return { name: t.name, role: t.role || '', active: t.active !== false, avatar: face(t.name) }; });" +
  " var ooo = oooAll().map(function (e) { return { id: e.id, name: e.name, from: e.from, to: e.to, half: !!e.half }; });" +
  " return { doc: { today: TODAY, names: !!c.names, weekHrs: TCFG.weekHrs, team: team, ooo: ooo, rows: rows," +
  " faces: Object.keys(photos).map(function (k) { return photos[k].length; }).join('.') }, photos: photos }; }," +
  " roomRows: function (pid) { var pj = PROJ.find(function (p) { return p.id === pid; }); if (!pj || DMODE !== 'clean') return [];" +
  " if (!pj.roomKey) return []; var address = slug(pj.client) + '-' + String(pj.jobno || '').replace(/\\D/g, '') + '-' + pj.roomKey, out = [];" +
  " (conceptsOf(pj) || [null]).forEach(function (c) { var pub = pubOf(pj, c), wb = pub && WBK[pub.wbId]; if (!pub || !wb) return;" +
  " var s = tlLive(pub.snap, wb), q = s.kind === 'ballpark' ? null : rwQuote(wb, s.total);" +
  " var rw = q ? { name: q.name, on: q.on, use: q.use, max: q.max, hard: q.hard, bal: q.bal, remain: q.remain, tier: q.tier, rate: q.rate, dbl: q.dbl," +
  " earn: q.earn, total: q.total, due: q.due, cap: q.cap, at: q.at || null, via: q.via || null, guard: false, held: false, trimmed: 0 } : null;" +
  " out.push({ slug: address, concept: c || '', valid_until: s.expires, confirmed: wb.ve && wb.ve.confirmed ? wb.ve.confirmed : null," +
  " head: { client: pj.client, jobno: pj.jobno || '', concepts: conceptsOf(pj), picked: pj.picked ? { c: pj.picked.c } : null, kind: s.kind, wbId: pub.wbId," +
  " title: s.title, venue: s.venue, booth: s.booth, boothNo: s.boothNo, show: s.show, expires: s.expires, rep: s.rep || {} }," +
  " body: { pub: { wbId: pub.wbId, vno: pub.vno, at: pub.at, n: pub.n, snap: s }," +
  " wb: { id: wb.id, vno: wb.vno, concept: wb.concept || null, version: { phase: wb.version.phase, status: wb.version.status }," +
  " job: { showOpen: wb.job.showOpen || '' }, signedAt: wb.signedAt || null }, img: cpRender(s), rw: rw } }); });" +
  " return out; }";

// The prototype's state is top-level let/const in hub-app.js: visible to other classic
// scripts, not on window. A small classic script hands it over.
function bridge(): Bridge {
  const w = window as unknown as LegacyWindow;
  if (!w.__ehStore) {
    const script = document.createElement("script");
    script.textContent =
      "window.__ehStore = {" +
      " get: function () { return { RCS: RCS, PROJ: PROJ, WBK: WBK, TEAM: TEAM, NOTES: NOTES, DIR: DIR, MARKS: MARKS," +
      " DMODE: DMODE, ALT: ALT, TCFG: TCFG, W: W, S: S, SAVE: SAVE, DECKS: DECKS, PC: PC, AVATARS: AVATARS, armed: RESET_ARMED }; }," +
      " setW: function (w) { W = w; }," +
      " setDir: function (dir, feedback) { DIR = dir; if (!dir && feedback && feedback.length) { dirInit(); DIR.feedback = feedback; } }," +
      " fresh: function () { var d = freshData(); PROJ = d.PROJ; WBK = d.WBK; NOTES = seedNotes(); MARKS = null; route(); }," +
      // A first save of the sample set that was cut short left versions missing; the prototype
      // generates the same set again and the missing ones are put back, in its order.
      " repair: function () { var missing = PROJ.some(function (p) { return p.wbs.some(function (id) { return !WBK[id]; }); });" +
      " if (!missing) return false; var d = freshData(), o = {};" +
      " Object.keys(d.WBK).forEach(function (id) { o[id] = WBK[id] || d.WBK[id]; });" +
      " Object.keys(WBK).forEach(function (id) { if (!(id in o)) o[id] = WBK[id]; });" +
      " WBK = o; if (!NOTES || !NOTES.length) NOTES = seedNotes(); route(); return true; }," +
      PUBLIC_BRIDGE +
      " };";
    document.head.appendChild(script);
    script.remove();
  }
  if (!w.__ehStore) throw new Error("Legacy storage bridge missing");
  return w.__ehStore;
}

const legacy = (): LegacyWindow => window as unknown as LegacyWindow;

let lastNotice = "";
let lastNoticeAt = 0;
function notice(message: string): void {
  const now = Date.now();
  if (message === lastNotice && now - lastNoticeAt < 20_000) return;
  lastNotice = message;
  lastNoticeAt = now;
  legacy().toast(message);
}

function report(error: unknown): void {
  console.error(error);
  notice(FAILED);
}

/** The data sets in memory: the one on screen, and the one kept aside. */
function setsOf(st: Store): { dataset: Dataset; set: DataSet }[] {
  const d = datasetOf(st.DMODE);
  const out: { dataset: Dataset; set: DataSet }[] = [{ dataset: d, set: st }];
  if (st.ALT) out.push({ dataset: otherDataset(d), set: st.ALT });
  return out;
}

const mayWrite = (d: Dataset): boolean => !!ctx && maySave(d, ctx.admin) && !frozen.has(d);
/** The sample set in an admin's hands: saved only where the admin made a change. */
const passive = (d: Dataset): boolean => !!ctx && ctx.admin && d === "sample";
const blockKey = (table: Table, d: Dataset, id: string): string => `${table}/${d}/${id}`;

interface WriteError {
  message: string;
  code?: string;
}
const isLocked = (e: WriteError): boolean => e.code === "42501" && /read only/.test(e.message);

function refuse(table: Table, d: Dataset, id: string, why: string): void {
  blocked.add(blockKey(table, d, id));
  notice(why);
}

function explain(table: Table, d: Dataset, id: string, error: WriteError): void {
  if (isLocked(error)) refuse(table, d, id, LOCKED);
  else if (error.code === "42501") refuse(table, d, id, DENIED);
  else if (error.code === "23505") refuse(table, d, id, NEWER);
  else report(error);
}

type RowOf = (d: Dataset, doc: Doc) => Doc;
const ROW: Record<Table, RowOf> = { projects: projectRow, workbooks: workbookRow };

async function insertRecords(
  table: Table,
  d: Dataset,
  items: { id: string; doc: Doc; json: string }[],
) {
  const accept = (id: string, json: string, at: string): void => {
    base[table][d].set(id, json);
    known[table][d].set(id, at);
    if (table === "workbooks") trackLock(d, id, JSON.parse(json) as Doc);
    else trackOwner(d, JSON.parse(json) as Doc);
  };
  for (let i = 0; i < items.length; i += CHUNK) {
    const chunk = items.slice(i, i + CHUNK);
    const many = await db
      .from(table)
      .insert(chunk.map((x) => ROW[table](d, backTo(d, x.doc))))
      .select("id,updated_at");
    if (!many.error) {
      const at = new Map(
        (many.data as { id: string; updated_at: string }[]).map((r) => [r.id, r.updated_at]),
      );
      chunk.forEach((x) => accept(x.id, x.json, at.get(x.id) ?? ""));
      continue;
    }
    // One bad row fails the whole request; send them singly to find it.
    for (const x of chunk) {
      const one = await db
        .from(table)
        .insert(ROW[table](d, backTo(d, x.doc)))
        .select("id,updated_at");
      const row = (one.data as { updated_at: string }[] | null)?.[0];
      if (one.error) explain(table, d, x.id, one.error);
      else if (row) accept(x.id, x.json, row.updated_at);
    }
  }
}

async function updateRecord(
  table: Table,
  d: Dataset,
  id: string,
  doc: Doc,
  json: string,
): Promise<void> {
  const startedFrom = known[table][d].get(id) ?? "";
  // Filtered on the copy this page started from: an older copy never overwrites a newer one.
  const res = await db
    .from(table)
    .update(ROW[table](d, backTo(d, doc)))
    .eq("dataset", d)
    .eq("id", id)
    .eq("updated_at", startedFrom)
    .select("updated_at");
  if (res.error) {
    explain(table, d, id, res.error);
    return;
  }
  const written = res.data as { updated_at: string }[];
  let serverNow: string | null = null;
  if (written.length === 0) {
    const now = await db.from(table).select("updated_at").eq("dataset", d).eq("id", id);
    if (now.error) {
      report(now.error);
      return;
    }
    serverNow = (now.data as { updated_at: string }[])[0]?.updated_at ?? null;
  }
  const outcome = saveOutcome(written.length, startedFrom, serverNow);
  if (outcome === "saved") {
    base[table][d].set(id, json);
    known[table][d].set(id, written[0]?.updated_at ?? startedFrom);
    if (table === "workbooks") trackLock(d, id, structuredClone(doc));
    else trackOwner(d, doc);
  } else refuse(table, d, id, outcome === "not-allowed" ? DENIED : NEWER);
}

async function removeRecords(table: Table, d: Dataset, ids: string[]): Promise<void> {
  for (const id of ids) {
    const res = await db.from(table).delete().eq("dataset", d).eq("id", id).select("id");
    if (res.error) explain(table, d, id, res.error);
    else if ((res.data as unknown[]).length === 0 && known[table][d].has(id)) {
      // Not removed: either already gone, or not ours to remove. Either way stop asking.
      const still = await db.from(table).select("id").eq("dataset", d).eq("id", id);
      if (!still.error && (still.data as unknown[]).length) notice(DENIED);
    }
    base[table][d].delete(id);
    known[table][d].delete(id);
  }
}

async function syncRecords(d: Dataset, set: DataSet): Promise<void> {
  const collect = (table: Table, docs: Doc[]) => {
    const now = new Map(docs.map((doc) => [String(doc["id"]), { doc, json: JSON.stringify(doc) }]));
    const changes = diff(base[table][d], new Map([...now].map(([id, x]) => [id, x.json])));
    const open = (id: string): boolean => !blocked.has(blockKey(table, d, id));
    const item = (id: string) => {
      const x = now.get(id);
      return x ? [{ id, doc: x.doc, json: x.json }] : [];
    };
    const edited = (id: string) =>
      item(id).flatMap((x) => {
        // Someone else's record is never sent; an edit to it was already answered with a
        // notice when it was made (see foreignEdits).
        if (!editable(table, d, x.doc)) return [];
        // In the sample set an admin's own edits are sent, never what the screens filled in.
        if (passive(d) && !touched.has(blockKey(table, d, id))) return [];
        const doc = toSend(table, d, id, x.doc);
        return doc ? [{ ...x, doc }] : [];
      });
    return {
      added: changes.added.filter(open).flatMap(item),
      changed: changes.changed.filter(open).flatMap(edited),
      removed: changes.removed.filter(open),
    };
  };
  const p = collect("projects", set.PROJ);
  const w = collect("workbooks", Object.values(set.WBK));
  // A version needs its project to exist. Otherwise versions go first, so that anyone hearing
  // of a project's new version list can already fetch every version on it; and a project is
  // removed after its versions.
  await insertRecords("projects", d, p.added);
  await insertRecords("workbooks", d, w.added);
  for (const x of p.changed) await updateRecord("projects", d, x.id, x.doc, x.json);
  for (const x of w.changed) await updateRecord("workbooks", d, x.id, x.doc, x.json);
  await removeRecords("workbooks", d, w.removed);
  await removeRecords("projects", d, p.removed);
}

async function check(run: PromiseLike<{ error: WriteError | null }>): Promise<boolean> {
  const { error } = await run;
  if (error) report(error);
  return !error;
}

const NO_MARKS = JSON.stringify({ doc: {}, read: [] });

/** This person's marks and read notifications in a data set, as one comparable value. */
function marksJson(set: DataSet): string {
  if (!ctx) return NO_MARKS;
  const notes = set.NOTES ?? [];
  return JSON.stringify({
    doc: asDoc(set.MARKS)[ctx.self.key] ?? {},
    read: notes.filter((n) => n["read"] === true).map((n) => String(n["id"])),
  });
}

// The prototype gives everyone its starter labels the first time it draws a version. That is
// not the person marking anything, so a draw's own change to the marks is never sent.
let marksBeforeDraw: string | null = null;

function marksBefore(): void {
  const st = bridge().get();
  const before = marksJson(st);
  const saved = base.marks[datasetOf(st.DMODE)];
  marksBeforeDraw = (saved === undefined ? before === NO_MARKS : saved === before) ? before : null;
}

function marksAfter(): void {
  if (marksBeforeDraw === null) return;
  const st = bridge().get();
  const after = marksJson(st);
  if (after !== marksBeforeDraw) base.marks[datasetOf(st.DMODE)] = after;
  marksBeforeDraw = null;
}

async function syncNotesAndMarks(d: Dataset, set: DataSet): Promise<void> {
  if (!ctx) return;
  const notes = set.NOTES ?? [];
  const fresh = notes.filter((n) => typeof n["id"] === "string" && !base.notes[d].has(n["id"]));
  if (fresh.length) {
    const ok = await check(
      db.from("notifications").upsert(
        fresh.map((shownNote) => {
          const n = backTo(d, shownNote);
          return {
            dataset: d,
            id: n["id"],
            created_at: typeof n["at"] === "string" ? n["at"] : new Date().toISOString(),
            kind: typeof n["kind"] === "string" ? n["kind"] : null,
            target: n["link"] ? JSON.stringify(n["link"]) : null,
            doc: n,
          };
        }),
        { onConflict: "dataset,id", ignoreDuplicates: true },
      ),
    );
    if (ok) fresh.forEach((n) => base.notes[d].add(String(n["id"])));
  }
  // Marks and read state are this person's own, whoever they are viewing as.
  const mine = asDoc(set.MARKS)[ctx.self.key];
  const readIds = notes.filter((n) => n["read"] === true).map((n) => String(n["id"]));
  const json = JSON.stringify({ doc: mine ?? {}, read: readIds });
  if (base.marks[d] === undefined && mine === undefined && readIds.length === 0) return;
  if (json === base.marks[d]) return;
  const ok = await check(
    db
      .from("user_marks")
      .upsert(
        { user_id: ctx.userId, dataset: d, doc: mine ?? {}, read_notes: readIds },
        { onConflict: "user_id,dataset" },
      ),
  );
  if (ok) base.marks[d] = json;
}

async function syncList(
  baseline: Map<string, string>,
  current: Map<string, { json: string; row: Doc }>,
  table: string,
  keyColumn: string,
  may: { add: boolean; change: boolean; remove: boolean },
): Promise<void> {
  const changes = diff(baseline, new Map([...current].map(([k, v]) => [k, v.json])));
  const send = [...(may.add ? changes.added : []), ...(may.change ? changes.changed : [])];
  if (send.length) {
    const ok = await check(
      db.from(table).upsert(
        send.flatMap((k) => current.get(k)?.row ?? []),
        { onConflict: keyColumn },
      ),
    );
    if (ok) send.forEach((k) => baseline.set(k, current.get(k)?.json ?? ""));
  }
  if (may.remove && changes.removed.length) {
    const ok = await check(db.from(table).delete().in(keyColumn, changes.removed));
    if (ok) changes.removed.forEach((k) => baseline.delete(k));
  }
}

async function syncTimeOff(st: Store): Promise<void> {
  if (!ctx) return;
  // Time off is live data. The sample set shows the prototype's own seeded entries instead.
  if (st.DMODE !== "clean") return;
  const list = Array.isArray(st.TCFG["ooo"]) ? (st.TCFG["ooo"] as Doc[]) : [];
  liveOoo = list;
  const me = ctx;
  const mine = (entry: Doc | undefined): boolean =>
    me.teamAdmin || entry?.["name"] === me.self.name;
  const now = new Map(list.map((e) => [String(e["id"]), e]));
  const changes = diff(base.timeOff, new Map([...now].map(([id, e]) => [id, JSON.stringify(e)])));
  for (const id of [...changes.added, ...changes.changed]) {
    const entry = now.get(id);
    const row = entry && mine(entry) ? timeOffRow(entry) : null;
    if (!entry || !row) continue;
    const isNew = changes.added.includes(id);
    const at = typeof entry["at"] === "string" ? entry["at"] : null;
    const saved = await check(
      db
        .from("time_off")
        .upsert(
          (isNew
            ? { ...row, created_by: me.userId, ...(at ? { created_at: at } : {}) }
            : row) as Doc,
          { onConflict: "id" },
        ),
    );
    if (!saved) continue;
    const reason = typeof entry["reason"] === "string" ? entry["reason"].trim() : "";
    const ok = await check(
      reason
        ? db
            .from("time_off_reasons")
            .upsert({ time_off_id: id, reason }, { onConflict: "time_off_id" })
        : db.from("time_off_reasons").delete().eq("time_off_id", id),
    );
    if (ok) base.timeOff.set(id, JSON.stringify(entry));
  }
  for (const id of changes.removed) {
    const before = JSON.parse(base.timeOff.get(id) ?? "{}") as Doc;
    if (mine(before) && !(await check(db.from("time_off").delete().eq("id", id)))) continue;
    base.timeOff.delete(id);
  }
}

async function syncRateCards(st: Store): Promise<void> {
  for (const version of st.RCS.versions) {
    const v = String(version["v"]);
    if (base.versions.has(v)) continue;
    const { v: _v, date, by, note, data, ...rest } = version;
    const ok = await check(
      db.from("rate_cards").insert({
        version: v,
        status: "published",
        published_at: typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
        published_by: by ?? null,
        note: note ?? null,
        doc: data,
        meta: Object.keys(rest).length ? rest : null,
      }),
    );
    if (ok) base.versions.add(v);
  }
  const json = JSON.stringify({ draft: st.RCS.draft, log: st.RCS.log });
  if (json === base.draft) return;
  const row = { doc: st.RCS.draft, meta: { log: st.RCS.log } };
  if (!draftId) {
    const made = await db
      .from("rate_cards")
      .insert({ version: "draft", status: "draft", ...row })
      .select("id");
    draftId = (made.data as { id: string }[] | null)?.[0]?.id ?? null;
    if (!draftId) {
      // Another admin started the draft first; there is only ever one.
      const found = await db.from("rate_cards").select("id").eq("status", "draft");
      draftId = (found.data as { id: string }[] | null)?.[0]?.id ?? null;
      if (!draftId) {
        report(made.error ?? found.error);
        return;
      }
    } else {
      base.draft = json;
      return;
    }
  }
  if (await check(db.from("rate_cards").update(row).eq("id", draftId))) base.draft = json;
}

/** A team record as it is saved: with its own photo, not the profile photo shown in its place. */
function teamDoc(t: Doc): Doc {
  const name = String(t["name"]);
  const photo = profilePhotos.get(name);
  return photo && t["avatar"] === photo ? { ...t, avatar: ownAvatar.get(name) } : t;
}

async function syncShared(st: Store): Promise<void> {
  if (!ctx) return;
  const { admin, teamAdmin } = ctx;
  if (teamAdmin) {
    const team = new Map(
      st.TEAM.map((t, i) => [
        String(t["name"]),
        {
          json: JSON.stringify([i, teamDoc(t)]),
          row: {
            name: t["name"],
            active: t["active"] !== false,
            access: typeof t["access"] === "string" ? t["access"] : null,
            sort_order: i,
            doc: teamDoc(t),
          },
        },
      ]),
    );
    await syncList(base.team, team, "team", "name", { add: true, change: true, remove: true });
    const { ooo: _ooo, ...tcfg } = st.TCFG;
    const json = JSON.stringify(tcfg);
    const untouched = base.tcfg === undefined && json === JSON.stringify({ weekHrs: 30 });
    if (!untouched && json !== base.tcfg) {
      const ok = await check(
        db.from("settings").upsert({ key: "TCFG", doc: tcfg }, { onConflict: "key" }),
      );
      if (ok) base.tcfg = json;
    }
  }
  // Contacts are saved from the live set only: sample names stay out of the real directory.
  if (st.DIR && st.DMODE === "clean") {
    const contacts = new Map(
      st.DIR.contacts.map((c) => [
        String(c["id"]),
        {
          json: JSON.stringify(c),
          row: {
            id: c["id"],
            name: String(c["name"] ?? ""),
            role: typeof c["role"] === "string" ? c["role"] : null,
            doc: c,
          },
        },
      ]),
    );
    await syncList(base.contacts, contacts, "contacts", "id", {
      add: true,
      change: true,
      remove: admin,
    });
  }
  if (st.DIR) {
    const feedback = new Map(
      st.DIR.feedback.map((f) => [
        String(f["id"]),
        {
          json: JSON.stringify(f),
          row: {
            id: f["id"],
            doc: f,
            ...(typeof f["at"] === "string" ? { created_at: f["at"] } : {}),
          },
        },
      ]),
    );
    await syncList(base.feedback, feedback, "feedback", "id", {
      add: true,
      change: teamAdmin,
      remove: teamAdmin,
    });
  }
  await syncTimeOff(st);
  if (admin) await syncRateCards(st);
}

/**
 * The time this person spent in live versions that are someone else's to change. The version
 * itself is not theirs to save, so those sittings go to their own record beside it.
 */
async function syncViewTime(set: DataSet): Promise<void> {
  if (!ctx || ctx.admin) return;
  const me = ctx;
  for (const doc of Object.values(set.WBK)) {
    const id = String(doc["id"]);
    if (!base.workbooks.live.has(id) || editable("workbooks", "live", doc)) continue;
    const mine = ownViewTime(doc, serverTime.get(id) ?? new Set(), me.self.name);
    const json = JSON.stringify(mine);
    if (json === (base.viewTime.get(id) ?? "[]")) continue;
    const key = { dataset: "live", workbook_id: id, user_id: me.userId };
    const ok = await check(
      mine.length
        ? db
            .from("view_time")
            .upsert({ ...key, entries: mine }, { onConflict: "dataset,workbook_id,user_id" })
        : db.from("view_time").delete().match(key),
    );
    if (ok) base.viewTime.set(id, json);
  }
}

/** A room is published again when its project's publish stamps change; older rooms stay as they are. */
async function syncRooms(st: Store): Promise<void> {
  for (const p of st.PROJ) {
    const pid = String(p["id"]);
    if (!base.projects.live.has(pid) || !editable("projects", "live", p)) continue;
    if (blocked.has(blockKey("projects", "live", pid))) continue;
    const stamp = roomStamp(p);
    if (stamp === null || stamp === base.rooms.get(pid)) continue;
    const made = bridge().roomRows(pid);
    const slug = made[0]?.slug;
    if (!slug) continue;
    const sent = await check(
      db.from("rooms").upsert(
        made.map((r) => ({ ...r, dataset: "live", project_id: pid })),
        { onConflict: "slug,concept" },
      ),
    );
    if (!sent) continue;
    // A renamed client or a new job number moves the room; the old address stops working.
    await check(db.from("rooms").delete().eq("project_id", pid).neq("slug", slug));
    base.rooms.set(pid, stamp);
    roomRefs = roomRefs.filter((r) => r.projectId !== pid);
    for (const r of made) {
      const versionId = String(asDoc(r.body["pub"])["wbId"]);
      roomRefs.push({ slug: r.slug, concept: r.concept, projectId: pid, versionId });
      base.confirmed.set(`${r.slug}|${r.concept}`, JSON.stringify(r.confirmed));
    }
  }
}

/** Confirmed options live with the room; a change made here (undo, carried forward) goes there. */
async function syncConfirmed(set: DataSet): Promise<void> {
  for (const r of roomRefs) {
    const key = `${r.slug}|${r.concept}`;
    const version = set.WBK[r.versionId];
    const project = set.PROJ.find((p) => p["id"] === r.projectId);
    if (!version || !project || !editable("projects", "live", project)) continue;
    const confirmed = asDoc(version["ve"])["confirmed"] ?? null;
    const json = JSON.stringify(confirmed);
    if (json === (base.confirmed.get(key) ?? "null")) continue;
    const ok = await check(
      db.from("rooms").update({ confirmed }).eq("slug", r.slug).eq("concept", r.concept),
    );
    if (ok) base.confirmed.set(key, json);
  }
}

/** The public capacity page: saved again whenever what it shows has changed. */
async function syncCapacity(): Promise<void> {
  const snap = bridge().capSnap();
  if (!snap) return;
  const json = JSON.stringify(snap.doc);
  if (json === base.capacity) return;
  const ok = await check(
    db.from("capacity_page").upsert({ id: true, ...snap }, { onConflict: "id" }),
  );
  if (ok) base.capacity = json;
}

async function sync(): Promise<void> {
  if (!ctx) return;
  syncedSeq = editSeq;
  const st = bridge().get();
  quiet(() => localStorage.setItem(MODE_KEY, st.DMODE));
  for (const { dataset, set } of setsOf(st)) {
    if (!mayWrite(dataset)) continue;
    await syncRecords(dataset, set);
    await syncNotesAndMarks(dataset, set);
    if (dataset === "live") await syncViewTime(set);
    if (dataset === "live") await syncConfirmed(set);
  }
  await syncShared(st);
  // The two public pages are made from the live set, by the prototype's own functions.
  if (st.DMODE === "clean" && !frozen.has("live")) {
    await syncRooms(st);
    await syncCapacity();
  }
  // Every edit made before this save started has been sent.
  if (!editsPending()) touched.clear();
}

// One thing at a time: a save, or taking in someone else's save, never both at once. A save's
// own doorbell is therefore always handled after the save has recorded what it wrote.
let chain: Promise<void> = Promise.resolve();
let working = 0;
let syncWaiting = false;
let localPending = false;
// Edits the person has made (each one calls the prototype's scheduleSave) against the edits a
// save has picked up. Equal means every difference left in memory came from the screens
// themselves: the prototype fills in fields as it draws.
let editSeq = 0;
let syncedSeq = 0;
const editsPending = (): boolean => editSeq !== syncedSeq;

function settle(): void {
  if (working > 0 || localPending) return;
  const st = bridge().get();
  if (st.SAVE.status === "saving") {
    st.SAVE.status = "saved";
    legacy().paintSave();
  }
}

function enqueue(task: () => Promise<void>): Promise<void> {
  working++;
  chain = chain
    .then(task)
    .catch(report)
    .finally(() => {
      working--;
      settle();
    });
  return chain;
}

function queueSync(): void {
  if (syncWaiting) return;
  syncWaiting = true;
  void enqueue(() => {
    syncWaiting = false;
    return sync();
  });
}

/** Everything queued has been sent (used before signing out). */
export function storageIdle(): Promise<void> {
  return chain;
}

// ---------- someone else's saves ----------

interface Bell {
  table: Table;
  op: "save" | "remove";
  rows: { id: string; at?: string }[];
}

/** Does this person have unsaved edits of their own on this record? */
function isDirty(table: Table, d: Dataset, id: string, local: Doc | undefined, st: Store): boolean {
  if (!local) return false;
  const before = base[table][d].get(id);
  if (before === undefined) return true;
  if (passive(d) && !touched.has(blockKey(table, d, id))) return false;
  if (!editsPending() || !editable(table, d, local)) return false;
  if (before === JSON.stringify(local) || toSend(table, d, id, local) === null) return false;
  // An edit is waiting to be saved. It is on the version or project that is open, or on a
  // project changed from a list; other versions only differ by what the screens filled in.
  return table === "projects" || st.S["wbId"] === id;
}

const REMOVED = "Someone else removed what you had open.";
const retries = new Map<string, number>();

async function takeRemote(d: Dataset, bell: Bell): Promise<void> {
  if (!ctx || frozen.has(d)) return;
  const b = bridge();
  const st = b.get();
  const target = setsOf(st).find((x) => x.dataset === d);
  if (!target) return;
  const { set } = target;
  const onScreen = datasetOf(st.DMODE) === d;
  const table = bell.table;
  const find = (id: string): Doc | undefined =>
    table === "projects" ? set.PROJ.find((p) => p["id"] === id) : set.WBK[id];
  let changed = false;

  const forget = (t: Table, id: string): void => {
    base[t][d].delete(id);
    known[t][d].delete(id);
    if (t === "workbooks") lockedDocs[d].delete(id);
    else owners[d].delete(id);
    touched.delete(blockKey(t, d, id));
    changed = true;
  };
  const dropVersion = (id: string): void => {
    Reflect.deleteProperty(set.WBK, id);
    forget("workbooks", id);
  };
  // The prototype cannot draw a version or project that no longer exists.
  const leave = (): void => {
    legacy().home("dash");
    st.S["wbId"] = null;
    st.S["projId"] = null;
    b.setW(null);
    setTimeout(() => notice(REMOVED), 100);
  };
  const versionOpen = (id: string): boolean =>
    onScreen && st.S["layer"] === "wb" && st.S["wbId"] === id;
  const placeVersion = (row: { id: string; doc: Doc; updated_at: string }): void => {
    trackLock(d, row.id, structuredClone(row.doc));
    if (d === "live") {
      const keys = timeKeys(row.doc);
      serverTime.set(row.id, keys);
      // Time kept beside the version stays on it, with this person's sittings not yet sent.
      const before = set.WBK[row.id];
      const mine = before && ctx ? ownViewTime(before, keys, ctx.self.name) : [];
      row.doc = withViewTime(row.doc, [...(viewExtras.get(row.id) ?? []), ...mine]);
    }
    legacy().normW(row.doc);
    set.WBK[row.id] = row.doc;
    if (onScreen && st.W && st.W["id"] === row.id) b.setW(row.doc);
    base.workbooks[d].set(row.id, JSON.stringify(row.doc));
    known.workbooks[d].set(row.id, row.updated_at);
    changed = true;
  };

  if (bell.op === "remove") {
    for (const { id } of bell.rows) {
      const local = find(id);
      if (!local || !base[table][d].has(id)) continue;
      if (isDirty(table, d, id, local, st)) {
        refuse(table, d, id, NEWER);
        continue;
      }
      if (table === "workbooks") {
        if (versionOpen(id)) leave();
        dropVersion(id);
        continue;
      }
      const versions = Object.values(set.WBK)
        .filter((v) => v["pid"] === id)
        .map((v) => String(v["id"]));
      if (versions.some(versionOpen) || (onScreen && st.S["projId"] === id)) leave();
      versions.forEach(dropVersion);
      set.PROJ.splice(set.PROJ.indexOf(local), 1);
      forget("projects", id);
    }
  } else {
    const wanted = bell.rows
      .filter((r) => onRemoteSave(known[table][d].get(r.id), r.at ?? "", false) !== "ignore")
      .map((r) => r.id);
    if (wanted.length === 0) return;
    const res = await db
      .from(table)
      .select("id,doc,updated_at")
      .eq("dataset", d)
      .in("id", wanted)
      .order("seq");
    const arrived = rows<{ id: string; doc: Doc; updated_at: string }>(res);
    for (const row of arrived.map((r) => ({ ...r, doc: outOf(d, r.doc) }))) {
      const local = find(row.id);
      const action = onRemoteSave(
        known[table][d].get(row.id),
        row.updated_at,
        isDirty(table, d, row.id, local, st),
      );
      if (action === "ignore") continue;
      if (action === "keep-mine") {
        refuse(table, d, row.id, NEWER);
        continue;
      }
      if (table === "workbooks") {
        placeVersion(row);
        continue;
      }
      // A project lists its versions, and the prototype draws every one of them: any that
      // are not here yet are fetched first. If one has not reached the server yet, this
      // project waits a moment rather than being drawn with a version missing.
      const listed = Array.isArray(row.doc["wbs"]) ? (row.doc["wbs"] as string[]) : [];
      const missing = listed.filter((id) => !set.WBK[id]);
      if (missing.length) {
        const more = await db
          .from("workbooks")
          .select("id,doc,updated_at")
          .eq("dataset", d)
          .in("id", missing)
          .order("seq");
        const found = rows<{ id: string; doc: Doc; updated_at: string }>(more).map((r) => ({
          ...r,
          doc: outOf(d, r.doc),
        }));
        found.forEach(placeVersion);
        if (found.length < missing.length) {
          const key = blockKey("projects", d, row.id);
          const tries = retries.get(key) ?? 0;
          if (tries < 5) {
            retries.set(key, tries + 1);
            const again: Bell = {
              table: "projects",
              op: "save",
              rows: [{ id: row.id, at: row.updated_at }],
            };
            setTimeout(() => void enqueue(() => takeRemote(d, again)), 800);
          }
          continue;
        }
        retries.delete(blockKey("projects", d, row.id));
      }
      trackOwner(d, row.doc);
      if (local) set.PROJ[set.PROJ.indexOf(local)] = row.doc;
      else set.PROJ.push(row.doc);
      base.projects[d].set(row.id, JSON.stringify(row.doc));
      known.projects[d].set(row.id, row.updated_at);
      changed = true;
    }
  }
  if (changed && onScreen) {
    st.PC.clear();
    legacy().render();
  }
}

/** On joining and after a dropped connection: compare with the server, record by record. */
async function catchUp(d: Dataset): Promise<void> {
  for (const table of ["projects", "workbooks"] as const) {
    const res = await db.from(table).select("id,updated_at").eq("dataset", d);
    const server = rows<{ id: string; updated_at: string }>(res);
    await takeRemote(d, {
      table,
      op: "save",
      rows: server.map((r) => ({ id: r.id, at: r.updated_at })),
    });
    const there = new Set(server.map((r) => r.id));
    const gone = [...known[table][d].keys()].filter((id) => !there.has(id));
    if (gone.length) await takeRemote(d, { table, op: "remove", rows: gone.map((id) => ({ id })) });
  }
}

function listen(d: Dataset): void {
  db.channel(`hub:${d}`, { config: { private: true } })
    .on("broadcast", { event: "change" }, (message) => {
      const bell = message["payload"] as Bell | undefined;
      if (!bell || !Array.isArray(bell.rows)) return;
      if (bell.table !== "projects" && bell.table !== "workbooks") return;
      void enqueue(() => takeRemote(d, bell));
    })
    .subscribe((status) => {
      // Doorbells rung before the channel joined, or while it was down, are not replayed.
      if (status === "SUBSCRIBED") void enqueue(() => catchUp(d));
    });
}

// ---------- deck PDFs: the prototype's deckPut / deckGet / deckDel, on the decks bucket ----------

function installDecks(): void {
  const w = legacy();
  const b = bridge();
  // Ids repeat between the sample and live sets, so each set has its own folder.
  const path = (id: string): string => `${datasetOf(b.get().DMODE)}/${id}.pdf`;
  const bucket = () => db.storage.from("decks");
  // In a set this person does not save, a PDF stays on the screen only, as the prototype
  // already keeps it in memory.
  const practice = (): boolean => !mayWrite(datasetOf(b.get().DMODE));
  w.deckPut = async (id, buf) => {
    if (practice()) return;
    const { error } = await bucket().upload(
      path(id),
      new Blob([buf], { type: "application/pdf" }),
      {
        upsert: true,
        cacheControl: "0",
        contentType: "application/pdf",
      },
    );
    if (error) {
      console.error(error);
      notice("The PDF could not be saved. It stays on this screen until you reload.");
    }
  };
  w.deckGet = async (id) => {
    const cache = b.get().DECKS;
    const hit = cache[id];
    if (hit) return hit;
    // A fresh signed link each time: the browser must not answer from an older copy of a
    // file that has since been replaced or removed.
    const link = await bucket().createSignedUrl(path(id), 60);
    if (link.error || !link.data) return null;
    const file = await fetch(link.data.signedUrl, { cache: "no-store" });
    if (!file.ok) return null;
    const made = { buf: await file.arrayBuffer() };
    cache[id] = made;
    return made;
  };
  w.deckDel = async (id) => {
    Reflect.deleteProperty(b.get().DECKS, id);
    if (practice()) return;
    const { error } = await bucket().remove([path(id)]);
    if (error) console.error(error);
  };
}

/** Every record in memory that is on the server and is someone else's to change. */
function foreignRecords(
  visit: (table: Table, d: Dataset, id: string, doc: Doc, open: boolean) => void,
): void {
  const st = bridge().get();
  const onScreen = datasetOf(st.DMODE);
  for (const { dataset, set } of setsOf(st)) {
    const see = (table: Table, doc: Doc): void => {
      const id = String(doc["id"]);
      if (!base[table][dataset].has(id) || editable(table, dataset, doc)) return;
      if (blocked.has(blockKey(table, dataset, id))) return;
      visit(table, dataset, id, doc, dataset === onScreen && st.S["wbId"] === id);
    };
    set.PROJ.forEach((p) => see("projects", p));
    Object.values(set.WBK).forEach((v) => see("workbooks", v));
  }
}

// How many draws of the prototype's are under way (they do not nest in practice).
let drawing = 0;
// The version that was on screen the last time the prototype drew.
let drawnVersion: string | null = null;

function absorbForeign(): void {
  foreignRecords((table, d, id, doc) => base[table][d].set(id, JSON.stringify(doc)));
}

/** The sample records an admin has not edited, while the sample set is the one in memory. */
function sampleRecords(
  visit: (table: Table, id: string, doc: Doc, opening: boolean) => void,
): void {
  const st = bridge().get();
  const target = setsOf(st).find((x) => x.dataset === "sample");
  if (!target) return;
  const onScreen = datasetOf(st.DMODE) === "sample";
  const see = (table: Table, doc: Doc): void => {
    const id = String(doc["id"]);
    if (!base[table].sample.has(id) || touched.has(blockKey(table, "sample", id))) return;
    // A version being opened is brought up to date by the prototype before it is drawn.
    visit(table, id, doc, onScreen && st.S["wbId"] === id && drawnVersion !== id);
  };
  target.set.PROJ.forEach((p) => see("projects", p));
  Object.values(target.set.WBK).forEach((v) => see("workbooks", v));
}

// For an admin in the sample set: the records that matched the saved copy before a draw.
// Whatever differs on them after it was filled in by the draw, not by the admin.
let cleanBeforeDraw: { table: Table; id: string; doc: Doc }[] = [];

function beforeDraw(): void {
  cleanBeforeDraw = [];
  if (!ctx?.admin || bridge().get().DMODE !== "sample") return;
  sampleRecords((table, id, doc) => {
    if (base[table].sample.get(id) === JSON.stringify(doc))
      cleanBeforeDraw.push({ table, id, doc });
  });
}

function afterDraw(): void {
  for (const { table, id, doc } of cleanBeforeDraw)
    if (!touched.has(blockKey(table, "sample", id)))
      base[table].sample.set(id, JSON.stringify(doc));
  cleanBeforeDraw = [];
}

/** Called as the prototype asks to save: which sample records has this admin really changed? */
function adminSampleEdits(): void {
  sampleRecords((table, id, doc, opening) => {
    const before = base[table].sample.get(id) ?? "";
    const now = JSON.stringify(doc);
    if (before === now) return;
    const sameButTime = withoutTime(JSON.parse(before) as Doc) === withoutTime(doc);
    if (drawnOrEdit(before, now, sameButTime, !opening) === "edit")
      touched.add(blockKey(table, "sample", id));
    else base[table].sample.set(id, now);
  });
}

/** Called as the prototype asks to save: has this person just changed someone else's record? */
function foreignEdits(): void {
  let refused = false;
  foreignRecords((table, d, id, doc, open) => {
    // Of the versions only the open one can have been edited, and only once it has been
    // drawn: opening a version makes the prototype bring its deal record up to date and ask
    // to save, before anyone has touched it.
    if (table === "workbooks" && !(open && drawnVersion === id)) return;
    const before = JSON.parse(base[table][d].get(id) ?? "{}") as Doc;
    // Time this person spent looking at it is logged on it by the prototype; not an edit.
    if (withoutTime(before) === withoutTime(doc)) return;
    blocked.add(blockKey(table, d, id));
    refused = true;
  });
  // After the prototype's own message for the action, which would otherwise replace this one.
  if (refused) setTimeout(() => notice(DENIED), 400);
}

/** After the legacy scripts run, before their first render. */
export function installStorage(): void {
  const w = legacy();
  if (!ctx) {
    if (failed) setTimeout(() => w.toast(NOT_LOADED), 600);
    return;
  }
  const b = bridge();
  let st = b.get();
  // What load() took in must be what was written; otherwise nothing is sent.
  if (st.DMODE !== ctx.mode || st.PROJ.map((p) => String(p["id"])).join(",") !== writtenIds) {
    console.error("Legacy state does not match the database copy; saving is off.");
    ctx = null;
    setTimeout(() => w.toast(NOT_LOADED), 600);
    return;
  }
  // Until an admin has saved the sample set, it is the prototype's own generated data; the
  // first admin to open it saves it.
  if (ctx.mode === "sample") {
    if (!hadSampleProjects) b.fresh();
    else b.repair();
    st = b.get();
  }

  // Everyone's saved photo shows wherever the prototype draws a face: it looks at the team
  // record first, then at its own built-in photos. A person without a saved photo keeps
  // whatever their team or contact record has.
  for (const t of st.TEAM) {
    const name = String(t["name"]);
    const photo = profilePhotos.get(name);
    if (!photo) continue;
    ownAvatar.set(name, t["avatar"]);
    t["avatar"] = photo;
  }
  for (const [name, photo] of profilePhotos) st.AVATARS[name] = photo;

  // Baselines are taken from memory, after load() has normalised each record, so that only
  // real edits are sent later (a normalised copy of an issued version must not be re-sent).
  for (const { dataset, set } of setsOf(st)) {
    for (const p of set.PROJ) {
      const id = String(p["id"]);
      if (known.projects[dataset].has(id)) base.projects[dataset].set(id, JSON.stringify(p));
    }
    for (const [id, doc] of Object.entries(set.WBK)) {
      if (known.workbooks[dataset].has(id)) base.workbooks[dataset].set(id, JSON.stringify(doc));
    }
    if (base.marks[dataset] !== undefined) {
      const notes = set.NOTES ?? [];
      base.marks[dataset] = JSON.stringify({
        doc: asDoc(set.MARKS)[ctx.self.key] ?? {},
        read: notes.filter((n) => n["read"] === true).map((n) => String(n["id"])),
      });
    }
  }
  st.TEAM.forEach((t, i) => {
    if (base.team.has(String(t["name"])))
      base.team.set(String(t["name"]), JSON.stringify([i, teamDoc(t)]));
  });
  if (ctx.mode === "clean") liveDir = st.DIR;
  else b.setDir(null, liveDir?.feedback ?? null);
  liveDir?.contacts.forEach((c) => base.contacts.set(String(c["id"]), JSON.stringify(c)));
  liveDir?.feedback.forEach((f) => base.feedback.set(String(f["id"]), JSON.stringify(f)));
  if (base.tcfg !== undefined) {
    const { ooo: _ooo, ...tcfg } = st.TCFG;
    base.tcfg = JSON.stringify(tcfg);
  }
  base.draft = JSON.stringify({ draft: st.RCS.draft, log: st.RCS.log });
  // The capacity link needs a token that everyone shares; the prototype makes one the first
  // time it is asked. Made after the copy above was taken, so the first save sends it.
  if (ctx.teamAdmin) b.capToken();

  const scheduleSave = w.scheduleSave;
  // Someone else's records, for an estimator. What the screens fill in while drawing one is
  // not an edit, so after every draw it becomes the copy to compare against. An edit is a
  // change that is there when the prototype asks to save; the person is told it will not be.
  // For an admin the same holds in the sample set, for every record in it: opening or
  // looking at a sample version saves nothing; only a change the admin made does.
  const admin = ctx.admin;
  const render = w.render;
  w.render = () => {
    const outer = drawing === 0;
    if (outer) marksBefore();
    if (outer && admin) beforeDraw();
    drawing++;
    try {
      render();
    } finally {
      drawing--;
    }
    if (!outer) return;
    marksAfter();
    if (admin) afterDraw();
    else absorbForeign();
    const now = b.get().S;
    drawnVersion = now["layer"] === "wb" && typeof now["wbId"] === "string" ? now["wbId"] : null;
  };
  w.scheduleSave = () => {
    localPending = true;
    editSeq++;
    // While the prototype is drawing, a request to save is its own doing (it brings a deal
    // record up to date, or logs time), never the person's; what it filled in is taken as the
    // copy to compare against once the draw is done.
    if (ctx && drawing === 0) {
      if (ctx.admin) adminSampleEdits();
      else foreignEdits();
    }
    scheduleSave();
  };

  const saveNow = w.saveNow;
  w.saveNow = () => {
    localPending = false;
    saveNow();
    // "Saved" shows once the database has it, not when the browser copy is written.
    const save = b.get().SAVE;
    if (save.status === "saved") {
      save.status = "saving";
      w.paintSave();
    }
    queueSync();
  };

  // Reset is a walkthrough tool: it must not wipe what the whole team has saved.
  const resetAll = w.resetAll;
  w.resetAll = () => {
    const now = b.get();
    const armed = now.armed;
    if (armed) frozen.add(datasetOf(now.DMODE));
    resetAll();
    if (armed) w.toast("Reset in this browser only. Reload to bring back what is saved.");
  };

  // Time off and the directory belong to the live set only; they must not travel between
  // the two sets.
  const setDataMode = w.setDataMode;
  w.setDataMode = (mode) => {
    const before = b.get();
    if (before.DMODE === mode) return;
    if (before.DMODE === "clean" && Array.isArray(before.TCFG["ooo"]))
      liveOoo = before.TCFG["ooo"] as Doc[];
    if (before.DMODE === "clean") liveDir = before.DIR;
    else if (!liveDir && before.DIR?.feedback.length)
      liveDir = { contacts: [], feedback: before.DIR.feedback };
    setDataMode(mode);
    if (mode === "clean") b.setDir(liveDir, null);
    else b.setDir(null, liveDir?.feedback ?? null);
    const tcfg = b.get().TCFG;
    if (mode === "clean") tcfg["ooo"] = liveOoo;
    else Reflect.deleteProperty(tcfg, "ooo");
    // Said after the prototype's own message for the switch, in its place.
    if (mode === "sample" && ctx && !maySave("sample", ctx.admin)) w.toast(PRACTICE);
  };

  installDecks();
  // The legacy button stays unchanged; the shared value is saved before its success message.
  const setInvAt = w.setInvAt;
  w.setInvAt = () => {
    if (!ctx?.admin) return;
    const date = todayIn(new Date());
    void enqueue(async () => {
      if (
        await check(
          db.from("settings").upsert({ key: INVENTORY_KEY, doc: { date } }, { onConflict: "key" }),
        )
      ) {
        sharedInventory = date;
        setInvAt();
      }
    });
  };
  const refreshInventory = () => {
    if (document.visibilityState !== "visible") return;
    void enqueue(async () => {
      const result = await db.from("settings").select("doc").eq("key", INVENTORY_KEY);
      const date = inventoryDate(rows<{ doc: Doc }>(result)[0]?.doc["date"]);
      if (date === sharedInventory) return;
      sharedInventory = date;
      if (date) localStorage.setItem(INVENTORY_KEY, date);
      else localStorage.removeItem(INVENTORY_KEY);
      w.render();
    });
  };
  // One check per document, also on returning to a tab; no session or table data is broadcast.
  const inventoryTimer = window.setInterval(refreshInventory, 15000);
  document.addEventListener("visibilitychange", refreshInventory);
  window.addEventListener(
    "pagehide",
    () => {
      clearInterval(inventoryTimer);
      document.removeEventListener("visibilitychange", refreshInventory);
    },
    { once: true },
  );
  (ctx.admin ? DATASETS : (["live"] as Dataset[])).forEach(listen);
  // Leaving while a save is still on its way would lose it; the browser asks first.
  window.addEventListener("beforeunload", (event) => {
    if (working > 0) event.preventDefault();
  });
  // Sends the generated sample set on an admin's first visit to it; otherwise nothing to send.
  st.SAVE.status = "saving";
  queueSync();
}
