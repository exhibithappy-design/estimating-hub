// The Inventory page (Alex, Dec 22 2026): one live inventory in both data sets, read-only with
// Sample data on, install hours for admins only, names for admins and Naomi, 200 rows at a time,
// and an issued version keeping the names it was issued with.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

let run: <T = unknown>(source: string) => T;
beforeAll(() => {
  const context = createContext({
    window: { addEventListener() {}, innerWidth: 1440, innerHeight: 900, location: { hash: "" } },
    document: { readyState: "loading", addEventListener() {}, getElementById: () => null, querySelector: () => null },
    localStorage: { getItem: () => null, setItem() {} },
    location: { hash: "" }, setInterval: () => 0, setTimeout: () => 0, requestAnimationFrame: () => 0,
    clearInterval() {}, clearTimeout() {}, URL, Uint32Array, crypto: globalThis.crypto,
  });
  runInContext(readFileSync("public/legacy/hub-app.js", "utf8"), context);
  run = <T>(source: string) => runInContext(source, context) as T;
  // Drawing and saving are the page's business: here only the rules run.
  run("render = function(){}; scheduleSave = function(){}; toast = function(){};");
  run(`var saved = []; window.EH_ef = {saveName: (k, r) => { saved.push([k, r]); return Promise.resolve(true); }};
    var sku0 = RCS.draft.inventory[0].sku, hrs0 = RCS.draft.inventory[0].hrs;`);
});
beforeEach(() => {
  run("ME.role = 'Admin'; ME.name = 'Alex Lancuba'; DMODE = 'clean'; PNM = {}; saved.length = 0; RCS.draft.inventory[0].hrs = hrs0; RCS.log = []; S.invm = null;");
});

describe("who can change what on the Inventory page", () => {
  it("an admin edits install hours on live data, and nothing else on an item", () => {
    run("rcSet('inventory', 0, 'hrs', '2.5', 'n')");
    expect(run("RCS.draft.inventory[0].hrs")).toBe(2.5);
    expect(run("invHrsDiff()")).toBe(1);
    const cost = run("RCS.draft.inventory[0].cost");
    run("rcSet('inventory', 0, 'cost', '999', 'n'); rcSet('inventory', 0, 'name', 'Changed', 't')");
    expect(run("RCS.draft.inventory[0].cost")).toBe(cost);
    expect(run("RCS.draft.inventory[0].name")).not.toBe("Changed");
  });
  it("nothing can be changed with Sample data on", () => {
    run("DMODE = 'sample'; rcSet('inventory', 0, 'hrs', '9', 'n')");
    expect(run("RCS.draft.inventory[0].hrs")).toBe(run("hrs0"));
    expect(run("invEdit() || invHrsOk() || canPn()")).toBe(false);
    run("invOpen(sku0, true)");
    expect(run("S.invm.edit")).toBe(false);
  });
  it("Naomi edits names, not install hours; other estimators edit nothing", () => {
    run("ME.role = 'Estimator'; ME.name = 'Naomi Maggio'");
    expect(run("[invEdit(), invHrsOk()]")).toEqual([true, false]);
    run("rcSet('inventory', 0, 'hrs', '9', 'n')");
    expect(run("RCS.draft.inventory[0].hrs")).toBe(run("hrs0"));
    run("ME.name = 'Liz Tran'");
    expect(run("[invEdit(), invHrsOk()]")).toEqual([false, false]);
    run("invOpen(sku0, true)");
    expect(run("S.invm.edit")).toBe(false);
  });
});

describe("saving from the item pop-up", () => {
  it("the details Edit action opens editing for an admin or Naomi", () => {
    run("invOpen(sku0); invBeginEdit(sku0)");
    expect(run("S.invm.edit")).toBe(true);
    run("ME.role = 'Estimator'; ME.name = 'Naomi Maggio'; invOpen(sku0); invBeginEdit(sku0)");
    expect(run("S.invm.edit")).toBe(true);
    expect(run("invHrsOk()")).toBe(false);
  });
  it("the Edit shortcut cannot unlock sample data or another estimator's details", () => {
    run("DMODE = 'sample'; invOpen(sku0); invBeginEdit(sku0)");
    expect(run("S.invm.edit")).toBe(false);
    run("DMODE = 'clean'; ME.role = 'Estimator'; ME.name = 'Liz Tran'; invBeginEdit(sku0)");
    expect(run("S.invm.edit")).toBe(false);
    expect(run("saved")).toHaveLength(0);
  });
  it("a changed proposal name is saved as reviewed, source Hub", () => {
    run("invOpen(sku0, true); S.invm.name = 'Client words'; invSave()");
    const rec = run<[string, { name: string; src: string; by: string }][]>("saved");
    expect(rec).toHaveLength(1);
    expect(rec[0]?.[1]).toMatchObject({ name: "Client words", src: "hub", by: "Alex Lancuba" });
    expect(run("propName(RCS.draft, sku0)")).toMatchObject({ name: "Client words", reviewed: true, src: "hub" });
  });
  it("changing only the install hours does not mark an unreviewed name reviewed", () => {
    run("invOpen(sku0, true); S.invm.hrs = '1.75'; invSave()");
    expect(run("saved")).toHaveLength(0);
    expect(run("RCS.draft.inventory[0].hrs")).toBe(1.75);
    expect(run("propName(RCS.draft, sku0).reviewed")).toBe(false);
  });
  it("ticking Reviewed for clients keeps the ExhibitForce name as the reviewed name", () => {
    run("invOpen(sku0, true); S.invm.rev = true; invSave()");
    expect(run("propName(RCS.draft, sku0)")).toMatchObject({ name: run("RCS.draft.inventory[0].name"), reviewed: true });
  });
});

describe("the table", () => {
  it("rounds displayed hours upward to three decimals, without changing the record or edit value", () => {
    expect(run("[invHours(0.833361714764633), invHours(0.5), invHours(0), invHours(9.07382847693706e-8), invHours(1.001), invHours(null), invHours('')]")).toEqual(["0.834", "0.5", "0", "0.001", "1.001", "–", "–"]);
    run("RCS.draft.inventory[0].hrs = 0.833361714764633; invOpen(sku0, true)");
    expect(run("S.invm.hrs")).toBe("0.833361714764633");
    expect(run("invHours(RCS.draft.inventory[0].hrs)")).toBe("0.834");
    expect(run("RCS.draft.inventory[0].hrs")).toBe(0.833361714764633);
    expect(run("invHrsDiff()")).toBe(1);
    run("RCS.draft.inventory[0].hrs = hrs0");
    expect(run("invHrsDiff()")).toBe(0);
  });
  it("draws 200 rows first, with no input boxes, and counts every item for the sidebar", () => {
    run("S.layer = 'home'; S.page = 'inventory'; S.rq = ''; S.icat = null; S.isub = null; S.iflt = {}; S.ikey = null;");
    const html = run<string>("invEditor()");
    expect(html.match(/<tr class="invr"/g)).toHaveLength(200);
    expect(html).not.toMatch(/<input class="cell/);
    expect(html).not.toMatch(/Showing \d/);
    expect(run("INV_HITS.length")).toBe(run("RCS.draft.inventory.filter(r=>!r.client).length"));
    for (const h of ["Item #", "Name", "Proposal name", "Owned", "Cost", "Retail", "Install hrs"]) expect(html).toContain(`<th>${h}</th>`);
    for (const h of ["Category</th>", "Sub-category</th>", "Color</th>", "Location</th>"]) expect(html).not.toContain(h);
  });
  it("has no Proposal glossary table any more", () => {
    expect(run("RTABLES.flatMap(g=>g[1]).some(x=>x[0]==='glossary')")).toBe(false);
    expect(run<string>("ratesPage('', 'inventory', true)")).not.toContain("Proposal glossary");
  });
});

describe("issuing", () => {
  it("freezes each line's proposal name on the version", () => {
    const names = run<string[]>(`(function(){ var w = Object.values(WBK).find(x=>x.version.status==='Draft' && (x.items||[]).some(l=>l.sku && !l.hdr));
      var sku = w.items.find(l=>l.sku && !l.hdr).sku; PNM = {[normSku(sku)]: {name:'Name at issue'}}; pnFreeze(w);
      var was = w.version.status; w.version.status = 'Issued'; PNM = {[normSku(sku)]: {name:'Changed later'}};
      var out = [w.pn[normSku(sku)], propName(rcData(w.rcv), sku, null, w).name]; w.version.status = was; delete w.pn; return out; })()`);
    expect(names).toEqual(["Name at issue", "Name at issue"]);
  });
});
