import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  bambooRow,
  entriesFrom,
  matchPeople,
  planSync,
  shouldNotifyFailure,
  syncWindow,
  type TimeOffStored,
} from "@/lib/bamboo-rules";

const people = [
  { name: "Liz Tran", email: "ElizabethT@exhibithappy.com" },
  { name: "Sofia Calderon", email: "sofiac@exhibithappy.com" },
  { name: "Alex Lancuba", email: "alexl@exhibithappy.com" },
];
const employees = [
  { id: "247", workEmail: "elizabetht@exhibithappy.com", displayName: "Liz" },
  { id: 274, workEmail: "sofiac@exhibithappy.com" },
  { id: "900", workEmail: "someone.else@exhibithappy.com" },
];
const win = syncWindow("2026-12-13");
const { matched, unmatched } = matchPeople(people, employees);
const req = (o: Record<string, unknown>) => ({
  status: { status: "approved" },
  type: { id: "83", name: "Sick" },
  notes: { employee: "flu" },
  amount: { unit: "hours", amount: "8" },
  ...o,
});

describe("BambooHR sync rules", () => {
  it("covers 7 days back to 120 days ahead", () => {
    expect(win).toEqual({ start: "2026-12-06", end: "2027-04-12" });
  });

  it("matches Hub people by work email and ignores everyone else", () => {
    expect(matched).toEqual([
      { name: "Liz Tran", employeeId: "247" },
      { name: "Sofia Calderon", employeeId: "274" },
    ]);
    expect(unmatched).toEqual(["Alex Lancuba"]);
  });

  it("takes only approved requests of matched people, dates only", () => {
    const out = entriesFrom(
      [
        req({ id: "1", employeeId: "247", start: "2026-12-11", end: "2026-12-14" }),
        req({ id: "2", employeeId: "247", start: "2026-12-20", end: "2026-12-20", status: { status: "requested" } }),
        req({ id: "3", employeeId: "247", start: "2026-12-21", end: "2026-12-21", status: { status: "denied" } }),
        req({ id: "4", employeeId: "247", start: "2026-12-22", end: "2026-12-22", status: { status: "canceled" } }),
        req({ id: "5", employeeId: "900", start: "2026-12-22", end: "2026-12-22" }),
        req({ id: "6", employeeId: "274", start: "2026-11-01", end: "2026-11-02" }),
      ],
      matched,
      win,
    );
    expect(out).toEqual([
      { requestId: "1", person: "Liz Tran", from: "2026-12-11", to: "2026-12-14", half: false },
    ]);
    expect(JSON.stringify(out)).not.toMatch(/Sick|flu/);
  });

  it("a single day under a full day is a half day; a multi-day request is one entry", () => {
    const out = entriesFrom(
      [
        req({ id: "7", employeeId: "274", start: "2027-01-05", end: "2027-01-05", amount: { unit: "hours", amount: "4" }, dates: { "2027-01-05": "4" } }),
        req({ id: "8", employeeId: "274", start: "2027-01-06", end: "2027-01-06", amount: { unit: "days", amount: "0.5" } }),
        req({ id: "9", employeeId: "274", start: "2027-01-07", end: "2027-01-07", dates: { "2027-01-07": "8" } }),
        req({ id: "10", employeeId: "274", start: "2027-02-09", end: "2027-02-12", amount: { unit: "hours", amount: "28" } }),
      ],
      matched,
      win,
    );
    expect(out.map((e) => [e.requestId, e.from, e.to, e.half])).toEqual([
      ["7", "2027-01-05", "2027-01-05", true],
      ["8", "2027-01-06", "2027-01-06", true],
      ["9", "2027-01-07", "2027-01-07", false],
      ["10", "2027-02-09", "2027-02-12", false],
    ]);
  });

  it("refuses an answer that is not a list, so nothing is removed by mistake", () => {
    expect(() => entriesFrom({ error: "x" }, matched, win)).toThrow();
    expect(() => entriesFrom(null, matched, win)).toThrow();
  });

  const stored = (o: Partial<TimeOffStored>): TimeOffStored => ({
    id: "bh-1",
    person: "Liz Tran",
    date_from: "2026-12-11",
    date_to: "2026-12-14",
    half_day: false,
    source: "bamboohr",
    bamboohr_request_id: "1",
    ...o,
  });
  const liz = { requestId: "1", person: "Liz Tran", from: "2026-12-11", to: "2026-12-14", half: false };

  it("a second sync with nothing changed does nothing", () => {
    expect(planSync([liz], [stored({})], win)).toEqual({ add: [], change: [], remove: [] });
  });

  it("adds new requests, changes moved ones, removes cancelled ones", () => {
    const moved = { ...liz, to: "2026-12-15" };
    const fresh = { requestId: "2", person: "Sofia Calderon", from: "2027-01-05", to: "2027-01-05", half: true };
    const cancelled = stored({ id: "bh-3", bamboohr_request_id: "3", date_from: "2027-03-01", date_to: "2027-03-02" });
    const plan = planSync([moved, fresh], [stored({}), cancelled], win);
    expect(plan.add).toEqual([fresh]);
    expect(plan.change.map((c) => c.before.id)).toEqual(["bh-1"]);
    expect(plan.remove.map((r) => r.id)).toEqual(["bh-3"]);
  });

  it("never touches manual entries, or synced ones that ended before the window", () => {
    const manual = stored({ id: "o1", source: "manual", bamboohr_request_id: null });
    const old = stored({ id: "bh-8", bamboohr_request_id: "8", date_from: "2026-11-01", date_to: "2026-11-03" });
    expect(planSync([], [manual, old], win)).toEqual({ add: [], change: [], remove: [] });
  });

  it('a synced entry is "Out" from BambooHR with no reason or type', () => {
    const row = bambooRow(liz, "2026-12-13T05:00:00.000Z");
    expect(row.id).toBe("bh-1");
    expect(row.source).toBe("bamboohr");
    expect(row.doc).toEqual({
      id: "bh-1", name: "Liz Tran", from: "2026-12-11", to: "2026-12-14", half: false,
      reason: "", src: "bamboo", by: "BambooHR", at: "2026-12-13T05:00:00.000Z",
    });
  });

  it("tells admins once per run of failures", () => {
    expect(shouldNotifyFailure(null)).toBe(true);
    expect(shouldNotifyFailure({ ok: true })).toBe(true);
    expect(shouldNotifyFailure({ ok: false })).toBe(false);
  });
});

describe("capacity with overlapping time off", () => {
  it("counts a day once, at its fullest (the prototype's own oooDay)", () => {
    const src = readFileSync("public/legacy/hub-app.js", "utf8");
    const line = src.split("\n").find((l) => l.startsWith("const oooDay = "));
    expect(line).toBeTruthy();
    const make = new Function("qWd", "oooAll", `${line}; return oooDay;`) as (
      qWd: (d: string) => boolean,
      oooAll: () => unknown[],
    ) => (n: string, iso: string) => number;
    const list = [
      { name: "Liz Tran", from: "2026-12-14", to: "2026-12-14", half: true, src: "manual" },
      { name: "Liz Tran", from: "2026-12-11", to: "2026-12-14", half: false, src: "bamboo" },
      { name: "Liz Tran", from: "2026-12-16", to: "2026-12-16", half: true, src: "manual" },
    ];
    const oooDay = make(() => true, () => list);
    expect(oooDay("Liz Tran", "2026-12-14")).toBe(1);
    expect(oooDay("Liz Tran", "2026-12-16")).toBe(0.5);
    expect(oooDay("Liz Tran", "2026-12-17")).toBe(0);
    expect(oooDay("Sofia Calderon", "2026-12-14")).toBe(0);
  });
});
