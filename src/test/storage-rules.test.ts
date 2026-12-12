import { describe, expect, it } from "vitest";

import * as rules from "@/legacy/storage-rules";

import {
  buildBlob,
  adminOnlyNote,
  buildNotes,
  buildRCS,
  buildTimeOff,
  diff,
  listSaves,
  liveTeamPhotos,
  maySave,
  oneList,
  onRemoteSave,
  ownViewTime,
  projectRow,
  readList,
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

// Alex's rules after the Dec 12, 2026 report: saves are per row, a row is deleted only when
// a person deletes it, and what the app builds for itself at start-up is never saved alone.
describe("lists a person edits in place", () => {
  const at = (rows: Record<string, unknown>) =>
    new Map(Object.entries(rows).map(([k, v]) => [k, { json: JSON.stringify(v), row: v }]));
  const seenOf = (rows: Record<string, unknown>) =>
    new Map(Object.entries(rows).map(([k, v]) => [k, JSON.stringify(v)]));
  const saved =
    (...keys: string[]) =>
    (key: string) =>
      keys.includes(key);

  it("never removes a row because this browser's copy lacks it", () => {
    // The server holds 21 contacts; this browser only ever held two of its own.
    const outbox = new Map<string, unknown>();
    const changed = rules.notePersonEdits(
      seenOf({ a: 1, b: 2 }),
      at({ a: 1, b: 2 }),
      outbox,
      saved("c1", "c2", "c3"),
    );
    expect(changed).toEqual([]);
    expect(outbox.size).toBe(0);
  });

  it("sends nothing for what was there at the last look, start-up defaults included", () => {
    const outbox = new Map<string, unknown>();
    rules.notePersonEdits(
      seenOf({ Tess: 1, "Sample Rep": 2 }),
      at({ Tess: 1, "Sample Rep": 2 }),
      outbox,
      saved(),
    );
    expect(outbox.size).toBe(0);
  });

  it("removes exactly the one row a person removed", () => {
    const outbox = new Map<string, unknown>();
    const changed = rules.notePersonEdits(
      seenOf({ a: 1, b: 2, c: 3 }),
      at({ a: 1, c: 3 }),
      outbox,
      saved("a", "b", "c"),
    );
    expect(changed).toEqual(["b"]);
    expect([...outbox]).toEqual([["b", null]]);
  });

  it("sends only the row a person changed or added", () => {
    const outbox = new Map<string, unknown>();
    rules.notePersonEdits(
      seenOf({ a: 1, b: 2 }),
      at({ a: 1, b: 20, c: 3 }),
      outbox,
      saved("a", "b"),
    );
    expect([...outbox]).toEqual([
      ["b", 20],
      ["c", 3],
    ]);
  });

  it("asks for no delete when something is added and removed before it was saved", () => {
    const outbox = new Map<string, unknown>([["n", 9]]);
    rules.notePersonEdits(seenOf({ a: 1, n: 9 }), at({ a: 1 }), outbox, saved("a"));
    expect(outbox.size).toBe(0);
  });

  it("sends the rows built at start-up with a person's first change, only while nothing is saved", () => {
    const now = at({ a: 1, b: 2, c: 3 });
    const first = new Map<string, unknown>([["c", 3]]);
    rules.withUnsaved(now, first, saved());
    expect([...first.keys()].sort()).toEqual(["a", "b", "c"]);
    const later = new Map<string, unknown>([["c", 3]]);
    rules.withUnsaved(now, later, saved("a"));
    expect([...later.keys()]).toEqual(["c"]);
  });

  it("takes one project, or one project's versions, as removed by a person, never several at once", () => {
    const projects = new Map([
      ["p1", "p1"],
      ["p2", "p2"],
      ["p3", "p3"],
    ]);
    expect(
      rules.removedByPerson(
        projects,
        new Map([
          ["p1", "p1"],
          ["p3", "p3"],
        ]),
      ),
    ).toEqual({ removed: ["p2"], refused: false });
    expect(rules.removedByPerson(projects, new Map())).toEqual({ removed: [], refused: true });
    const versions = new Map([
      ["w1", "p1"],
      ["w2", "p1"],
      ["w3", "p2"],
    ]);
    expect(rules.removedByPerson(versions, new Map([["w3", "p2"]])).removed).toEqual(["w1", "w2"]);
    expect(rules.removedByPerson(versions, new Map()).refused).toBe(true);
  });

  it("keeps each T&C template as its own row, so removing one removes one row", () => {
    const tc = {
      versions: [
        { n: 1, text: "v1" },
        { n: 2, text: "v2" },
      ],
      stdName: "Standard",
      vars: [
        { id: "a", name: "A" },
        { id: "b", name: "B" },
      ],
    };
    const before = rules.tcRows(tc);
    expect([...before.keys()]).toEqual([
      "tc",
      "tc:version:1",
      "tc:version:2",
      "tc:var:a",
      "tc:var:b",
    ]);
    const after = rules.tcRows({ ...tc, vars: [tc.vars[1]] });
    const outbox = new Map<string, unknown>();
    const seen = new Map([...before].map(([k, v]) => [k, JSON.stringify(v)]));
    const now = new Map([...after].map(([k, v]) => [k, { json: JSON.stringify(v), row: v }]));
    rules.notePersonEdits(seen, now, outbox, () => true);
    expect([...outbox]).toEqual([["tc:var:a", null]]);
    const rows = [...before].map(([key, doc]) => ({ key, doc }));
    expect(rules.buildTc(rows)).toEqual(tc);
    expect(rules.buildTc([])).toBeUndefined();
  });

  it("leaves everyone else's team row alone when someone is removed, and renumbers only on a move", () => {
    const savedOrder = new Map([
      ["a", 0],
      ["b", 1],
      ["c", 2],
    ]);
    expect(rules.sortOrderFix(["a", "c"], savedOrder).size).toBe(0);
    expect(rules.sortOrderFix(["a", "c", "new"], savedOrder).size).toBe(0);
    expect([...rules.sortOrderFix(["b", "a", "c"], savedOrder)]).toEqual([
      ["b", 0],
      ["a", 1],
    ]);
  });
});

describe("cross-department people", () => {
  it("are one list whatever the data setting, like feedback and time off", () => {
    expect(oneList("contacts")).toBe(true);
    expect(oneList("feedback")).toBe(true);
    expect(oneList("timeOff")).toBe(true);
    expect(oneList("team")).toBe(false);
    expect(oneList("settings")).toBe(false);
  });

  it("are saved from Sample data only when an admin edits them", () => {
    expect(listSaves("contacts", "sample", true)).toBe(true);
    expect(listSaves("contacts", "sample", false)).toBe(false);
    expect(listSaves("contacts", "live", true)).toBe(true);
    expect(listSaves("feedback", "sample", false)).toBe(true);
  });
});

describe("team photos", () => {
  it("are one live set: a name on the live team shows the live record's photo", () => {
    const photos = liveTeamPhotos([
      { name: "Liz Tran", avatar: "data:liz" },
      { name: "Naomi Maggio" },
    ]);
    expect(photos.get("Liz Tran")).toBe("data:liz");
    expect(photos.get("Naomi Maggio")).toBe("");
    expect(photos.has("Sample Person")).toBe(false);
  });
});

describe("notification center", () => {
  const rows = [
    { id: "n2", doc: { id: "n2", kind: "issued", at: "2026-12-12T10:00:00.000Z", read: false } },
    { id: "n1", doc: { id: "n1", kind: "signed", at: "2026-12-10T10:00:00.000Z", read: false } },
  ];

  it("sends feedback and rate card notifications to admins only", () => {
    expect(adminOnlyNote("assistant")).toBe(true);
    expect(adminOnlyNote("rates")).toBe(true);
    expect(adminOnlyNote("issued")).toBe(false);
    expect(adminOnlyNote("signed")).toBe(false);
    expect(adminOnlyNote("team")).toBe(false);
  });

  it("keeps mark all read for the person who pressed it", () => {
    const saved = readList(
      rows.map((r) => ({ ...r.doc, read: true })),
      null,
    );
    expect(buildNotes(rows, new Set(saved)).every((n) => n["read"] === true)).toBe(true);
    expect(buildNotes(rows, new Set()).every((n) => n["read"] === false)).toBe(true);
  });

  it("keeps cleared notifications cleared after a reload, and shows newer ones", () => {
    const saved = new Set(readList([], "2026-12-11T00:00:00.000Z"));
    expect(buildNotes(rows, saved).map((n) => n["id"])).toEqual(["n2"]);
  });
});
