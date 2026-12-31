// A past version without a readable summary never stops the Hub or a connector call (Alex, Dec 31 2026).
// Versions and summaries are matched by id; a missing summary is rebuilt with the Hub's own engine and saved by a
// staff-only server path; one that still cannot be read is marked "Summary unavailable", left out of totals, never $0.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";

import { describe, expect, it } from "vitest";

import { startEngine } from "../lib/mcp/engine";
import type { PastDoc } from "../lib/past-jobs";
import { buildPastSummary, loadLightWorkbooks, unavailableWorkbook } from "../lib/past-summary";
import { rebuildPastSummaries } from "../lib/past-summary.server";

interface Tables { past: PastDoc[]; full?: PastDoc[]; summaries: PastDoc[]; docs?: Record<string, PastDoc>; staff?: boolean }
function mockDb(t: Tables) {
  const from = (table: string) => {
    const f: PastDoc = {};
    const q: PastDoc = {
      select: () => q, is: () => q, order: () => q,
      in: (col: string, v: string[]) => { if (col === "id") f["ids"] = v; return q; },
      eq: (col: string, v: unknown) => { f[col] = v; return q; },
      range: (a: number, b: number) => {
        const all = table === "past_workbook_summaries" ? t.summaries : f["is_past"] ? t.past : (t.full ?? []);
        const pick = f["ids"] ? all.filter((r) => f["ids"].includes(r["id"])) : all;
        return Promise.resolve({ data: pick.slice(a, b + 1), error: null });
      },
      single: () => { const d = t.docs?.[f["id"]]; return Promise.resolve(d ? { data: d, error: null } : { data: null, error: { message: "not found" } }); },
    };
    return q;
  };
  return { from, rpc: async () => ({ data: t.staff !== false, error: null }) } as never;
}
const pastRow = (id: string) => ({ dataset: "live", id, project_id: "p", vno: 1, phase: "C&C", round: 1, status: "issued", rate_card_version: "2026.11", concept: null, updated_at: "2026-12-31T00:00:00Z", past_meta: { revision: 0, outcome: "Signed" }, created: "2026-01-01", issued_at: "2026-01-02", signed_at: null });

async function realVersion(id = "w") {
  const e = await startEngine("2026-12-31", {});
  const w = e.makeW({ id: "p", w: 20, d: 20, client: "Test", show: "ISC West", city: "Las Vegas, NV", showOpen: "2026-03-01", installStart: "2026-02-28" });
  Object.assign(w, { id, pid: "p", past: { outcome: "Signed", revision: 0 }, issuedValues: { sections: { Rental: 1000 }, subtotal: 1000, tax: 100, investment: 1100 } });
  return { e, w };
}
const stored = (row: PastDoc, w: PastDoc, summary: PastDoc) => ({ ...row, id: w["id"], past_meta: w["past"], past_summary: summary });

describe("loading past versions", () => {
  it("matches versions and summaries by id, not by two counts: a stale summary never hides a missing one", async () => {
    const { e, w } = await realVersion("a");
    const good = stored(pastRow("a"), w, buildPastSummary(w, e));
    // Two versions and two summaries, but one summary belongs to a version that is gone.
    const r = await loadLightWorkbooks(mockDb({ past: [pastRow("a"), pastRow("c")], summaries: [good, { ...good, id: "z" }] }), ["live"]);
    expect(r.error).toBeNull();
    expect(r.data.map((x) => x.id)).toEqual(["a", "c"]);
    expect(r.data[0]?.doc["pastSummary"]["figures"]["total"]).toBe(1100);
    expect(r.data[1]?.doc["summaryUnavailable"]).toBe(true);
  });

  it("opens with one unreadable summary and one missing summary, and asks to rebuild exactly those", async () => {
    const { e, w } = await realVersion("a");
    const good = stored(pastRow("a"), w, buildPastSummary(w, e));
    const asked: string[] = [];
    const db = mockDb({ past: [pastRow("a"), pastRow("b"), pastRow("c")], summaries: [good, { ...good, id: "b", past_summary: { format: 99 } }] });
    const r = await loadLightWorkbooks(db, ["live"], undefined, async (refs) => { asked.push(...refs.map((x) => x.id)); return [{ ...good, id: "c" }]; });
    expect(r.error).toBeNull();
    expect(asked).toEqual(["b", "c"]);
    const by = Object.fromEntries(r.data.map((x) => [x.id, x.doc]));
    expect(by["a"]?.["summaryUnavailable"]).toBeUndefined();
    expect(by["c"]?.["pastSummary"]["figures"]["total"]).toBe(1100);
    expect(by["b"]?.["summaryUnavailable"]).toBe(true);
    expect(by["b"]?.["_summary"]).toBe(true);
  });

  it("a failed rebuild, or no rebuild at all, still opens: the public capacity copy never rebuilds or writes", async () => {
    const db = mockDb({ past: [pastRow("c")], summaries: [] });
    const failed = await loadLightWorkbooks(db, ["live"], undefined, async () => { throw new Error("offline"); });
    expect(failed.error).toBeNull();
    expect(failed.data[0]?.doc["summaryUnavailable"]).toBe(true);
    expect((await loadLightWorkbooks(db, ["live"])).data[0]?.doc["summaryUnavailable"]).toBe(true);
    const capacity = readFileSync("src/lib/capacity.server.ts", "utf8"), pub = readFileSync("src/legacy/public.ts", "utf8");
    expect(capacity).toContain("loadLightWorkbooks(admin,[dataset])");
    expect(capacity).not.toMatch(/past-summary\.server|rebuild/i);
    expect(pub).not.toMatch(/past-rebuild|past-summary|rebuildSummaries/);
  });
});

describe("rebuilding a missing summary on the server", () => {
  it("builds it with the engine from the stored workbook, saves one summary row and never touches the workbook", async () => {
    const { e, w } = await realVersion();
    const before = JSON.stringify(w), saved: PastDoc[] = [];
    const db = mockDb({ past: [], summaries: [], docs: { w: { ...pastRow("w"), doc: w } } });
    const out = await rebuildPastSummaries(db, [{ dataset: "live", id: "w" }], async (row) => void saved.push(row));
    expect(out.failed).toEqual([]);
    expect(out.saved).toBe(1);
    expect(saved[0]?.["past_summary"]["figures"]["total"]).toBe(1100);
    expect(saved[0]?.["past_summary"]).toEqual(buildPastSummary(w, e));
    expect(Object.keys(saved[0] ?? {})).not.toContain("doc");
    expect(JSON.stringify(w)).toBe(before);
  });

  it("when the save fails, the rebuilt summary still comes back for this session", async () => {
    const { w } = await realVersion();
    const db = mockDb({ past: [], summaries: [], docs: { w: { ...pastRow("w"), doc: w } } });
    const out = await rebuildPastSummaries(db, [{ dataset: "live", id: "w" }], async () => { throw new Error("write refused"); });
    expect(out.saved).toBe(0);
    expect(out.rows).toHaveLength(1);
    const r = await loadLightWorkbooks(mockDb({ past: [pastRow("w")], summaries: [] }), ["live"], undefined, async () => out.rows);
    expect(r.data[0]?.doc["pastSummary"]["figures"]["total"]).toBe(1100);
    expect(r.data[0]?.doc["summaryUnavailable"]).toBeUndefined();
  });

  it("one version that cannot be read is reported, and the others are still built", async () => {
    const { w } = await realVersion();
    const db = mockDb({ past: [], summaries: [], docs: { w: { ...pastRow("w"), doc: w }, bad: { ...pastRow("bad"), doc: { id: "bad" } } } });
    const out = await rebuildPastSummaries(db, [{ dataset: "live", id: "bad" }, { dataset: "live", id: "gone" }, { dataset: "live", id: "w" }], null);
    expect(out.failed).toEqual(["bad", "gone"]);
    expect(out.rows.map((r) => r["id"])).toEqual(["w"]);
  });

  it("is staff only, and the signed-in route is the only browser path to it", async () => {
    const db = mockDb({ past: [], summaries: [], staff: false });
    await expect(rebuildPastSummaries(db, [{ dataset: "live", id: "w" }], null)).rejects.toThrow("Only staff");
    const route = readFileSync("src/routes/api/past-jobs.ts", "utf8");
    expect(route.indexOf("Sign in first.")).toBeLessThan(route.indexOf("rebuildSummaries'){"));
    expect(route.indexOf("service.pastAccess(db,userId)")).toBeLessThan(route.indexOf("rebuildSummaries'){"));
  });
});

describe("a version marked Summary unavailable", () => {
  it("is never shown as $0, is left out of totals and Comparables, and the connector says so", async () => {
    const off = unavailableWorkbook(pastRow("w1"));
    const ctx = createContext({ console, window: { addEventListener() {} }, document: { readyState: "loading", addEventListener() {} }, localStorage: { getItem: () => null, setItem() {} }, location: { hash: "" }, setTimeout: () => 0, setInterval: () => 0, clearInterval() {}, clearTimeout() {}, URL, Uint32Array, crypto: globalThis.crypto });
    runInContext(readFileSync("public/legacy/hub-app.js", "utf8"), ctx);
    const run = (s: string) => runInContext(s, ctx);
    run(`render=()=>{};DMODE='clean';ME={role:'Admin',name:'Alex Lancuba'};PROJ=[{id:'p',jobno:'10534',client:'Salto Systems',show:'ISC West',past:{pricedMonth:'2026-01'},outcome:'signed',status:'signed',signed:{wid:'w1',date:'2026-02-01'},wbs:['w1'],w:20,d:20,est:''}];WBK={w1:${JSON.stringify(off)}}`);
    const row = run("archiveJobRow(PROJ[0],true)") as string;
    expect(row).toContain("Summary unavailable");
    expect(row).not.toMatch(/\$0(\.00)?\b/);
    expect(run("pastJobOff(PROJ[0])")).toBe(true);
    expect(run("wsum(WBK.w1).sub")).toBe(0);
    expect(run("pastComparables ? pastComparables().length : 0")).toBe(0);
    expect(run("archiveView((a,b,c,d)=>'')") as string).toContain("1 past job has no summary to show yet");
    const e = await startEngine("2026-12-31", {});
    expect(e.pastIssued(off)).toMatchObject({ summary_unavailable: true, issued: null });
  });
});
