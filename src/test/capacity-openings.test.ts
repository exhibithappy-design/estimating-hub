// The public capacity page (Alex, Dec 30 2026): likely openings, the rep on every job, no unassigned
// work on the page, and never an empty or out-of-date queue shown as room. Openings and Projects
// are one Gantt: a bar in Projects is work in Openings, on the same days and in the same place.
// The rule runs in the prototype's own script (capOpenCalc, capOpenings, capQueue, capView); the
// page is drawn from its published copy the way a visitor's browser draws it (capTake).
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

import { ME_KEY, STORE_KEY, startEngine, type HubEngine } from "../lib/mcp/engine";

const TODAY = "2026-11-06"; // a Friday
const ADAM = "Adam Forbes";
type Doc = Record<string, unknown>;
type Row = { est: string; state: string; p: { id: string; client: string; show: string; pubRep: Doc | null } };
type Copy = { doc: Doc & { rows: Row[]; team: { name: string }[]; ooo: Doc[]; repOrder: string[] }; photos: Doc };
const copyOf = (e: HubEngine, live = false): Copy => (live ? e.capSnap({}) : e.capSnap({}, { status: {} })) as unknown as Copy;
const page = (e: HubEngine, view?: Doc, live = false) => {
  const c = copyOf(e, live);
  return e.pubPage({ doc: c.doc, photos: c.photos, sample: !live }, view);
};
const body = (html: string) => html.slice(html.indexOf('class="pubbody"'), html.indexOf("pubfoot"));
const day = (n: number) => new Date(Date.UTC(2026, 10, 9 + n)).toISOString().slice(0, 10); // Mon Nov 9 + n

// ---------- the practice shows read as the live set ----------
let savedLive = "";
/** The practice shows saved as the live set, with the Client and show names switch off. */
const liveSaved = () => {
  if (savedLive) return savedLive;
  const storage = new Map<string, string>();
  const app = createContext({
    window: { addEventListener() {}, innerWidth: 1440, location: { hash: "" } },
    document: { readyState: "loading", addEventListener() {} },
    localStorage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v) },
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
  savedLive = runInContext(
    `JSON.stringify({RCS: packRCS(RCS), PROJ, WBK, TEAM, NOTES: [], DIR: null, MARKS: null, mode: 'clean', alt: null, TCFG: {...TCFG, cap: {on: true, names: false}}})`,
    app,
  ) as string;
  return savedLive;
};
const liveEngine = (at?: string) => {
  const saved = liveSaved();
  const ids = (JSON.parse(saved) as { PROJ: { id: string }[] }).PROJ.map((p) => p.id);
  return startEngine(TODAY, {
    [STORE_KEY]: saved,
    [ME_KEY]: JSON.stringify({ key: "alex", name: "Alex Lancuba", email: "alexl@exhibithappy.com", role: "Admin", avatar: "" }),
    ...(at ? { "eh-queue-at": JSON.stringify({ p: Object.fromEntries(ids.map((id) => [id, at])), w: {} }) } : {}),
  });
};

// ---------- reading the Gantt the page draws ----------
interface Lane { name: string; h: number; bars: [number, number, number][]; open: [number, number][]; out: [number, number][] }
const geo = (css: string): [number, number, number] => {
  const m = /left:calc\((\d+) \/ var\(--n\) \* 100%\);width:calc\((\d+) \/ var\(--n\) \* 100%(?: - 3px)?\)(?:;top:(\d+)px)?/.exec(css);
  return [Number(m?.[1] ?? -1), Number(m?.[2] ?? -1), Number(m?.[3] ?? 0)];
};
/** Every row of a Gantt: its bars (left, width, top), "Open" blocks and time off, in days from the first column. */
const lanesOf = (html: string): Lane[] =>
  html
    .split('<div class="qgr')
    .slice(1)
    .map((x) => ({
      name: (/<b>([^<]*)<\/b>/.exec(x)?.[1] ?? "").replace(/&amp;/g, "&"),
      h: Number(/class="qgcols qgbody" style="min-height:(\d+)px"/.exec(x)?.[1] ?? 0),
      bars: [...x.matchAll(/class="qbarb[^"]*" style="([^"]*)"/g)].map((m) => geo(m[1] ?? "")),
      open: [...x.matchAll(/class="opb open" style="([^"]*)"/g)].map((m) => geo(m[1] ?? "").slice(0, 2) as [number, number]),
      out: [...x.matchAll(/class="qgout[^"]*" style="([^"]*)"/g)].map((m) => geo(m[1] ?? "").slice(0, 2) as [number, number]),
    }));
const covers = (L: [number, number, ...number[]][], i: number) => L.some(([a, w]) => i >= a && i < a + w);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const plus = (day: string, n: number) => iso(new Date(Date.parse(day + "T12:00:00Z") + n * 864e5));
const monday = (day: string) => plus(day, -((new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7));
const weekend = (day: string) => [0, 6].includes(new Date(day + "T12:00:00Z").getUTCDay());
const text = (html: string) => html.replace(/src="data:[^"]*"/g, "").replace(/<[^>]+>/g, " ");

// ---------- a page made from jobs with known dates ----------
const NYD = { d: "2027-01-01", name: "New Year's Day" };
interface Job { est: string; start: string; due: string; state?: string }
interface Off { name: string; from: string; to: string; half?: boolean }
const REP = { name: "Dana Whitlock", role: "Brand rep", team: "Business development", avatar: "" };
const jobRow = (j: Job, i: number) => ({
  p: { id: `x${i}`, client: `Zephyr Client ${i}`, show: `Quartz Show ${i}`, w: 20, d: 20, city: "Las Vegas", jobno: "", efNo: "", due: j.due, est: j.est, status: "active",
    p2e: { date: j.start, status: "done" }, pubRep: j.est === "Unassigned" ? null : REP },
  style: "guaranteed", state: j.state ?? "queued", start: j.start, due: j.due, est: j.est, cur: null, req: null,
});
/** The practice page's copy with its jobs, time off and holidays replaced. */
const scene = (e: HubEngine, names: string[], jobs: Job[], off: Off[] = [], holidays = [NYD]) => {
  const c = copyOf(e);
  const team = c.doc.team.filter((t) => names.includes(t.name));
  return { doc: { ...c.doc, team, rows: jobs.map(jobRow), ooo: off.map((o, i) => ({ id: `o${i}`, half: false, ...o })), holidays, repOrder: [REP.name] }, photos: c.photos, sample: true };
};

// ---------- the rule on plain values ----------
describe("how an opening is worked out", () => {
  let e: HubEngine;
  // Two weeks, Mon Nov 9 to Sun Nov 22.
  const days = Array.from({ length: 14 }, (_, i) => day(i));
  const wd = days.filter((d) => !weekend(d));
  interface Who { free?: number[]; off?: Record<string, number> }
  // Everyone has a job running every working day, except on the days listed as free.
  const calc = (people: Record<string, Who>, un: Record<string, number> = {}, need = 2, run = 2, hol: string[] = []) =>
    e.openCalc({
      days,
      people: Object.entries(people).map(([name, w]) => ({
        name,
        off: w.off ?? {},
        work: Object.fromEntries(wd.filter((d) => !(w.free ?? []).map(day).includes(d)).map((d) => [d, 1])),
      })),
      un,
      need,
      run,
      hol,
    });
  const free = (...ds: number[]) => ({ free: ds });
  beforeAll(async () => {
    e = await startEngine(TODAY, {});
  });

  it("no longer measures spare hours: the rule never reads the hours one show takes in a day", () => {
    const source = readFileSync("public/legacy/hub-app.js", "utf8");
    const rule = source.slice(source.indexOf("function capOpenCalc("), source.indexOf("function capTake("));
    expect(rule).not.toMatch(/QFOCUS|focus|qPlan|weekHrs|spare/);
    // qPlan itself still plans with it.
    expect(source).toMatch(/const QFOCUS = \d/);
    expect(source.slice(source.indexOf("function qPlan(q){"), source.indexOf("function qPlan(q){") + 400)).toContain("QFOCUS");
  });

  it("has no opening when everyone has work", () => {
    const r = calc({ A: {}, B: {}, C: {} });
    expect(r.openings).toEqual([]);
    expect(new Set(wd.map((d) => r.team[d]?.state))).toEqual(new Set(["none"]));
    expect(r.cells["A"]?.[day(0)]).toMatchObject({ state: "work", work: 1 });
  });

  it("calls a person open only on a working day with no job and no time off", () => {
    const r = calc({ A: free(1), B: {} });
    expect(r.cells["A"]?.[day(1)]?.state).toBe("open");
    expect(r.cells["A"]?.[day(0)]?.state).toBe("work");
    // One job is enough: a person with a job is never open, however short the job.
    expect(calc({ A: { free: [] }, B: {} }).cells["A"]?.[day(1)]?.state).toBe("work");
  });

  it("does not call one open estimator an opening", () => {
    const r = calc({ A: free(0, 1, 2, 3, 4), B: {}, C: {} });
    expect(r.openings).toEqual([]);
    expect(r.team[day(1)]).toMatchObject({ state: "none", held: false });
  });

  it("does not call two open estimators for one day an opening", () => {
    const r = calc({ A: free(1), B: free(1), C: {} });
    expect(r.openings).toEqual([]);
    expect(r.team[day(1)]?.state).toBe("none");
  });

  it("calls two open estimators for two days in a row an opening", () => {
    const r = calc({ A: free(1, 2), B: free(1, 2, 3), C: {} });
    expect(r.openings).toEqual([{ from: day(1), to: day(2), n: 2 }]);
    expect(r.team[day(1)]?.state).toBe("open");
    expect(r.team[day(2)]?.state).toBe("open");
    expect(r.team[day(3)]?.state).toBe("none");
  });

  it("counts Friday and Monday as days in a row, and skips the weekend", () => {
    const r = calc({ A: free(4, 7), B: free(4, 7), C: {} });
    expect(r.openings).toEqual([{ from: day(4), to: day(7), n: 2 }]);
    expect(r.team[day(5)]).toBeUndefined();
    expect(r.team[day(6)]).toBeUndefined();
  });

  it("skips a company holiday the same way: it is no working day and does not break a run", () => {
    // Open Tuesday and Thursday, Wednesday a holiday: two working days in a row.
    const hol = calc({ A: free(1, 2, 3), B: free(1, 2, 3), C: {} }, {}, 2, 2, [day(2)]);
    expect(hol.openings).toEqual([{ from: day(1), to: day(3), n: 2 }]);
    expect(hol.team[day(2)]).toBeUndefined();
    expect(hol.cells["A"]?.[day(2)]).toBeUndefined();
    // A holiday next to one open day does not make it two.
    expect(calc({ A: free(1, 2), B: free(1, 2), C: {} }, {}, 2, 2, [day(2)]).openings).toEqual([]);
  });

  it("counts a half day off as out", () => {
    const r = calc({ A: { free: [1, 2], off: { [day(1)]: 0.5 } }, B: free(1, 2), C: {} });
    expect(r.cells["A"]?.[day(1)]).toMatchObject({ state: "out", half: true });
    // Only B is open on the first day, so one day is left: no opening.
    expect(r.openings).toEqual([]);
    expect(calc({ A: { free: [1], off: { [day(1)]: 1 } }, B: {} }).cells["A"]?.[day(1)]).toMatchObject({ state: "out", half: false });
  });

  it("takes one estimator off the open count for each job nobody is assigned to, and says the day is held", () => {
    const two = { A: free(1, 2), B: free(1, 2), C: {} };
    const held = calc(two, { [day(1)]: 1, [day(2)]: 1 });
    expect(held.openings).toEqual([]);
    expect(held.team[day(1)]).toMatchObject({ state: "none", held: true, n: 1 });
    // With three open, one unassigned job still leaves two.
    const three = calc({ A: free(1, 2), B: free(1, 2), C: free(1, 2) }, { [day(1)]: 1, [day(2)]: 1 });
    expect(three.openings).toEqual([{ from: day(1), to: day(2), n: 2 }]);
    expect(three.team[day(1)]).toMatchObject({ state: "open", held: false });
    // Unassigned work on one of the two days leaves a single day, which is not an opening.
    const one = calc(two, { [day(2)]: 1 });
    expect(one.openings).toEqual([]);
    expect(one.team[day(1)]?.held).toBe(true);
    // A day nobody is open on is not "held": the unassigned job is not what closes it.
    expect(calc({ A: {}, B: {} }, { [day(1)]: 1 }).team[day(1)]?.held).toBe(false);
  });

  it("follows the two settings, which keep their values", () => {
    const people = { A: free(1), B: {}, C: {} };
    expect(calc(people, {}, 1, 1).openings).toEqual([{ from: day(1), to: day(1), n: 1 }]);
    expect(calc(people, {}, 1, 2).openings).toEqual([]);
    const source = readFileSync("public/legacy/hub-app.js", "utf8");
    expect(source).toContain("'Estimators needed for an opening'");
    expect(source).toContain("'Working days in a row'");
    expect(source).toContain("return {n:f(o.n, 2), run:f(o.run, 2)};");
  });
});

// ---------- one Gantt, two ways to color it ----------
describe("Openings and Projects are the same Gantt", () => {
  const NOW = "2026-12-30"; // a Wednesday; Fri Jan 1 is a company holiday
  let e: HubEngine;
  let N: string[] = [];
  const at = (day0: string, view: Doc = {}) => (new Date(day0 + "T12:00:00Z").getTime() - new Date(monday((view["qfrom"] as string) ?? NOW) + "T12:00:00Z").getTime()) / 864e5;
  beforeAll(async () => {
    e = await startEngine(NOW, {});
    N = copyOf(e).doc.team.filter((t) => (t as Doc)["active"] !== false).map((t) => t.name).slice(0, 5);
    expect(N.length).toBe(5);
  });
  const lane = (html: string, name: string) => lanesOf(html).find((l) => l.name === name);
  // Alex's example: the next likely opening must be Tue Jan 12.
  const example = () => {
    const [A, B, C, D, E] = N as [string, string, string, string, string];
    return scene(
      e,
      N,
      [
        { est: A, start: "2027-01-05", due: "2027-01-13" },
        { est: B, start: "2026-12-30", due: "2027-01-08" },
        { est: B, start: "2026-12-30", due: "2027-01-04" },
        { est: D, start: "2026-12-31", due: "2027-01-08" },
        { est: D, start: "2027-01-04", due: "2027-01-11" },
        { est: D, start: "2027-01-05", due: "2027-01-13" },
        { est: E, start: "2026-12-30", due: "2026-12-30" },
        { est: E, start: "2026-12-30", due: "2026-12-31" },
        { est: E, start: "2027-01-04", due: "2027-01-11" },
        { est: E, start: "2027-01-06", due: "2027-01-14" },
      ],
      [
        { name: A, from: "2026-12-21", to: "2026-12-31" },
        { name: B, from: "2027-01-08", to: "2027-01-11" },
        { name: C, from: "2026-12-28", to: "2026-12-31" },
      ],
    );
  };

  it("names Tue Jan 12 as the next likely opening in the five-estimator example", () => {
    const S = example();
    const found = e.pubOpenings(S, NOW, 8);
    expect(found[0]).toMatchObject({ from: "2027-01-12", n: 2 });
    // Jan 4 has two people open, but for one day only: New Year's Day is a holiday, and nobody is open on Dec 31.
    expect(found.some((o) => o.from <= "2027-01-04")).toBe(false);
    for (const mode of ["open", "proj"]) {
      const html = e.pubPage(S, { capmode: mode, qweeks: 4 }).html;
      // The sentence names the first day only, never a range.
      expect(html, mode).toMatch(/<p class="opnext">Next likely opening: from Tue Jan 12\.<\/p>/);
      expect(html, mode).toContain("A forecast, not a promise. Estimating confirms the date in the P2E channel.");
      expect(html, mode).toContain("<b>Team availability</b>");
    }
  });

  it("offers Show when the next opening is outside the weeks on screen, and moves the Gantt to that week", () => {
    const S = example();
    // Two weeks from Mon Dec 28 end on Sun Jan 10; the opening is on Jan 12.
    const two = e.pubPage(S, { qweeks: 2 }).html;
    expect(two).toContain(`Next likely opening: from Tue Jan 12. <button class="btn sm opshow" onclick="S.qfrom='2027-01-11';render()">Show</button>`);
    expect(e.pubPage(S, { qweeks: 4 }).html).not.toContain("opshow");
    const moved = e.pubPage(S, { qweeks: 2, qfrom: "2027-01-11" });
    expect(moved.html).not.toContain("opshow");
    // Two estimators are open on Jan 12 and 13, four from Jan 14: one block to the end of that week.
    expect(moved.tips).toContain("Jan 12 to Jan 15, Likely opening");
  });

  it("shows one job from Jan 4 to Jan 8 as work on all five days in Openings, and as a bar on the same five days in Projects", () => {
    const [A, B] = N as [string, string];
    const S = scene(e, N, [{ est: A, start: "2027-01-04", due: "2027-01-08" }]);
    const view = { qweeks: 2, qfrom: "2027-01-04" };
    const proj = lane(e.pubPage(S, { ...view, capmode: "proj" }).html, A);
    const open = lane(e.pubPage(S, { ...view, capmode: "open" }).html, A);
    expect(proj?.bars).toEqual([[0, 5, 6]]);
    expect(open?.bars).toEqual([[0, 5, 6]]);
    // No "Open" on any of the five days; the next week is open.
    expect(open?.open).toEqual([[7, 5]]);
    expect(lane(e.pubPage(S, { ...view, capmode: "open" }).html, B)?.open).toEqual([[0, 5], [7, 5]]);
    expect(e.pubPage(S, { ...view, capmode: "open" }).tips).toContain("Jan 4 to Jan 8, Has work");
    // Projects leaves days with no work blank.
    expect(lane(e.pubPage(S, { ...view, capmode: "proj" }).html, B)?.open).toEqual([]);
    expect(e.pubPage(S, { ...view, capmode: "proj" }).html).not.toContain('class="opb open"');
  });

  it("draws a one-day job as a one-day bar, on its own day", () => {
    const [A] = N as [string];
    const S = scene(e, N, [{ est: A, start: "2027-01-06", due: "2027-01-06" }]);
    for (const mode of ["open", "proj"]) expect(lane(e.pubPage(S, { capmode: mode, qweeks: 4 }).html, A)?.bars, mode).toEqual([[at("2027-01-06"), 1, 6]]);
    // No short bar is stretched back to three days any more.
    const source = readFileSync("public/legacy/hub-app.js", "utf8");
    expect(source.slice(source.indexOf("function qGantt("), source.indexOf("function qPlan("))).not.toMatch(/e-3\b|qPlan\(/);
  });

  it("runs a late job's bar through today, and counts it as work through today", () => {
    const [A, B] = N as [string, string];
    const S = scene(e, [A, B], [{ est: A, start: "2026-12-21", due: "2026-12-28" }]);
    for (const mode of ["open", "proj"]) expect(lane(e.pubPage(S, { capmode: mode }).html, A)?.bars, mode).toEqual([[0, 3, 6]]);
    expect(e.pubPage(S, { capmode: "proj" }).html).toMatch(/class="qbarb  late"/);
    // Not open today (Wed Dec 30); open from Thursday.
    expect(lane(e.pubPage(S, {}).html, A)?.open[0]).toEqual([3, 1]);
    expect(lane(e.pubPage(S, {}).html, B)?.open[0]).toEqual([2, 2]);
    // Thursday, then Monday (Friday is the holiday): two working days in a row.
    expect(e.pubOpenings(S, NOW, 8)[0]).toMatchObject({ from: "2026-12-31", n: 2 });
  });

  it("counts a job coming from design as work across its whole bar, and keeps its striped style in Projects", () => {
    const [A, B] = N as [string, string];
    const S = scene(e, [A, B], [{ est: A, start: "2027-01-04", due: "2027-01-06", state: "design" }]);
    const open = e.pubPage(S, { qweeks: 2 });
    expect(lane(open.html, A)?.bars).toEqual([[7, 3, 6]]);
    expect(lane(open.html, A)?.open).toEqual([[2, 2], [10, 2]]);
    expect(e.pubPage(S, { capmode: "proj" }).html).toMatch(/class="qbarb fc "/);
    expect(open.html).not.toMatch(/class="qbarb[^"]*fc/);
    expect(e.pubOpenings(S, NOW, 8).some((o) => o.from <= "2027-01-06" && o.to >= "2027-01-04")).toBe(false);
  });

  it("keeps an unassigned job off the page, and holds the day it closes for incoming work", () => {
    const [A, B] = N as [string, string];
    const free = scene(e, [A, B], []);
    expect(e.pubOpenings(free, NOW, 8)[0]).toMatchObject({ from: NOW, n: 2 });
    const S = scene(e, [A, B], [{ est: "Unassigned", start: "2027-01-04", due: "2027-01-08" }]);
    const found = e.pubOpenings(S, NOW, 8);
    expect(found.some((o) => o.from <= "2027-01-08" && o.to >= "2027-01-04")).toBe(false);
    expect(found.some((o) => o.from === "2027-01-11")).toBe(true);
    const p = e.pubPage(S, { qweeks: 4 });
    expect(p.tips).toContain("Jan 4 to Jan 8, Held for incoming work");
    expect(p.html).not.toContain("Unassigned");
    expect(p.html).not.toContain("Zephyr Client");
    // Both estimators still read as open on those days: the job is nobody's yet.
    expect(lane(p.html, A)?.open.some(([a, w]) => a === 7 && w === 5)).toBe(true);
  });

  it("puts every bar in the same place, at the same width and on the same row, in both views at 2, 4, 6 and 8 weeks", () => {
    const pages: [string, Doc][] = [["example", example() as Doc], ["practice shows", (() => { const c = copyOf(e); return { doc: c.doc, photos: c.photos, sample: true }; })()]];
    for (const [name, S] of pages)
      for (const w of [2, 4, 6, 8]) {
        const open = e.pubPage(S, { capmode: "open", qweeks: w }).html;
        const proj = e.pubPage(S, { capmode: "proj", qweeks: w }).html;
        const a = lanesOf(open);
        const b = lanesOf(proj);
        expect(a.length, `${name}, ${w} weeks`).toBeGreaterThan(1);
        expect(a.map((l) => [l.name, l.h, l.bars, l.out]), `${name}, ${w} weeks`).toEqual(b.map((l) => [l.name, l.h, l.bars, l.out]));
        expect(a.flatMap((l) => l.bars).length + (name === "example" ? 0 : 1), `${name}, ${w} weeks`).toBeGreaterThan(0);
        // The same first row, date header, closed days and today line; only the colors and labels differ.
        const frame = (h: string) => [
          h.slice(h.indexOf('<div class="qgh">'), h.indexOf('<div class="qgr')),
          [...h.matchAll(/<i class="qg(?:wk|today)[^>]*>/g)].map((m) => m[0].replace(/ data-qt="\d+"/, "")),
          [...h.matchAll(/<button class="[^"]*"[^>]*>\d weeks<\/button>/g)].map((m) => m[0]),
          h.includes(">This week</button>"),
        ];
        expect(frame(open).map((x, k) => (k === 0 ? String(x).replace(/ data-qt="\d+"/g, "") : x)), `${name}, ${w} weeks`).toEqual(
          frame(proj).map((x, k) => (k === 0 ? String(x).replace(/ data-qt="\d+"/g, "") : x)),
        );
      }
  });

  it("shows Open in Openings only where Projects has no bar and no time off, for every estimator and working day from today on", async () => {
    const check = (eng: HubEngine, S: Doc, today: string, name: string) => {
      const view = { qweeks: 8 };
      const open = lanesOf(eng.pubPage(S, { ...view, capmode: "open" }).html).filter((l) => l.name !== "Team availability");
      const proj = lanesOf(eng.pubPage(S, { ...view, capmode: "proj" }).html).filter((l) => l.name !== "Team availability");
      const hol = new Set(((S["doc"] as Doc)["holidays"] as { d: string }[]).map((h) => h.d));
      const first = monday(today);
      let seen = 0;
      let opens = 0;
      expect(open.length, name).toBeGreaterThan(0);
      open.forEach((l, k) => {
        for (let i = 0; i < 56; i++) {
          const d = plus(first, i);
          const isOpen = covers(l.open, i);
          if (d < today || weekend(d) || hol.has(d)) {
            expect(isOpen, `${name}: ${l.name} ${d}`).toBe(false);
            continue;
          }
          const p = proj[k];
          expect(isOpen, `${name}: ${l.name} ${d}`).toBe(!covers(p?.bars ?? [], i) && !covers(p?.out ?? [], i));
          seen++;
          if (isOpen) opens++;
        }
      });
      expect(seen, name).toBeGreaterThan(50);
      expect(opens, name).toBeGreaterThan(0);
    };
    check(e, example() as Doc, NOW, "example");
    const c = copyOf(e);
    check(e, { doc: c.doc, photos: c.photos, sample: true }, NOW, "practice shows");
    // The practice shows read as the live set, with client and show names switched off.
    const live = await liveEngine("2026-11-05T20:00:00+00:00");
    const lc = copyOf(live, true);
    expect(lc.doc["names"]).toBe(false);
    check(live, { doc: lc.doc, photos: lc.photos }, TODAY, "live-shaped");
  });

  it("says Has room or Busy by estimator from the same days as the Gantt, and never a percentage", () => {
    const [A, B, C, D, E] = N as [string, string, string, string, string];
    const html = e.pubPage(example(), {}).html;
    const word = (n: string) => new RegExp(`<b>${n}</b>[\\s\\S]*?<span class="caplv ok">([^<]+)</span>`).exec(html.slice(html.indexOf("pubppl"), html.indexOf("capseg")))?.[1];
    // In the two weeks from Dec 30: A is open on Jan 4, B on Jan 12, C most days, D today; E has work every day.
    expect([A, B, C, D, E].map(word)).toEqual(["Has room", "Has room", "Has room", "Has room", "Busy"]);
    // E: work on every working day in the office, so a full bar. C: no work at all.
    const bar = (n: string) => new RegExp(`<b>${n}</b>[\\s\\S]*?<span class="qbar" role="img" aria-label="([^"]+)"><i class="ok" style="width:(\\d+)%">`).exec(html)?.slice(1);
    expect(bar(E)).toEqual(["Busy", "100"]);
    expect(bar(C)).toEqual(["Has room", "0"]);
    // A is out through Dec 31, then has work on 6 of the 7 days in the office.
    expect(bar(A)).toEqual(["Has room", "86"]);
  });

  it("has no percentage card, no Room to take work and no percentage anywhere on the page", () => {
    const c = copyOf(e);
    const pages: Doc[] = [example() as Doc, { doc: c.doc, photos: c.photos, sample: true }];
    for (const S of pages)
      for (const view of [{}, { capmode: "proj" }, { capv: "list" }, { capv: "calendar" }, { qweeks: 8 }]) {
        const p = e.pubPage(S, view);
        expect(p.html).not.toContain("pubgauge");
        expect(p.html).not.toContain("Room to take work");
        expect(p.html).not.toContain("Share of the team");
        expect(text(p.html) + p.tips.join(" ") + p.cards.map(text).join(" ")).not.toMatch(/\d\s?%|percent/i);
        for (const word of ["Over capacity", "Near capacity", "Booked", "Partly booked", "Pricing days"]) expect(p.html, word).not.toContain(word);
      }
    for (const f of ["hub-2.css", "hub-3.css", "hub-4.css"]) expect(readFileSync(`public/legacy/${f}`, "utf8"), f).not.toMatch(/\.pubgauge/);
  });

  it("draws every bar in one solid color: no second shade inside it, on the public page or in the Hub", () => {
    const css = ["hub-2.css", "hub-3.css", "hub-4.css"].map((f) => readFileSync(`public/legacy/${f}`, "utf8")).join("\n");
    const source = readFileSync("public/legacy/hub-app.js", "utf8");
    // The darker "pricing days" part was a ::before sized by --ws and --ww.
    expect(css).not.toMatch(/--ws\b|--ww\b/);
    expect(source).not.toMatch(/--ws:|--ww:/);
    for (const rule of css.match(/\.qbarb[^{]*::before\{[^}]*\}/g) ?? []) expect(rule).not.toMatch(/background|box-shadow|border/);
    expect(css).not.toMatch(/\.qlegend i\.pd/);
    const hub = e.queueGantt({ qweeks: 8 });
    const c = copyOf(e);
    const pub = ["open", "proj"].map((m) => e.pubPage({ doc: c.doc, photos: c.photos, sample: true }, { capmode: m, qweeks: 8 }).html);
    for (const html of [hub.html, ...pub]) {
      expect(html).toContain('class="qbarb');
      // A bar holds a name and a type at most, never another block.
      for (const m of html.matchAll(/<(?:button|i) class="qbarb[^>]*>([\s\S]*?)<\/(?:button|i)>/g)) expect(m[1]).not.toMatch(/<i\b|<div\b|style=/);
      for (const m of html.matchAll(/class="qbarb[^"]*" style="([^"]*)"/g)) expect(m[1]).toMatch(/^(--qc:#[0-9A-Fa-f]{6};)?left:calc\(\d+ \/ var\(--n\) \* 100%\);width:calc\(\d+ \/ var\(--n\) \* 100% - 3px\);top:\d+px$/);
    }
    for (const where of [source, css, hub.html, ...pub]) {
      expect(where).not.toContain("Pricing days");
      expect(where).not.toMatch(/Partly booked/i);
    }
  });

  it("never cuts a job name off partway: a name that does not fit is left off, and stays in the hover card", () => {
    const css = readFileSync("public/legacy/hub-2.css", "utf8");
    const bar = css.match(/\.qbarb\{[^}]*\}/)?.[0] ?? "";
    // Names sit on the bar's first line or drop to a line that is not shown; none is shortened with an ellipsis.
    expect(bar).toMatch(/flex-wrap:wrap/);
    expect(bar).toMatch(/overflow:hidden/);
    expect(css.match(/\.qbarb b\{[^}]*\}/)?.[0]).not.toMatch(/ellipsis/);
    const p = e.pubPage(scene(e, N, [{ est: N[0] ?? "", start: "2027-01-06", due: "2027-01-06" }]), { capmode: "proj", qweeks: 8 });
    expect(p.cards.some((c) => c.includes("Zephyr Client 0"))).toBe(true);
  });

  it("shows no client, show, rep or pricing type anywhere in the Openings page, and no bar opens anything", () => {
    const c = copyOf(e);
    for (const r of e.openRows().filter((x) => x.est !== "Unassigned").slice(0, 4)) e.setRep(r.id, "Dana Whitlock", "");
    const pages: [string, Doc][] = [["example", example() as Doc], ["practice shows", { doc: copyOf(e).doc, photos: c.photos, sample: true }]];
    for (const [name, S] of pages)
      for (const w of [2, 4, 8]) {
        const p = e.pubPage(S, { capmode: "open", qweeks: w });
        // The whole page as sent to the browser: text, aria-labels, titles, data attributes and hidden text alike.
        const all = p.html + "\n" + p.tips.join("\n");
        expect(p.cards, name).toEqual([]);
        const rows = (S["doc"] as { rows: Row[] }).rows;
        expect(rows.length, name).toBeGreaterThan(3);
        for (const r of rows) {
          expect(all, `${name}: ${r.p.client}`).not.toContain(r.p.client.replace(/&/g, "&amp;"));
          expect(all, `${name}: ${r.p.show}`).not.toContain(r.p.show.replace(/&/g, "&amp;"));
          expect(all, `${name}: ${r.p.id}`).not.toMatch(new RegExp(`['"]${r.p.id}['"]`));
          if (r.p.pubRep) expect(all, name).not.toContain(String(r.p.pubRep["name"]));
        }
        expect(all, name).not.toMatch(/Fast Lane|Guaranteed|Revision|Brand rep|Account manager|--qc/);
        expect(all, name).not.toMatch(/openWb|openProj|<button class="qbarb/);
        // Below the page's own top bar, nothing carries a title, and every label is a control's name or a date and a state.
        const inner = p.html.slice(p.html.indexOf('class="pubtitle"'));
        expect(inner, name).not.toMatch(/\btitle="/);
        // Every bar is a plain, unclickable mark that says only that there is work, and when.
        const bars = [...p.html.matchAll(/<i class="qbarb ow"[^>]*><\/i>/g)].map((m) => m[0]);
        expect(bars.length, name).toBe([...p.html.matchAll(/class="qbarb/g)].length);
        expect(bars.length, name).toBeGreaterThan(0);
        for (const b of bars) expect(b).toMatch(/^<i class="qbarb ow" style="[^"]*" data-qt="\d+" tabindex="0" role="img" aria-label="[A-Z][a-z]{2} \d{1,2}( to [A-Z][a-z]{2} \d{1,2})?, Has work"><\/i>$/);
        for (const t of p.tips) expect(t, name).toMatch(/^[A-Z][a-z]{2} \d{1,2}( to [A-Z][a-z]{2} \d{1,2})?, (Has work|Open|Likely opening|Held for incoming work|New Year&#39;s Day)$/);
        for (const m of inner.matchAll(/aria-label="([^"]*)"/g))
          expect(m[1], name).toMatch(/^(View|Gantt shows|Earlier|Later|Has room|Busy|[A-Z][a-z]{2} \d{1,2}( to [A-Z][a-z]{2} \d{1,2})?, (Has work|Open|Likely opening|Held for incoming work))$/);
      }
    // The same jobs do show in Projects.
    expect(e.pubPage(example(), { capmode: "proj", qweeks: 4 }).html).toContain("Zephyr Client 0");
  });

  it("uses the same legend place in both views, with the words each view needs", () => {
    const S = example();
    const legend = (h: string) => /<div class="qlegend oplegend">(.*?)<\/div>/.exec(h)?.[1]?.replace(/<[^>]+>/g, "|").split("|").filter(Boolean);
    expect(legend(e.pubPage(S, { capmode: "open" }).html)).toEqual(["Has work", "Open", "Out", "Likely opening", "Today"]);
    expect(legend(e.pubPage(S, { capmode: "proj" }).html)).toEqual(["Fast Lane ballpark", "Guaranteed proposal", "Revision", "Coming from design", "Out", "Likely opening", "Today"]);
    for (const mode of ["open", "proj"]) {
      const h = e.pubPage(S, { capmode: mode }).html;
      expect(h.indexOf("oplegend"), mode).toBeGreaterThan(h.indexOf("This week"));
      expect(h.indexOf("oplegend"), mode).toBeLessThan(h.indexOf('class="opg"'));
      // Time off is the same striped block with the word Out.
      expect(h, mode).toMatch(/<i class="qgout" style="[^"]*" data-tip="[^"]*"><span>Out<\/span><\/i>/);
    }
  });
});

// ---------- company holidays ----------
describe("company holidays", () => {
  const NOW = "2026-12-30";
  it("starts with New Year's Day 2027 once, without saving anything, and stays removed once an admin removes it", async () => {
    const e = await startEngine(NOW, {});
    expect(e.holidays()).toEqual([NYD]);
    expect(e.holSaved()).toBe(false);
    e.holAdd("2027-05-31", "Memorial Day");
    expect(e.holidays()).toEqual([NYD, { d: "2027-05-31", name: "Memorial Day" }]);
    e.holDel("2027-01-01");
    expect(e.holidays()).toEqual([{ d: "2027-05-31", name: "Memorial Day" }]);
    e.holDel("2027-05-31");
    // An empty saved list is the admin's list: New Year's Day does not come back.
    expect(e.holSaved()).toBe(true);
    expect(e.holidays()).toEqual([]);
    expect((copyOf(e).doc["holidays"] as Doc[]).length).toBe(0);
    expect(e.settingsPage()).toContain("No company holidays set.");
  });

  it("leaves due dates, turnaround and planned hours alone: the working-day helper is unchanged", async () => {
    const e = await startEngine(NOW, {});
    const source = readFileSync("public/legacy/hub-app.js", "utf8");
    expect(source).toContain("const qWd = iso => { const g = new Date(iso+'T12:00:00').getDay(); return g!==0 && g!==6; };");
    // One working day after Thu Dec 31 is still Fri Jan 1, holiday or not.
    expect(e.dueIn("2026-12-31", 1)).toBe("2027-01-01");
    const before = JSON.stringify(e.openRows().map((r) => r.plan));
    e.holAdd("2027-01-04", "Extra day");
    expect(JSON.stringify(e.openRows().map((r) => r.plan))).toBe(before);
    // Nothing that works out a due date, a turnaround or planned hours reads the holidays.
    const lines = source.split("\n");
    const helpers = lines.filter((l) => /^(?:const|function) (qWd|qFwd|qBack|qBizAdd|qBizSub|qBiz|oooOn|oooDay|oooHrs|qExp|qTurn|qHrs|capAvail|capWin)\b/.test(l));
    expect(helpers.length).toBeGreaterThan(10);
    for (const l of [...helpers, source.slice(source.indexOf("function qPlan(q){"), source.indexOf("// A job's bar, and the days its estimator has work"))])
      expect(l).not.toMatch(/capHol|holidays/);
    // The calendar reads them for one thing: which days to shade. Its hours never do.
    const cal = source.slice(source.indexOf("function qCal("), source.indexOf("function queueView("));
    expect(cal.match(/capHol|holidays/g)).toEqual(["capHol"]);
    expect(cal).toContain("hol = dt.getDay()%6 ? capHol(iso) : ''");
  });

  it("is in the published copy, shades its day like a weekend in both public views and in the Hub, and names it in the hover card", async () => {
    const e = await startEngine(NOW, {});
    const c = copyOf(e);
    expect(c.doc["holidays"]).toEqual([NYD]);
    const S = { doc: c.doc, photos: c.photos, sample: true };
    // Fri Jan 1 is the fifth column of the week of Mon Dec 28.
    const shaded = /<i class="qgwk hol" style="left:calc\(4 \/ var\(--n\) \* 100%\)" data-qt="\d+"><\/i>/;
    for (const p of [e.pubPage(S, { capmode: "open" }), e.pubPage(S, { capmode: "proj" }), e.queueGantt({})]) {
      expect(p.html).toMatch(shaded);
      expect(p.html).toMatch(/<span class="wk " data-qt="\d+">1<\/span>/);
      expect(p.tips).toContain("Jan 1, New Year&#39;s Day");
    }
    // No Open and no likely opening on the day itself.
    const open = e.pubPage(S, { capmode: "open" });
    for (const l of lanesOf(open.html)) expect(covers(l.open, 4), l.name).toBe(false);
    expect(open.html).not.toMatch(/class="opb lo" style="left:calc\(4 /);
    const without = { ...S, doc: { ...c.doc, holidays: [] } };
    expect(e.pubPage(without, { capmode: "open" }).html).not.toContain("qgwk hol");
  });

  it("lists them in Settings with the rule in plain words", async () => {
    const e = await startEngine(NOW, {});
    const html = e.settingsPage();
    expect(html).toContain("<h3>Company holidays</h3>");
    expect(html).toContain("New Year&#39;s Day");
    expect(html).toMatch(/Jan(uary)? 1, 2027/);
    expect(html).toContain(">Add holiday</button>");
    expect(html).toContain("An estimator is open on a working day when no job of theirs is running, from its start date through its due date, and they are not out. A half day off counts as out.");
    expect(html).toContain("Each job nobody is assigned to yet takes one estimator off the count.");
    expect(html.slice(html.indexOf("<h3>Likely openings</h3>"), html.indexOf("<h3>Company holidays</h3>"))).not.toMatch(/\broom\b|hours/);
  });
});

// ---------- the signed-in queue's Gantt ----------
describe("the signed-in queue's Gantt", () => {
  const NOW = "2026-12-30";
  let e: HubEngine;
  beforeAll(async () => {
    e = await startEngine(NOW, {});
  });

  it("keeps its 4 weeks, its Unassigned row and bars that open the show, and gets none of the Openings parts", () => {
    const g = e.queueGantt();
    expect(g.html).toContain("--n:28");
    expect(g.html).toMatch(/<button class="on"[^>]*>4 weeks<\/button>/);
    expect(lanesOf(g.html)[0]?.name).toBe("Unassigned");
    expect(g.html).toMatch(/<button class="qbarb[^>]*onclick="open(Proj|Wb)\('[^']+'\)"/);
    expect([...g.html.matchAll(/class="qbarb/g)].length).toBe([...g.html.matchAll(/<button class="qbarb[^>]*onclick="open(?:Proj|Wb)\('[^']+'\)"/g)].length);
    for (const word of ["Team availability", "Next likely opening", "Likely opening", "Openings", "opb", "oplegend", "opshow", "A forecast, not a promise", ">Open<"]) expect(g.html, word).not.toContain(word);
    expect(g.tips.every((t) => t.endsWith("New Year&#39;s Day"))).toBe(true);
    const legend = /<span class="qlegend">(.*?)<\/span><\/div>/.exec(g.html)?.[1]?.replace(/<[^>]+>/g, "|").split("|").filter(Boolean);
    expect(legend).toEqual(["Fast Lane ballpark", "Guaranteed proposal", "Revision", "Coming from design", "Out of office", "Today"]);
  });

  it("draws each bar from its start date to its due date, through today when it is late", () => {
    const g = e.queueGantt({ qweeks: 8 });
    const first = monday(NOW);
    const last = plus(first, 55);
    const col = (d: string) => Math.max(0, Math.min(56, (Date.parse(d + "T12:00:00Z") - Date.parse(first + "T12:00:00Z")) / 864e5));
    const work = (r: { state: string }) => r.state === "queued" || r.state === "progress";
    let n = 0;
    for (const r of e.openRows()) {
      const end = work(r) && r.due < NOW ? NOW : r.due;
      if (end < first || r.start > last) continue;
      const label = `aria-label="${r.client.replace(/&/g, "&amp;")}, ${r.show.replace(/&/g, "&amp;")}. `;
      const at = g.html.indexOf(label);
      expect(at, r.client).toBeGreaterThan(0);
      const tag = g.html.slice(g.html.lastIndexOf("<button", at), at);
      const [left, width] = geo(/style="([^"]*)"/.exec(tag)?.[1] ?? "");
      expect([left, width], `${r.client}: ${r.start} to ${end}`).toEqual([col(r.start), Math.max(1, col(end) + 1 - col(r.start))]);
      n++;
    }
    expect(n).toBeGreaterThan(5);
  });
});

// ---------- the practice shows ----------
describe("openings from the queue", () => {
  it("leaves a standby person out, and counts them once brought in", async () => {
    const e = await startEngine(TODAY, {});
    expect(body(page(e).html)).not.toContain(ADAM);
    expect(lanesOf(page(e).html).map((l) => l.name)).not.toContain(ADAM);
    expect(e.standby(ADAM, false).ok).toBe(true);
    const c = e.capSnap({}, { status: { [ADAM]: { active: true, standby: false } } }) as unknown as Copy;
    const html = e.pubPage({ doc: c.doc, photos: c.photos, sample: true }).html;
    expect(lanesOf(html).map((l) => l.name)).toContain(ADAM);
    // With nothing of his own in the queue, he is open from today.
    expect(lanesOf(html).find((l) => l.name === ADAM)?.open.length).toBeGreaterThan(0);
  });

  it("names an opening in week three while the page shows two weeks", async () => {
    const e = await startEngine(TODAY, {});
    // Everyone is out through Tue Nov 17: the two weeks on screen (Nov 2 to Nov 15) have nobody open.
    for (const n of e.people().estimators) e.addTimeOff(n, TODAY, "2026-11-17");
    const next = (e.openings({}) as { next_opening: { from: string; to: string } }).next_opening;
    expect(next.from > "2026-11-17").toBe(true);
    const p = page(e);
    expect(p.html).toContain("--n:14");
    expect(p.html).toMatch(/<button class="on"[^>]*>2 weeks<\/button>/);
    expect(p.html).toMatch(/Next likely opening: from [A-Z][a-z]{2} [A-Z][a-z]{2} \d{1,2}\. <button class="btn sm opshow"/);
    expect(p.html).not.toMatch(/Next likely opening: [^<]* to /);
    expect(e.openings({}) as Doc).toMatchObject({ status: "ok" });
  });

  it("says so when there is no opening in the next 8 weeks", async () => {
    const e = await startEngine(TODAY, {});
    for (const n of e.people().estimators) e.addTimeOff(n, TODAY, "2027-01-31");
    expect(page(e).html).toContain(
      "No likely opening in the next 8 weeks. Check with estimating before you promise a date.",
    );
    expect(e.openings({}) as Doc).toMatchObject({ status: "ok", openings: [], next_opening: null });
  });

  it("returns each opening's start date, end date and estimator count from get_openings", async () => {
    const e = await startEngine(TODAY, {});
    const names = e.people().estimators;
    // Two estimators left in the office, and nothing of theirs running after their last due date.
    for (const n of names.slice(2)) e.addTimeOff(n, TODAY, "2027-03-31");
    const tool = e.openings({}) as { openings: { from: string; to: string; estimators_with_room: number }[]; next_opening: Doc; rules: Doc };
    expect(tool.openings.length).toBeGreaterThan(0);
    for (const o of tool.openings) {
      expect(Object.keys(o).sort()).toEqual(["estimators_with_room", "from", "to"]);
      expect(o.from <= o.to).toBe(true);
      expect(o.estimators_with_room).toBe(2);
    }
    expect(tool.next_opening).toEqual(tool.openings[0]);
    expect(tool.rules).toMatchObject({ estimators_needed: 2, working_days_in_a_row: 2 });
  });
});

// ---------- a live queue that is empty or out of date ----------
describe("never showing an empty queue as availability", () => {
  const FRESH = "2026-11-05T20:00:00+00:00";
  const live = liveEngine;
  let saved = "";
  beforeAll(() => {
    saved = liveSaved();
  });

  it("counts a queue as current for 3 working days after its last change", async () => {
    const e = await live(FRESH);
    // Today is Fri Nov 6: three working days back is Tue Nov 3 (Los Angeles).
    expect(e.queueCheck("2026-11-03T20:00:00+00:00").ok).toBe(true);
    expect(e.queueCheck("2026-11-03T07:30:00+00:00")).toMatchObject({ ok: false, why: "stale" }); // still Nov 2 in Los Angeles
    expect(e.queueCheck("2026-10-30T20:00:00+00:00")).toMatchObject({ ok: false, why: "stale" });
    expect(e.queueCheck("")).toMatchObject({ ok: false, why: "stale" });
  });

  it("returns no openings from get_openings, and shows none on the page, when the queue is stale", async () => {
    const e = await live("2026-10-20T20:00:00+00:00");
    const o = e.openings({}) as Doc;
    expect(o).toMatchObject({ status: "queue_not_current", openings: [], next_opening: null });
    expect(o["queue_last_updated"]).toBe("2026-10-20T20:00:00+00:00");
    const p = page(e, undefined, true);
    expect(p.html).toContain("queue isn&#39;t up to date, so openings can&#39;t be shown yet. Ask in the P2E channel.");
    expect(p.html).toContain("Queue last updated Oct 20, 2026");
    // The message sits under the title, where the "Queue last updated" line is, not in a card of its own.
    const title = p.html.slice(p.html.indexOf('class="pubtitle"'), p.html.indexOf('class="qstats'));
    expect(title).toMatch(/<p class="pubstalemsg" role="status">Estimating&#39;s queue isn&#39;t up to date[^<]*<\/p><p class="mut sm pubqat">Queue last updated Oct 20, 2026/);
    expect(p.html).not.toContain("pubgauge");
    for (const mode of ["open", "proj"]) {
      const g = page(e, { capmode: mode, qweeks: 8 }, true);
      for (const word of ["Next likely opening", "No likely opening", "Likely opening", "Room to take work", "Has room", "Busy", ">Open<", 'class="opb', "A forecast, not a promise"]) expect(g.html, `${mode}: ${word}`).not.toContain(word);
      expect(text(g.html), mode).not.toMatch(/\d\s?%|\broom\b|\bopen\b/i);
      // The work itself still shows; only the openings are held back.
      expect(g.html, mode).toContain('class="qbarb');
      expect(g.tips.every((t) => t.endsWith(", Has work")), mode).toBe(true);
    }
    // Projects, List and Calendar still show what is loaded.
    expect(page(e, { capmode: "proj" }, true).html).toContain('class="qbarb');
    expect(page(e, { capv: "list" }, true).html).toContain("In progress");
    expect(page(e, { capv: "calendar" }, true).html).toContain('class="qcb');
  });

  it("treats a live queue with no shows as not current", async () => {
    const e = await live(FRESH);
    for (const r of e.openRows()) e.shut(r.id);
    expect(e.queueCheck(FRESH)).toMatchObject({ ok: false, why: "empty" });
    expect(e.openings({}) as Doc).toMatchObject({ status: "queue_not_current", openings: [] });
  });

  it("treats a live queue where every show is unassigned as not current", async () => {
    const e = await live(FRESH);
    for (const r of e.openRows()) e.assign(r.id, "");
    expect(e.openRows().every((r) => r.est === "Unassigned")).toBe(true);
    expect(e.queueCheck(FRESH)).toMatchObject({ ok: false, why: "empty" });
    expect(e.openings({}) as Doc).toMatchObject({ status: "queue_not_current", openings: [] });
    const p = page(e, undefined, true);
    expect(p.html).toContain("openings can&#39;t be shown yet");
    expect(p.html).not.toContain("Needs an estimator");
  });

  it("gives the same dates on the page and from get_openings, with the queue's last update", async () => {
    const e = await live(FRESH);
    const tool = e.openings({}) as { status: string; openings: { from: string; to: string; estimators_with_room: number }[]; queue_last_updated: string };
    expect(tool.status).toBe("ok");
    expect(tool.openings.length).toBeGreaterThan(0);
    const c = copyOf(e, true);
    const onPage = e.pubOpenings({ doc: c.doc, photos: c.photos }, TODAY, 8);
    expect(onPage.map((o) => [o.from, o.to, o.n])).toEqual(tool.openings.map((o) => [o.from, o.to, o.estimators_with_room]));
    expect(c.doc["queueAt"]).toBe(tool.queue_last_updated);
    expect(page(e, undefined, true).html).toContain("Queue last updated Nov 5, 2026");
    // A later start and a shorter window stay inside the same answer.
    const later = e.openings({ from: "2026-11-16", weeks: 2 }) as { openings: { from: string; to: string }[] };
    expect(e.pubOpenings({ doc: c.doc, photos: c.photos }, "2026-11-16", 2).map((o) => [o.from, o.to])).toEqual(later.openings.map((o) => [o.from, o.to]));
    // The tool's answer names no show, client, hours, price or reason.
    expect(Object.keys(tool).sort()).toEqual(["next_opening", "note", "openings", "queue_last_updated", "rules", "status", "today", "window"]);
    for (const r of e.openRows()) expect(JSON.stringify(tool)).not.toContain(r.client);
    expect(JSON.stringify(tool)).not.toMatch(/hour|hrs|price|cost|\$|reason/i);
  });

  it("shows rep names when the Client and show names switch is off", async () => {
    const e = await live(FRESH);
    const first = e.openRows().find((r) => r.est !== "Unassigned");
    e.setRep(first?.id ?? "", "Dana Whitlock", "");
    const p = page(e, { capv: "list" }, true);
    expect(p.html).toContain("Dana Whitlock");
    expect(p.html).toMatch(/<b>\d+x\d+ booth<\/b>/);
    for (const x of (JSON.parse(saved) as { PROJ: { client: string }[] }).PROJ)
      expect(p.html).not.toContain(`<b>${x.client.replace(/&/g, "&amp;")}</b>`);
  });
});

// ---------- reps, and what the page leaves out ----------
describe("the rep on every job", () => {
  let e: HubEngine;
  let ids: string[] = [];
  beforeAll(async () => {
    e = await startEngine(TODAY, {});
    const rows = e.openRows().filter((r) => r.est !== "Unassigned");
    for (const r of e.openRows()) e.setRep(r.id, "", "");
    ids = rows.map((r) => r.id);
    e.setRep(ids[0] ?? "", "Dana Whitlock", "Priya Raman"); // a brand rep, and an account manager too
    e.setRep(ids[1] ?? "", "", "Priya Raman"); // only an account manager
    e.setRep(ids[2] ?? "", "Matt Biby", ""); // Key accounts
    e.setRep(ids[3] ?? "", "Lance Randall", ""); // Leadership
  });
  const repOf = (c: Copy, id: string) => c.doc.rows.find((r) => r.p.id === id)?.p.pubRep ?? null;

  it("is the brand rep, or the account manager when no brand rep is set, or nobody", () => {
    const c = copyOf(e);
    expect(repOf(c, ids[0] ?? "")).toMatchObject({ name: "Dana Whitlock", role: "Brand rep" });
    expect(repOf(c, ids[1] ?? "")).toMatchObject({ name: "Priya Raman", role: "Account manager", team: "Client services" });
    expect(repOf(c, ids[4] ?? "")).toBeNull();
    const list = page(e, { capv: "list" }).html;
    expect(list).toContain("<th>Rep</th>");
    expect(list).toContain("Dana Whitlock");
    expect(list).toContain("No rep set");
  });

  it("carries only the rep's name, role, team and photo, never an email or a phone number", () => {
    const c = copyOf(e);
    expect(Object.keys(repOf(c, ids[0] ?? "") ?? {}).sort()).toEqual(["avatar", "name", "role", "team"]);
    expect(Object.keys(c.doc).sort()).toEqual(
      ["capOpen", "faces", "holidays", "names", "ooo", "queueAt", "repOrder", "rows", "team", "today", "weekHrs"],
    );
    expect(Object.keys(c.doc.rows[0]?.p ?? {}).sort()).toEqual(
      ["city", "client", "d", "due", "efNo", "est", "id", "jobno", "p2e", "pubRep", "show", "status", "w"],
    );
    const keys = new Set<string>();
    const text = JSON.stringify(c.doc, (k, v: unknown) => (keys.add(k), v));
    expect([...keys].filter((k) => /price|cost|retail|margin|markup|budget|subtotal|total|email|phone|reason/i.test(k))).toEqual([]);
    expect(text).not.toMatch(/@|\(\d{3}\) \d{3}/);
    for (const o of c.doc.ooo) expect(Object.keys(o).sort()).toEqual(["from", "half", "id", "name", "to"]);
  });

  it("groups the list by rep in the queue's team order, with No rep set last and no Rep column", () => {
    const html = page(e, { capv: "list", capgrp: "rep" }).html;
    expect(html).not.toContain("<th>Rep</th>");
    const heads = [...html.matchAll(/<tr class="sub"><td colspan="6">(.*?) <span class="mut">(\d+)<\/span><\/td>/g)].map((m) => [
      (m[1] ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
      Number(m[2]),
    ]);
    // Business development, Key accounts, Client services, Leadership; then the jobs with nobody set.
    expect(heads.map((h) => h[0])).toEqual([
      "MB Matt Biby Key accounts",
      "DW Dana Whitlock Client services",
      "PR Priya Raman Client services",
      "LR Lance Randall Leadership",
      "No rep set",
    ]);
    const shown = copyOf(e).doc.rows.filter((r) => r.est !== "Unassigned").length;
    expect(heads.reduce((a, h) => a + (h[1] as number), 0)).toBe(shown);
    // Grouped by estimator the Rep column stays.
    expect(page(e, { capv: "list", capgrp: "est" }).html).toContain("<th>Rep</th>");
    const source = readFileSync("public/legacy/hub-app.js", "utf8");
    expect(source).toContain("[['status','Status'],['est','Estimator'],['rep','Rep']]");
  });

  it("names the rep without their role in the Projects and Calendar hover cards, and puts their photo or initials on the bar", () => {
    const proj = page(e, { capmode: "proj", qweeks: 2 });
    expect(proj.cards.some((c) => c.includes("<dt>Rep</dt>") && c.includes("Dana Whitlock"))).toBe(true);
    // The role is left off this card only (Alex, Dec 31 2026).
    expect(proj.cards.join("")).not.toMatch(/Brand rep|Account manager|qtc-rep/);
    expect(proj.cards.some((c) => c.includes("No rep set"))).toBe(true);
    expect(proj.html).toMatch(/<button class="qbarb[^>]*><span class="qav[^"]*xs[^"]*">/);
    const cal = page(e, { capv: "calendar" });
    expect(cal.cards.some((c) => c.includes("<dt>Rep</dt>") && c.includes("Priya Raman"))).toBe(true);
    expect(cal.cards.join("")).not.toMatch(/Brand rep|Account manager/);
  });
});

describe("what the public page shows", () => {
  let e: HubEngine;
  let un: string[] = [];
  const VIEWS: [string, Doc][] = [
    ["Openings", {}],
    ["Projects", { capmode: "proj", qweeks: 8 }],
    ["List by status", { capv: "list" }],
    ["List by estimator", { capv: "list", capgrp: "est" }],
    ["List by rep", { capv: "list", capgrp: "rep" }],
    ["Calendar", { capv: "calendar" }],
  ];
  beforeAll(async () => {
    e = await startEngine(TODAY, {});
    const rows = e.openRows();
    // A name only the unassigned shows carry, so finding it anywhere means one leaked.
    rows.filter((r) => r.est === "Unassigned").forEach((r, i) => e.setRep(r.id, `Unassigned Rep ${i}`, ""));
    const mine = new Set(rows.filter((r) => r.est !== "Unassigned").flatMap((r) => [r.client, r.show]));
    un = rows.filter((r) => r.est === "Unassigned").flatMap((r) => [r.client, r.show]).filter((n) => !mine.has(n));
    expect(un.length).toBeGreaterThan(0);
  });

  it("opens on Gantt at 2 weeks with Openings on, in the order Gantt, List, Calendar", () => {
    const html = page(e).html;
    expect(html).toMatch(/aria-label="View"><button class="on"[^>]*>Gantt<\/button><button class=""[^>]*>List<\/button><button class=""[^>]*>Calendar<\/button>/);
    expect(html).toMatch(/aria-label="Gantt shows"><button class="on"[^>]*>Openings<\/button><button class=""[^>]*>Projects<\/button>/);
    expect(html).toMatch(/<button class="on"[^>]*>2 weeks<\/button>/);
    expect(html).toContain("--n:14");
    expect(html).toContain("Team availability");
    expect(html).toContain("A forecast, not a promise. Estimating confirms the date in the P2E channel.");
    for (const l of ["Has work", "Open", "Out", "Likely opening", "Today"]) expect(html).toContain(`</i>${l}</span>`);
  });

  it("keeps the 4, 6 and 8 week buttons working in both Gantt views", () => {
    for (const mode of ["open", "proj"])
      for (const w of [4, 6, 8]) {
        const html = page(e, { capmode: mode, qweeks: w }).html;
        expect(html).toContain(`--n:${w * 7}`);
        expect(html).toMatch(new RegExp(`<button class="on"[^>]*>${w} weeks</button>`));
      }
    // Inside the Hub the Gantt still opens on 4 weeks.
    expect(readFileSync("public/legacy/hub-app.js", "utf8")).toContain("const weeks = S.qweeks || (S.pub ? 2 : 4),");
  });

  it("shows no Unassigned row, group or job in any view, and tiles that match the jobs shown", () => {
    const c = copyOf(e);
    const shown = c.doc.rows.filter((r) => r.est !== "Unassigned");
    expect(shown.length).toBeLessThan(c.doc.rows.length);
    const work = (r: Row) => r.state === "queued" || r.state === "progress";
    for (const [name, view] of VIEWS) {
      const p = page(e, view);
      const all = p.html + p.tips.join(" ") + p.cards.join(" ");
      expect(all, name).not.toContain("Unassigned");
      expect(all, name).not.toContain("Needs an estimator");
      expect(all, name).not.toContain("Not assigned yet");
      for (const n of un) expect(all, `${name}: ${n}`).not.toContain(n.replace(/&/g, "&amp;"));
      const tiles = [...p.html.matchAll(/<div class="qtile"><b class="num">(\d+)<\/b><span>([^<]+)<\/span>/g)].map((m) => [m[2], Number(m[1])]);
      expect(Object.fromEntries(tiles), name).toMatchObject({
        Active: shown.filter(work).length,
        "In progress": shown.filter((r) => r.state === "progress").length,
        Queued: shown.filter((r) => r.state === "queued").length,
        "Coming from design": shown.filter((r) => r.state === "design").length,
      });
    }
    // Every job in the list is one of the jobs counted.
    const list = page(e, { capv: "list" }).html;
    const jobs = [...body(list).matchAll(/<tr><td><b>/g)].length;
    expect(jobs).toBe(shown.filter((r) => ["queued", "progress", "design"].includes(r.state)).length);
  });

  it("keeps the Unassigned group in the signed-in queue", () => {
    expect(e.queuePage()).toContain("Needs an estimator");
    expect(e.people().pickers).toContain("Unassigned");
  });

  it("shows no client, show or rep name in the Openings view, hover cards included", () => {
    for (const r of e.openRows().filter((x) => x.est !== "Unassigned").slice(0, 3)) e.setRep(r.id, "Dana Whitlock", "");
    for (const w of [2, 8]) {
      const p = page(e, { qweeks: w });
      const seen = body(p.html) + p.tips.join(" ");
      expect(p.cards).toEqual([]);
      expect(p.tips.length).toBeGreaterThan(0);
      for (const t of p.tips) expect(t).toMatch(/^[A-Z][a-z]{2} \d{1,2}( to [A-Z][a-z]{2} \d{1,2})?, (Has work|Open|Likely opening|Held for incoming work)$/);
      for (const r of e.openRows()) {
        expect(seen).not.toContain(r.client.replace(/&/g, "&amp;"));
        expect(seen).not.toContain(r.show.replace(/&/g, "&amp;"));
      }
      expect(seen).not.toContain("Dana Whitlock");
      expect(seen).not.toMatch(/\bhrs?\b|hours/i);
    }
    // The rep does show on the other views.
    expect(page(e, { capv: "list" }).html).toContain("Dana Whitlock");
  });

  it("carries no prices, planned hours, contact details or time-off reasons in any view", () => {
    for (const [name, view] of VIEWS) {
      const p = page(e, view);
      // The logo and photos are inline image data; everything else is what a visitor reads.
      const seen = (p.html + p.tips.join(" ") + p.cards.join(" ")).replace(/src="data:[^"]*"/g, "").replace(/<[^>]+>/g, " ");
      expect(seen, name).not.toMatch(/\$\s?\d|\bhrs?\b|\bhours\b|@|\(\d{3}\) \d{3}|PTO|Personal/);
    }
  });

  it("says in the office, not available, on the team line", () => {
    const html = page(e, { capv: "list" }).html;
    expect(html).toMatch(/Team capacity [a-z ]+: \d of \d estimators in the office\./);
    expect(html).not.toContain("estimators available");
  });
});

// ---------- the calendar: the same days as the Gantt (Alex, Dec 30 2026) ----------
type Drawn = { html: string; jobs: ({ id: string; kind: string } | null)[] };
/** The calendar a page draws: its days, each show's block days, each day's planned hours, and the days with a "+N more". */
const calOf = (g: Drawn) => {
  const days: string[] = [];
  const blocks = new Map<string, Set<string>>();
  const late = new Set<string>();
  const hours = new Map<string, { tip: string; shown: number }>();
  const more = new Set<string>();
  const shaded = new Map<string, string>();
  for (const wk of g.html.split('<div class="qwk"').slice(1)) {
    const col = new Map<number, string>();
    for (const m of wk.matchAll(/<div class="qbg ([^"]*)" style="grid-column:(\d+);grid-row:1 \/ -1" onclick="S\.qday='([\d-]+)'/g)) {
      col.set(Number(m[2]), m[3] ?? "");
      days.push(m[3] ?? "");
      if (/(^| )wk( |$)/.test(m[1] ?? "")) shaded.set(m[3] ?? "", /(^| )hol( |$)/.test(m[1] ?? "") ? "hol" : "wk");
    }
    for (const m of wk.matchAll(/<button class="qcb work ([^"]*)" style="[^"]*grid-column:(\d+) \/ (\d+);[^"]*"[^>]*data-qt="(\d+)"/g)) {
      const id = g.jobs[Number(m[4])]?.id ?? "?";
      const set = blocks.get(id) ?? new Set<string>();
      for (let c = Number(m[2]); c < Number(m[3]); c++) set.add(col.get(c) ?? "?");
      blocks.set(id, set);
      if (/(^| )late( |$)/.test(m[1] ?? "")) late.add(id);
    }
    for (const m of wk.matchAll(/<span class="qld [^"]*" style="grid-column:(\d+);grid-row:1" data-tip="([\d.]+) hrs of planned pricing[^"]*">(\d+)h<\/span>/g))
      hours.set(col.get(Number(m[1])) ?? "?", { tip: m[2] ?? "", shown: Number(m[3]) });
    for (const m of wk.matchAll(/<button class="qmore" style="grid-column:(\d+);/g)) more.add(col.get(Number(m[1])) ?? "?");
  }
  return { days, blocks, late, hours, more, shaded };
};
/** The Gantt a page draws, from `first`: each show's bar days, and which bars are late. */
const ganttOf = (g: Drawn, first: string) => {
  const bars = new Map<string, Set<string>>();
  const late = new Set<string>();
  for (const m of g.html.matchAll(/<button class="qbarb([^"]*)" style="([^"]*)" data-qt="(\d+)"/g)) {
    const id = g.jobs[Number(m[3])]?.id ?? "?";
    const [left, width] = geo(m[2] ?? "");
    bars.set(id, new Set(Array.from({ length: width }, (_, i) => plus(first, left + i))));
    if (/(^| )late( |$)/.test(m[1] ?? "")) late.add(id);
  }
  return { bars, late };
};
const sorted = (x?: Set<string>) => [...(x ?? [])].sort();

describe("the calendar shows each job on the same days as the Gantt", () => {
  const NOW = "2026-12-30"; // a Wednesday
  let e: HubEngine;
  let early: HubEngine;
  let N: string[] = [];
  beforeAll(async () => {
    e = await startEngine(NOW, {});
    early = await startEngine(TODAY, {});
    N = copyOf(e).doc.team.filter((t) => (t as Doc)["active"] !== false).map((t) => t.name).slice(0, 4);
  });

  it("on the public page: start date through due date, through today when late, one day for a one-day job", () => {
    const [A, B, C, D] = N as [string, string, string, string];
    const S = scene(e, N, [
      { est: A, start: "2027-01-04", due: "2027-01-15" }, // two weeks, across a weekend
      { est: B, start: "2027-01-06", due: "2027-01-06" }, // one day
      { est: C, start: "2026-12-21", due: "2026-12-28" }, // late: runs through today
      { est: D, start: "2027-01-11", due: "2027-01-20", state: "design" }, // coming from design
    ]);
    for (const qm of ["2026-12", "2027-01"]) {
      const cal = calOf(e.pubPage(S, { capv: "calendar", qm }));
      expect(cal.days.length).toBe(42);
      const first = cal.days[0] ?? "";
      const gantt = ganttOf(e.pubPage(S, { capv: "gantt", capmode: "proj", qfrom: first, qweeks: 6 }), first);
      expect([...cal.blocks.keys()].sort(), qm).toEqual([...gantt.bars.keys()].sort());
      for (const [id, days] of gantt.bars) expect(sorted(cal.blocks.get(id)), `${qm} ${id}`).toEqual(sorted(days));
      // Late is the Gantt's rule: past due and still being worked.
      expect([...cal.late], qm).toEqual([...gantt.late]);
    }
    const jan = calOf(e.pubPage(S, { capv: "calendar", qm: "2027-01" }));
    expect(sorted(jan.blocks.get("x1"))).toEqual(["2027-01-06"]);
    expect(sorted(jan.blocks.get("x0"))).toEqual(Array.from({ length: 12 }, (_, i) => plus("2027-01-04", i)));
    expect(sorted(jan.blocks.get("x2"))).toEqual(["2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30"]);
    expect([...jan.late]).toEqual(["x2"]);
    // No hours on the public calendar, and the note says what a block is.
    const html = e.pubPage(S, { capv: "calendar", qm: "2027-01" }).html;
    expect(html).not.toMatch(/class="qld|\bhrs\b|planned pricing/);
    expect(html).toContain("Each block runs from the start date to the due date, and through today when the show is late.");
    expect(html).not.toContain("counted back from its due date");
  });

  it("in the signed-in queue: every block drawn is its Gantt bar's days, and P2E tiles, colors and clicks stay", () => {
    let whole = 0;
    // The practice shows as of Nov 6 (most running, some to come), and as of Dec 30 (every one late, so through today).
    for (const [eng, qm] of [[early, "2026-10"], [early, "2026-11"], [early, "2026-12"], [e, "2026-11"], [e, "2026-12"], [e, "2027-01"]] as const) {
      const drawn = eng.queueCal({ qm });
      const cal = calOf(drawn);
      const first = cal.days[0] ?? "";
      const gantt = ganttOf(eng.queueGantt({ qfrom: first, qweeks: 6 }), first);
      expect(gantt.bars.size, qm).toBeGreaterThan(0);
      for (const [id, days] of gantt.bars) {
        const got = cal.blocks.get(id) ?? new Set<string>();
        // A block is never on a day its bar is not; a day it misses is one the calendar folds into "+N more".
        for (const d of got) expect(days.has(d), `${qm} ${id} ${d}`).toBe(true);
        const missing = [...days].filter((d) => !got.has(d));
        for (const d of missing) expect(cal.more.has(d), `${qm} ${id} ${d}`).toBe(true);
        if (!missing.length) whole++;
      }
      for (const id of cal.blocks.keys()) expect(gantt.bars.has(id), `${qm} ${id}`).toBe(true);
      expect([...cal.late].filter((id) => !gantt.late.has(id)), qm).toEqual([]);
      // Every block still opens its show or its version.
      expect([...drawn.html.matchAll(/<button class="qcb /g)].length).toBe([...drawn.html.matchAll(/<button class="qcb [^>]*onclick="open(?:Proj|Wb)\('[^']+'\)"/g)].length);
    }
    expect(whole).toBeGreaterThan(5);
    const html = early.queueCal({ qm: "2026-11" }).html;
    expect(html).toContain("The number in each day is the planned pricing hours, which are still planned back from the due date, so a block can cover days with no hours.");
    expect(html).toContain("Each block runs from the start date to the due date, and through today when the show is late.");
    // The type filters are as they were.
    expect([...html.matchAll(/<button class="qchip on"/g)].length).toBe(3);
  });

  it("keeps each day's planned hours exactly as they were: counted on the plan's own days, not the block's", async () => {
    const NOW = TODAY;
    const eng = await startEngine(NOW, {});
    const rows = eng.openRows() as unknown as { id: string; state: string; start: string; due: string; plan: { s: string; e: string; hrs: number; days: number; rdays?: number } }[];
    // A job whose start-to-due span is longer than its pricing days: queued a week before it is due, with one pricing day, on the due date.
    const long = rows.filter((r) => r.state === "queued" && r.plan.days === 1 && r.plan.s === r.due && (Date.parse(r.due) - Date.parse(r.start)) / 864e5 >= 6)[0];
    expect(long).toBeDefined();
    if (!long) return;
    // Its block covers working days from today on that hold none of its hours.
    const idle = Array.from({ length: 30 }, (_, i) => plus(NOW, i)).filter((d) => !weekend(d) && d >= long.start && d < long.plan.s);
    expect(idle.length).toBeGreaterThan(2);
    // Before this change a day's hours were each show's hours spread over its pricing days. Worked out here the same way.
    const was = (d: string, skip = "") => (weekend(d) || d < NOW ? 0 : rows.filter((r) => r.id !== skip && r.plan.s <= d && r.plan.e >= d).reduce((a, r) => a + r.plan.hrs / (r.plan.rdays || r.plan.days), 0));
    let checked = 0;
    let quiet = 0;
    for (const qm of ["2026-10", "2026-11", "2026-12"]) {
      const cal = calOf(eng.queueCal({ qm }));
      for (const d of cal.days) {
        const h = was(d);
        const got = cal.hours.get(d);
        if (h > 0.05) {
          expect(got, d).toEqual({ tip: h.toFixed(1), shown: Math.round(h) });
          checked++;
        } else expect(got, d).toBeUndefined();
        // Inside a job's block but off its pricing days: the block is there, its hours are not.
        if (d >= NOW && !weekend(d))
          for (const r of rows.filter((x) => cal.blocks.get(x.id)?.has(d) && (d < x.plan.s || d > x.plan.e))) {
            expect(Number(got?.tip ?? 0), `${d} ${r.id}`).toBeCloseTo(was(d, r.id), 1);
            quiet++;
          }
      }
    }
    expect(checked).toBeGreaterThan(3);
    expect(quiet).toBeGreaterThan(2);
    // And a company holiday changes no day's hours.
    const before = JSON.stringify([...calOf(eng.queueCal({ qm: "2026-11" })).hours]);
    expect(before.length).toBeGreaterThan(50);
    eng.holAdd("2026-11-10", "Extra day");
    expect(calOf(eng.queueCal({ qm: "2026-11" })).shaded.get("2026-11-10")).toBe("hol");
    expect(JSON.stringify([...calOf(eng.queueCal({ qm: "2026-11" })).hours])).toBe(before);
  });

  it("shades a company holiday like a weekend, in the queue and on the public page, with its name on the day", () => {
    const c = copyOf(e);
    for (const g of [e.queueCal({ qm: "2027-01" }), e.pubPage({ doc: c.doc, photos: c.photos, sample: true }, { capv: "calendar", qm: "2027-01" })]) {
      const cal = calOf(g);
      expect(cal.shaded.get("2027-01-01")).toBe("hol");
      expect(cal.shaded.get("2027-01-02")).toBe("wk");
      expect(cal.shaded.has("2027-01-04")).toBe(false);
      expect(g.html).toMatch(/<button class="qdn [^"]*" style="grid-column:6;grid-row:1" data-tip="New Year&#39;s Day" onclick="S\.qday='2027-01-01'/);
    }
  });
});

// ---------- the published copy holds no planned hours ----------
describe("the copy the public page downloads", () => {
  const keysOf = (doc: unknown) => {
    const keys = new Set<string>();
    JSON.stringify(doc, (k, v: unknown) => {
      keys.add(k);
      return v;
    });
    return keys;
  };
  it("has no planned hours and nothing of a show's plan, in the practice copy or the live one", async () => {
    const sample = await startEngine(TODAY, {});
    const live = await liveEngine(TODAY + "T12:00:00.000Z");
    for (const [name, c] of [["sample", copyOf(sample)], ["live", copyOf(live, true)]] as const) {
      expect(c.doc.rows.length, name).toBeGreaterThan(5);
      for (const r of c.doc.rows) expect(Object.keys(r).sort(), name).toEqual(["cur", "due", "est", "p", "req", "start", "state", "style"]);
      const keys = keysOf(c.doc.rows);
      for (const k of ["plan", "hrs", "hours", "planHrs", "rdays", "days", "time"]) expect(keys.has(k), `${name} ${k}`).toBe(false);
      // The only hours in the copy: the team's weekly setting, which is not a show's.
      expect([...keysOf(c.doc)].filter((k) => /hrs|hour|plan/i.test(k)), name).toEqual(["weekHrs"]);
    }
  });

  it("still draws every view without them, and a visitor's page works no plan out", async () => {
    const e = await startEngine(TODAY, {});
    for (const capv of ["gantt", "list", "calendar"]) for (const capmode of ["open", "proj"]) expect(page(e, { capv, capmode }).html.length, capv).toBeGreaterThan(2000);
    const source = readFileSync("public/legacy/hub-app.js", "utf8");
    expect(source).toContain("capRows = function(){ return rows; }; qPlan = function(){ return null; };");
    expect(readFileSync("src/lib/mcp/engine-bridge.js", "utf8").split("function __capSnap(")[1]?.split("function __openings(")[0]).not.toMatch(/qPlan|plan:/);
    // The signed-in Hub keeps them.
    expect(e.openRows()[0]?.plan).toMatchObject({ hrs: expect.any(Number) as number });
  });
});
