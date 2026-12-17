// Alex's rules for keeping the queue current from outside the Hub (Dec 17 2026): Claude adds or
// updates shows that have no version yet, preview first; it matches by job number, then client,
// show and booth size, and never guesses between two; it never overwrites what a person typed,
// never makes a duplicate of a show that has a version, never creates a person and never
// deletes. Closed shows leave the queue and capacity and stay in history. Planned hours come
// from the show, else from Settings > Capacity defaults. The public capacity page shows who is
// out by date only.
import { readFileSync, readdirSync } from "node:fs";
import { createContext, runInContext, type Context } from "node:vm";
import { beforeAll, describe, expect, it } from "vitest";

import { ME_KEY, STORE_KEY, startEngine, type HubEngine, type Plan } from "../lib/mcp/engine";
import { BATCH, batchRows } from "../lib/mcp/write";

const TODAY = "2026-11-06";
const person = (name: string, email: string, role: string) =>
  JSON.stringify({ key: name.split(" ")[0]?.toLowerCase(), name, email, role, avatar: "" });
const ALEX = person("Alex Lancuba", "alexl@exhibithappy.com", "Admin");
const LIZ = person("Liz Tran", "elizabetht@exhibithappy.com", "Estimator");
const META = { tool: "upsert_queue_projects", batch: "b1", at: "2026-11-06T18:00:00.000Z" };
const MONEY = /"[a-z_]*(price|cost|margin|budget|total)[a-z_]*":|\$\d/i;
type Doc = Record<string, unknown>;
type Row = Doc & {
  action: string;
  project_id?: string;
  fields?: { field: string; before: unknown; after: unknown }[];
  skipped_fields?: { field: string }[];
  candidates?: { project_id: string }[];
  reason?: string;
};
type Batch = Extract<Plan, { batch: true }>;
type Shown = { project_id: string; client: string; show: string; job_no: string | null } & Doc;

let saved: string;
let app: Context;
beforeAll(() => {
  const storage = new Map<string, string>();
  app = createContext({
    window: { addEventListener() {}, innerWidth: 1440, location: { hash: "" } },
    document: { readyState: "loading", addEventListener() {} },
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    },
    location: { hash: "" },
    setInterval: () => 0,
    setTimeout: () => 0,
    clearInterval() {},
    clearTimeout() {},
    requestAnimationFrame() {},
    URL,
    Uint32Array,
    crypto: globalThis.crypto,
  });
  runInContext(readFileSync("public/legacy/hub-app.js", "utf8"), app);
  saved = runInContext(
    `JSON.stringify({RCS: packRCS(RCS), PROJ, WBK, TEAM, NOTES: [], DIR: null, MARKS: null, mode: 'sample', alt: null, TCFG})`,
    app,
  ) as string;
});
const open = (me: string, change?: (state: Doc) => void): Promise<HubEngine> => {
  const state = JSON.parse(saved) as Doc;
  change?.(state);
  return startEngine(TODAY, { [STORE_KEY]: JSON.stringify(state), [ME_KEY]: me });
};
const batch = (plan: Plan): Batch => {
  if (!plan.ok) throw new Error(plan.error);
  if (!("batch" in plan)) throw new Error("not a batch");
  return plan;
};
const rows = (plan: Plan): Row[] => batch(plan).report["rows"] as Row[];
const queue = (e: HubEngine, filter: Doc = {}) =>
  e.queue(filter) as { count: number; shows: Shown[]; closed_shows?: Shown[] };
const NEW = {
  client: "Brightline Foods",
  show_name: "Expo West 2027",
  job_number: "12001",
  width_ft: 30,
  depth_ft: 40,
  estimator: "Naomi Maggio",
  pricing_type: "Guaranteed",
  p2e_date: "2026-11-10",
  due_date: "2026-11-20",
  source: "whiteboard",
  source_ref: "photo Nov 6",
};

describe("upsert_queue_projects", () => {
  it("adds a show with its source label, and a second run finds it by job number", async () => {
    const e = await open(LIZ);
    const before = queue(e).count;
    const first = rows(e.planQueue(META, [NEW]));
    expect(first[0]?.action).toBe("create");
    const made = queue(e).shows.find((s) => s.job_no === "12001");
    expect(queue(e).count).toBe(before + 1);
    expect(made).toMatchObject({
      source: "whiteboard",
      source_ref: "photo Nov 6",
      source_label: "From whiteboard",
      pricing_type: "Guaranteed",
      planned_hours_is_default: true,
    });
    // The same row again changes nothing; a different client name still matches the job number.
    expect(rows(e.planQueue(META, [NEW]))[0]?.action).toBe("skip");
    const renamed = rows(e.planQueue(META, [{ ...NEW, client: "Brightline", due_date: "2026-11-24" }]));
    expect(renamed[0]).toMatchObject({ action: "update", project_id: made?.project_id });
    expect(queue(e).count).toBe(before + 1);
  });

  it("with no start date, starts the day after the P2E", async () => {
    const e = await open(LIZ);
    e.planQueue(META, [NEW]);
    expect(queue(e).shows.find((s) => s.job_no === "12001")?.["start_date"]).toBe("2026-11-11");
  });

  it("matches by client, show and booth size when there is no job number", async () => {
    const e = await open(LIZ);
    const noJob = { ...NEW, job_number: undefined };
    e.planQueue(META, [noJob]);
    const again = rows(e.planQueue(META, [{ ...noJob, client: "brightline foods ", due_date: "2026-11-25" }]));
    expect(again[0]?.action).toBe("update");
  });

  it("returns the candidates and changes nothing when more than one show could match", async () => {
    const e = await open(LIZ);
    const twin = { client: "Twin Co", show_name: "Summit 2027", source: "manual" };
    e.planQueue(META, [{ ...twin, job_number: "70001" }]);
    e.planQueue(META, [{ ...twin, job_number: "70002" }]);
    const count = queue(e).count;
    const plan = batch(e.planQueue(META, [{ ...twin, due_date: "2026-12-01" }]));
    const row = (plan.report["rows"] as Row[])[0];
    expect(row?.action).toBe("conflict");
    expect(row?.candidates).toHaveLength(2);
    expect(plan.items).toHaveLength(0);
    expect(queue(e).count).toBe(count);
    // Sent again with the id the person picked, it updates that one.
    const picked = row?.candidates?.[0]?.project_id;
    const done = rows(e.planQueue(META, [{ ...twin, project_id: picked, due_date: "2026-12-01" }]));
    expect(done[0]).toMatchObject({ action: "update", project_id: picked });
  });

  it("returns a show that has a version as the match and never makes a second one", async () => {
    const e = await open(ALEX);
    const has = (queue(e).shows as (Shown & { current_version: unknown })[]).find((s) => s.current_version);
    expect(has).toBeTruthy();
    const count = e.counts().projects;
    const plan = batch(
      e.planQueue(META, [{ client: has?.client, show_name: has?.show, due_date: "2027-03-01", source: "p2e_channel" }]),
    );
    const row = (plan.report["rows"] as Row[])[0];
    expect(row).toMatchObject({ action: "skip", project_id: has?.project_id });
    expect(row?.["matched"]).toMatchObject({ has_version: true });
    expect(plan.items).toHaveLength(0);
    expect(e.counts().projects).toBe(count);
  });

  it("never overwrites a field a person typed in the app", async () => {
    const e = await open(ALEX, (state) => {
      (state["PROJ"] as Doc[]).push({
        ...(JSON.parse(JSON.stringify((state["PROJ"] as Doc[])[0])) as Doc),
        id: "p900",
        jobno: "90001",
        client: "Typed By Hand",
        show: "Person Show",
        wbs: [],
        status: "active",
        est: "Liz Tran",
        due: "2026-12-10",
        brandRep: "",
        signed: null,
      });
    });
    const row = rows(
      e.planQueue(META, [
        { client: "Typed By Hand", show_name: "Person Show", job_number: "90001", estimator: "Naomi Maggio", due_date: "2026-12-20", planned_hours: 9, source: "whiteboard" },
      ]),
    )[0];
    expect(row?.action).toBe("update");
    expect(row?.skipped_fields?.map((f) => f.field).sort()).toEqual(["due_date", "estimator"]);
    expect(row?.fields?.map((f) => f.field)).toEqual(["planned_hours"]);
    // A person-made show gets no source label.
    expect(queue(e).shows.find((s) => s.project_id === "p900")?.["source_label"]).toBeNull();
  });

  it("keeps a value Claude wrote open to the next sync, until a person changes it", async () => {
    const e = await open(LIZ);
    const made = rows(e.planQueue(META, [NEW]))[0]?.project_id as string;
    e.assign(made, "Sofia Calderon"); // a person reassigns it in the app
    const row = rows(e.planQueue(META, [{ ...NEW, estimator: "Liz Tran", due_date: "2026-11-23" }]))[0];
    expect(row?.fields?.map((f) => f.field)).toEqual(["due_date"]);
    expect(row?.skipped_fields?.map((f) => f.field)).toEqual(["estimator"]);
  });

  it("refuses a due date before the P2E date", async () => {
    const e = await open(LIZ);
    const plan = batch(e.planQueue(META, [{ ...NEW, p2e_date: "2026-12-01", due_date: "2026-11-20" }]));
    expect((plan.report["rows"] as Row[])[0]).toMatchObject({ action: "skip" });
    expect((plan.report["rows"] as Row[])[0]?.reason).toMatch(/before the P2E/);
    expect(plan.items).toHaveLength(0);
  });

  it("stops on an estimator who is not on the team, lists who is, and never creates a person", async () => {
    const e = await open(LIZ);
    const team = e.people().team.length;
    const plan = e.planQueue(META, [NEW, { ...NEW, job_number: "12002", estimator: "Jordan Nobody" }]);
    expect(plan.ok).toBe(false);
    if (!plan.ok) {
      expect(plan.error).toMatch(/Jordan Nobody/);
      for (const name of e.people().estimators) expect(plan.error).toContain(name);
      expect(plan.error).toContain("Unassigned");
    }
    expect(e.people().team.length).toBe(team);
    expect(queue(e).shows.some((s) => s.job_no === "12001")).toBe(false);
    // A work email and "Unassigned" both match.
    const ok = rows(e.planQueue(META, [{ ...NEW, estimator: "elizabetht@exhibithappy.com" }, { ...NEW, job_number: "12003", estimator: "Unassigned" }]));
    expect(ok.map((r) => r.action)).toEqual(["create", "create"]);
  });

  it("shows the capacity effect per estimator for the next two weeks, without prices", async () => {
    const e = await open(LIZ);
    const plan = batch(e.planQueue(META, [{ ...NEW, planned_hours: 16 }]));
    const effect = plan.report["capacity_effect"] as {
      estimators: { estimator: { name: string }; planned_hours_before: number; planned_hours_after: number; shows_after: number; shows_before: number }[];
    };
    const naomi = effect.estimators.find((x) => x.estimator.name === "Naomi Maggio");
    expect(naomi?.shows_after).toBe((naomi?.shows_before ?? 0) + 1);
    expect(naomi?.planned_hours_after).toBeCloseTo((naomi?.planned_hours_before ?? 0) + 16, 1);
    expect(JSON.stringify(plan.report)).not.toMatch(MONEY);
  });

  it("anyone on the estimating team can plan a show for someone else", async () => {
    const e = await open(LIZ);
    expect(rows(e.planQueue(META, [NEW]))[0]?.action).toBe("create");
  });
});

describe("close_queue_projects", () => {
  const CLOSE = { ...META, tool: "close_queue_projects" };
  it("takes a show out of the queue and capacity and keeps it in history", async () => {
    const e = await open(LIZ);
    const made = rows(e.planQueue(META, [{ ...NEW, planned_hours: 16 }]))[0]?.project_id as string;
    const projects = e.counts().projects;
    const load = (e.capacity() as { team: { planned_hours: number } }).team.planned_hours;
    const plan = batch(e.planClose(CLOSE, [{ project: "12001", outcome: "delivered", closed_date: "2026-11-05", note: "Sent Thursday" }]));
    expect((plan.report["rows"] as Row[])[0]).toMatchObject({ action: "close", project_id: made, outcome: "delivered" });
    // Never a delete: the only thing saved is a change to that show.
    expect(plan.items.map((i) => i.op)).toEqual(["update"]);
    expect(e.counts().projects).toBe(projects);
    expect(queue(e).shows.some((s) => s.project_id === made)).toBe(false);
    expect((e.capacity() as { team: { planned_hours: number } }).team.planned_hours).toBeCloseTo(load - 16, 1);
    expect(queue(e, { include_closed: true }).closed_shows).toEqual([
      expect.objectContaining({ project_id: made, outcome: "delivered", closed_date: "2026-11-05", note: "Sent Thursday" }),
    ]);
    expect(queue(e).closed_shows).toBeUndefined();
  });

  it("leaves a show with a version to its estimator or an admin", async () => {
    type Listed = Shown & { current_version: unknown; estimator: { name: string } | null };
    const pick = (e: HubEngine) =>
      (queue(e).shows as Listed[]).find((s) => s.current_version && s.estimator && s.estimator.name !== "Liz Tran");
    const liz = await open(LIZ);
    const other = pick(liz);
    const refused = batch(liz.planClose(CLOSE, [{ project: other?.project_id, outcome: "cancelled", closed_date: TODAY }]));
    expect((refused.report["rows"] as Row[])[0]?.action).toBe("skip");
    expect(refused.items).toHaveLength(0);
    const alex = await open(ALEX);
    expect(rows(alex.planClose(CLOSE, [{ project: other?.project_id, outcome: "cancelled", closed_date: TODAY }]))[0]?.action).toBe("close");
  });

  it("skips a show it cannot find instead of guessing", async () => {
    const e = await open(ALEX);
    const plan = batch(e.planClose(CLOSE, [{ project: "no-such-job", outcome: "delivered", closed_date: TODAY }]));
    expect((plan.report["rows"] as Row[])[0]?.action).toBe("skip");
    expect(plan.items).toHaveLength(0);
  });
});

describe("undo_batch for the queue tools", () => {
  it("reopens closed shows as they were", async () => {
    const e = await open(LIZ);
    e.planQueue(META, [NEW]);
    const closed = batch(e.planClose(META, [{ project: "12001", outcome: "cancelled", closed_date: TODAY }]));
    const undone = batch(e.planQueueUndo(META, closed.undo));
    expect(undone.items).toHaveLength(1);
    expect(queue(e).shows.some((s) => s.job_no === "12001")).toBe(true);
  });

  it("closes a show the batch added instead of deleting it, and a later sync adds it fresh", async () => {
    const e = await open(LIZ);
    const made = batch(e.planQueue(META, [NEW]));
    const projects = e.counts().projects;
    const undone = batch(e.planQueueUndo(META, made.undo));
    expect(undone.items.map((i) => i.op)).toEqual(["update"]);
    expect(undone.items[0]?.patch).toMatchObject({ status: "cancelled" });
    expect(e.counts().projects).toBe(projects);
    expect(queue(e).shows.some((s) => s.job_no === "12001")).toBe(false);
    expect(queue(e, { include_closed: true }).closed_shows).toEqual([]);
    expect(rows(e.planQueue(META, [NEW]))[0]?.action).toBe("create");
  });

  it("is refused when a person changed the show since", async () => {
    const e = await open(LIZ);
    const made = batch(e.planQueue(META, [NEW]));
    e.assign((made.report["rows"] as Row[])[0]?.project_id as string, "Sofia Calderon");
    const plan = e.planQueueUndo(META, made.undo);
    expect(plan.ok).toBe(false);
  });
});

describe("saving a batch", () => {
  const doc = { id: "p9", client: "A", show: "B", est: "Liz Tran", status: "active", due: "2026-12-01", wbs: [], view: { kept: true } };
  it("builds a new show's row, and an update over the stored record in its own key order", () => {
    const built = batchRows(
      "live",
      [
        { op: "insert", id: "p10", patch: { ...doc, id: "p10" }, gone: [], base: null },
        { op: "update", id: "p9", patch: { due: "2026-12-05", src: { kind: "manual" } }, gone: ["view"], base: "2026-12-01T10:00:00+00:00" },
      ],
      new Map([["p9", { doc, updated_at: "2026-12-01T10:00:00.000Z" }]]),
    );
    if ("problem" in built) throw new Error(built.problem);
    expect(built.rows[0]).toMatchObject({ op: "insert", row: { dataset: "live", id: "p10", estimator: "Liz Tran", status: "active" } });
    const row = (built.rows[1] as { row: { doc: Doc; due: string } }).row;
    expect(Object.keys(row.doc)).toEqual(["id", "client", "show", "est", "status", "due", "wbs", "src"]);
    expect(row.due).toBe("2026-12-05");
  });

  it("refuses when a show changed after the preview, or its id was taken meanwhile", () => {
    const have = new Map([["p9", { doc, updated_at: "2026-12-02T10:00:00.000Z" }]]);
    expect(batchRows("live", [{ op: "update", id: "p9", patch: {}, gone: [], base: "2026-12-01T10:00:00+00:00" }], have)).toHaveProperty("problem");
    expect(batchRows("live", [{ op: "insert", id: "p9", patch: doc, gone: [], base: null }], have)).toHaveProperty("problem");
    expect(BATCH).toBe("*");
  });
});

describe("capacity defaults", () => {
  const hours = (e: HubEngine) => {
    const show = queue(e).shows.find((s) => s.job_no === "12001") as Shown & { planned_hours: number; planned_hours_is_default: boolean };
    return [show.planned_hours, show.planned_hours_is_default];
  };
  const row = { ...NEW, width_ft: 20, depth_ft: 20, pricing_type: "Guaranteed", p2e_date: undefined };
  it("start at 0 for every pricing type and size, and the page says they need to be set", () => {
    const out = runInContext(
      `(() => { TCFG.capDef = undefined; ME.role = 'Admin'; const zero = Object.keys(QSTYLE).every(k => CAP_BANDS.every(([b]) => capDefAt(k, b) === 0));
        const page = setCapDef(); TCFG.capDef = {fastlane:{s:1,m:1,l:1}, guaranteed:{s:1,m:1,l:1}, revision:{s:1,m:1,l:1}}; const set = setCapDef(); TCFG.capDef = undefined;
        return JSON.stringify({zero, bands: [capBand(400), capBand(401), capBand(1200), capBand(1201)], warn: /need to be set/.test(page), cells: (page.match(/data-k="capdef\\./g) || []).length, clear: !/need to be set/.test(set),
          admin: SET_NAV.find(g => g[0] === 'Admin')[1].some(x => x[0] === 'capdef'), stored: TCFG.capDef === undefined}); })()`,
      app,
    ) as string;
    expect(JSON.parse(out)).toEqual({ zero: true, bands: ["s", "m", "m", "l"], warn: true, cells: 9, clear: true, admin: true, stored: true });
  });

  it("is used for a show with no planned hours of its own, and the show's own hours win", async () => {
    const withDefault = await open(LIZ, (state) => {
      (state["TCFG"] as Doc)["capDef"] = { guaranteed: { s: 10, m: 20, l: 30 } };
    });
    withDefault.planQueue(META, [row]);
    expect(hours(withDefault)).toEqual([10, true]);
    withDefault.planQueue(META, [{ ...row, planned_hours: 14 }]);
    expect(hours(withDefault)).toEqual([14, false]);
    // A bigger booth takes its own band.
    const large = await open(LIZ, (state) => {
      (state["TCFG"] as Doc)["capDef"] = { guaranteed: { s: 10, m: 20, l: 30 } };
    });
    large.planQueue(META, [{ ...row, width_ft: 40, depth_ft: 40 }]);
    expect(hours(large)).toEqual([30, true]);
  });
});

describe("the app's side", () => {
  it("labels a queue entry until a person links it, and finds it by job number or client and show", () => {
    const out = runInContext(
      `(() => { const p = projNew('p990', {client: 'Link Co', show: 'Link Show', city: '', venue: '', w: 20, d: 20, showOpen: '', est: 'Unassigned', due: TODAY, jobno: '55001'});
        p.src = {kind: 'p2e_channel', made: true, f: {}}; PROJ.push(p);
        const tag = srcTag(p), byName = srcMatch({client: ' link co', show: 'LINK SHOW'}), byJob = srcMatch({jobno: '55001', client: 'x', show: 'y'});
        p.src.linked = TODAY; const after = srcTag(p), gone = srcMatch({client: 'Link Co', show: 'Link Show'}); PROJ.pop();
        return JSON.stringify({tag: /From P2E channel/.test(tag), byName: byName === p, byJob: byJob === p, after, gone: gone === null,
          labels: Object.values(SRC_LBL), statuses: [STATUS.delivered[0], STATUS.cancelled[0]], open: [isOpen({status: 'delivered'}), isOpen({status: 'cancelled'})]}); })()`,
      app,
    ) as string;
    expect(JSON.parse(out)).toEqual({
      tag: true,
      byName: true,
      byJob: true,
      after: "",
      gone: true,
      labels: ["From P2E channel", "From whiteboard", "Manual"],
      statuses: ["Delivered", "Cancelled"],
      open: [false, false],
    });
    const source = readFileSync("public/legacy/hub-app.js", "utf8");
    expect(source).toContain("This matches a queue entry. Link to it?");
  });

  it("shows who is out on the public capacity page by date only, and counts who is available", () => {
    const out = runInContext(
      `(() => { const T0 = TEAM, C0 = TCFG, pub = S.pub; S.pub = true;
        TEAM = ['A One', 'B Two', 'C Three', 'D Four', 'E Five'].map(name => ({name, role: 'Estimator', active: true}));
        TCFG = {weekHrs: 30, cap: {on: true, names: true}, ooo: [
          {id: 'a', name: 'A One', from: TODAY, to: isoOf(addDays(TODAY, 20)), half: false, reason: 'Surgery', src: 'manual', by: ''},
          {id: 'b', name: 'B Two', from: isoOf(addDays(TODAY, 3)), to: isoOf(addDays(TODAY, 30)), half: false, reason: 'Jury duty', src: 'bamboo', by: ''},
          {id: 'c', name: 'C Three', from: isoOf(addDays(TODAY, 40)), to: isoOf(addDays(TODAY, 41)), half: false, reason: '', src: 'manual', by: ''}]};
        const week = capAvail('list'), gantt = capAvail('gantt'), badge = capOut('A One'), none = capOut('D Four'), late = capOut('C Three');
        TEAM = T0; TCFG = C0; S.pub = pub;
        return JSON.stringify({week: [week.ok, week.n], gantt: [gantt.ok, gantt.n], badge, none, late}); })()`,
      app,
    ) as string;
    const got = JSON.parse(out) as { week: number[]; gantt: number[]; badge: string; none: string; late: string };
    // Nov 6 2026 is a Friday: A is out that day; over four weeks A and B are out for most of it.
    expect(got.week).toEqual([4, 5]);
    expect(got.gantt).toEqual([3, 5]);
    expect(got.badge).toMatch(/Out Nov 6/);
    expect(got.badge + got.late).not.toMatch(/Surgery|Jury/);
    expect(got.none).toBe("");
    expect(got.late).toBe("");
    const source = readFileSync("public/legacy/hub-app.js", "utf8");
    expect(source).toMatch(/Team capacity \$\{av\.lbl\}: \$\{av\.ok\} of \$\{av\.n\} estimator/);
  });
});

describe("the tools as Claude sees them", () => {
  const read = (file: string) => readFileSync(`src/lib/mcp/tools/${file}`, "utf8");
  it("tell Claude to preview, show the person, wait, and never guess or delete", () => {
    const helpers = readFileSync("src/lib/mcp/tool-helpers.ts", "utf8");
    for (const file of ["upsert-queue-projects.ts", "close-queue-projects.ts"]) {
      const text = read(file) + helpers;
      expect(text, file).toMatch(/call it first without dry_run/);
      expect(text, file).toMatch(/Show the person those exact changes and wait for their go/);
      expect(text, file).toMatch(/dry_run false and the preview_id/);
      expect(text, file).toMatch(/never deletes/i);
    }
    expect(read("upsert-queue-projects.ts")).toMatch(/Never resolve a conflict by guessing/);
    expect(read("upsert-queue-projects.ts")).toMatch(/\.max\(50\)/);
  });

  it("include no delete tool", () => {
    const names = readdirSync("src/lib/mcp/tools").map((file) => /name: "([a-z_]+)"/.exec(read(file))?.[1] ?? "");
    expect(names).toContain("upsert_queue_projects");
    expect(names).toContain("close_queue_projects");
    expect(names.filter((name) => /delete|remove/.test(name))).toEqual([]);
  });
});
