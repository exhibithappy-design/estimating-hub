import { describe, expect, it } from "vitest";

import {
  buildBlob,
  buildNotes,
  buildRCS,
  buildTimeOff,
  diff,
  maySave,
  onRemoteSave,
  ownViewTime,
  projectRow,
  saveOutcome,
  startMode,
  timeKeys,
  timeOffRow,
  withViewTime,
  workbookRow,
  workbookStatus,
} from "@/legacy/storage-rules";

describe("version status", () => {
  it("is draft until issued, and signed wins over issued", () => {
    expect(workbookStatus({ version: { status: "Draft" } })).toBe("draft");
    expect(workbookStatus({ version: { status: "Issued" } })).toBe("issued");
    expect(workbookStatus({ version: { status: "Issued" }, signedAt: "2026-11-05" })).toBe(
      "signed",
    );
  });
});

describe("rows", () => {
  it("keeps the prototype's object untouched as doc and pulls out the filter columns", () => {
    const p = {
      id: "p101",
      client: "Sample Co.",
      show: "Sample Expo 2027",
      jobno: "SAMPLE-0101",
      showOpen: "2027-03-09",
      est: "Liz Tran",
      due: "",
      status: "active",
    };
    const row = projectRow("live", p);
    expect(row.doc).toBe(p);
    expect(row).toMatchObject({
      dataset: "live",
      id: "p101",
      job_no: "SAMPLE-0101",
      estimator: "Liz Tran",
      show_open: "2027-03-09",
      due: null,
      status: "active",
    });
    const w = {
      id: "w1",
      pid: "p101",
      vno: 1,
      version: { phase: "Big Idea", round: 0, status: "Issued" },
      rcv: "2026.11",
    };
    expect(workbookRow("sample", w)).toMatchObject({
      dataset: "sample",
      id: "w1",
      project_id: "p101",
      vno: 1,
      phase: "Big Idea",
      round: 0,
      status: "issued",
      rate_card_version: "2026.11",
      concept: null,
      doc: w,
    });
  });
});

describe("what a save sends", () => {
  it("sends only records that changed, were added or were removed", () => {
    const baseline = new Map([
      ["w1", "a"],
      ["w2", "b"],
      ["w3", "c"],
    ]);
    const current = new Map([
      ["w1", "a"],
      ["w2", "B"],
      ["w4", "d"],
    ]);
    expect(diff(baseline, current)).toEqual({ added: ["w4"], changed: ["w2"], removed: ["w3"] });
  });
});

describe("older never overwrites newer", () => {
  it("saves only from the copy the server still holds", () => {
    expect(saveOutcome(1, "t1", null)).toBe("saved");
    expect(saveOutcome(0, "t1", "t2")).toBe("newer-on-server");
    expect(saveOutcome(0, "t1", "t1")).toBe("not-allowed");
    expect(saveOutcome(0, "t1", null)).toBe("gone");
  });

  it("takes someone else's save, except over unsaved edits, and ignores its own echo", () => {
    expect(onRemoteSave("t1", "t1", false)).toBe("ignore");
    expect(onRemoteSave("t1", "t2", false)).toBe("take");
    expect(onRemoteSave(undefined, "t2", false)).toBe("take");
    expect(onRemoteSave("t1", "t2", true)).toBe("keep-mine");
  });
});

describe("the prototype's saved shape", () => {
  const seed = {
    v: "2026.11",
    date: "2026-11-03",
    by: "Seeded from 2.5",
    note: "Starting values from the V2.5 workbook.",
  };
  const published = {
    version: seed.v,
    status: "published",
    published_at: seed.date,
    published_by: seed.by,
    note: seed.note,
    doc: { global: [1] },
    meta: null,
  };

  it("rebuilds RCS with the prototype's key order, and a draft equal to the latest version when none is saved", () => {
    const rcs = buildRCS([published]);
    expect(JSON.stringify(rcs)).toBe(
      JSON.stringify({
        versions: [{ ...seed, data: { global: [1] } }],
        draft: { global: [1] },
        log: [],
      }),
    );
  });

  it("carries a saved draft, its change list and a version's change count", () => {
    const next = { ...published, version: "2026.12", meta: { changes: 2 } };
    const draft = {
      version: "draft",
      status: "draft",
      published_at: null,
      published_by: null,
      note: null,
      doc: { global: [3] },
      meta: { log: [{ row: "x" }] },
    };
    const rcs = buildRCS([published, next, draft]) as {
      versions: Record<string, unknown>[];
      draft: unknown;
      log: unknown[];
    };
    expect(Object.keys(rcs.versions[1] ?? {})).toEqual([
      "v",
      "date",
      "by",
      "note",
      "changes",
      "data",
    ]);
    expect(rcs.draft).toEqual({ global: [3] });
    expect(rcs.log).toEqual([{ row: "x" }]);
  });

  it("writes the keys in the order saveNow() does, leaving TEAM out when the roster is not saved yet", () => {
    const blob = buildBlob({
      RCS: {},
      mode: "sample",
      current: { PROJ: [], WBK: {}, NOTES: null, MARKS: null },
      alt: null,
      TEAM: null,
      DIR: null,
      TCFG: { weekHrs: 30 },
    });
    expect(Object.keys(blob)).toEqual([
      "RCS",
      "PROJ",
      "WBK",
      "NOTES",
      "DIR",
      "MARKS",
      "mode",
      "alt",
      "TCFG",
    ]);
  });

  it("carries the time of the last save last, as saveNow() writes it", () => {
    const blob = buildBlob({
      RCS: {},
      mode: "clean",
      current: { PROJ: [], WBK: {}, NOTES: [], MARKS: null },
      alt: null,
      TEAM: [],
      DIR: null,
      TCFG: { weekHrs: 30 },
      at: "2026-12-11T22:00:00Z",
    });
    expect(Object.keys(blob).at(-1)).toBe("at");
    expect(Object.keys(blob)).toContain("TEAM");
  });
});

describe("notifications", () => {
  const rows = [
    { id: "s0", doc: { id: "s0", kind: "signed", read: false } },
    { id: "s5", doc: { id: "s5", kind: "issued", read: true } },
  ];

  it("gives each person their own read state", () => {
    expect(buildNotes(rows, new Set(["s0"])).map((n) => n["read"])).toEqual([true, false]);
  });

  it("starts someone with no read list from the note's own value, as the prototype seeds it", () => {
    expect(JSON.stringify(buildNotes(rows, null))).toBe(JSON.stringify(rows.map((r) => r.doc)));
  });
});

describe("time off", () => {
  const entry = {
    id: "o1",
    name: "Sofia Calderon",
    from: "2026-11-09",
    to: "2026-11-09",
    half: false,
    reason: "PTO",
    src: "manual",
    by: "Sofia Calderon",
    at: "2026-11-06T09:00:00",
  };

  it("never stores the reason with the dates", () => {
    const row = timeOffRow(entry);
    expect(row?.doc.reason).toBe("");
    expect(JSON.stringify(row)).not.toContain("PTO");
    expect(row).toMatchObject({
      person: "Sofia Calderon",
      date_from: "2026-11-09",
      date_to: "2026-11-09",
      half_day: false,
      source: "manual",
    });
  });

  it("returns the entry unchanged for someone who may read the reason, and blank for others", () => {
    const row = timeOffRow(entry);
    if (!row) throw new Error("row expected");
    expect(JSON.stringify(buildTimeOff([row], new Map([["o1", "PTO"]]))[0])).toBe(
      JSON.stringify(entry),
    );
    expect(buildTimeOff([row], new Map())[0]).toMatchObject({ reason: "" });
  });
});

describe("sample data", () => {
  it("opens on live data unless this browser was left on the sample set", () => {
    expect(startMode(null)).toBe("clean");
    expect(startMode("clean")).toBe("clean");
    expect(startMode("anything")).toBe("clean");
    expect(startMode("sample")).toBe("sample");
  });

  it("is saved by admins only; live data is saved by everyone", () => {
    expect(maySave("sample", false)).toBe(false);
    expect(maySave("sample", true)).toBe(true);
    expect(maySave("live", false)).toBe(true);
    expect(maySave("live", true)).toBe(true);
  });
});

describe("time spent viewing a colleague's version", () => {
  const naomi = { u: "Naomi Maggio", s: "2026-12-10T17:00:00.000Z", secs: 600 };
  const liz1 = { u: "Liz Tran", s: "2026-12-11T18:00:00.000Z", secs: 120 };
  const liz2 = { u: "Liz Tran", s: "2026-12-11T19:00:00.000Z", secs: 60 };

  it("saves only this person's sittings that the version itself does not hold", () => {
    const server = timeKeys({ time: [naomi, liz1] });
    expect(ownViewTime({ time: [naomi, liz1, liz2] }, server, "Liz Tran")).toEqual([liz2]);
    expect(ownViewTime({ time: [naomi, liz1] }, server, "Liz Tran")).toEqual([]);
    expect(ownViewTime({}, new Set(), "Liz Tran")).toEqual([]);
  });

  it("shows each sitting once, and leaves a version with nothing to add untouched", () => {
    const doc = { id: "w1", time: [naomi, liz1] };
    expect(withViewTime(doc, [liz1])).toBe(doc);
    expect(withViewTime(doc, [liz1, liz2, liz2])).toEqual({ id: "w1", time: [naomi, liz1, liz2] });
    expect(withViewTime({ id: "w2" }, [liz2])).toEqual({ id: "w2", time: [liz2] });
  });
});
