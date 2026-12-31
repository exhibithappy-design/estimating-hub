// The missing-summary path against a real, throwaway PostgreSQL database with its own data API (never the project's).
// Opt in with ARCHIVE_DB_TEST=1 and POSTGREST_BIN; it refuses any host except the local test cluster.
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";

import { PostgrestClient } from "@supabase/postgrest-js";
import { expect, it } from "vitest";

import { startEngine } from "../lib/mcp/engine";
import type { PastDoc } from "../lib/past-jobs";
import { loadLightWorkbooks } from "../lib/past-summary";
import { rebuildPastSummaries } from "../lib/past-summary.server";

const enabled = process.env["ARCHIVE_DB_TEST"] === "1" && !!process.env["POSTGREST_BIN"];
const env = { ...process.env, PGHOST: "/tmp/archive-pg", PGPORT: "55432", PGUSER: "nobody", PGDATABASE: "summary_test_" + process.pid };
const sql = (query: string, database = env.PGDATABASE) => execFileSync("psql", ["-v", "ON_ERROR_STOP=1", "-At", "-c", query], { env: { ...env, PGDATABASE: database }, encoding: "utf8" }).trim();
const lit = (v: unknown) => "'" + JSON.stringify(v).replaceAll("'", "''") + "'";

it.skipIf(!enabled)("a past version saved without a summary: the Hub opens, shows the issued total and saves the summary; an unreadable one is marked", async () => {
  let api: ChildProcess | undefined;
  sql("create database " + env.PGDATABASE, "postgres");
  try {
    execFileSync("psql", ["-v", "ON_ERROR_STOP=1", "-f", "tools/archive-db-fixture.sql", "-f", "tools/archive-summary.sql", "-f", "tools/archive-filing.sql", "-f", "tools/archive-filing-fixes.sql", "-f", "tools/archive-price-guard.sql", "-f", "tools/archive-waiting.sql"], { env, encoding: "utf8" });
    sql(`alter database ${env.PGDATABASE} set "request.role"='estimator'`);
    // A real past version as an older app version saved it: issued values, no pastSummary.
    const e = await startEngine("2026-12-31", {});
    const w = e.makeW({ id: "p-missing", w: 20, d: 20, client: "Salto Systems", show: "ISC West", city: "Las Vegas, NV", showOpen: "2026-03-01", installStart: "2026-02-28" }) as PastDoc;
    Object.assign(w, { id: "w-missing", pid: "p-missing", past: { outcome: "Signed", revision: 0 }, issuedValues: { sections: { Rental: 250000 }, subtotal: 250000, tax: 8745.08, investment: 258745.08 } });
    sql(`insert into workbooks(dataset,id,project_id,vno,phase,round,status,doc) values('live','w-missing','p-missing',1,'C&C',1,'issued',${lit(w)}),('live','w-broken','p-missing',2,'C&C',1,'issued','{"id":"w-broken","past":{"revision":1},"items":"not a workbook"}')`);
    expect(sql("select count(*) from past_workbook_summaries")).toBe("0");
    const before = sql("select md5(doc::text) from workbooks where id='w-missing'");

    api = spawn(process.env["POSTGREST_BIN"]!, [], { env: { ...process.env, PGRST_DB_URI: `postgres://nobody@/${env.PGDATABASE}?host=/tmp/archive-pg&port=55432`, PGRST_DB_SCHEMAS: "public", PGRST_DB_ANON_ROLE: "nobody", PGRST_SERVER_PORT: "55433", PGRST_SERVER_HOST: "127.0.0.1" }, stdio: "ignore" });
    const db = new PostgrestClient("http://127.0.0.1:55433") as never as import("@supabase/supabase-js").SupabaseClient;
    for (let i = 0; i < 100; i++) { try { if ((await fetch("http://127.0.0.1:55433/workbooks?limit=1")).ok) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 100)); }

    let saves = 0;
    const rebuild = async (refs: { dataset: string; id: string }[]) => (await rebuildPastSummaries(db, refs, async (row) => { const r = await db.from("past_workbook_summaries").upsert(row, { onConflict: "dataset,id" }); if (r.error) throw new Error(r.error.message); saves++; })).rows;
    const first = await loadLightWorkbooks(db, ["live"], undefined, rebuild);
    // The Hub opens: no error, both versions listed.
    expect(first.error).toBeNull();
    const by = Object.fromEntries(first.data.map((x) => [x.id, x.doc]));
    expect(by["w-missing"]?.["pastSummary"]["figures"]["total"]).toBe(258745.08);
    expect(by["w-broken"]?.["summaryUnavailable"]).toBe(true);
    // The summary was saved, once, and the workbook itself is byte for byte what it was.
    expect(saves).toBe(1);
    expect(sql("select (past_summary->'figures'->>'total')::numeric from past_workbook_summaries where id='w-missing'")).toBe("258745.08");
    expect(sql("select count(*) from past_workbook_summaries")).toBe("1");
    expect(sql("select md5(doc::text) from workbooks where id='w-missing'")).toBe(before);
    // Next time nothing needs rebuilding for it; only the unreadable version is asked for again.
    const asked: string[] = [];
    const second = await loadLightWorkbooks(db, ["live"], undefined, async (refs) => { asked.push(...refs.map((r) => r.id)); return []; });
    expect(second.error).toBeNull();
    expect(asked).toEqual(["w-broken"]);
    // A caller with no rebuild (the public capacity copy) reads the same and writes nothing.
    const quiet = await loadLightWorkbooks(db, ["live"]);
    expect(quiet.error).toBeNull();
    expect(sql("select count(*) from past_workbook_summaries")).toBe("1");

    // The job in the Hub: its issued total, and the unreadable version marked, never $0.
    const ctx = createContext({ console, window: { addEventListener() {} }, document: { readyState: "loading", addEventListener() {} }, localStorage: { getItem: () => null, setItem() {} }, location: { hash: "" }, setTimeout: () => 0, setInterval: () => 0, clearInterval() {}, clearTimeout() {}, URL, Uint32Array, crypto: globalThis.crypto });
    runInContext(readFileSync("public/legacy/hub-app.js", "utf8"), ctx);
    const run = (s: string) => runInContext(s, ctx) as string;
    const job = (id: string, wb: string) => `{id:'${id}',jobno:'10534',client:'Salto Systems',show:'ISC West',past:{pricedMonth:'2026-01'},outcome:'signed',status:'signed',signed:null,wbs:['${wb}'],w:20,d:20,est:''}`;
    run(`render=()=>{};DMODE='clean';ME={role:'Admin',name:'Alex Lancuba'};PROJ=[${job("a", "w-missing")},${job("b", "w-broken")}];WBK=${JSON.stringify(by)}`);
    expect(run("archiveJobRow(PROJ[0],true)")).toContain("$258,745.08");
    expect(run("archiveJobRow(PROJ[1],true)")).toContain("Summary unavailable");
    expect(run("archiveJobRow(PROJ[1],true)")).not.toMatch(/\$0(\.00)?\b/);
  } finally {
    api?.kill();
    await new Promise((r) => setTimeout(r, 300));
    sql(`drop database ${env.PGDATABASE} with (force)`, "postgres");
  }
}, 60000);
