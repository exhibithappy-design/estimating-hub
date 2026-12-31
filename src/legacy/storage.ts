import {allPages,loadLightWorkbooks,pagedQuery} from '@/lib/past-summary';
import {rebuildPast} from './past-rebuild';
// Storage for the legacy screens, on Lovable Cloud.
// The prototype keeps everything in one browser entry (eh-pw-v3-state-11) that load() reads
// and saveNow() writes. Before its scripts run, that entry is written from the database in
// the same shape; after they run, saveNow() is wrapped so each save also sends the records
// that changed. Nothing in public/legacy is edited. With no session none of
// this is active: the sign-in screen is all there is.
import type { SupabaseClient } from "@supabase/supabase-js";

import { supabase } from "@/integrations/supabase/client";

import { newlyAssigned } from "@/lib/app-email-rules";
import { liveStatuses, putStatus, sameEmail, type TeamStatus } from "@/lib/team-rules";

import type { HubUser, SessionState } from "./auth-rules";
import { tellApproval, tellAssigned, tellRoomPublished } from "./emails";
import {
  visibleProject,
  buildBlob,
  adminOnlyNote,
  buildNotes,
  clearedAt,
  clearedNote,
  buildRCS,
  buildTc,
  buildTimeOff,
  datasetOf,
  diff,
  drawnOrEdit,
  hideSampleNow,
  hubDoc,
  packInventories,
  isTcKey,
  listSaves,
  liveTeamPhotos,
  maySave,
  oneList,
  notePersonEdits,
  keepDirtyOnRemoval,
  onRemoteSave,
  otherDataset,
  ownViewTime,
  projectRow,
  readList,
  removedByPerson,
  seedId,
  roomStamp,
  sampleShift,
  saveOutcome,
  shiftDates,
  sortOrderFix,
  startMode,
  tcRows,
  timeKeys,
  timeOffRow,
  withUnsaved,
  withViewTime,
  workbookRow,
  workbookStatus,
  type Dataset,
  type Mode,
  type RateCardRow,
  type SetData,
  type Tracked,
  loadFailureNotice,
  loadFailureOf,
  type LoadFailure,
} from "./storage-rules";
import { todayIn } from "./today";

const STORE_KEY = "eh-pw-v3-state-11"; // the prototype's STORE_KEY
const LOCAL_KEY = "eh-pw-v3-state-11.local"; // the browser-only copy, set aside while signed in
const OWNER_KEY = "eh-cloud-owner";
// The old monthly "inventory refreshed" date: no longer shown, and its row is left where it is.
const INVENTORY_KEY = "eh-inv-at";
// What the prototype reads: the last ExhibitForce sync, and proposal names reviewed in the Hub.
const EF_KEY = "eh-ef-sync";
const NAMES_KEY = "eh-pnames";
const CAP_KEY = "eh-cap-at";
// Hub settings for the whole team (timer idle limit, review cadences, hide sample data): one live row.
const HUB_KEY = "eh-hub-cfg";
/** The rate card whose inventory the sample set keeps (recorded by the ExhibitForce sync). */
let sharedHub: Doc = {};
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
const NEWER_SHARED =
  "Someone else changed that since you opened this page. Reload to see theirs. Your change to it was not saved.";
const ADMIN_REMOVES = "Only an admin can remove that. It is still saved.";
const MANY_GONE =
  "Several saved items disappeared from this page at once. Nothing was removed from Lovable Cloud. Reload to see them.";
// How long the first load may take before the page stops and says so.
const LOAD_TIMEOUT = 30_000;
// Marks a request as a person removing something in the app; the database refuses any other delete.
const PERSON_DELETE = "estimating-hub-person-delete";

// The generated client is typed per table; the adapter moves whole JSON documents.
const db = supabase as unknown as SupabaseClient;

type Doc = Record<string, unknown>;
type Table = "projects" | "workbooks";

/** The prototype's directory: contacts, feedback, and its other settings (timeline, rewards). */
interface Dir {
  contacts: Doc[];
  feedback: Doc[];
  [key: string]: unknown;
}

/** What the prototype shares between its screens besides shows: one of these per data set. */
interface Shared {
  TEAM: Doc[];
  DIR: Dir | null;
  TCFG: Doc;
  tc: Doc | undefined;
}

interface DataSet {
  PROJ: Doc[];
  WBK: Record<string, Doc>;
  NOTES: Doc[] | null;
  MARKS: Record<string, unknown> | null;
}

interface Store extends DataSet {
  RCS: { versions: Doc[]; draft: unknown; log: unknown[]; tc?: Doc };
  TEAM: Doc[];
  DIR: Dir | null;
  DMODE: Mode;
  ALT: DataSet | null;
  TCFG: Doc;
  W: Doc | null;
  S: Doc;
  SAVE: { status: string };
  DECKS: Record<string, { buf: ArrayBuffer } | undefined>;
  PC: Map<string, unknown>;
  AVATARS: Record<string, string>;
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
  init: () => void;
  setShared: (shared: Shared) => void;
  team0: () => Doc[];
  fresh: () => void;
  repair: () => boolean;
  roomRows: (projectId: string) => RoomRow[];
  dealAsk: () => { id: string; quoted: number; lowest: number; note: string } | null;
}

interface LegacyWindow {
  __ehStore?: Bridge;
  // The state load() takes in while signed in, and the mark that saveNow() keeps no browser copy.
  __ehState?: string;
  __ehCloud?: boolean;
  saveNow: () => void;
  scheduleSave: () => void;
  paintSave: () => void;
  resetGo: () => void;
  setDataMode: (mode: Mode) => void;
  render: () => void;
  home: (page: string) => void;
  hubCfgSet: (patch: Doc) => void;
  notify: (kind: string, text: string, link: unknown) => void;
  normW: (w: Doc) => void;
  toast: (message: string) => void;
  deckPut: (id: string, buf: ArrayBuffer) => Promise<void>;
  deckGet: (id: string) => Promise<{ buf: ArrayBuffer } | null>;
  deckDel: (id: string) => Promise<void>;
  openRef: (key: string) => void;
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
  viewTime: new Map<string, string>(),
  versions: new Set<string>(),
  // Published proposal rooms: what was last published per project, and each room's
  // confirmed options as the server last had them.
  rooms: new Map<string, string>(),
  confirmed: new Map<string, string>(),
  draft: "",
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
// Reset is on its way to loading the stored sample set again: nothing more is sent from this
// page, and the page that follows saves as usual.
let leaving = false;
// Set for the page that follows a Reset, so it can say what happened.
const RESET_KEY = "eh-hub-reset";

let ctx: Ctx | null = null;
let failed: LoadFailure | null = null;

class LoadTimeout extends Error {
  constructor() {
    super("Loading from Lovable Cloud timed out");
  }
}
// The stored sample set reads as of SAMPLE_DAY; it is shown moved forward to today, and moved
// back by the same days when an admin saves it. The stored rows never change because of it.
let sampleDays = 0;
const outOf = <T>(d: Dataset, doc: T): T => (d === "sample" ? shiftDates(doc, sampleDays) : doc);
const backTo = <T>(d: Dataset, doc: T): T => (d === "sample" ? shiftDates(doc, -sampleDays) : doc);
// Everyone's saved profile photo, by name. A team record shows it in place of its own photo,
// which is what gets saved (see teamDoc).
let profilePhotos = new Map<string, string>();
const ownAvatar = new WeakMap<Doc, unknown>();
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
// Team, contacts and settings as the database holds them, per data set, and the objects the
// prototype works on for each set once it has been on screen.
interface LoadedShared {
  team: { id: string; doc: Doc }[];
  contacts: Doc[];
  tcfg: Doc | undefined;
  extra: Doc | undefined;
  tc: Doc | undefined;
}
const noShared = (): LoadedShared => ({
  team: [],
  contacts: [],
  tcfg: undefined,
  extra: undefined,
  tc: undefined,
});
const loaded: PerSet<LoadedShared> = { sample: noShared(), live: noShared() };
const stash: PerSet<Shared | null> = { sample: null, live: null };
// Feedback as loaded; it is one list, shown with whichever data set is on screen.
let loadedFeedback: Doc[] = [];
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
  if(serverDoc["_summary"])return;
  if (workbookStatus(serverDoc) === "draft") lockedDocs[d].delete(id);
  else lockedDocs[d].set(id, serverDoc);
}

/** A saved change of a live show's estimator: the new estimator is told by email. */
function ownerSaved(d: Dataset, project: Doc): void {
  const id = String(project["id"]);
  if (d === "live" && !project["past"] && !project["basedOn"] && ctx && newlyAssigned(owners[d].get(id), project["est"], ctx.self.name))
    tellAssigned(id);
  trackOwner(d, project);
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
  if(local["_summary"])return null;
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

/**
 * Signed in: the browser-only copy is set aside under the owner marker, and nothing from the
 * database is kept in the browser's storage. A copy an earlier signed-in page left is removed.
 * None of this may stop the page loading; storage can be full or blocked.
 */
function setAsideLocal(userId: string): void {
  if (read(OWNER_KEY) !== null) {
    // The marker says the entry held a database copy: it goes, and the marker follows the person.
    quiet(() => localStorage.removeItem(STORE_KEY));
    quiet(() => localStorage.setItem(OWNER_KEY, userId));
    return;
  }
  // Marker first. Without it the browser-only copy stays where it is, untouched.
  let marked = false;
  quiet(() => {
    localStorage.setItem(OWNER_KEY, userId);
    marked = true;
  });
  if (!marked) return;
  const local = read(STORE_KEY);
  quiet(() => localStorage.removeItem(LOCAL_KEY));
  quiet(() => localStorage.removeItem(STORE_KEY));
  if (local !== null) quiet(() => localStorage.setItem(LOCAL_KEY, local));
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
    states,
    names,
  ] = await Promise.all([
    allPages(o=>db.from("projects").select("dataset,id,doc,updated_at").is("deleted_at",null).in("dataset",sets).order("dataset").order("id").range(o,o+199)),
    loadLightWorkbooks(db,sets,undefined,rebuildPast),
    pagedQuery<any>(db
      .from("rate_cards")
      .select("id,version,status,published_at,published_by,note,doc,meta")
      .order("updated_at")),
    pagedQuery<any>(db.from("team").select("dataset,id,doc,sort_order,updated_at").order("sort_order")),
    pagedQuery<any>(db.from("contacts").select("dataset,id,doc,updated_at").order("seq")),
    pagedQuery<any>(db
      .from("feedback")
      .select("id,doc,updated_at")
      .order("created_at", { ascending: false })
      .order("seq", { ascending: false })),
    pagedQuery<any>(db
      .from("notifications")
      .select("dataset,id,doc")
      .in("dataset", sets)
      .order("created_at", { ascending: false })
      .order("seq")
      .limit(400)),
    pagedQuery<any>(db.from("user_marks").select("dataset,doc,read_notes").eq("user_id", userId)),
    pagedQuery<any>(db.from("settings").select("dataset,key,doc,updated_at").order("seq")),
    pagedQuery<any>(db.from("time_off").select("id,doc").order("created_at").order("id")),
    pagedQuery<any>(db.from("time_off_reasons").select("time_off_id,reason")),
    pagedQuery<any>(db.from("view_time").select("workbook_id,user_id,entries").eq("dataset", "live")),
    pagedQuery<any>(db
      .from("rooms")
      .select("slug,concept,project_id,confirmed,at:body->pub->>at,version_id:body->pub->>wbId")),
    pagedQuery<any>(db.from("sync_state").select("key,doc").in("key", ["exhibitforce", "capacity", "capacity_sample"])),
    pagedQuery<any>(db.from("proposal_names").select("id,doc")),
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
  const markRows = rows<{ dataset: Dataset; doc: unknown; read_notes: unknown }>(marks);
  const rateRows = rows<RateCardRow & { id: string }>(rates);
  type SharedRow = { dataset: Dataset; doc: Doc; updated_at: string };
  const teamRows = rows<SharedRow & { id: string; sort_order: number }>(team);
  const contactRows = rows<SharedRow & { id: string }>(contacts);
  const feedbackRows = rows<{ id: string; doc: Doc; updated_at: string }>(feedback);
  const settingRows = rows<SharedRow & { key: string }>(settings);
  // Small browser copies the prototype reads. One that does not fit is gone without.
  quiet(() => localStorage.removeItem(INVENTORY_KEY));
  const stateRows = rows<{ key: string; doc: Doc | null }>(states);
  const ef = stateRows.find((r) => r.key === "exhibitforce")?.doc ?? null;
  quiet(() => localStorage.setItem(EF_KEY, JSON.stringify(ef ?? {})));
  const capAt = JSON.stringify({
    live: stateRows.find((r) => r.key === "capacity")?.doc?.["at"] ?? null,
    sample: stateRows.find((r) => r.key === "capacity_sample")?.doc?.["at"] ?? null,
  });
  quiet(() => localStorage.setItem(CAP_KEY, capAt));
  const nameDocs = JSON.stringify(
    Object.fromEntries(rows<{ id: string; doc: Doc }>(names).map((r) => [r.id, r.doc])),
  );
  quiet(() => localStorage.setItem(NAMES_KEY, nameDocs));
  sharedHub = hubDoc(settingRows.find((r) => r.dataset === "live" && r.key === HUB_KEY)?.doc);
  quiet(() => localStorage.setItem(HUB_KEY, JSON.stringify(sharedHub)));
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
    PROJ.splice(0,PROJ.length,...PROJ.map(p=>visibleProject(p,WBK)));
    const mine = markRows.find((r) => r.dataset === d);
    const readIds = mine
      ? new Set(Array.isArray(mine.read_notes) ? (mine.read_notes as string[]) : [])
      : null;
    cleared[d] = clearedAt(Array.isArray(mine?.read_notes) ? (mine.read_notes as unknown[]) : []);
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
  const mode: Mode = startMode(saved, sharedHub["hideSample"] === true);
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
  // Team and settings: each data set has its own rows. The cross-department people are one
  // live list, shown with both sets. What the server holds is remembered per row, so a later
  // save can tell a row it knows from one it never had.
  tracks.clear();
  for (const d of DATASETS) {
    const mine = settingRows.filter((r) => r.dataset === d && r.key !== INVENTORY_KEY && r.key !== HUB_KEY);
    const members = teamRows.filter((r) => r.dataset === d);
    const people = contactRows.filter((r) => r.dataset === "live");
    loaded[d] = {
      team: members.map((r) => ({ id: r.id, doc: r.doc })),
      contacts: people.map((r) => r.doc),
      tcfg: mine.find((r) => r.key === "TCFG")?.doc,
      extra: mine.find((r) => r.key === "DIR")?.doc,
      tc: buildTc(mine),
    };
    teamOrder[d].clear();
    for (const r of members) {
      track(d, "team").cloud.set(r.id, r.updated_at);
      teamOrder[d].set(r.id, r.sort_order);
    }
    for (const r of people) track("live", "contacts").cloud.set(r.id, r.updated_at);
    for (const r of mine) track(d, "settings").cloud.set(r.key, r.updated_at);
  }
  for (const r of feedbackRows) track("live", "feedback").cloud.set(r.id, r.updated_at);
  for (const e of liveOoo) track("live", "timeOff").cloud.set(String(e["id"]), "saved");
  loadedFeedback = feedbackRows.map((r) => r.doc);
  const here = loaded[datasetOf(mode)];
  const TCFG = mode === "clean" ? { ...(here.tcfg ?? { weekHrs: 30 }), ooo: liveOoo } : here.tcfg;
  if (here.tc) RCS["tc"] = here.tc;

  for (const r of projectRows) {
    known.projects[r.dataset].set(r.id, r.updated_at);
    trackOwner(r.dataset, r.doc);
  }
  for (const r of workbookRows) {
    known.workbooks[r.dataset].set(r.id, r.updated_at);
    // r.doc is not the object the prototype gets: load() parses its own copy from the entry.
    if(!r.doc["_summary"])trackLock(r.dataset, r.id, r.doc);
    if (r.dataset === "live") serverTime.set(r.id, timeKeys(r.doc));
  }
  for (const r of noteRows) base.notes[r.dataset].add(r.id);
  for (const r of markRows) base.marks[r.dataset] = "";
  hadSampleProjects = projectRows.some((r) => r.dataset === "sample");
  writtenIds = current.PROJ.map((p) => String(asDoc(p)["id"])).join(",");

  ctx = {
    userId,
    self: state.self,
    admin,
    teamAdmin: admin || state.self.role === "Team lead",
    mode,
  };
  return JSON.stringify(
    buildBlob({
      RCS: packInventories(RCS),
      mode,
      current: { PROJ: current.PROJ, WBK: current.WBK, NOTES: current.NOTES, MARKS: current.MARKS },
      alt,
      TEAM: here.team.length ? here.team.map((r) => r.doc) : null,
      // The directory's people are the live list in both sets. With none saved, the prototype
      // builds one from the live shows (not saved until a person changes it); the sample set
      // never builds its own, so its shows' other names stay plain text on the job.
      DIR:
        mode === "sample" || here.contacts.length || here.extra
          ? { contacts: here.contacts, feedback: loadedFeedback, ...here.extra }
          : null,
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
    const blob = await Promise.race([
      fetchState(state, userId),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new LoadTimeout()), LOAD_TIMEOUT),
      ),
    ]);
    setAsideLocal(userId);
    // Handed to load() in memory: the whole state is too large for a phone's storage, and
    // saveNow() keeps no browser copy while this mark is set.
    const w = window as unknown as LegacyWindow;
    w.__ehState = blob;
    w.__ehCloud = true;
  } catch (error) {
    console.error(error);
    ctx = null;
    failed = loadFailureOf(error instanceof LoadTimeout);
    restoreLocal();
  }
}

// What the two public pages are made from, built by the prototype's own functions from the
// live set. Only named fields leave: no prices on the capacity page, no reasons for time off,
// and of a version only what its published room draws.
const PUBLIC_BRIDGE =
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
      " DMODE: DMODE, ALT: ALT, TCFG: TCFG, W: W, S: S, SAVE: SAVE, DECKS: DECKS, PC: PC, AVATARS: AVATARS }; }," +
      " setW: function (w) { W = w; }," +
      // Everything the prototype makes for itself the first time it is asked: the directory
      // from the shows, timeline and rewards settings, the T&C seed, the capacity link's token.
      " init: function () { dirInit(); tlCfg(); rwCfg(); tcStore(); capCfg(); }," +
      " setShared: function (s) { TEAM = s.TEAM; DIR = s.DIR; TCFG = s.TCFG; if (s.tc) RCS.tc = s.tc; else delete RCS.tc; }," +
      // The prototype's own starting team, as load() leaves it.
      " team0: function () { var t = JSON.parse(JSON.stringify(TEAM0)); t.forEach(function (x) {" +
      " if (x.name === 'Melissa Hengst') { x.access = 'Admin'; x.adm2 = true; }" +
      " if (x.name === 'Naomi Maggio') { if (x.role === 'Estimator') x.role = 'Senior Estimator'; x.sr2 = true; } }); return t; }," +
      " fresh: function () { var d = freshData(); PROJ = d.PROJ; WBK = d.WBK; NOTES = seedNotes(); MARKS = null; route(); }," +
      // A first save of the sample set that was cut short left versions missing; the prototype
      // generates the same set again and the missing ones are put back, in its order.
      " repair: function () { var missing = PROJ.some(function (p) { return p.wbs.some(function (id) { return !WBK[id]; }); });" +
      " if (!missing) return false; var d = freshData(), o = {};" +
      " Object.keys(d.WBK).forEach(function (id) { o[id] = WBK[id] || d.WBK[id]; });" +
      " Object.keys(WBK).forEach(function (id) { if (!(id in o)) o[id] = WBK[id]; });" +
      " WBK = o; if (!NOTES || !NOTES.length) NOTES = seedNotes(); route(); return true; }," +
      PUBLIC_BRIDGE +
      // The open live draft, when its price is below the month's lowest and a reason is
      // written: the Deal step's own numbers (its "Below the lowest price" rule).
      ", dealAsk: function () { if (DMODE !== 'clean' || S.layer !== 'wb' || !W || lock()) return null;" +
      " try { var R = compute(), D = dealWindow(R, dealQuote(R)), note = String((W.deal || {}).note || '').trim();" +
      " if (!D || !note || !(R.main.sub < D.floor - 0.5)) return null;" +
      " return { id: W.id, quoted: r2(R.main.sub), lowest: r2(D.floor), note: note }; } catch (e) { return null; } }" +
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

const mayWrite = (d: Dataset): boolean => !!ctx && !leaving && maySave(d, ctx.admin);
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
    else ownerSaved(d, JSON.parse(json) as Doc);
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
    else ownerSaved(d, doc);
  } else refuse(table, d, id, outcome === "not-allowed" ? DENIED : NEWER);
}

async function removeRecords(table: Table, d: Dataset, ids: string[]): Promise<void> {
  for (const id of ids) {
    const res = await db
      .from(table)
      .delete()
      .eq("dataset", d)
      .eq("id", id)
      .setHeader("x-client-info", PERSON_DELETE)
      .select("id");
    if (res.error) explain(table, d, id, res.error);
    else if ((res.data as unknown[]).length === 0 && known[table][d].has(id)) {
      // Not removed: either already gone, or not ours to remove. Either way stop asking.
      const still = await db.from(table).select("id").eq("dataset", d).eq("id", id);
      if (!still.error && (still.data as unknown[]).length) notice(DENIED);
    }
    base[table][d].delete(id);
    known[table][d].delete(id);
    gone[table][d].delete(id);
  }
}

async function syncRecords(d: Dataset, set: DataSet): Promise<void> {
  const collect = (table: Table, docs: Doc[]) => {
    const now = new Map(docs.map((doc) => [String(doc["id"]), { doc, json: JSON.stringify(doc) }]));
    const changes = diff(base[table][d], new Map([...now].map(([id, x]) => [id, x.json])));
    const open = (id: string): boolean => !blocked.has(blockKey(table, d, id));
    const item = (id: string) => {
      const x = now.get(id);
      return x && !x.doc["_summary"] ? [{ id, doc: x.doc, json: x.json }] : [];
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
      // A record this page holds no more is removed from the database only when a person
      // removed it here (see look); a page that merely lacks it never removes it.
      removed: changes.removed.filter(open).filter((id) => gone[table][d].has(id)),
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
// When this person last pressed Clear all, per data set, and how many notifications were in
// the panel at the last look: a panel that had some and now has none was cleared.
const cleared = perSet<string | null>(() => null);
const noteCount = perSet(() => 0);
// Admin-only notifications someone else caused (an estimator's feedback): saved to live for
// the admins, whichever set was on screen, and never shown to the person who caused them.
const hiddenNotes: Doc[] = [];

async function sendHiddenNotes(): Promise<void> {
  const notes = hiddenNotes.splice(0);
  if (!notes.length) return;
  // A plain insert: the sender may not read these rows, and an insert that names a conflict
  // rule is checked against the read policy too, so it would be refused.
  const { error } = await db.from("notifications").insert(
    notes.map((n) => ({
      dataset: "live",
      id: n["id"],
      created_at: typeof n["at"] === "string" ? n["at"] : new Date().toISOString(),
      kind: typeof n["kind"] === "string" ? n["kind"] : null,
      target: n["link"] ? JSON.stringify(n["link"]) : null,
      doc: n,
    })),
  );
  // 23505: already saved by an earlier try whose answer was lost.
  if (!error || error.code === "23505") return;
  hiddenNotes.push(...notes);
  report(error);
}

/** This person's read list for a data set, noting a Clear all when it sees one. */
function readOf(d: Dataset, notes: Doc[]): string[] {
  if (notes.length === 0 && noteCount[d] > 0) cleared[d] = new Date().toISOString();
  noteCount[d] = notes.length;
  return readList(notes, cleared[d]);
}

/** This person's marks and read notifications in a data set, as one comparable value. */
function marksJson(set: DataSet): string {
  if (!ctx) return NO_MARKS;
  const notes = set.NOTES ?? [];
  return JSON.stringify({
    doc: asDoc(set.MARKS)[ctx.self.key] ?? {},
    read: readOf(datasetOf(bridge().get().DMODE), notes),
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
  const readIds = readOf(d, notes);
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

// ---------- lists a person edits in place: team, contacts, settings, feedback, time off ----------
// The prototype keeps each of these as one list in memory and has no delete call: a person
// removes an item from the list and it saves. So each list is looked at after every draw and
// at start-up (what is there then, start-up defaults included, is taken as seen and never
// sent), and again whenever the prototype asks to save or is about to draw: what differs then
// is the person's doing. Only those rows are sent, and only a row that was seen and is gone
// is removed. A row this page never held cannot be removed by it.
type ListName = "team" | "contacts" | "settings" | "feedback" | "timeOff";
const LISTS: ListName[] = ["team", "contacts", "settings", "feedback", "timeOff"];
const TABLES: Table[] = ["projects", "workbooks"];

interface Track {
  /** Each row as it was at the last look. */
  seen: Map<string, string>;
  /** The rows the server holds, with the updated_at it last gave for each. */
  cloud: Map<string, string>;
  /** What a person changed and is still to be sent; null means the person removed it. */
  outbox: Map<string, Doc | null>;
  /** Rows someone else changed since this page loaded; this page stops sending them. */
  stale: Set<string>;
  /** Rows built at start-up that go along with a person's first change to the list. */
  along: Set<string>;
  ready: boolean;
}
const tracks = new Map<string, Track>();
function track(d: Dataset, list: ListName): Track {
  const key = `${oneList(list) ? "live" : d}/${list}`;
  let t = tracks.get(key);
  if (!t) {
    t = {
      seen: new Map(),
      cloud: new Map(),
      outbox: new Map(),
      stale: new Set(),
      along: new Set(),
      ready: false,
    };
    tracks.set(key, t);
  }
  return t;
}

// A team record has no id of its own in the prototype. Its row's id stays with the object, so
// renaming someone changes their row instead of adding one.
const teamIds = new WeakMap<Doc, string>();
function teamId(t: Doc): string {
  let id = teamIds.get(t);
  if (!id) {
    id = crypto.randomUUID();
    teamIds.set(t, id);
  }
  return id;
}
// The order number each team row has on the server, and the order a person last left them in.
const teamOrder = perSet(() => new Map<string, number>());
const orderSeen = perSet(() => "");
const orderOut = perSet<string[] | null>(() => null);
// Projects and versions in memory at the last look (a version with its project), and the ones
// a person has removed since.
const seenIds = {
  projects: perSet(() => new Map<string, string>()),
  workbooks: perSet(() => new Map<string, string>()),
};
const seenSets = new Set<Dataset>();
const gone = {
  projects: perSet(() => new Set<string>()),
  workbooks: perSet(() => new Set<string>()),
};
// While the data set on screen is being switched nothing is looked at; while the prototype
// resets its own data, what changes is not a person's edit.
let switching = false;
let hush = 0;

/** A team record with the photo on the record itself, not the profile photo shown in its place. */
function ownPhotoDoc(t: Doc): Doc {
  const photo = profilePhotos.get(String(t["name"]));
  return photo && t["avatar"] === photo ? { ...t, avatar: ownAvatar.get(t) } : t;
}

// Team photos are one live set. A sample team record shows the live record's photo (same
// name); the photo it was stored with is kept here and is what a save of the sample row sends.
const sampleOwnPhoto = new WeakMap<Doc, unknown>();
const livePhotoShown = new WeakMap<Doc, string>();
// Photos an admin changed with Sample data on, by name, still to be saved to the live team.
const photoOut = new Map<string, string>();

// Standby is one live status. A sample team record shows the live record's (same name); the
// status it was stored with is kept here and is what a save of the sample row sends.
const sampleOwnStatus = new WeakMap<Doc, TeamStatus>();

/** A team record as it is saved. */
function teamDoc(t: Doc): Doc {
  const doc = ownPhotoDoc(t);
  const photo = livePhotoShown.has(t) ? { ...doc, avatar: sampleOwnPhoto.get(t) } : doc;
  const own = sampleOwnStatus.get(t);
  return own ? putStatus(photo, own) : photo;
}

/** Puts the live team's standby status on the sample team's records. */
function mirrorLiveStatus(sampleTeam: Doc[]): void {
  const live = liveStatuses(liveTeamNow());
  for (const t of sampleTeam) {
    const status = live.get(String(t["name"]));
    if (!status) continue;
    if (!sampleOwnStatus.has(t))
      sampleOwnStatus.set(t, { active: t["active"], standby: t["standby"] });
    t["active"] = status.active;
    t["standby"] = status.standby;
  }
}

export const datasetOnScreen = (): Dataset => datasetOf(bridge().get().DMODE);

/**
 * Someone was brought in or stood down and the server has saved it: the live record in this
 * page, and the sample record that shows it, now say the same. Taken as seen, never sent.
 */
export function applyStandby(
  email: string,
  standby: boolean,
  saved: { id: string; updated_at: string },
): void {
  const set = (t: Doc | undefined): void => {
    if (!t) return;
    t["active"] = !standby;
    t["standby"] = standby;
  };
  set(loaded.live.team.find((r) => sameEmail(r.doc["hub"], email))?.doc);
  set(stash.live?.TEAM.find((t) => sameEmail(t["hub"], email)));
  const t = track("live", "team");
  t.cloud.set(saved.id, saved.updated_at);
  t.outbox.delete(saved.id);
  if (stash.sample) mirrorLiveStatus(stash.sample.TEAM);
  look(false);
}

/** The live team as this page holds it: on screen earlier, or as it was loaded. */
function liveTeamNow(): Doc[] {
  return stash.live?.TEAM ?? loaded.live.team.map((r) => r.doc);
}

/** Puts the live team's photos on the sample team's records. Before showPhotos. */
function mirrorLivePhotos(sampleTeam: Doc[]): void {
  const photos = liveTeamPhotos(liveTeamNow().map(ownPhotoDoc));
  for (const t of sampleTeam) {
    const photo = photos.get(String(t["name"]));
    if (photo === undefined) continue;
    const mine = ownPhotoDoc(t);
    if (!livePhotoShown.has(t)) sampleOwnPhoto.set(t, mine["avatar"]);
    if (mine === t) t["avatar"] = photo;
    else ownAvatar.set(t, photo);
    livePhotoShown.set(t, photo);
  }
}

/** With Sample data on: a photo that no longer is the live one was changed by the person. */
function notePhotoEdits(sampleTeam: Doc[], send: boolean): void {
  for (const t of sampleTeam) {
    const shown = livePhotoShown.get(t);
    if (shown === undefined) continue;
    const raw = ownPhotoDoc(t)["avatar"];
    const now = typeof raw === "string" ? raw : "";
    if (now === shown) continue;
    livePhotoShown.set(t, now);
    if (send) photoOut.set(String(t["name"]), now);
  }
}

/** Saves the photos an admin changed with Sample data on to the live team's rows. */
async function sendLivePhotos(): Promise<void> {
  const cloud = track("live", "team").cloud;
  for (const [name, photo] of [...photoOut]) {
    if (photoOut.get(name) === photo) photoOut.delete(name);
    const held = stash.live?.TEAM.find((t) => t["name"] === name);
    const row = loaded.live.team.find((r) => r.doc["name"] === name);
    const id = held ? teamIds.get(held) : row?.id;
    const doc = held ? ownPhotoDoc(held) : row?.doc;
    const known = id ? cloud.get(id) : undefined;
    if (!id || !doc || known === undefined) continue;
    const res = await db
      .from("team")
      .update({ doc: { ...doc, avatar: photo } })
      .match({ dataset: "live", id })
      .eq("updated_at", known)
      .select("updated_at");
    const at = (res.data as { updated_at: string }[] | null)?.[0]?.updated_at;
    if (res.error) report(res.error);
    else if (at === undefined) notice(NEWER_SHARED);
    else {
      cloud.set(id, at);
      if (row) row.doc = { ...row.doc, avatar: photo };
      if (held) {
        if (ownPhotoDoc(held) === held) held["avatar"] = photo;
        else ownAvatar.set(held, photo);
      }
    }
  }
}

/** Everyone's saved profile photo is shown on their team record, in place of the record's own. */
function showPhotos(team: Doc[]): void {
  for (const t of team) {
    const photo = profilePhotos.get(String(t["name"]));
    if (!photo || t["avatar"] === photo) continue;
    ownAvatar.set(t, t["avatar"]);
    t["avatar"] = photo;
  }
}

type Rows1 = Map<string, Tracked<Doc>>;

/** The lists as they are in memory now. A list that is not there is null, never "empty". */
function listsNow(st: Store, d: Dataset): Record<ListName, Rows1 | null> {
  const row = (json: unknown, value: Doc): Tracked<Doc> => ({
    json: JSON.stringify(json),
    row: value,
  });
  const team: Rows1 = new Map(
    st.TEAM.map((t) => {
      const doc = teamDoc(t);
      const id = teamId(t);
      return [
        id,
        row(doc, {
          dataset: d,
          id,
          name: String(t["name"]),
          active: doc["active"] !== false,
          access: typeof t["access"] === "string" ? t["access"] : null,
          doc,
        }),
      ];
    }),
  );
  const dir = st.DIR;
  const contacts: Rows1 | null =
    dir && Array.isArray(dir.contacts)
      ? new Map(
          dir.contacts.map((c) => [
            String(c["id"]),
            row(c, {
              dataset: "live",
              id: c["id"],
              name: String(c["name"] ?? ""),
              role: typeof c["role"] === "string" ? c["role"] : null,
              doc: c,
            }),
          ]),
        )
      : null;
  const feedback: Rows1 | null =
    dir && Array.isArray(dir.feedback)
      ? new Map(
          dir.feedback.map((f) => [
            String(f["id"]),
            row(f, {
              id: f["id"],
              doc: f,
              ...(typeof f["at"] === "string" ? { created_at: f["at"] } : {}),
            }),
          ]),
        )
      : null;
  const settings: Rows1 = new Map();
  const put = (key: string, doc: Doc): void => {
    settings.set(key, row(doc, { dataset: d, key, doc }));
  };
  const { ooo, ...tcfg } = st.TCFG;
  put("TCFG", tcfg);
  if (dir) {
    const { contacts: _contacts, feedback: _feedback, ...extra } = dir;
    if (Object.keys(extra).length) put("DIR", extra);
  }
  for (const [key, doc] of tcRows(st.RCS.tc)) put(key, doc);
  // Time off is live data. The sample set shows the prototype's own seeded entries instead.
  const timeOff: Rows1 | null =
    d === "live" && Array.isArray(ooo)
      ? new Map((ooo as Doc[]).map((e) => [String(e["id"]), row(e, { ...e })]))
      : null;
  return { team, contacts, settings, feedback, timeOff };
}

/**
 * Looks at every list in memory. With `person`, what differs from the last look is what the
 * person changed or removed, and is queued to be sent; without it (after a draw, at start-up,
 * after switching data sets) what is there is simply taken as seen.
 */
function look(person: boolean): void {
  if (!ctx || switching) return;
  const byPerson = person && hush === 0;
  const st = bridge().get();
  const d = datasetOf(st.DMODE);
  const now = listsNow(st, d);
  const teamReady = track(d, "team").ready;
  for (const list of LISTS) {
    const map = now[list];
    if (!map) continue;
    const t = track(d, list);
    // Sample data is practice for everyone but admins; feedback is real wherever it is sent from.
    const saves = listSaves(list, d, ctx.admin);
    if (byPerson && saves && t.ready) {
      const inCloud = (key: string): boolean => t.cloud.has(key);
      // A person removes one thing at a time. Several gone at once is not a person's doing.
      const missing = [...t.seen.keys()].filter((key) => !map.has(key));
      if (missing.length > 1) {
        missing.forEach((key) => t.seen.delete(key));
        notice(MANY_GONE);
      }
      const changed = notePersonEdits(t.seen, map, t.outbox, inCloud);
      for (const key of t.stale) t.outbox.delete(key);
      for (const key of changed) t.along.delete(key);
      const group = list === "settings" ? new Map([...map].filter(([key]) => isTcKey(key))) : map;
      const first =
        list === "team" || list === "contacts"
          ? changed.length > 0
          : list === "settings" && changed.some(isTcKey);
      if (first) for (const key of withUnsaved(group, t.outbox, inCloud)) t.along.add(key);
    }
    t.seen = new Map([...map].map(([key, x]) => [key, x.json]));
    t.ready = true;
  }
  if (d === "sample") notePhotoEdits(st.TEAM, byPerson && ctx.admin);
  const order = st.TEAM.map(teamId);
  if (byPerson && teamReady && maySave(d, ctx.admin) && order.join() !== orderSeen[d])
    orderOut[d] = order;
  orderSeen[d] = order.join();

  for (const { dataset, set } of setsOf(st)) {
    const ids = {
      projects: new Map(set.PROJ.map((p) => [String(p["id"]), String(p["id"])])),
      workbooks: new Map(Object.values(set.WBK).map((v) => [String(v["id"]), String(v["pid"])])),
    };
    for (const table of TABLES) {
      if (byPerson && seenSets.has(dataset)) {
        // One project at a time, or the versions of one project.
        const { removed, refused } = removedByPerson(seenIds[table][dataset], ids[table]);
        if (refused) notice(MANY_GONE);
        removed.forEach((id) => gone[table][dataset].add(id));
      }
      seenIds[table][dataset] = ids[table];
    }
    seenSets.add(dataset);
  }
}

interface May {
  add: boolean;
  change: boolean;
  remove: boolean;
}

/**
 * Sends what a person changed in one list, a row at a time. A row the server already has is
 * changed only if the server still holds the copy this page loaded (older never overwrites
 * newer); a row it does not have is added; a row the person removed is removed.
 */
async function sendList(
  t: Track,
  table: string,
  match: (key: string) => Doc,
  may: May,
  onAdd?: (key: string) => Doc,
): Promise<void> {
  const entries = [...t.outbox];
  // Removals first: a name one frees may be taken by a row added in the same save.
  const ordered = [
    ...entries.filter(([, row]) => row === null),
    ...entries.filter(([, row]) => row),
  ];
  for (const [key, row] of ordered) {
    // Edited again while this save was under way: the newer entry is sent by the next one.
    if (t.outbox.get(key) !== row) continue;
    const done = (): void => {
      if (t.outbox.get(key) === row) t.outbox.delete(key);
    };
    const refuse = (): void => {
      t.stale.add(key);
      done();
      notice(NEWER_SHARED);
    };
    const known = t.cloud.get(key);
    if (row === null) {
      if (known === undefined) done();
      else if (!may.remove) {
        done();
        notice(ADMIN_REMOVES);
      } else {
        const res = await db
          .from(table)
          .delete()
          .match(match(key))
          .setHeader("x-client-info", PERSON_DELETE)
          .select("updated_at");
        if (res.error) report(res.error);
        else {
          t.cloud.delete(key);
          done();
        }
      }
      continue;
    }
    if (known !== undefined) {
      if (!may.change) {
        done();
        continue;
      }
      const res = await db
        .from(table)
        .update(row)
        .match(match(key))
        .eq("updated_at", known)
        .select("updated_at");
      const at = (res.data as { updated_at: string }[] | null)?.[0]?.updated_at;
      if (res.error) {
        if (res.error.code === "23505") refuse();
        else report(res.error);
      } else if (at === undefined) refuse();
      else {
        t.cloud.set(key, at);
        done();
      }
      continue;
    }
    if (!may.add) {
      done();
      continue;
    }
    const res = await db
      .from(table)
      .insert({ ...row, ...onAdd?.(key) })
      .select("updated_at");
    const at = (res.data as { updated_at: string }[] | null)?.[0]?.updated_at;
    if (res.error) {
      // Already saved by someone else. A start-up row that only went along is the same row
      // there; a row this person changed is theirs to see after a reload.
      if (res.error.code !== "23505") report(res.error);
      else if (t.along.has(key)) {
        t.stale.add(key);
        done();
      } else refuse();
    } else {
      t.cloud.set(key, at ?? "");
      done();
    }
  }
}

async function syncTimeOff(): Promise<void> {
  if (!ctx) return;
  const me = ctx;
  const t = track("live", "timeOff");
  const mine = (entry: Doc): boolean => me.teamAdmin || entry["name"] === me.self.name;
  for (const [id, entry] of [...t.outbox]) {
    if (t.outbox.get(id) !== entry) continue;
    const done = (): void => {
      if (t.outbox.get(id) === entry) t.outbox.delete(id);
    };
    if (entry === null) {
      if (t.cloud.has(id)) {
        const res = await db
          .from("time_off")
          .delete()
          .eq("id", id)
          .setHeader("x-client-info", PERSON_DELETE)
          .select("id");
        if (res.error) {
          report(res.error);
          continue;
        }
        t.cloud.delete(id);
      }
      done();
      continue;
    }
    const row = mine(entry) ? timeOffRow(entry) : null;
    if (!row) {
      done();
      continue;
    }
    const isNew = !t.cloud.has(id);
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
    if (ok) {
      t.cloud.set(id, "saved");
      done();
    }
  }
}

// ---------- BambooHR ----------
let bambooAt: string | null = null;
let bambooOk = true;
let bambooKnown = false;
export const bambooState = (): { at: string | null; ok: boolean } => ({ at: bambooAt, ok: bambooOk });

/**
 * Puts the synced entries the database has now in place of the ones in memory. Entries added
 * here are left exactly as they are, saved or not. Synced entries are never sent from a page.
 */
async function pullBamboo(): Promise<void> {
  const off = await db.from("time_off").select("id,doc").eq("source", "bamboohr").order("date_from").order("id");
  if (off.error) return;
  const fresh = buildTimeOff(
    rows<{ id: string; doc: Doc | null }>(off)
      .filter((r) => r.doc)
      .map((r) => ({ id: r.id, doc: r.doc })),
    new Map(),
  );
  const t = track("live", "timeOff");
  const swap = (list: Doc[]): void => {
    const kept = list.filter((e) => e["src"] !== "bamboo");
    for (const e of list) if (e["src"] === "bamboo") t.cloud.delete(String(e["id"]));
    list.length = 0;
    list.push(...kept, ...structuredClone(fresh));
  };
  swap(liveOoo);
  const st = bridge().get();
  const here = (st.TCFG as Doc)["ooo"];
  if (datasetOf(st.DMODE) === "live" && Array.isArray(here) && here !== liveOoo) swap(here as Doc[]);
  for (const e of fresh) {
    t.cloud.set(String(e["id"]), "saved");
    t.outbox.delete(String(e["id"]));
  }
  // What is in memory now came from the database: taken as seen, not as a person's edit.
  look(false);
}

/** Reads when BambooHR was last synced; fetches the entries when that changed (or when asked). */
export function checkBamboo(force: boolean): Promise<void> {
  return enqueue(async () => {
    if (!ctx) return;
    const res = await db.from("sync_state").select("doc").eq("key", "bamboohr").maybeSingle();
    if (res.error) return;
    const doc = (res.data?.doc ?? null) as Doc | null;
    const at = typeof doc?.["at"] === "string" ? doc["at"] : null;
    const ok = doc?.["ok"] !== false;
    const first = !bambooKnown;
    const moved = at !== bambooAt;
    bambooKnown = true;
    if (!force && !moved && ok === bambooOk) return;
    bambooAt = at;
    bambooOk = ok;
    // The first look only notes the time: the page has just loaded the entries themselves.
    if (force || (moved && !first)) await pullBamboo();
    legacy().render();
  });
}

/** A rate card as it is saved. Both data sets show the same cards and the same inventory. */
const cardOf = (_st: Store, d: unknown): unknown => d;
const draftJson = (st: Store): string =>
  JSON.stringify({ draft: cardOf(st, st.RCS.draft), log: st.RCS.log });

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
        doc: cardOf(st, data),
        meta: Object.keys(rest).length ? rest : null,
      }),
    );
    if (ok) base.versions.add(v);
  }
  const json = draftJson(st);
  if (json === base.draft) return;
  const row = { doc: cardOf(st, st.RCS.draft), meta: { log: st.RCS.log } };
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

async function syncShared(st: Store): Promise<void> {
  if (!ctx) return;
  const { admin, teamAdmin } = ctx;
  const lead: May = { add: teamAdmin, change: teamAdmin, remove: teamAdmin };
  for (const d of DATASETS) {
    const team = track(d, "team");
    const settings = track(d, "settings");
    if (!maySave(d, admin)) {
      // Practice: nothing a non-admin does in the sample set is sent.
      for (const t of [team, settings]) t.outbox.clear();
      orderOut[d] = null;
      continue;
    }
    const byId = (id: string): Doc => ({ dataset: d, id });
    // Rows are added in the order the team is shown in, so their order numbers match it.
    const shown = orderOut[d] ?? orderSeen[d].split(",");
    const place = (id: string): number => (shown.includes(id) ? shown.indexOf(id) : shown.length);
    const queued = [...team.outbox].sort(([x], [y]) => place(x) - place(y));
    team.outbox.clear();
    for (const [id, row] of queued) team.outbox.set(id, row);
    // Someone new goes after everyone already saved; nobody else's row changes.
    await sendList(team, "team", byId, lead, (id) => {
      const n = Math.max(-1, ...teamOrder[d].values()) + 1;
      teamOrder[d].set(id, n);
      return { sort_order: n };
    });
    const order = orderOut[d];
    orderOut[d] = null;
    if (order && teamAdmin) {
      for (const [id, n] of sortOrderFix(order, teamOrder[d])) {
        if (!team.cloud.has(id)) continue;
        const res = await db
          .from("team")
          .update({ sort_order: n })
          .match(byId(id))
          .select("updated_at");
        const at = (res.data as { updated_at: string }[] | null)?.[0]?.updated_at;
        if (res.error) report(res.error);
        else if (at) {
          teamOrder[d].set(id, n);
          team.cloud.set(id, at);
        }
      }
    }
    await sendList(settings, "settings", (key) => ({ dataset: d, key }), lead);
  }
  // One live list, whichever set it was edited in (in the sample set, by an admin only).
  await sendList(track("live", "contacts"), "contacts", (id) => ({ dataset: "live", id }), {
    add: true,
    change: true,
    remove: admin,
  });
  await sendList(track("live", "feedback"), "feedback", (id) => ({ id }), {
    add: true,
    change: teamAdmin,
    remove: teamAdmin,
  });
  if (admin) await sendLivePhotos();
  else photoOut.clear();
  await syncTimeOff();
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
    tellRoomPublished(pid);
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

/**
 * A live draft priced below the month's lowest, with its reason saved: the admins are asked
 * by email. Not while the reason is still being typed, and not before it is saved.
 */
function askApproval(): void {
  if (!ctx) return;
  const typing = document.activeElement;
  if (typing instanceof HTMLElement && typing.id === "dnote") return;
  const ask = bridge().dealAsk();
  if (!ask || blocked.has(blockKey("workbooks", "live", ask.id))) return;
  const saved = base.workbooks.live.get(ask.id);
  if (!saved) return;
  const savedNote = asDoc(asDoc(JSON.parse(saved))["deal"])["note"];
  if (typeof savedNote !== "string" || savedNote.trim() !== ask.note) return;
  tellApproval(ask.id, ask.quoted, ask.lowest);
}

async function sync(): Promise<void> {
  if (!ctx || leaving) return;
  syncedSeq = editSeq;
  const st = bridge().get();
  // During a guided tour Sample data is on only for the tour: what this browser remembers is
  // the setting the tour goes back to.
  const tourBack = document.documentElement.dataset["ehTourBack"];
  quiet(() => localStorage.setItem(MODE_KEY, tourBack ?? st.DMODE));
  for (const { dataset, set } of setsOf(st)) {
    if (!mayWrite(dataset)) continue;
    await syncRecords(dataset, set);
    await syncNotesAndMarks(dataset, set);
    if (dataset === "live") await syncViewTime(set);
    if (dataset === "live") await syncConfirmed(set);
  }
  await sendHiddenNotes();
  await syncShared(st);
  // The two public pages are made from the live set, by the prototype's own functions.
  if (st.DMODE === "clean") {
    await syncRooms(st);
    askApproval();
    // The public capacity page is made again on the server shortly after (src/legacy/exhibitforce.ts).
    window.dispatchEvent(new Event("eh:live-saved"));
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

async function takeRemote(d: Dataset, bell: Bell, confirmedDeleted=false): Promise<void> {
  if (!ctx || leaving) return;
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
    seenIds[t][d].delete(id);
    if (t === "workbooks") lockedDocs[d].delete(id);
    else owners[d].delete(id);
    touched.delete(blockKey(t, d, id));
    changed = true;
  };
  const dropVersion = (id: string): void => {
    Reflect.deleteProperty(set.WBK, id);
    set.PROJ.splice(0,set.PROJ.length,...set.PROJ.map(p=>visibleProject(p,set.WBK)));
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
    if(!row.doc["_summary"])trackLock(d, row.id, structuredClone(row.doc));
    if (d === "live") {
      const keys = timeKeys(row.doc);
      serverTime.set(row.id, keys);
      // Time kept beside the version stays on it, with this person's sittings not yet sent.
      const before = set.WBK[row.id];
      const mine = before && ctx ? ownViewTime(before, keys, ctx.self.name) : [];
      row.doc = withViewTime(row.doc, [...(viewExtras.get(row.id) ?? []), ...mine]);
    }
    if(!row.doc["_summary"])legacy().normW(row.doc);
    set.WBK[row.id] = row.doc;
    seenIds.workbooks[d].set(row.id, String(row.doc["pid"]));
    if (onScreen && st.W && st.W["id"] === row.id) b.setW(row.doc);
    base.workbooks[d].set(row.id, JSON.stringify(row.doc));
    known.workbooks[d].set(row.id, row.updated_at);
    changed = true;
  };

  if (bell.op === "remove") {
    for (const { id } of bell.rows) {
      const local = find(id);
      if (!local || !base[table][d].has(id)) continue;
      if (keepDirtyOnRemoval(isDirty(table, d, id, local, st),confirmedDeleted)) {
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
    const res = table === 'workbooks' ? await loadLightWorkbooks(db,[d],wanted,rebuildPast) : await db.from(table).select('id,doc,updated_at').eq('dataset',d).in('id',wanted).order('id');
    const arrived = rows<{ id: string; doc: Doc; updated_at: string }>(res);
    if(res.error)throw res.error;
    const absent=wanted.filter(id=>!arrived.some(r=>r.id===id));
    if(absent.length){const tomb=await db.rpc('hub_deleted_ids',{_dataset:d});if(tomb.error)throw tomb.error;const hidden=asDoc(tomb.data);const deleted=Array.isArray(hidden[table])?hidden[table] as string[]:[];const ids=absent.filter(id=>deleted.includes(id));if(ids.length)await takeRemote(d,{table,op:'remove',rows:ids.map(id=>({id}))},true);}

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
        if(row.doc['_summary']&&versionOpen(row.id)){const full=await db.from('workbooks').select('doc').eq('dataset',d).eq('id',row.id).is('deleted_at',null).single();if(full.error)throw full.error;row.doc=full.data.doc;}
        placeVersion(row);
        continue;
      }
      // A project lists its versions, and the prototype draws every one of them: any that
      // are not here yet are fetched first. If one has not reached the server yet, this
      // project waits a moment rather than being drawn with a version missing.
      const listed = Array.isArray(row.doc["wbs"]) ? (row.doc["wbs"] as string[]) : [];
      const missing = listed.filter((id) => !set.WBK[id]);
      if (missing.length) {
        const more = await loadLightWorkbooks(db,[d],missing,rebuildPast);
        const found = rows<{ id: string; doc: Doc; updated_at: string }>(more).map((r) => ({
          ...r,
          doc: outOf(d, r.doc),
        }));
        found.forEach(placeVersion);
        const tomb=await db.rpc('hub_deleted_ids',{_dataset:d});if(tomb.error)throw tomb.error;const hidden=asDoc(tomb.data);const deleted=Array.isArray(hidden['workbooks'])?hidden['workbooks'] as string[]:[];
        row.doc['wbs']=listed.filter(id=>!deleted.includes(id));
        if (found.length < missing.filter(id=>!deleted.includes(id)).length) {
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
      const current = find(row.id); // Import may have added this project while versions loaded.
      if (current) set.PROJ[set.PROJ.indexOf(current)] = row.doc;
      else set.PROJ.push(row.doc);
      seenIds.projects[d].set(row.id, row.id);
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

/**
 * Notifications someone else caused. The doorbell names them; the rows are fetched as this
 * person, so the access rules decide which ones arrive (admin-only kinds reach admins only).
 */
async function takeNotes(d: Dataset, ids?: string[]): Promise<void> {
  if (!ctx) return;
  const wanted = ids?.filter((id) => !base.notes[d].has(id));
  if (wanted && wanted.length === 0) return;
  let query = db.from("notifications").select("id,doc").eq("dataset", d);
  if (wanted) query = query.in("id", wanted);
  const res = await query.order("created_at", { ascending: false }).limit(80);
  const st = bridge().get();
  const set = setsOf(st).find((x) => x.dataset === d)?.set;
  const notes = set?.NOTES;
  if (!notes) return;
  let added = false;
  for (const row of rows<{ id: string; doc: Doc }>(res)) {
    if (base.notes[d].has(row.id)) continue;
    base.notes[d].add(row.id);
    const note = { ...outOf(d, row.doc), read: false };
    if (notes.some((n) => n["id"] === row.id) || clearedNote(note, cleared[d])) continue;
    notes.push(note);
    added = true;
  }
  if (!added) return;
  notes.sort((x, y) => String(y["at"] ?? "").localeCompare(String(x["at"] ?? "")));
  notes.splice(80);
  noteCount[d] = notes.length;
  if (datasetOf(st.DMODE) === d) legacy().render();
}

/** Feedback someone else sent or changed (a new note, or an admin's status change). */
async function takeFeedback(ids?: string[]): Promise<void> {
  if (!ctx) return;
  const t = track("live", "feedback");
  let query = db.from("feedback").select("id,doc,updated_at");
  if (ids) query = query.in("id", ids);
  const res = await query.order("created_at", { ascending: false }).limit(200);
  const st = bridge().get();
  const list = st.DIR?.feedback;
  if (!list) return;
  let changed = false;
  for (const row of rows<{ id: string; doc: Doc; updated_at: string }>(res)) {
    // A change this person has not sent yet is theirs to send; theirs is not replaced.
    if (t.cloud.get(row.id) === row.updated_at || t.outbox.has(row.id)) continue;
    const at = list.findIndex((f) => f["id"] === row.id);
    // A note this page has just added and is still sending arrives back with its first save.
    if (at >= 0 && !t.cloud.has(row.id) && !t.seen.has(row.id)) continue;
    if (at >= 0) list[at] = row.doc;
    else list.unshift(row.doc);
    t.cloud.set(row.id, row.updated_at);
    t.seen.set(row.id, JSON.stringify(row.doc));
    changed = true;
  }
  if (!changed) return;
  list.sort((x, y) => String(y["at"] ?? "").localeCompare(String(x["at"] ?? "")));
  legacy().render();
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
  await takeNotes(d);
  if (d === "live") await takeFeedback();
}

function listen(d: Dataset): void {
  db.channel(`hub:${d}`, { config: { private: true } })
    .on("broadcast", { event: "change" }, (message) => {
      const bell = message["payload"] as Bell | undefined;
      if (!bell || !Array.isArray(bell.rows)) return;
      const ids = bell.rows.map((r) => r.id);
      const table: string = bell.table;
      if (table === "notifications") void enqueue(() => takeNotes(d, ids));
      else if (table === "feedback") void enqueue(() => takeFeedback(ids));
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

// ---------- rule sheets: staff-only files in the reference bucket, opened from the I&D step ----------

const REF_SHEETS: Record<string, string> = {
  "union-holidays-2026": "union-holidays-2026.pdf",
  "nth-degree-selling-conditions-2027": "nth-degree-selling-conditions-2027.xlsx",
};

function installRefs(): void {
  legacy().openRef = (key) => {
    const file = Object.hasOwn(REF_SHEETS, key) ? REF_SHEETS[key] : undefined;
    if (!file) return;
    const download = file.endsWith(".xlsx");
    // The tab is opened during the click itself; a tab opened after the wait is blocked.
    const tab = download ? null : window.open("", "_blank");
    void (async () => {
      const link = await db.storage.from("reference").createSignedUrl(file, 300,
        download ? { download: "Labor_Rates_2027_Selling_Conditions_Worldwide_Final.xlsx" } : {});
      if (link.error || !link.data) {
        tab?.close();
        notice("That sheet could not be opened. Try again in a moment.");
        return;
      }
      if (download) {
        const anchor = document.createElement("a");
        anchor.href = link.data.signedUrl;
        anchor.download = "Labor_Rates_2027_Selling_Conditions_Worldwide_Final.xlsx";
        document.body.append(anchor);
        anchor.click();
        anchor.remove();
      } else if (tab) tab.location.href = link.data.signedUrl;
      else window.location.href = link.data.signedUrl;
    })();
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

/**
 * Contacts the prototype has just built from the shows (none of them saved) get ids that are
 * the same in every browser. Called at start-up and when a data set first comes on screen.
 */
function nameSeeds(dir: Dir | null, d: Dataset): void {
  const saved = track(d, "contacts").cloud;
  for (const c of dir?.contacts ?? [])
    if (!saved.has(String(c["id"])))
      c["id"] = seedId(String(c["name"] ?? ""), String(c["role"] ?? ""));
}

/** A data set's team, directory, settings and T&C setup, the first time it comes on screen. */
function makeShared(d: Dataset, feedback: Doc[]): Shared {
  const from = loaded[d];
  const TEAM = from.team.length
    ? from.team.map((r) => {
        const t = structuredClone(r.doc);
        teamIds.set(t, r.id);
        return t;
      })
    : bridge().team0();
  // The people are replaced by the list already in memory when a set comes on screen.
  const DIR: Dir | null =
    d === "sample" || from.contacts.length || from.extra
      ? { contacts: structuredClone(from.contacts), feedback, ...structuredClone(from.extra ?? {}) }
      : null;
  const tcfg = structuredClone(from.tcfg ?? { weekHrs: 30 });
  return {
    TEAM,
    DIR,
    TCFG: d === "live" ? { ...tcfg, ooo: liveOoo } : tcfg,
    tc: from.tc ? structuredClone(from.tc) : undefined,
  };
}

/**
 * The load from Lovable Cloud failed or timed out, or what the prototype took in is not what
 * was loaded. Nothing is saved from this page, in the database or in the browser, and the
 * page says so until a reload succeeds.
 */
function blockApp(kind: LoadFailure): void {
  const notice = loadFailureNotice(kind);
  const w = legacy();
  ctx = null;
  w.saveNow = () => undefined;
  w.scheduleSave = () => undefined;
  const cover = document.createElement("div");
  cover.id = "eh-load-failed";
  cover.setAttribute("role", "alertdialog");
  cover.setAttribute("aria-modal", "true");
  cover.setAttribute("aria-labelledby", "eh-load-failed-title");
  cover.style.cssText =
    "position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(11,11,12,.88)";
  const card = document.createElement("div");
  card.style.cssText =
    "max-width:460px;background:#fff;color:#0b0b0c;border-radius:12px;padding:28px 28px 24px;line-height:1.5";
  const title = document.createElement("h2");
  title.id = "eh-load-failed-title";
  title.textContent = "Your work could not be loaded";
  title.style.cssText = "margin:0 0 8px;font-size:20px";
  const text = document.createElement("p");
  text.textContent = notice.text;
  text.style.cssText = "margin:0 0 8px";
  const code = document.createElement("p");
  code.textContent = "Code: " + notice.code;
  code.style.cssText = "margin:0 0 20px;font-size:13px;opacity:.65";
  const again = document.createElement("button");
  again.type = "button";
  again.className = "btn ink";
  again.textContent = "Reload";
  again.addEventListener("click", () => location.reload());
  card.append(title, text, code, again);
  cover.append(card);
  document.body.append(cover);
  again.focus();
}

/** After the legacy scripts run, before their first render. */
export function installStorage(): void {
  const w = legacy();
  if (!ctx) {
    if (failed) blockApp(failed);
    return;
  }
  const b = bridge();
  let st = b.get();
  // What load() took in must be what was written; otherwise nothing is sent.
  if (st.DMODE !== ctx.mode || st.PROJ.map((p) => String(p["id"])).join(",") !== writtenIds) {
    console.error("Legacy state does not match the database copy; saving is off.");
    blockApp("mismatch");
    return;
  }
  // Until an admin has saved the sample set, it is the prototype's own generated data; the
  // first admin to open it saves it.
  if (ctx.mode === "sample") {
    if (!hadSampleProjects) b.fresh();
    else b.repair();
    st = b.get();
  }

  // Start-up defaults (the directory built from the shows, timeline and rewards settings, the
  // T&C seed, the capacity link's token) are made now, before anything is looked at, so that
  // they are never taken for something a person entered.
  b.init();
  st = b.get();
  const here = datasetOf(ctx.mode);
  if (st.DIR && st.DIR.feedback.length === 0 && loadedFeedback.length)
    st.DIR.feedback = loadedFeedback;
  nameSeeds(st.DIR, here);
  // The team in memory is the team that was loaded, in the same order: each keeps its row.
  const members = loaded[here].team;
  if (members.length === st.TEAM.length)
    st.TEAM.forEach((t, i) => {
      const id = members[i]?.id;
      if (id) teamIds.set(t, id);
    });
  // Everyone's saved photo shows wherever the prototype draws a face: it looks at the team
  // record first, then at its own built-in photos. A person without a saved photo keeps
  // whatever their team or contact record has.
  if (here === "sample") mirrorLivePhotos(st.TEAM);
  if (here === "sample") mirrorLiveStatus(st.TEAM);
  showPhotos(st.TEAM);
  for (const [name, photo] of profilePhotos) st.AVATARS[name] = photo;
  stash[here] = { TEAM: st.TEAM, DIR: st.DIR, TCFG: st.TCFG, tc: st.RCS.tc };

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
      base.marks[dataset] = JSON.stringify({
        doc: asDoc(set.MARKS)[ctx.self.key] ?? {},
        read: readOf(dataset, set.NOTES ?? []),
      });
    }
  }
  base.draft = draftJson(st);

  // Feedback, Chip and rate card notifications are for admins. One that someone else causes
  // (an estimator sending feedback) is saved for the admins and never shown to its sender.
  const notify = w.notify;
  w.notify = (kind, text, link) => {
    notify(kind, text, link);
    if (!ctx || ctx.admin || !adminOnlyNote(kind)) return;
    const now = b.get();
    const made = now.NOTES?.[0];
    if (!made || made["kind"] !== kind) return;
    now.NOTES?.shift();
    hiddenNotes.push(made);
  };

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
    // What changed in a list since the last draw was done by the person, not by this draw.
    if (outer) look(true);
    if (outer) marksBefore();
    if (outer && admin) beforeDraw();
    drawing++;
    try {
      render();
    } finally {
      drawing--;
    }
    if (!outer) return;
    // What the draw itself filled in is taken as seen.
    look(false);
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
      look(true);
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

  // Reset loads the stored sample set again in this browser. Edits not yet sent are dropped,
  // nothing is deleted or changed in the database, and the page that follows saves as usual.
  const resetGo = w.resetGo;
  w.resetGo = () => {
    if (b.get().DMODE !== "sample") return;
    leaving = true;
    w.saveNow = () => undefined;
    w.scheduleSave = () => undefined;
    quiet(() => localStorage.setItem(MODE_KEY, "sample"));
    quiet(() => sessionStorage.setItem(RESET_KEY, "1"));
    resetGo();
  };
  let afterReset = false;
  quiet(() => {
    afterReset = sessionStorage.getItem(RESET_KEY) === "1";
    sessionStorage.removeItem(RESET_KEY);
  });
  if (afterReset) {
    if (ctx.mode === "sample") setTimeout(() => w.toast("Practice shows are back as stored."), 400);
  }

  // Team, settings and the T&C setup belong to one data set each: switching sets swaps them
  // too, so nothing entered in one set can be saved into the other. The cross-department
  // people and feedback are carried across: one list each, whichever set is on screen.
  const setDataMode = w.setDataMode;
  w.setDataMode = (mode) => {
    const before = b.get();
    if (before.DMODE === mode) return;
    look(true);
    const from = datasetOf(before.DMODE);
    const to = datasetOf(mode);
    const feedback = before.DIR?.feedback ?? [];
    const people = before.DIR?.contacts;
    stash[from] = { TEAM: before.TEAM, DIR: before.DIR, TCFG: before.TCFG, tc: before.RCS.tc };
    switching = true;
    try {
      setDataMode(mode);
      const first = !stash[to];
      b.setShared(stash[to] ?? makeShared(to, feedback));
      b.init();
      const now = b.get();
      if (now.DIR && people) now.DIR.contacts = people;
      else if (first) nameSeeds(now.DIR, to);
      if (now.DIR && now.DIR.feedback !== feedback) now.DIR.feedback = feedback;
      if (to === "sample") mirrorLivePhotos(now.TEAM);
      if (to === "sample") mirrorLiveStatus(now.TEAM);
      showPhotos(now.TEAM);
      stash[to] = { TEAM: now.TEAM, DIR: now.DIR, TCFG: now.TCFG, tc: now.RCS.tc };
    } finally {
      switching = false;
    }
    look(false);
    // Said after the prototype's own message for the switch, in its place.
    if (mode === "sample" && ctx && !maySave("sample", ctx.admin)) w.toast(PRACTICE);
  };

  // Leaving the "Why this price" box: the reason is complete, so the admins may be asked.
  document.addEventListener("focusout", (event) => {
    if (event.target instanceof HTMLElement && event.target.id === "dnote")
      void enqueue(async () => askApproval());
  });

  installDecks();
  installRefs();
  // Hub settings: an admin's change is saved to the shared row first, then drawn.
  const hubCfgSet = w.hubCfgSet;
  w.hubCfgSet = (patch) => {
    if (!ctx?.admin) return;
    const doc = { ...sharedHub, ...patch };
    void enqueue(async () => {
      if (
        await check(
          db
            .from("settings")
            .upsert({ dataset: "live", key: HUB_KEY, doc }, { onConflict: "dataset,key" }),
        )
      ) {
        sharedHub = doc;
        quiet(() => localStorage.setItem(HUB_KEY, JSON.stringify(doc)));
        hubCfgSet(patch);
      }
    });
  };
  const refreshInventory = () => {
    if (document.visibilityState !== "visible") return;
    void enqueue(async () => {
      const result = await db
        .from("settings")
        .select("key,doc")
        .eq("dataset", "live")
        .in("key", [HUB_KEY]);
      const found = rows<{ key: string; doc: Doc }>(result);
      const hub = hubDoc(found.find((r) => r.key === HUB_KEY)?.doc);
      const hubChanged = JSON.stringify(hub) !== JSON.stringify(sharedHub);
      if (!hubChanged) return;
      {
        sharedHub = hub;
        quiet(() => localStorage.setItem(HUB_KEY, JSON.stringify(hub)));
        // Sample data hidden by an admin while this browser shows it: back to the live set.
        if (hideSampleNow(hub, bridge().get().DMODE, document.documentElement.dataset["ehTourBack"]))
          w.setDataMode("clean");
      }
      w.render();
    });
  };
  // One check per document, also on returning to a tab; no session or table data is broadcast.
  // BambooHR time off: asked once a minute and on returning to the tab, fetched when a sync ran.
  const refreshBamboo = (): void => {
    if (document.visibilityState === "visible") void checkBamboo(false);
  };
  refreshBamboo();
  const bambooTimer = window.setInterval(refreshBamboo, 60000);
  document.addEventListener("visibilitychange", refreshBamboo);
  window.addEventListener("pagehide", () => clearInterval(bambooTimer), { once: true });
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
    if (working > 0 && !leaving) event.preventDefault();
  });
  // Everything in memory now came from the database or was built at start-up: it is taken
  // as seen, and none of it is a person's edit.
  look(false);
  // Sends the generated sample set on an admin's first visit to it; otherwise nothing to send.
  st.SAVE.status = "saving";
  queueSync();
}
/** Full history was explicitly opened: adopt its exact server copy, never the summary as a save baseline. */
export function adoptPastWorkbook(id:string,doc:Doc):void {
 if(!ctx||doc['_summary'])return;const b=bridge(),st=b.get(),d=datasetOf(st.DMODE);trackLock(d,id,structuredClone(doc));legacy().normW(doc);st.WBK[id]=doc;base.workbooks[d].set(id,JSON.stringify(doc));if(st.S['wbId']===id)b.setW(doc);st.PC.clear();
}
