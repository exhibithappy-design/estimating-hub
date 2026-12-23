import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { beforeAll, describe, expect, it } from "vitest";

let run: (source: string) => boolean;
beforeAll(() => {
  const context = createContext({
    window: { addEventListener() {}, innerWidth: 1440, location: { hash: "" } },
    document: { readyState: "loading", addEventListener() {} },
    localStorage: { getItem: () => null, setItem() {} },
    location: { hash: "" }, setInterval: () => 0, setTimeout: () => 0,
    clearInterval() {}, URL, Uint32Array, crypto: globalThis.crypto,
  });
  runInContext(readFileSync("public/legacy/hub-app.js", "utf8"), context);
  run = (source) => runInContext(source, context) as boolean;
  run(`var flagCheck = (line, reviewed = {}) => {
    const r = {items:{lines:[line]}, nb:{rows:[]}, cp:{rows:[]},
      freight:{local:true,outRows:[]}, main:{margin:1,floor:0}};
    return shFlags(r,{reviewed}).has(0);
  }; var liveSku = latest().data.inventory.find(i=>!i.gone).sku, flagItem = {sku:liveSku,qty:1,ur:20,i:{name:'Test',owned:10,cat:'Rental'}};`);
});

describe("Steelhead rows follow active Flags drawer checks", () => {
  it("highlights an item missing from inventory", () => {
    expect(run("flagCheck({...flagItem,missing:true})")).toBe(true);
  });
  it("highlights missing install-hour standards", () => {
    expect(run("flagCheck({...flagItem,hrsReview:true})")).toBe(true);
  });
  it("highlights overbooked inventory", () => {
    expect(run("flagCheck({...flagItem,ob:{q:10,jobs:['Other show']}})")).toBe(true);
  });
  it("highlights quantities exceeding owned stock", () => {
    expect(run("flagCheck({...flagItem,short:true})")).toBe(true);
  });
  it("highlights a zero retail price", () => {
    expect(run("flagCheck({...flagItem,ur:0})")).toBe(true);
  });
  it("highlights a draft line whose item is not in the live ExhibitForce inventory, whichever card it prices on", () => {
    expect(run("flagCheck({...flagItem,sku:'#NOT-IN-EF'})")).toBe(true);
    expect(run("shFlags({items:{lines:[{...flagItem,sku:'#NOT-IN-EF'}]}, nb:{rows:[]}, cp:{rows:[]}, freight:{local:true,outRows:[]}, main:{margin:1,floor:0}}, {reviewed:{}, version:{status:'Issued'}}).has(0)")).toBe(false);
  });
  it("calls an item ExhibitForce no longer lists archived, on the line, in the flag and in the notice", () => {
    run(`var goneLine = {...flagItem, sku:'#NOT-IN-EF'}, noneLine = {...flagItem, short:true, i:{...flagItem.i, owned:0}},
      stockR = {items:{lines:[goneLine, noneLine, flagItem, {...goneLine, qty:0}]}, nb:{rows:[]}, cp:{rows:[]}, freight:{local:true,outRows:[]}, main:{margin:1,floor:0}}`);
    expect(run("lnArch(goneLine, {reviewed:{}})")).toBe(true);
    expect(run("lnArch(flagItem, {reviewed:{}})")).toBe(false);
    expect(run("JSON.stringify(shStock(stockR, {reviewed:{}}))")).toBe(
      JSON.stringify({ arch: ["#NOT-IN-EF"], none: [run("liveSku")] }),
    );
    expect(run("exceptions(stockR, {reviewed:{}}).find(e=>e.key==='g#NOT-IN-EF').kind")).toBe(
      "Archived in ExhibitForce",
    );
    // An issued version keeps what it was priced on: nothing is called archived after the fact.
    expect(run("shStock(stockR, {reviewed:{}, version:{status:'Issued'}}).arch.length")).toBe(0);
  });
  it("does not highlight a clean row", () => {
    expect(run("flagCheck(flagItem)")).toBe(false);
  });
  it("does not highlight a reviewed flag", () => {
    expect(run("flagCheck({...flagItem,hrsReview:true},{['h'+liveSku]:true})")).toBe(false);
  });
  it("does not highlight a resolved missing item", () => {
    expect(run("flagCheck({...flagItem,missing:true,why:'build',nb:'nb1'})")).toBe(false);
  });
  it("keeps highlighting while another flag remains active", () => {
    expect(run("flagCheck({...flagItem,hrsReview:true,ur:0},{hTEST:true})")).toBe(true);
  });
});