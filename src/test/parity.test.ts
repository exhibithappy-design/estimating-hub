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
  it("Inventory refresh is hidden until seven days before due, then shown through overdue", () => {
    // The unchanged script's TODAY is Nov 6; shift the refresh input, not its date functions.
    const visibility = (refreshed: string) => {
      runEngine(`localStorage.setItem('eh-inv-at','${refreshed}');`);
      return runEngine("rcReminders('inventory').includes('Mark refreshed today')");
    };
    expect(visibility("2026-10-15")).toBe(false); // Due Nov 14: eight days away.
    expect(visibility("2026-10-14")).toBe(true); // Due Nov 13: seven days away.
    expect(visibility("2026-10-07")).toBe(true); // Due today.
    expect(visibility("2026-10-06")).toBe(true); // Overdue.
  });
  it.todo(
    "Chicago I&D: 31550.66 cost / 41015.86 price — requires V2.5 crew counts, hours and Genie amount",
  );
  it.todo(
    "GC: Melissa's priced 20-line benchmark — uploaded template has blank quantities and rates",
  );
});
