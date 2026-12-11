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
export const startMode = (saved: string | null): Mode => (saved === "sample" ? "sample" : "clean");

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
  return rows.slice(0, 80).map((r) => {
    const note = obj(r.doc);
    return { ...note, read: read ? read.has(r.id) : note["read"] === true };
  });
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
