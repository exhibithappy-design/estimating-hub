// Run the committed classic script in isolation: no copied or re-derived pricing formulas.
// No DOM render, timer, network request, or Cloud save is possible in this context.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { beforeAll, describe, expect, it } from "vitest";

interface PriceRow {
  n: string;
  disc: number;
  tax: boolean;
}
interface Result {
  floor: { cost: number; price: number };
  av: { cost: number; price: number };
  main: { rows: PriceRow[] };
}

let result: Result;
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
  it.todo(
    "Chicago I&D: 31550.66 cost / 41015.86 price — requires V2.5 crew counts, hours and Genie amount",
  );
  it.todo(
    "GC: Melissa's 20 original quantity/rate/markup lines — requires the V2.5 source fixture",
  );
});
