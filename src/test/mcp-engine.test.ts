import { describe, expect, it } from "vitest";
import { startEngine } from "../lib/mcp/engine";
describe("smoke", () => {
  it("boots", async () => {
    const e = await startEngine("2026-11-06", {});
    console.log(e.counts(), e.me());
    const q = e.queue({}) as { shows: unknown[] };
    console.log(JSON.stringify(q.shows[0], null, 1));
    console.log(JSON.stringify(e.capacity(), null, 1).slice(0, 1500));
    for (const fn of ["project", "room"] as const) console.log(fn, JSON.stringify(e[fn]("p101")).slice(0, 2500));
    for (const fn of ["summary", "flags", "timeline"] as const) console.log(fn, JSON.stringify(e[fn]({ project: "p101" })).slice(0, 3000));
    console.log("wb", JSON.stringify(e.workbook({ project: "p101" }, ["flooring", "steelhead-items"])).slice(0, 3000));
    console.log("off", JSON.stringify(e.timeOff({})));
    console.log("inv", JSON.stringify(e.inventory({ query: "kiosk", limit: 2 })));
    console.log("rc", JSON.stringify(e.rateCard({})).slice(0, 600));
    console.log("cmp", JSON.stringify(e.comparables({ sq_ft: 1200, limit: 2 })).slice(0, 1200));
    console.log("time", JSON.stringify(e.time({})).slice(0, 900));
    expect(e.today).toBe("2026-11-06");
  });
});
