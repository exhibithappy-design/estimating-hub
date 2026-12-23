// Step 9 rules, in Alex's words: write tools run as the person, on drafts only, preview first,
// never overwrite a line a person entered, mark what they write until a person accepts it in
// the app, never take a price from Blake's export, never duplicate on a re-run, and undo a
// batch only while nobody has edited its lines.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { beforeAll, describe, expect, it } from "vitest";

import { ME_KEY, STORE_KEY, startEngine, type HubEngine, type Plan } from "../lib/mcp/engine";
import { parsePreEstimator, skuOf } from "../lib/mcp/pre-estimator";
import { argsHash, mayWriteSet, previewProblem } from "../lib/mcp/write";

const TODAY = "2026-11-06";
const person = (name: string, email: string, role: string) =>
  JSON.stringify({ key: name.split(" ")[0]?.toLowerCase(), name, email, role, avatar: "" });
const ALEX = person("Alex Lancuba", "alexl@exhibithappy.com", "Admin");
const LIZ = person("Liz Tran", "elizabetht@exhibithappy.com", "Estimator");
const CSV = readFileSync("src/test/fixtures/pre-estimator-10809.csv", "utf8");
const META = { tool: "import_pre_estimator", batch: "b1", at: "2026-11-06T18:00:00.000Z" };
type Doc = Record<string, unknown>;

let saved: string;
let lizDraft = "";
let otherDraft = "";
let issued = "";
beforeAll(() => {
  const storage = new Map<string, string>();
  const context = createContext({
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
    URL,
    Uint32Array,
    crypto: globalThis.crypto,
  });
  runInContext(readFileSync("public/legacy/hub-app.js", "utf8"), context);
  const out = JSON.parse(
    runInContext(
      `(() => { const open = w => w.version.status === 'Draft' && !w.signedAt && isOpen(projOf(w)) && !(typeof notPicked === 'function' && notPicked(w));
        const ws = Object.values(WBK);
        return JSON.stringify({saved: JSON.stringify({RCS: packRCS(RCS), PROJ, WBK, TEAM, NOTES: [], DIR: null, MARKS: null, mode: 'sample', alt: null, TCFG}),
          liz: (ws.find(w => open(w) && projOf(w).est === 'Liz Tran') || {}).id,
          other: (ws.find(w => open(w) && !['Liz Tran', 'You'].includes(projOf(w).est)) || {}).id,
          issued: (ws.find(w => w.version.status === 'Issued' && projOf(w).est === 'Liz Tran') || ws.find(w => w.version.status === 'Issued')).id}); })()`,
      context,
    ) as string,
  ) as { saved: string; liz: string; other: string; issued: string };
  saved = out.saved;
  lizDraft = out.liz;
  otherDraft = out.other;
  issued = out.issued;
});
const open = (me: string): Promise<HubEngine> =>
  startEngine(TODAY, { [STORE_KEY]: saved, [ME_KEY]: me });
const good = (p: Plan | null) => {
  if (!p?.ok) throw new Error(p ? p.error : "no version");
  if ("batch" in p) throw new Error("a change to one record was expected");
  return p;
};
const changes = (p: Plan | null) => good(p).report["changes"] as Doc[];
const skipped = (p: Plan | null) => good(p).report["skipped"] as Doc[];

describe("Blake's pre-estimator export (job 10809)", () => {
  const P = parsePreEstimator(CSV);
  it("reads the quantities the design doc lists", () => {
    expect(P.city).toBe("Austin, TX");
    expect(P.complexity).toBe("Moderate Custom");
    expect([P.trucks, P.avTechDays, P.pickPoints, P.doubleDeck]).toEqual([1, 6, 7, null]);
    expect(P.items).toHaveLength(14);
    expect(P.items.filter((i) => i.shortage > 0).map((i) => i.sku)).toEqual([
      "#FF-LS-347x228x60 - A",
      "#RC-V-GWBG-787839",
      "#HC-FT-GW-215039",
      "#LCC-L-GW-WG -943041",
    ]);
    expect(P.av.map((a) => a.qty)).toEqual([1, 1, 1, 4, 7]);
    expect(P.misc.map((m) => [m.name, m.qty])).toEqual([
      ["Wood Backers", 24],
      ["Vinyl End Caps", 110.92],
      ["Lit End Caps", 177.13],
      ["Puck Lights", 12],
    ]);
    expect(P.graphics.map((g) => g.sqFt)).toEqual([854.27, 995.44, 76.57, 549.42]);
    expect(P.letters).toBe(2);
    expect(P.flooring).toMatchObject([{ material: "Carpet", sqFt: 1600, padRolls: 8 }]);
    expect(P.furniture.map((f) => [f.vendor, f.name, f.qty])).toEqual([
      ["AFR", "Barstool", 12],
      ["AFR", "Sofa", 7],
      ["AFR", "Tables", 2],
    ]);
    expect(P.days).toEqual([
      { kind: "Install", date: "2026-01-18", hours: 32, rate: "doubletime" },
      { kind: "Install", date: "2026-01-19", hours: 24.99, rate: "standard" },
      { kind: "Dismantle", date: "2026-01-23", hours: 28.49, rate: "standard" },
    ]);
    expect(P.planningTotal).toBe(267471.91);
  });
  it("takes the item number from either way the export writes it", () => {
    expect(skuOf("#FF-LS-347x228x60 - A      FABRIC_FRAMES/OTHERSHAPE")).toBe(
      "#FF-LS-347x228x60 - A",
    );
    expect(skuOf("BEMATRIX CUSTOM $110 (#BMAF-39.06x95.20)")).toBe("#BMAF-39.06x95.20");
    expect(skuOf("#LCC-L-GW-WG -943041      CABINETS")).toBe("#LCC-L-GW-WG -943041");
  });
  it("fails loudly on another file or a changed layout", () => {
    expect(() => parsePreEstimator("a,b\n1,2\n")).toThrow(/not a Pre-Estimator/);
    expect(() => parsePreEstimator(CSV.replace("Qty in Scene", "Scene Qty"))).toThrow(
      /columns changed/,
    );
  });
});

describe("write tools: who, and which versions", () => {
  it("an estimator writes to a draft on her own show, not to another's, not to an issued one", async () => {
    const liz = await open(LIZ);
    expect(liz.mayWrite({ workbook: lizDraft })).toBeNull();
    expect(liz.mayWrite({ workbook: otherDraft })).toMatch(/only shows assigned to you/);
    expect(liz.mayWrite({ workbook: issued })).toMatch(/read only/);
    const refused = liz.planLines({ workbook: otherDraft }, META, "furniture", [
      { name: "Sofa", qty: 1 },
    ]);
    expect(refused).toMatchObject({ ok: false });
  });
  it("an admin writes to any draft, and to no issued version", async () => {
    const alex = await open(ALEX);
    expect(alex.mayWrite({ workbook: otherDraft })).toBeNull();
    expect(alex.mayWrite({ workbook: issued })).toMatch(/read only/);
  });
  it("sample data is saved only by admins; live by anyone the show allows", () => {
    expect(mayWriteSet("sample", "Estimator")).toBe(false);
    expect(mayWriteSet("sample", "Admin")).toBe(true);
    expect(mayWriteSet("live", "Estimator")).toBe(true);
  });
});

describe("import_pre_estimator", () => {
  it("fills the draft, marks every line, takes no price from the export, and reports the gap", async () => {
    const e = await open(LIZ);
    const before = JSON.stringify(e.doc(lizDraft)?.["furn"]);
    const plan = good(e.planPre({ workbook: lizDraft }, META, parsePreEstimator(CSV)));
    const doc = e.doc(lizDraft) as Doc;
    const furn = (doc["furn"] as Doc[]).filter((f) => f["ik"]);
    expect(furn.map((f) => [f["desc"], f["qty"], f["cost"]])).toEqual([
      ["Barstool", 12, 0],
      ["Sofa", 7, 0],
      ["Tables", 2, 0],
    ]);
    expect(JSON.stringify(doc["furn"])).not.toBe(before);
    const items = (doc["items"] as Doc[]).filter((i) => String(i["ik"] ?? "").startsWith("pre:"));
    expect(items.length + skipped(plan).filter((s) => s["step"] === "steelhead-items").length).toBe(
      14,
    );
    // Every added or changed line carries a mark that is still open.
    expect(e.aiOpen({ workbook: lizDraft }).length).toBe(changes(plan).length);
    const text = JSON.stringify(plan.patch);
    for (const exportPrice of ["862.5", "6000", "525", "2025"])
      expect(text).not.toContain(`"cost":${exportPrice}`);
    const gap = plan.report["gap_report"] as Doc;
    expect(gap["export_planning_total_with_tax_and_gc"]).toBe(267471.91);
    expect((gap["by_category"] as Doc[]).length).toBeGreaterThan(5);
    expect((plan.report["not_in_inventory"] as Doc[]).map((x) => x["sku"])).toContain(
      "#IK-A-GW-352577",
    );
    expect(Array.isArray(plan.report["archived"])).toBe(true);
    expect(plan.target).toEqual({ table: "workbooks", id: lizDraft });
  });
  it("a second run changes nothing and adds no duplicate", async () => {
    const e = await open(LIZ);
    const P = parsePreEstimator(CSV);
    good(e.planPre({ workbook: lizDraft }, META, P));
    const n = (e.doc(lizDraft)?.["items"] as Doc[]).length;
    const again = good(e.planPre({ workbook: lizDraft }, { ...META, batch: "b2" }, P));
    expect(changes(again).map((c) => [c["line_id"], c["old"], c["new"]])).toEqual([]);
    expect((e.doc(lizDraft)?.["items"] as Doc[]).length).toBe(n);
  });
});

// Alex, Dec 13: no line goes in at $0 unnoticed, double time is never turned into overtime,
// both block issuing, accepting does not clear them, and no suggestion is applied on its own.
describe("lines the rate card cannot price, and double time", () => {
  const ref = () => ({ workbook: lizDraft });
  const run = async () => {
    const e = await open(LIZ);
    const plan = good(e.planPre(ref(), META, parsePreEstimator(CSV)));
    return { e, plan };
  };
  it("flags nine lines of job 10809 as Needs a price, each with at most three suggestions", async () => {
    const { e, plan } = await run();
    const need = plan.report["needs_a_price"] as Doc[];
    expect(need.map((n) => [n["step"], n["name"], n["qty"]])).toEqual([
      ["gc", "Pick points", 7],
      ["av", "100inch Monitor", 1],
      ["av", "43 inch touchscreen", 1],
      ["rental-misc", "Puck Lights", 12],
      ["logos", "Dimensional letters 1", 0],
      ["logos", "Dimensional letters 2", 0],
      ["furniture", "AFR Barstool", 12],
      ["furniture", "AFR Sofa", 7],
      ["furniture", "AFR Tables", 2],
    ]);
    const rows = (n: Doc) => (n["suggestions"] as Doc[]).map((s) => s["rate_card_row"]);
    expect(rows(need[1] as Doc)).toEqual([
      '85" HD LED Monitor',
      '75" 4K LED Monitor',
      '70" 4K LED Monitor',
    ]);
    expect(rows(need[2] as Doc)[0]).toBe('55" Touchscreen');
    expect(rows(need[2] as Doc)).toContain('43" 4K LED TV');
    for (const n of need) expect(rows(n).length).toBeLessThanOrEqual(3);
    // Furniture has no rows on the rate card, so nothing is suggested for it.
    // Nor for pick points (rate from the show kit) or the 3D logo objects (no letter count).
    for (const n of [need[0] as Doc, ...need.slice(3)]) expect(rows(n)).toEqual([]);
    expect(e.needs(ref()).filter((n) => n.needs === "price")).toHaveLength(9);
    // Nothing was priced from a suggestion: the six lines still have no cost.
    const doc = e.doc(lizDraft) as Doc;
    const unpriced = [doc["avCx"], doc["miscCustom"], doc["furn"]]
      .flatMap((l) => l as Doc[])
      .filter((l) => String(l["ik"] ?? "").startsWith("pre:"));
    expect(unpriced.map((l) => l["cost"])).toEqual([0, 0, 0, 0, 0, 0]);
  });
  it("writes double time as its own I&D day with the export's hours and no price", async () => {
    const { e, plan } = await run();
    expect(plan.report["double_time"]).toEqual([
      expect.objectContaining({ kind: "Install", date: "2026-01-18", hours: 32 }),
    ]);
    const days = ((e.doc(lizDraft) as Doc)["idd"] as Doc)["days"] as Doc[];
    const dt = days.filter((d) => d["dt"]);
    expect(dt.map((d) => [d["dtH"], d["stP"], d["stH"], d["otP"], d["otH"]])).toEqual([
      [32, 0, 0, 0, 0],
    ]);
    // No other day took those hours as overtime.
    expect(days.filter((d) => !d["dt"] && d["date"] === "2026-01-18")).toEqual([]);
    expect(days.reduce((a, d) => a + Number(d["otP"]) * Number(d["otH"]), 0)).toBe(0);
  });
  it("blocks issuing, and accepting every step does not clear them", async () => {
    const { e } = await run();
    for (const step of ["av", "rental-misc", "furniture", "i-and-d", "gc", "logos"])
      e.acceptStep(ref(), step);
    expect(e.needs(ref())).toHaveLength(10);
    expect(e.issueBlock(ref())).toMatch(/9 lines need a price, 1 double-time line needs a rate/);
  });
  it("is cleared by a cost a person enters, and the line can then be accepted", async () => {
    const { e } = await run();
    const sofa = ((e.doc(lizDraft) as Doc)["furn"] as Doc[]).find((f) => f["desc"] === "Sofa");
    (sofa as Doc)["cost"] = 400;
    expect(e.needs(ref()).filter((n) => n.needs === "price")).toHaveLength(8);
    const open0 = e.aiOpen(ref()).length;
    e.acceptStep(ref(), "furniture");
    expect(e.aiOpen(ref())).toHaveLength(open0 - 1);
  });
  it("pick points clear with a rate and a 3D logo object with a letter count", async () => {
    const { e } = await run();
    const doc = e.doc(lizDraft) as Doc;
    const pick = (doc["gc"] as Doc[]).find((g) => g["ik"] === "pre:gc:pick-points") as Doc;
    const logo = (doc["logos"] as Doc[]).find((l) => l["ik"] === "pre:logos:1") as Doc;
    expect([pick["rate"], logo["letters"]]).toEqual([0, 0]);
    // Other material cost waits for the letter count, so the empty object adds nothing.
    expect([logo["omc"], logo["omcHold"]]).toEqual([true, true]);
    const row = () =>
      ((e.compute(doc) as Doc)["logos"] as { rows: Doc[] }).rows.find(
        (r) => r["ik"] === "pre:logos:1",
      ) as Doc;
    expect([row()["retail"], row()["cost"]]).toEqual([0, 0]);
    pick["rate"] = 150;
    expect(e.needs(ref()).filter((n) => n.step === "gc")).toEqual([]);
    logo["letters"] = 8;
    // With a letter count the $400 comes back: the line prices as one a person added.
    const typed = e.clone(doc);
    (typed["logos"] as Doc[]) = [{ ...logo, omcHold: undefined, ik: "typed" }];
    const mine = ((e.compute(typed) as Doc)["logos"] as { rows: Doc[] }).rows[0] as Doc;
    expect(row()["retail"]).toBeCloseTo(400 + 47.63 * 8, 2);
    expect([row()["retail"], row()["cost"]]).toEqual([mine["retail"], mine["cost"]]);
    expect(e.needs(ref()).filter((n) => n.step === "logos")).toHaveLength(1);
    expect(e.needs(ref()).filter((n) => n.needs === "price")).toHaveLength(7);
  });
  it("a picked suggestion prices the line from the rate card, still marked until accepted", async () => {
    const { e } = await run();
    const before = e.aiOpen(ref()).length;
    const touch = e.needs(ref()).find((n) => n.suggestions[0] === '55" Touchscreen');
    e.pickSuggestion(ref(), (touch as { line_id: string }).line_id, 0);
    const doc = e.doc(lizDraft) as Doc;
    expect((doc["av"] as Doc)['55" Touchscreen']).toBe(1);
    expect((doc["avCx"] as Doc[]).some((l) => l["ik"] === "pre:av:43-inch-touchscreen")).toBe(
      false,
    );
    expect(e.needs(ref()).filter((n) => n.needs === "price")).toHaveLength(8);
    expect(e.aiOpen(ref())).toContain('m:av:55" Touchscreen');
    expect(e.aiOpen(ref())).toHaveLength(before);
    // A second import does not bring the unpriced line back.
    const again = good(e.planPre(ref(), { ...META, batch: "b2" }, parsePreEstimator(CSV)));
    expect(changes(again)).toEqual([]);
    expect((again.report["needs_a_price"] as Doc[]).length).toBe(8);
  });
});

describe("upsert_lines and the marks", () => {
  it("never overwrites a line a person entered; reports it as skipped", async () => {
    const e = await open(LIZ);
    const mine = (e.doc(lizDraft)?.["items"] as Doc[])[0] as Doc;
    const plan = e.planLines(
      { workbook: lizDraft },
      { ...META, tool: "upsert_lines" },
      "steelhead-items",
      [{ sku: mine["sku"], qty: Number(mine["qty"]) + 5 }],
    );
    expect(changes(plan)).toHaveLength(0);
    expect(skipped(plan)[0]).toMatchObject({ reason: "A person entered this line." });
    expect((e.doc(lizDraft)?.["items"] as Doc[])[0]?.["qty"]).toBe(mine["qty"]);
  });
  it("updates its own line, but not once a person has edited it", async () => {
    const e = await open(LIZ);
    const meta = { ...META, tool: "upsert_lines" };
    good(
      e.planLines({ workbook: lizDraft }, meta, "random-item", [
        { name: "Step 9 crate", qty: 1, cost: 100 },
      ]),
    );
    const second = e.planLines({ workbook: lizDraft }, meta, "random-item", [
      { name: "Step 9 crate", qty: 2, cost: 100 },
    ]);
    expect(changes(second)[0]).toMatchObject({
      action: "change",
      old: { qty: 1 },
      new: { qty: 2 },
    });
    const line = (e.doc(lizDraft)?.["rand"] as Doc[]).find(
      (r) => r["desc"] === "Step 9 crate",
    ) as Doc;
    line["cost"] = 175; // a person retypes the cost in the app
    const third = e.planLines({ workbook: lizDraft }, meta, "random-item", [
      { name: "Step 9 crate", qty: 3, cost: 100 },
    ]);
    expect(skipped(third)[0]).toMatchObject({
      reason: "A person edited this line after Claude wrote it.",
    });
    expect(line["qty"]).toBe(2);
  });
  it("accepting a step in the app clears that step's marks only", async () => {
    const e = await open(LIZ);
    good(e.planPre({ workbook: lizDraft }, META, parsePreEstimator(CSV)));
    const all = e.aiOpen({ workbook: lizDraft });
    const items = all.filter((k) => k.startsWith("l:items:"));
    expect(items.length).toBeGreaterThan(0);
    e.acceptStep({ workbook: lizDraft }, "steelhead-items");
    expect(e.aiOpen({ workbook: lizDraft })).toHaveLength(all.length - items.length);
  });
  it("shows the effect on the total", async () => {
    const e = await open(LIZ);
    const plan = good(
      e.planLines({ workbook: lizDraft }, { ...META, tool: "upsert_lines" }, "random-item", [
        { name: "Step 9 crate", qty: 2, cost: 100, markup: 1.5 },
      ]),
    );
    expect((plan.report["total"] as Doc)["change"]).toBe(300);
  });
});

describe("undo_batch", () => {
  it("puts the version back exactly, even after the lines were accepted", async () => {
    const e = await open(LIZ);
    e.summary({ workbook: lizDraft }); // the app fills in a few fields the first time it prices
    const start = JSON.stringify(e.doc(lizDraft));
    const plan = good(e.planPre({ workbook: lizDraft }, META, parsePreEstimator(CSV)));
    e.acceptStep({ workbook: lizDraft }, "steelhead-items");
    const undo = good(
      e.planUndo("workbooks", lizDraft, { ...META, tool: "undo_batch", batch: "u1" }, plan.undo),
    );
    expect(changes(undo).length).toBe(plan.undo.length - 1); // the export reference is not a line
    const doc = e.doc(lizDraft) as Doc;
    expect(e.aiOpen({ workbook: lizDraft })).toHaveLength(0);
    expect(JSON.stringify(doc)).toBe(start);
  });
  it("is refused, and changes nothing, once a person has edited one of its lines", async () => {
    const e = await open(LIZ);
    const plan = good(e.planPre({ workbook: lizDraft }, META, parsePreEstimator(CSV)));
    const line = (e.doc(lizDraft)?.["furn"] as Doc[]).find((f) => f["desc"] === "Sofa") as Doc;
    line["qty"] = 9;
    const undo = e.planUndo(
      "workbooks",
      lizDraft,
      { ...META, tool: "undo_batch", batch: "u1" },
      plan.undo,
    );
    expect(undo).toMatchObject({ ok: false });
    expect(!undo.ok && undo.error).toMatch(/Sofa/);
    expect((e.doc(lizDraft)?.["furn"] as Doc[]).some((f) => f["desc"] === "Barstool")).toBe(true);
  });
});

describe("previews", () => {
  const row = {
    user_id: "u1",
    tool: "upsert_lines",
    dataset: "sample",
    args_hash: "h",
    created_at: "2026-11-06T18:00:00.000Z",
    applied_at: null,
    base_updated_at: "2026-11-06T17:00:00.000Z",
  };
  const now = {
    userId: "u1",
    tool: "upsert_lines",
    dataset: "sample",
    hash: "h",
    at: Date.parse("2026-11-06T18:14:00.000Z"),
    savedAt: "2026-11-06T17:00:00+00:00",
  };
  it("a fresh preview of the same call on an unchanged version may be saved", () => {
    expect(previewProblem(row, now)).toBeNull();
  });
  it("is refused after 15 minutes, after the version changed, for other arguments, another person, or twice", () => {
    expect(previewProblem(row, { ...now, at: Date.parse("2026-11-06T18:15:01.000Z") })).toMatch(
      /older than 15 minutes/,
    );
    expect(previewProblem(row, { ...now, savedAt: "2026-11-06T18:05:00+00:00" })).toMatch(
      /changed after the preview/,
    );
    expect(previewProblem(row, { ...now, hash: "other" })).toMatch(/arguments differ/);
    expect(previewProblem(row, { ...now, userId: "u2" })).toMatch(/No preview of yours/);
    expect(previewProblem({ ...row, applied_at: "2026-11-06T18:01:00.000Z" }, now)).toMatch(
      /already applied/,
    );
  });
  it("the same arguments in another order are the same call", async () => {
    expect(await argsHash("t", "live", { a: 1, b: [{ x: 1, y: 2 }] })).toBe(
      await argsHash("t", "live", { b: [{ y: 2, x: 1 }], a: 1 }),
    );
    expect(await argsHash("t", "live", { a: 1 })).not.toBe(await argsHash("t", "live", { a: 2 }));
  });
});

describe("new read tools", () => {
  it("answer from the app's own numbers", async () => {
    const e = await open(ALEX);
    const wb = e.workbook({ workbook: lizDraft }, ["flooring"]) as Doc;
    const first = (((wb["steps"] as Doc[])[0]?.["rows"] as Doc[])[0]?.["lines"] as Doc[])[0] as Doc;
    const trace = e.trace({ workbook: lizDraft }, String(first["line_id"])) as Doc;
    expect(trace["list_price"]).toBe(first["price"]);
    expect(e.trace({ workbook: lizDraft }, "Nope#0")).toMatchObject({ error: expect.any(String) });
    const avail = e.availability({
      items: [
        { sku: "#BMF-39.06x95.20", qty: 5 },
        { sku: "#NOPE", qty: 1 },
      ],
      show_open: "2027-03-01",
    }) as Doc;
    expect((avail["items"] as Doc[]).map((i) => i["in_inventory"])).toEqual([true, false]);
    const match = e.matchItems({ sku: "#BMF-39.06x96" }) as Doc;
    expect(match["in_inventory"]).toBe(false);
    expect(((match["matches"] as Doc[])[0]?.["sku"] as string).startsWith("#BMF-39.06")).toBe(true);
    const diff = e.diff({ workbook: lizDraft }, { workbook: lizDraft }) as Doc;
    expect((diff["total"] as Doc)["change"]).toBe(0);
    expect(e.vsBallpark({ workbook: lizDraft })).toHaveProperty("has_ballpark");
  });
});
