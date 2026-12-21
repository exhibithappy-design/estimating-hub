import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { beforeAll, describe, expect, it } from "vitest";

let run: <T>(source: string) => T;
beforeAll(() => {
  const context = createContext({
    window: { addEventListener() {}, innerWidth: 1440, location: { hash: "" } },
    document: { readyState: "loading", addEventListener() {} },
    localStorage: { getItem: () => null, setItem() {} },
    location: { hash: "" }, setInterval: () => 0, setTimeout: () => 0,
    clearInterval() {}, URL, Uint32Array, crypto: globalThis.crypto,
  });
  runInContext(readFileSync("public/legacy/hub-app.js", "utf8"), context);
  run = <T>(source: string) => runInContext(source, context) as T;
});

describe("GC practice template display", () => {
  for (const status of ["Issued", "Signed"]) {
    it(`shows the full template on ${status} without changing saved lines or totals`, () => {
      const result = run<{ names: string[]; unchanged: boolean; total: number; original: number }>(`(() => {
        const w = makeW({id:'gc-test',client:'Test',show:'Test',city:'Las Vegas, NV',w:20,d:20,showOpen:'2027-01-10',installStart:'2027-01-08',jobno:'1'});
        w.version.status = '${status}'; w.signedAt = ${status === "Signed" ? "'2027-01-01'" : "null"};
        w.gc = [{cat:'Material handling',qty:1,rate:800,notes:'Keep this'}, {cat:'Electrical service 20',qty:1,rate:310}, {cat:'Cleaning',qty:1,rate:285}];
        const R = compute(w, RC0), before = JSON.stringify(w), rows = gcDisplayRows(R, w, true);
        return {names:rows.map(r=>r.cat), unchanged:JSON.stringify(w)===before, total:rows.reduce((a,r)=>a+r.total,0), original:R.gc.total};
      })()`);
      expect(result.names).toEqual(expect.arrayContaining([
        "Material Handling - ADV Flooring", "Material Handling - ADV Hanging Sign",
        "Material Handling - Show Site Furniture", "Material Handling - Show Site Properties",
        "Hanging Sign Assembly INSTALL", "Hanging Sign Condor & Crew DISMANTLE",
        "Electrical Floor Work INSTALL", "Electrical Booth Work DISMANTLE",
      ]));
      expect(result.names).toHaveLength(21);
      expect(result.unchanged).toBe(true);
      expect(result.total).toBe(1395);
      expect(result.total).toBe(result.original);
    });
  }
  it("leaves live issued versions on their saved rows", () => {
    expect(run<boolean>(`(() => {const R = {gc:{rows:[{cat:'Saved line',total:12}]}}; return gcDisplayRows(R,{version:{status:'Issued'}},false)===R.gc.rows;})()`)).toBe(true);
  });
  it("leaves editable draft rows and their input indexes unchanged", () => {
    expect(run<boolean>(`(() => {const R = {gc:{rows:[{cat:'Draft line',total:12}]}}; return gcDisplayRows(R,{version:{status:'Draft'}},true)===R.gc.rows;})()`)).toBe(true);
  });
});