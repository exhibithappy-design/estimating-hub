// Constru connectors and lighting (beta feedback, Dec 2026), run in the committed engine itself.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { beforeAll, describe, expect, it } from "vitest";

interface MiscRow {
  n: string;
  q: number;
  auto?: boolean;
  man?: boolean;
  split?: number;
}
let run: <T>(source: string) => T;
const CONN = "Constru Connectors (QTY)";
const STRIP = "Constru Lighting premium strip";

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
  run = <T>(source: string) => runInContext(source, context) as T;
  run(`
    var cP = {id:'c1',client:'C',show:'C',city:'Las Vegas, NV',w:20,d:20,showOpen:'2027-01-10',installStart:'2027-01-08',jobno:'1'};
    // A version as a person starts one: connectors follow the length, one side lit.
    var cNew = () => { const w = makeW(cP); w.construSides = 1; w.connMan = false; return w; };
    var cRow = (w, n, rc) => compute(w, rc || RC0).misc.rows.find(r => r.n === n && r.split == null);
    var cCard = (k, v) => ({...RC0, global: RC0.global.map(g => g.k === k ? {...g, v} : g)});
  `);
});

const row = (setup: string, name: string, card = "") =>
  run<MiscRow>(`(() => { const w = cNew(); ${setup}; return cRow(w, ${JSON.stringify(name)}${card ? ", " + card : ""}); })()`);

describe("Constru connectors", () => {
  it("adds one connector per 10 feet, rounded up: 25 ft is 3", () => {
    const r = row("w.misc['Constru (linear ft)'] = 25", CONN);
    expect(r.q).toBe(3);
    expect(r.auto).toBe(true);
    expect(r.man).toBe(false);
  });
  it("follows the length when it changes", () => {
    expect(row("w.misc['Constru (linear ft)'] = 20", CONN).q).toBe(2);
    expect(row("w.misc['Constru (linear ft)'] = 21", CONN).q).toBe(3);
    expect(row("w.misc['Constru (linear ft)'] = 0", CONN).q).toBe(0);
  });
  it("counts a duplicated Constru line toward the length", () => {
    expect(row("w.misc['Constru (linear ft)'] = 25; w.miscSplit = [{desc:'Constru (linear ft)', qty:10}]", CONN).q).toBe(4);
  });
  it("keeps a quantity typed by hand and marks it manual", () => {
    const r = row("w.misc['Constru (linear ft)'] = 25; w.misc[MISC.conn] = 7; w.connMan = true", CONN);
    expect(r.q).toBe(7);
    expect(r.man).toBe(true);
    expect(r.auto).toBe(false);
  });
  it("takes spacing and rounding from the rate card", () => {
    expect(row("w.misc['Constru (linear ft)'] = 25", CONN, "cCard('constru_conn_spacing', 8)").q).toBe(4);
    expect(row("w.misc['Constru (linear ft)'] = 24", CONN, "cCard('constru_conn_round', 2)").q).toBe(2);
    expect(row("w.misc['Constru (linear ft)'] = 29", CONN, "cCard('constru_conn_round', 3)").q).toBe(2);
  });
  it("seeds the rate card with 10 feet and round up", () => {
    expect(run<number>("gv(RC0, 'constru_conn_spacing')")).toBe(10);
    expect(run<number>("gv(RC0, 'constru_conn_round')")).toBe(1);
  });
  it("leaves a quantity already on an older draft as typed, and an issued version as it was", () => {
    const draft = run<{ a: boolean; b: boolean; c: boolean }>(`(() => {
      const mk = (st, q) => { const w = makeW(cP); delete w.connMan; w.version = {phase:'C&C', round:1, status:st}; w.misc[MISC.conn] = q; return normW(w).connMan; };
      return {a: mk('Draft', 6), b: mk('Draft', 0), c: mk('Issued', 0)}; })()`);
    expect(draft).toEqual({ a: true, b: false, c: true });
  });
});

describe("Constru connectors shown as a calculation", () => {
  it("carries the length, the spacing and the calculated count on the line", () => {
    const r = run<{ ft: number; per: number; calcQ: number; q: number }>(
      `(() => { const w = cNew(); w.misc['Constru (linear ft)'] = 20; return cRow(w, ${JSON.stringify(CONN)}); })()`,
    );
    expect(r).toMatchObject({ ft: 20, per: 10, calcQ: 2, q: 2 });
  });
  const settle = (setup: string) =>
    run<{ man: unknown; q: number; shown: boolean }>(`(() => { const w = cNew(); w.misc['Constru (linear ft)'] = 20; ${setup};
      let R = compute(w, RC0); const x = R.misc.rows.find(r => r.n === MISC.conn && r.split == null); const shown = x.auto || connKept(w, x);
      connSettle(w, R); R = compute(w, RC0); return {man: w.connMan, q: R.misc.rows.find(r => r.n === MISC.conn && r.split == null).q, shown}; })()`);
  it("an older draft whose kept count equals the calculation follows the length from then on", () => {
    expect(settle("w.misc[MISC.conn] = 2; w.connMan = true")).toEqual({ man: false, q: 2, shown: true });
  });
  it("an older draft with a different count keeps it, marked manual", () => {
    expect(settle("w.misc[MISC.conn] = 6; w.connMan = true")).toEqual({ man: true, q: 6, shown: false });
  });
  it("a count a person typed stays manual even when it equals the calculation", () => {
    expect(settle("w.misc[MISC.conn] = 2; w.connMan = 2")).toEqual({ man: 2, q: 2, shown: false });
  });
  it("an issued version is never changed, and reads as calculated when the counts agree", () => {
    expect(settle("w.misc[MISC.conn] = 2; w.connMan = true; w.version.status = 'Issued'")).toEqual({ man: true, q: 2, shown: true });
  });
  it("a count Claude wrote stays marked until accepted", () => {
    expect(settle("w.misc[MISC.conn] = 2; w.connMan = true; w.ai = {['m:misc:' + MISC.conn]: 1}").shown).toBe(false);
  });
});

describe("Constru lighting by sides lit", () => {
  it("lighting length is Constru length times sides lit", () => {
    expect(row("w.misc['Constru (linear ft)'] = 40", STRIP).q).toBe(40);
    expect(row("w.misc['Constru (linear ft)'] = 40; w.construSides = 3", STRIP).q).toBe(120);
  });
  it("prices the lighting from that length", () => {
    const r = run<{ q: number; c: number; cost: number }>(
      `(() => { const w = cNew(); w.misc['Constru (linear ft)'] = 40; w.construSides = 2; return cRow(w, ${JSON.stringify(STRIP)}); })()`,
    );
    expect(r.cost).toBeCloseTo(80 * r.c, 6);
  });
  it("a version a person starts defaults to one side lit", () => {
    expect(run<number>("(() => { const s = String(newVersion); return /w\\.construSides = 1; w\\.connMan = false;/.test(s) ? 1 : 0; })()")).toBe(1);
  });
});
