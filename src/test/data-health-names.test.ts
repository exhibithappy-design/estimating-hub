// Alex, Dec 22 2026: Naomi gets Data health for proposal name suggestions only, and may
// accept or reject those. Admins keep all of it; everyone else gets none.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { beforeAll, describe, expect, it } from "vitest";

let run: (source: string) => unknown;
beforeAll(() => {
  const context = createContext({
    window: { addEventListener() {}, innerWidth: 1440, location: { hash: "" } },
    document: { readyState: "loading", addEventListener() {} },
    localStorage: { getItem: () => null, setItem() {} },
    location: { hash: "" }, setInterval: () => 0, setTimeout: () => 0,
    clearInterval() {}, URL, Uint32Array, crypto: globalThis.crypto,
  });
  runInContext(readFileSync("public/legacy/hub-app.js", "utf8"), context);
  run = (source) => runInContext(source, context);
  run(`var nameGap = {rc_table:'glossary', field:'name', item:'#A'}, hoursGap = {rc_table:'inventory', field:'hrs', item:'#A'},
    itemName = {rc_table:'inventory', field:'name', item:'#A'},
    naomi = {role:'Estimator', name:'Naomi Maggio'}, liz = {role:'Estimator', name:'Liz Tran'}, alex = {role:'Admin', name:'Alex Lancuba'};`);
});

describe("who gets Data health", () => {
  it("admins get all of it", () => {
    expect(run("dhRole(alex)")).toBe("all");
    expect(run("dhMay(nameGap, alex) && dhMay(hoursGap, alex)")).toBe(true);
  });
  it("Naomi gets name suggestions only", () => {
    expect(run("dhRole(naomi)")).toBe("names");
    expect(run("dhMay(nameGap, naomi)")).toBe(true);
    expect(run("dhMay(hoursGap, naomi)")).toBe(false);
    expect(run("dhMay(itemName, naomi)")).toBe(false);
  });
  it("other estimators get none of it", () => {
    expect(run("dhRole(liz)")).toBe("");
    expect(run("dhMay(nameGap, liz)")).toBe(false);
  });
  it("Naomi's accept goes to the reviewed names, never the draft rate card", () => {
    run("ME.role = 'Estimator'; ME.name = 'Naomi Maggio'; DMODE = 'clean'; window.EH_ef = {saveName: () => Promise.resolve(true)};");
    const before = run("JSON.stringify(RCS.draft.glossary || [])");
    const plan = run("var pl = dhPlan(nameGap, 'Reception counter'); JSON.stringify({names: pl.names, applied: pl.applied, error: pl.error})");
    expect(JSON.parse(plan as string)).toMatchObject({ names: true, applied: { table: "proposal_names", field: "name", to: "Reception counter" } });
    run("pl.write()");
    expect(run("JSON.stringify(RCS.draft.glossary || [])")).toBe(before);
    expect(run("propName(RCS.draft, '#A').name")).toBe("Reception counter");
    expect(run("dhPlan(hoursGap, '0.5').error")).toBeTruthy();
  });
  it("an admin's accepted name is saved the same way since Dec 22 2026, not into the draft rate card", () => {
    run("ME.role = 'Admin'; ME.name = 'Alex Lancuba'; DMODE = 'clean'; RCS.log = [];");
    const plan = run("var pa = dhPlan(nameGap, 'Admin wording'); JSON.stringify({names: pa.names, applied: pa.applied})");
    expect(JSON.parse(plan as string)).toMatchObject({ names: true, applied: { table: "proposal_names", to: "Admin wording" } });
    run("pa.write()");
    expect(run("RCS.log.length")).toBe(0);
    expect(run("propName(RCS.draft, '#A')")).toMatchObject({ name: "Admin wording", reviewed: true });
    run("ME.role = 'Estimator'; ME.name = 'Naomi Maggio';");
  });
  it("a name cannot be accepted from the sample set", () => {
    run("DMODE = 'sample'");
    expect(run("dhPlan(nameGap, 'Reception counter').error")).toMatch(/live data/);
  });
});
