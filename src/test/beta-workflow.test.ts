// Beta feedback, Part B (Dec 2026): rules run in the committed prototype script itself.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { hideSampleNow, hubDoc, startMode } from "@/legacy/storage-rules";

let run: <T>(source: string) => T;
const storage = new Map<string, string>();

beforeAll(() => {
  const context = createContext({
    window: { addEventListener() {}, innerWidth: 1440, location: { hash: "" } },
    document: { readyState: "loading", addEventListener() {}, querySelectorAll: () => [] },
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    },
    location: { hash: "" },
    setInterval: () => 0,
    setTimeout: () => 0,
    clearInterval() {},
    clearTimeout() {},
    URL,
    Uint32Array,
    crypto: globalThis.crypto,
  });
  runInContext(readFileSync("public/legacy/hub-app.js", "utf8"), context);
  run = <T>(source: string) => runInContext(source, context) as T;
});
beforeEach(() => storage.delete("eh-hub-cfg"));

describe("importing proposal names", () => {
  // Alex, Dec 22 2026: names live in the Hub. An import saves a row as reviewed when the item has no
  // Hub name; the same name changes nothing; a different name waits for a person to pick.
  type Plan = { recs: [string, { name: string; src: string; sku: string }][]; orph: { sku: string }[]; same: number; kept: number };
  const plan = (out: string, names: string, conf = "[]", inv = "{}") =>
    run<Plan>(`glPlan(${out}, ${names}, ${conf}, ${inv}, 'Naomi Maggio', '2026-12-22T00:00:00.000Z')`);
  it("saves a new name as reviewed, from the glossary, under the inventory's item number", () => {
    const p = plan("[{sku:'#a-1', name:'Counter'}]", "{}", "[]", "{'#A-1':{sku:'#A-1', name:'EF counter'}}");
    expect(p.recs).toEqual([
      ["#A-1", { name: "Counter", ef_name: "EF counter", sku: "#A-1", by: "Naomi Maggio", at: "2026-12-22T00:00:00.000Z", src: "glossary" }],
    ]);
  });
  it("changes nothing for a name the Hub already has", () => {
    const p = plan("[{sku:'#A-1', name:'Reception  Counter'}]", "{'#A-1':{name:'reception counter'}}");
    expect(p.recs).toHaveLength(0);
    expect(p.same).toBe(1);
  });
  it("lists a different name as a conflict and never saves it unless the file's name is picked", () => {
    const conf = run<{ sku: string; pick: string }[]>("glNameConflicts([{sku:'#A-1', name:'File name'}], {'#A-1':{name:'Hub name'}})");
    expect(conf.map((c) => [c.sku, c.pick])).toEqual([["#A-1", ""]]);
    const keep = plan("[{sku:'#A-1', name:'File name'}]", "{'#A-1':{name:'Hub name'}}", "[{sku:'#A-1', pick:'hub'}]");
    expect(keep.recs).toHaveLength(0);
    expect(keep.kept).toBe(1);
    const file = plan("[{sku:'#A-1', name:'File name'}]", "{'#A-1':{name:'Hub name'}}", "[{sku:'#A-1', pick:'file'}]");
    expect(file.recs.map(([k, r]) => [k, r.name])).toEqual([["#A-1", "File name"]]);
  });
  it("lists an item number that is not in the inventory, and still saves its name", () => {
    const p = plan("[{sku:'#NEW-9', name:'LED wall'}]", "{}");
    expect(p.orph.map((o) => o.sku)).toEqual(["#NEW-9"]);
    expect(p.recs.map(([k]) => k)).toEqual(["#NEW-9"]);
  });
});

describe("queue sorting", () => {
  const order = (set: string) =>
    run<string[]>(`(() => { ${set}; const q = (id, due, client) => ({due, est:'A', style:'fastlane', state:'queued', p:{id, client, show:'S', p2e:{}}});
      return qSorted([q('p1','2027-02-01','Zeta'), q('p2','2027-01-05','Mango'), q('p3','2027-03-01','Alpha')]).map(x => x.p.id); })()`);
  it("starts on due date, soonest first", () => {
    expect(order("delete S.qsort; delete S.qdir")).toEqual(["p2", "p1", "p3"]);
  });
  it("sorts by another column in either direction", () => {
    expect(order("S.qsort = 'project'; S.qdir = 1")).toEqual(["p3", "p2", "p1"]);
    expect(order("S.qsort = 'project'; S.qdir = -1")).toEqual(["p1", "p2", "p3"]);
    run("delete S.qsort; delete S.qdir");
  });
});

describe("rate card review cadence by category", () => {
  it("is seeded at 2 years, 1 year, 6 months, 1 year and 2 years", () => {
    expect(run<[string, number][]>("rcReview().map(c => [c.label, c.months])")).toEqual([
      ["Master rate card", 24],
      ["Graphics", 12],
      ["Raw materials", 6],
      ["Partner services", 12],
      ["AV", 24],
    ]);
  });
  it("takes a cadence changed in Settings, and counts from the day it was marked reviewed", () => {
    storage.set("eh-hub-cfg", JSON.stringify({ rcCadence: { graphics: 3 }, rcReviewed: { graphics: "2026-08-31" } }));
    const g = run<{ months: number; next: string; last: string }>("rcReview().find(c => c.k === 'graphics')");
    expect(g.months).toBe(3);
    expect(g.next).toBe("2026-11-30");
  });
  it("is due soon from one week before", () => {
    const r = run<{ soon: boolean; due: boolean }[]>(`(() => { const at = n => isoOf(addDays(TODAY, n));
      localStorage.setItem('eh-hub-cfg', JSON.stringify({rcCadence:{master:1, graphics:1, materials:1}, rcReviewed:{master:addMonths(at(7), -1), graphics:addMonths(at(8), -1), materials:addMonths(at(0), -1)}}));
      return rcReview().slice(0, 3).map(c => ({soon:c.soon, due:c.due})); })()`);
    expect(r).toEqual([
      { soon: true, due: false },
      { soon: false, due: false },
      { soon: false, due: true },
    ]);
  });
});

describe("workbook timer", () => {
  it("pauses after 15 minutes without activity unless Settings says otherwise", () => {
    expect(run<number>("tIdleMin()")).toBe(15);
    storage.set("eh-hub-cfg", JSON.stringify({ timerIdle: 20 }));
    expect(run<number>("tIdleMin()")).toBe(20);
  });
  it("never logs time past the idle limit after the last activity", () => {
    const secs = run<number>(`(() => { const id = Object.keys(WBK)[0], now = Date.now(); WBK[id].time = [];
      TLAST = now - 3*3600e3; TIMER = {wid:id, u:ME.name, s:now - 4*3600e3, tab:'main', ts:now - 4*3600e3, tabs:{}}; tClose();
      return WBK[id].time[0].secs; })()`);
    expect(secs).toBe(3600 + 15 * 60);
  });
});

describe("hide sample data for everyone", () => {
  it("opens every browser on live data while it is on", () => {
    expect(startMode("sample", true)).toBe("clean");
    expect(startMode("sample", false)).toBe("sample");
  });
  it("moves an open browser off the sample set, but not in the middle of a tour", () => {
    expect(hideSampleNow(hubDoc({ hideSample: true }), "sample", undefined)).toBe(true);
    expect(hideSampleNow(hubDoc({ hideSample: true }), "sample", "clean")).toBe(false);
    expect(hideSampleNow(hubDoc({ hideSample: true }), "clean", undefined)).toBe(false);
    expect(hideSampleNow(hubDoc(null), "sample", undefined)).toBe(false);
  });
  it("takes the Sample data switch out of the header", () => {
    expect(run<boolean>("tbar().includes('seedsw')")).toBe(true);
    storage.set("eh-hub-cfg", JSON.stringify({ hideSample: true }));
    expect(run<boolean>("tbar().includes('seedsw')")).toBe(false);
  });
});

describe("tour wording on publishing", () => {
  it("says a published proposal goes to the brand rep and the job team", () => {
    const text = run<string>("JSON.stringify(Object.values(TOURS).flatMap(t => (t.steps || t).map ? (t.steps || t).map(s => s.b) : []))");
    expect(text).toContain("A published proposal goes to the brand rep and the job team. The brand rep sends it to the client.");
    expect(text).not.toMatch(/one client link/);
  });
});
