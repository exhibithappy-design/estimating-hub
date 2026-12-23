// Chip's labor rules check on I&D (Alex, Dec 22 2026): what Chip is given, what it may suggest,
// and that a day changes only through Apply.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { beforeAll, describe, expect, it } from "vitest";

import { cleanReview, personHours, rulesRequest, type RulesDay } from "@/lib/labor-rules";
import { holidayDate, rulesPrompt, weekday, type LaborRules } from "@/lib/labor-rules-prompt";

const day = (over: Partial<RulesDay> = {}): RulesDay => ({
  kind: "Install", date: "2027-07-03", stP: 4, stH: 8, otP: 0, otH: 0, ...over,
});

describe("holiday dates of the union sheets", () => {
  it("places fixed and moving holidays in 2026 and 2027", () => {
    expect(holidayDate("Independence Day", 2027)).toBe("2027-07-04");
    expect(holidayDate("MLK Day", 2027)).toBe("2027-01-18");
    expect(holidayDate("Presidents Day", 2027)).toBe("2027-02-15");
    expect(holidayDate("Washington Day", 2027)).toBe("2027-02-15");
    expect(holidayDate("Memorial Day", 2026)).toBe("2026-05-25");
    expect(holidayDate("Memorial Day", 2027)).toBe("2027-05-31");
    expect(holidayDate("Labor Day", 2027)).toBe("2027-09-06");
    expect(holidayDate("Columbus Day", 2027)).toBe("2027-10-11");
    expect(holidayDate("Election Day", 2026)).toBe("2026-11-03");
    expect(holidayDate("Thanksgiving", 2026)).toBe("2026-11-26");
    expect(holidayDate("Thanksgiving-Friday", 2026)).toBe("2026-11-27");
  });
  it("follows Easter", () => {
    expect(holidayDate("Easter Sunday", 2026)).toBe("2026-04-05");
    expect(holidayDate("Good Friday", 2027)).toBe("2027-03-26");
    expect(holidayDate("Mardi Gras", 2027)).toBe("2027-02-09");
  });
  it("matches the workbook's own Canadian dates for 2027", () => {
    expect(holidayDate("Victoria Day", 2027)).toBe("2027-05-24");
    expect(holidayDate("Civic Holiday", 2027)).toBe("2027-08-02");
    expect(holidayDate("Thanksgiving", 2027, true)).toBe("2027-10-11");
  });
  it("gives no date to a holiday that has none, and reads a starred heading", () => {
    expect(holidayDate("Employees B-Day", 2027)).toBeNull();
    expect(holidayDate("Election Day**", 2026)).toBe("2026-11-03");
  });
  it("names the weekday of a date", () => {
    expect(weekday("2027-07-03")).toBe("Saturday");
    expect(weekday("2026-12-25")).toBe("Friday");
  });
});

describe("what Chip is given", () => {
  const rules: LaborRules = {
    holidays2026: { cities: [{ city: "Chicago", holidays: ["Independence Day", "Christmas Day"], rest: "ST OT DT N" }], notes: ["* note"] },
    holidays2027: { cities: [{ city: "Chicago", holidays: ["Independence Day"], rest: "ST OT DT" }], notes: [] },
    canadian2027: [["Canada Day", "Thursday, July 1, 2027", "National"]],
    rates2027: [["CHICAGO", "211", "292", "369"]],
    domestic: { intro: ["Minimums charged in all facilities."], rows: [{ "City / Market": "Chicago & Rosemont", "City Contacts": "A Person", "Work Hours": "ST: 8:00 AM – 4:30 PM, Mon–Fri", col12: "CHICAGO" }] },
    international: { intro: [], rows: [] },
    tax: { intro: ["X = taxable"], rows: [{ Group: "IL-CHI", Cities: "Chicago", State: "IL", "Total Tax %": "0.1025" }, { Group: "NV-LV", Cities: "Las Vegas", State: "NV" }] },
  };
  const req = rulesRequest.parse({
    turn: "6f1c2b1e-8a57-4c5e-9d0b-0a4f6a1c2d3e", city: "Chicago, IL", venue: "McCormick Place", rateCity: "Chicago",
    st: 211, ot: 292, taxPct: 0, days: [day(), day({ date: "2027-07-06", kind: "Dismantle" })],
  });
  const prompt = rulesPrompt(rules, req);

  it("carries the schedule with weekdays worked out", () => {
    expect(prompt).toContain("Day 1: Install, Saturday 2027-07-03, ST 4 people x 8 hrs, OT 0 people x 0 hrs");
    expect(prompt).toContain("Day 2: Dismantle, Tuesday 2027-07-06");
  });
  it("dates each city's holidays near the schedule, and no others", () => {
    expect(prompt).toContain("Independence Day = Sunday 2027-07-04");
    expect(prompt).not.toContain("Christmas Day =");
  });
  it("keeps the vendor's contact names and other states' tax rows out", () => {
    expect(prompt).not.toContain("A Person");
    expect(prompt).toContain("IL-CHI");
    expect(prompt).not.toContain("NV-LV");
  });
});

describe("what a reply may show and change", () => {
  const days = [day(), day({ date: "2027-07-06", stP: 4, stH: 8, otP: 2, otH: 2 })];
  const finding = (over: object) => ({
    level: "flag", title: "Saturday is overtime", detail: "All day Saturday is OT.", source: "nth",
    where: "Domestic selling conditions, Chicago & Rosemont", day: 1, fix: { stP: 0, stH: 0, otP: 4, otH: 8 }, ...over,
  });

  it("keeps a well-formed suggestion and names the sheet", () => {
    const out = cleanReview({ rule_city: "Chicago & Rosemont", summary: "One thing.", findings: [finding({})] }, days);
    expect(out.city).toBe("Chicago & Rosemont");
    expect(out.findings).toHaveLength(1);
    expect(out.findings[0]?.source).toBe("Nth Degree selling conditions 2027, Domestic selling conditions, Chicago & Rosemont");
    expect(out.findings[0]?.fix).toEqual({ stP: 0, stH: 0, otP: 4, otH: 8 });
    expect(personHours(out.findings[0]!.fix!)).toBe(personHours(days[0]!));
  });
  it("drops a change to a day that is not on the schedule, or with a number the table cannot hold", () => {
    const out = cleanReview({ findings: [
      finding({ day: 9 }), finding({ fix: { stP: -1, stH: 8, otP: 0, otH: 0 } }), finding({ fix: { stP: 4, stH: 30, otP: 0, otH: 0 } }),
      finding({ fix: { stP: 4, stH: "8", otP: 0, otH: 0 } }), finding({ fix: { stP: 4, stH: 8, otP: 0, otH: 0 } }),
    ] }, days);
    expect(out.findings.map((f) => f.fix)).toEqual([null, null, null, null, null]);
    expect(out.findings[0]?.day).toBeNull();
  });
  it("drops findings without words, anything that is not a finding, and keeps at most 12", () => {
    expect(cleanReview({ findings: [finding({ title: " " }), finding({ detail: "" }), "x", null] }, days).findings).toEqual([]);
    expect(cleanReview({ findings: Array.from({ length: 30 }, () => finding({})) }, days).findings).toHaveLength(12);
    expect(cleanReview("not json", days)).toEqual({ city: "", summary: "", findings: [] });
  });
  it("lists flags before notes and treats an unknown level as a note", () => {
    const out = cleanReview({ findings: [finding({ level: "note", title: "n" }), finding({ level: "urgent", title: "u" }), finding({ title: "f" })] }, days);
    expect(out.findings.map((f) => [f.level, f.title])).toEqual([["flag", "f"], ["note", "n"], ["note", "u"]]);
  });
  it("refuses a schedule it cannot read", () => {
    const base = { turn: "6f1c2b1e-8a57-4c5e-9d0b-0a4f6a1c2d3e", city: "", venue: "", rateCity: "", st: 0, ot: 0, taxPct: 0 };
    expect(rulesRequest.safeParse({ ...base, days: [] }).success).toBe(false);
    expect(rulesRequest.safeParse({ ...base, days: [day({ date: "July 3" })] }).success).toBe(false);
    expect(rulesRequest.safeParse({ ...base, days: [day({ date: "" })] }).success).toBe(true);
  });
});

describe("the I&D step in the committed prototype", () => {
  let run: <T>(source: string) => T;
  beforeAll(() => {
    const storage = new Map<string, string>();
    const context = createContext({
      window: { addEventListener() {}, innerWidth: 1440, location: { hash: "" } },
      document: { readyState: "loading", addEventListener() {} },
      localStorage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v) },
      location: { hash: "" }, setInterval: () => 0, setTimeout: () => 0, clearInterval() {}, clearTimeout() {},
      requestAnimationFrame() {}, URL, Uint32Array, crypto: globalThis.crypto,
    });
    runInContext(readFileSync("public/legacy/hub-app.js", "utf8"), context);
    run = <T>(source: string) => runInContext(source, context) as T;
    run(`
      render = function(){}; scheduleSave = function(){};
      var lrP = {id:'lr1',client:'C',show:'C',city:'Chicago, IL',w:20,d:20,showOpen:'2027-07-08',installStart:'2027-07-03',jobno:'1'};
      var lrOpen = () => { W = makeW(lrP); W.version.status = 'Draft'; W.idd.days = [{kind:'Install',date:'2027-07-03',stP:4,stH:8,otP:0,otH:0},{kind:'Install',date:'2027-07-05',stP:4,stH:8,otP:0,otH:0}]; PROJ.push(Object.assign({status:'active'}, lrP)); W.pid = 'lr1';
        S.idchk = {wid:W.id, sig:idSig(W.idd.days), days:W.idd.days.map(idDayOf), res:{city:'Chicago', summary:'', findings:[{level:'flag', title:'t', detail:'d', source:'s', day:1, fix:{stP:0,stH:0,otP:4,otH:8}}]}}; };
    `);
  });

  it("changes a day only when Apply is pressed, and only that day", () => {
    run("lrOpen()");
    expect(run("JSON.stringify(W.idd.days[0])")).toContain('"stP":4');
    run("idApply(0)");
    expect(run("[W.idd.days[0].stP, W.idd.days[0].stH, W.idd.days[0].otP, W.idd.days[0].otH]")).toEqual([0, 0, 4, 8]);
    expect(run("[W.idd.days[1].stP, W.idd.days[1].stH, W.idd.days[1].otP, W.idd.days[1].otH]")).toEqual([4, 8, 0, 0]);
    expect(run("S.idchk.res.findings[0].done")).toBe(true);
  });
  it("does not apply a suggestion to a day the person has changed since", () => {
    run("lrOpen(); W.idd.days[0].stP = 6");
    run("idApply(0)");
    expect(run("[W.idd.days[0].stP, W.idd.days[0].otP]")).toEqual([6, 0]);
  });
  it("never changes an issued version", () => {
    run("lrOpen(); W.version.status = 'Issued'; lockAsk = function(){ S.asked = true; }");
    run("idApply(0)");
    expect(run("[W.idd.days[0].stP, W.idd.days[0].otP]")).toEqual([4, 0]);
    expect(run("S.asked")).toBe(true);
  });
});
