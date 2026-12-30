// Starts one private copy of the prototype's script for one call, with stand-ins for the page
// around it. Nothing is shared between calls, and nothing it does can reach the database.
import { ENGINE_PARAMS } from "./engine-names";

export const STORE_KEY = "eh-pw-v3-state-11";
export const ME_KEY = "eh-pw-me";

type Json = Record<string, unknown>;
/** The show behind a hover card on a page the tests draw; null for a card with no show. */
type HoverJob = { id: string; kind: string } | null;
export interface HubEngine {
  today: string;
  me(): { name: string; email: string; role: string };
  setEmails(map: Record<string, string>): void;
  counts(): { projects: number; workbooks: number };
  findProject(ref: string): { id: string } | null;
  findWorkbook(ref: WorkbookRef): { id: string; pid: string; deck: string } | null;
  queue(filter: Json): Json;
  capacity(): Json;
  /** Likely openings: date ranges and a count only, or no openings when the queue is not current. */
  openings(filter: Json): Json;
  // Openings and the public page, for the tests.
  openCalc(input: Json): {
    cells: Record<string, Record<string, { state: string; half: boolean; work: number }>>;
    team: Record<string, { state: string; held: boolean; n: number }>;
    openings: { from: string; to: string; n: number }[];
  };
  holSet(list: { d: string; name: string }[] | null): void;
  holidays(): { d: string; name: string }[];
  holAdd(day: string, name: string): void;
  holDel(day: string): void;
  holSaved(): boolean;
  /** The signed-in queue's Gantt, for the tests. */
  queueGantt(view?: Json): { html: string; tips: string[]; cards: string[]; jobs: HoverJob[] };
  /** The signed-in queue's calendar, for the tests. */
  queueCal(view?: Json): { html: string; cards: string[]; jobs: HoverJob[] };
  dueIn(day: string, workingDays: number): string;
  settingsPage(): string;
  queueCheck(at: string): { ok: boolean; at: string; why?: string };
  openSet(key: "n" | "run", value: number): void;
  pubOpenings(copy: Json, from: string, weeks: number): { from: string; to: string; n: number }[];
  pubPage(copy: Json, view?: Json): { html: string; tips: string[]; cards: string[]; jobs: HoverJob[] };
  queuePage(): string;
  setRep(projectId: string, brandRep: string, accountManager: string): boolean;
  shut(projectId: string): boolean;
  planHrs(projectId: string, hours: number): boolean;
  halfDay(name: string, day: string): void;
  openRows(): { id: string; est: string; state: string; client: string; show: string; start: string; due: string; plan: Json }[];
  /**
   * The public capacity page's copy; null when no link has been made. With `sample`, the
   * sample set's page, shown with the live team's standby status.
   */
  capSnap(
    photos: Record<string, string>,
    sample?: { status: Record<string, { active: unknown; standby: unknown }> },
  ): { doc: Json; photos: Json } | null;
  timeOff(filter: Json): Json;
  project(ref: string): Json | null;
  workbook(ref: WorkbookRef, steps: string[]): Json | null;
  summary(ref: WorkbookRef): Json | null;
  flags(ref: WorkbookRef): Json | null;
  timeline(ref: WorkbookRef): Json | null;
  room(ref: string): Json | null;
  inventory(filter: Json): Json;
  rateCard(filter: Json): Json;
  comparables(filter: Json): Json;
  time(filter: Json): Json;
  // Step 9: new reads, and write plans (a plan saves nothing).
  availability(filter: Json): Json;
  matchItems(filter: Json): Json;
  vsBallpark(ref: WorkbookRef): Json | null;
  diff(a: WorkbookRef, b: WorkbookRef): Json | null;
  trace(ref: WorkbookRef, lineId: string): Json | null;
  mayWrite(ref: WorkbookRef): string | null;
  planLines(ref: WorkbookRef, meta: PlanMeta, step: string, lines: Json[]): Plan | null;
  planJob(ref: WorkbookRef, meta: PlanMeta, fields: Json): Plan | null;
  planSections(ref: WorkbookRef, meta: PlanMeta, sections: Json[]): Plan | null;
  planMeeting(ref: WorkbookRef, meta: PlanMeta, meeting: Json): Plan | null;
  planPre(ref: WorkbookRef, meta: PlanMeta, parsed: unknown): Plan | null;
  planFastLane(project: string, meta: PlanMeta, ballpark: Json): Plan;
  planUndo(table: string, id: string, meta: PlanMeta, records: unknown[]): Plan;
  /** Queue shows with no version: add or update up to 50, close some, and undo either. */
  planQueue(meta: PlanMeta, rows: Json[]): Plan;
  planClose(meta: PlanMeta, rows: Json[]): Plan;
  planQueueUndo(meta: PlanMeta, records: unknown[]): Plan;
  aiOpen(ref: WorkbookRef): string[];
  acceptStep(ref: WorkbookRef, step: string): void;
  pickSuggestion(ref: WorkbookRef, lineId: string, index: number): void;
  needs(ref: WorkbookRef): { line_id: string; step: string; needs: string; suggestions: string[] }[];
  issueBlock(ref: WorkbookRef): string;
  doc(id: string): Json | null;
  /** A past job version's issued values, the Hub's recalculation beside them and the difference. */
  pastIssued(doc: Json): Json | null;
  // Data health: the same counts the app's page shows.
  people(): {
    team: { name: string; active: boolean; standby?: boolean }[];
    estimators: string[];
    pickers: string[];
    off: string[];
  };
  standby(name: string, down: boolean): { ok: boolean; shows?: string[] };
  assign(projectId: string, name: string): boolean;
  addTimeOff(name: string, from: string, to: string): void;
  dataHealth(filter: Json): Json;
  suggestFixes(kinds: string[] | undefined, limit: number | undefined): {
    rate_card: string;
    suggestions: DataFix[];
    more: number;
    no_close_item: number;
  };
  dhLists(rc?: unknown, today?: string): Record<string, { id: string; name: string; cat: string; detail: string }[]>;
  /** What accepting a report would write to the draft rate card; `write` does it in memory. */
  dhPlan(report: Json, value: unknown): { error?: string; applied?: Json; write?: () => void };
  draft(): Json;
  published(): Json;
  // The prototype's own functions, for the parity tests.
  compute(w: unknown, rc?: unknown): Json;
  makeW(p: Json, o?: Json): Json;
  clone<T>(v: T): T;
  RC0: Json;
  gv(rc: unknown, key: string): number;
  rcReminders(tab: string): string;
}
export interface DataFix {
  gap: string;
  area: string;
  rc_table: string;
  item: string;
  item_name: string;
  field: string;
  value: number | string;
  reason: string;
  problem: string;
  lines_hit: number;
}
export interface PlanMeta {
  tool: string;
  batch: string;
  at: string;
  src?: string;
}
export type Plan =
  | { ok: false; error: string }
  | {
      ok: true;
      target: { table: "workbooks" | "projects"; id: string };
      /** Top-level parts of the record that changed, as they are after the change. */
      patch: Json;
      /** Top-level parts the change removed. */
      gone: string[];
      undo: unknown[];
      report: Json;
    }
  | {
      ok: true;
      /** Several shows changed together: saved all at once or not at all. */
      batch: true;
      items: BatchItem[];
      undo: unknown[];
      report: Json;
    };
export interface BatchItem {
  op: "insert" | "update";
  id: string;
  /** A new show's whole record, or the changed top-level parts of an existing one. */
  patch: Json;
  gone: string[];
}
export interface WorkbookRef {
  workbook?: string | undefined;
  project?: string | undefined;
  version?: number | undefined;
  concept?: string | undefined;
}

/** `stored` is what the page's browser storage would hold: the saved state and the person. */
export async function startEngine(
  today: string,
  stored: Record<string, string>,
): Promise<HubEngine> {
  const { default: boot } = await import("virtual:hub-engine");
  const store = new Map(Object.entries(stored));
  const nothing = (): void => {};
  const env: Record<(typeof ENGINE_PARAMS)[number], unknown> = {
    window: {
      addEventListener: nothing,
      removeEventListener: nothing,
      innerWidth: 1440,
      location: { hash: "" },
    },
    document: { readyState: "loading", addEventListener: nothing, removeEventListener: nothing },
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, String(value)),
      removeItem: (key: string) => void store.delete(key),
    },
    location: { hash: "" },
    navigator: { userAgent: "" },
    setInterval: () => 0,
    setTimeout: () => 0,
    clearInterval: nothing,
    clearTimeout: nothing,
    __ehToday: today,
  };
  return boot(...ENGINE_PARAMS.map((name) => env[name])) as HubEngine;
}
