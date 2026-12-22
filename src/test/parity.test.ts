// Run the committed classic script in isolation: no copied or re-derived pricing formulas.
// No DOM render, timer, network request, or Cloud save is possible in this context.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { beforeAll, describe, expect, it } from "vitest";
import gcFixture from "./v25-gc-fixture.json";

interface PriceRow {
  n: string;
  disc: number;
  tax: boolean;
}
interface Result {
  floor: { cost: number; price: number };
  av: { cost: number; price: number };
  id: { cost: number; price: number };
  gc: { rows: { cat: string; total: number }[]; total: number };
  main: { rows: PriceRow[] };
}

let result: Result;
let runEngine: (source: string) => unknown;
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
    URL,
    Uint32Array,
    crypto: globalThis.crypto,
  });
  runInContext(readFileSync("public/legacy/hub-app.js", "utf8"), context);
  runEngine = (source) => runInContext(source, context) as unknown;
  result = runInContext(
    `
    var parityW = makeW({id:'parity',client:'Parity',show:'Parity',city:'Las Vegas, NV',
      w:40,d:40,showOpen:'2027-01-10',installStart:'2027-01-08',jobno:'1'});
    parityW.floor = {'SQFT - Standard 32oz carpet':1600, 'SQFT Vinyl':200};
    parityW.padOvr = 8;
    parityW.av = {'55" HD or 4K LED TV':4, '4K Media Player':2, '# of LED Tiles 2.5mm':10};
    parityW.disc.floor = 10;
    parityW.lowmu.AV = true; parityW.muVal.AV = 1.43;
    compute(parityW, RC0);
  `,
    context,
  ) as Result;
});

describe("V2.5 benchmark parity with the unchanged prototype engine", () => {
  it("Flooring: 1,600 sq ft carpet, eight pad rolls and 200 sq ft vinyl", () => {
    expect(result.floor.cost.toFixed(2)).toBe("4155.00");
    expect(result.floor.price.toFixed(2)).toBe("8310.00");
  });
  it("Main Flooring: 10% discount, Las Vegas tax enabled", () => {
    const row = result.main.rows.find((r) => r.n === "Flooring");
    expect(row?.disc.toFixed(2)).toBe("7479.00");
    expect(row?.tax).toBe(true);
  });
  it("AV: four 55-inch TVs, two media players and ten LED tiles", () => {
    expect(result.av.cost.toFixed(2)).toBe("5216.95");
    // The app's money formatter rounds the exact 7825.425 to 7825.43.
    expect(
      new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
        result.av.price,
      ),
    ).toBe("7,825.43");
  });
  it("Main AV: low markup 1.43", () => {
    expect(result.main.rows.find((r) => r.n === "AV")?.disc.toFixed(2)).toBe("7460.24");
  });
  it("Chicago ST/OT rates and Genie daily cost match the uploaded V2.5 workbook", () => {
    const rates = runEngine(
      "[RC0.id_rates.find(r=>r.city==='Chicago').st, RC0.id_rates.find(r=>r.city==='Chicago').ot, gv(RC0,'genie')]",
    );
    expect(rates).toEqual([211, 292, 350]);
  });
  it("I&D taxes install and Genie, but not dismantle (explicit representative schedule)", () => {
    // This is a separate rule check, not an invented replacement for the missing benchmark.
    const id = runEngine(`
      var idW = clone(parityW); idW.job.city='Chicago, IL'; idW.idd.city='Chicago';
      idW.idd.tax=10.25; idW.idd.genie=2;
      idW.idd.days=[
        {kind:'Install',date:'2027-01-08',stP:6,stH:8,otP:2,otH:4},
        {kind:'Install',date:'2027-01-09',stP:4,stH:8,otP:2,otH:4},
        {kind:'Dismantle',date:'2027-01-13',stP:4,stH:4,otP:2,otH:4}];
      compute(idW,RC0).id;
    `) as Result["id"];
    expect(id.cost.toFixed(2)).toBe("30244.83");
    expect(id.price.toFixed(2)).toBe("39318.28");
  });
  it.each(gcFixture)("uploaded GC row: $cat", (row) => {
    const gc = runEngine(
      `var gcW=clone(parityW);gcW.gcT2=true;gcW.gc=${JSON.stringify([row])};compute(gcW,RC0).gc;`,
    ) as Result["gc"];
    expect(gc.rows.find((r) => r.cat === row.cat)?.total).toBe(row.expected);
  });
  it("GC quantity, rate and markup each affect the total on a priced line", () => {
    const gc = runEngine(
      `var gcPriceW=clone(parityW);gcPriceW.gcT2=true;gcPriceW.gc=[{cat:'Internet',qty:3,rate:125.25,mu:1.2}];compute(gcPriceW,RC0).gc;`,
    ) as Result["gc"];
    expect(gc.total.toFixed(2)).toBe("450.90");
  });
  it("the monthly inventory refresh reminder is gone: the ExhibitForce sync date replaces it", () => {
    // Alex, Dec 22 2026: remove the reminder, its shared setting and its button.
    runEngine("localStorage.setItem('eh-inv-at','2026-01-01');");
    expect(runEngine("rcReminders('inventory').includes('refresh')")).toBe(false);
    expect(runEngine("typeof setInvAt")).toBe("undefined");
  });
  it("a proposal name: the one reviewed in the Hub, else the ExhibitForce name as it stands, in both data sets", () => {
    // Alex, Dec 22 2026: the rate card's glossary is no longer read for a draft.
    const name = (store: string, mode = "clean") =>
      runEngine(`(function(){ var was=DMODE; DMODE='${mode}'; PNM=${store}; var RC={glossary:[{sku:'#G-1',name:'Old glossary name'}],inventory:[{sku:'#G-1',name:'EF - G - 1 x 2'},{sku:'#N-1',name:'EF - N - 1 x 2'}]};
        var out=[propName(RC,'#G-1'),propName(RC,'#N-1')]; DMODE=was; PNM=null; return out; })()`) as { name: string; reviewed: boolean; src: string }[];
    expect(name("{}")).toMatchObject([
      { name: "EF - G - 1 x 2", reviewed: false },
      { name: "EF - N - 1 x 2", reviewed: false },
    ]);
    const hub = "{'#N-1':{name:'Reviewed by Naomi'},'#G-1':{name:'From the glossary',src:'glossary'}}";
    for (const mode of ["clean", "sample"])
      expect(name(hub, mode)).toMatchObject([
        { name: "From the glossary", reviewed: true, src: "glossary" },
        { name: "Reviewed by Naomi", reviewed: true, src: "hub" },
      ]);
  });
  it("an issued version keeps the names it was issued with", () => {
    const names = runEngine(`(function(){ PNM={'#G-1':{name:'Changed after issue'}}; var RC={glossary:[{sku:'#G-1',name:'Glossary name'}],inventory:[{sku:'#G-1',name:'EF - G - 1 x 2'},{sku:'#N-1',name:'EF - N - 1 x 2'}]};
      var old={version:{status:'Issued'}}, frozen={version:{status:'Issued'}, pn:{'#G-1':'As issued'}}, draft={version:{status:'Draft'}};
      var out=[propName(RC,'#G-1',null,old).name, propName(RC,'#N-1',null,old).name, propName(RC,'#G-1',null,frozen).name, propName(RC,'#G-1',null,draft).name]; PNM=null; return out; })()`);
    // Issued before names moved to the Hub: its own card's glossary, else its card's item name. Issued since: the frozen name.
    expect(names).toEqual(["Glossary name", "EF - N - 1 x 2", "As issued", "Changed after issue"]);
  });
  it("an import never overwrites a name reviewed in the Hub: the differing row goes to the conflict list", () => {
    const conf = runEngine(
      "glNameConflicts([{sku:'#A',name:'File name'},{sku:'#B',name:'Same Name'}], {'#A':{name:'Hub name'},'#B':{name:'same name'}})",
    ) as { sku: string; kind: string }[];
    expect(conf.map((c) => [c.sku, c.kind])).toEqual([["#A", "name"]]);
  });
  it("I&D Chicago: three days at $211 straight time and $292 overtime, 10.25% install tax, no Genie", () => {
    const id = runEngine(`
      var chiW = clone(parityW); chiW.job.city='Chicago, IL'; chiW.idd.city='Chicago';
      chiW.idd.tax=10.25; chiW.idd.genie=0;
      chiW.idd.days=[
        {kind:'Install',date:'2027-01-08',stP:4,stH:10,otP:4,otH:2},
        {kind:'Install',date:'2027-01-09',stP:6,stH:8,otP:0,otH:0},
        {kind:'Dismantle',date:'2027-01-13',stP:4,stH:8,otP:2,otH:3}];
      compute(chiW,RC0).id;
    `) as Result["id"];
    expect(id.cost.toFixed(2)).toBe("31550.66");
    expect(id.price.toFixed(2)).toBe("41015.86");
  });
  describe("GC math: each line is Qty x Rate x MU, sections add their lines, the total adds the sections", () => {
    const lines = (mu2: number) => [
      {
        group: "Material Handling",
        cat: "Material Handling - ADV Flooring",
        qty: 2,
        rate: 150,
        mu: 1,
      },
      {
        group: "Material Handling",
        cat: "Material Handling - Show Site Properties",
        qty: 3,
        rate: 200,
        mu: mu2,
      },
      { group: "Electrical Service", cat: "Electrical Service 20 amp", qty: 4, rate: 310, mu: 1 },
    ];
    const run = (mu2: number) => {
      const gc = runEngine(
        `var gcMathW=clone(parityW);gcMathW.gcT2=true;gcMathW.gc=${JSON.stringify(lines(mu2))};compute(gcMathW,RC0).gc;`,
      ) as { rows: { group?: string; total: number }[]; total: number };
      const section = (name: string) =>
        gc.rows.filter((r) => r.group === name).reduce((sum, r) => sum + r.total, 0);
      return {
        rows: gc.rows.map((r) => r.total.toFixed(2)),
        handling: section("Material Handling").toFixed(2),
        electrical: section("Electrical Service").toFixed(2),
        total: gc.total.toFixed(2),
      };
    };
    it("with every MU at 1.00", () => {
      expect(run(1)).toEqual({
        rows: ["300.00", "600.00", "1240.00"],
        handling: "900.00",
        electrical: "1240.00",
        total: "2140.00",
      });
    });
    it("one MU at 1.20 moves only that line, its section and the total", () => {
      expect(run(1.2)).toEqual({
        rows: ["300.00", "720.00", "1240.00"],
        handling: "1020.00",
        electrical: "1240.00",
        total: "2260.00",
      });
    });
  });
});
