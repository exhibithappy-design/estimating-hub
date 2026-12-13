import { describe, expect, it } from "vitest";

import {
  SAMPLE_DAY,
  daysBetween,
  drawnOrEdit,
  isRoomSlug,
  inventoryDate,
  proposalHostRedirect,
  roomOpen,
  roomSlug,
  roomStamp,
  sampleShift,
  shiftDate,
  shiftDates,
} from "@/legacy/storage-rules";

describe("keeping the sample set current", () => {
  it("was built around Nov 6, 2026, and moves by the days from then to today", () => {
    expect(SAMPLE_DAY).toBe("2026-11-06");
    expect(sampleShift("sample", "2026-11-06")).toBe(0);
    expect(sampleShift("sample", "2026-12-11")).toBe(35);
    expect(sampleShift("sample", "2027-11-06")).toBe(365);
    // Live data is never moved.
    expect(sampleShift("live", "2026-12-11")).toBe(0);
  });

  it("moves a date by whole days, across months, years and leap days", () => {
    expect(shiftDate("2026-11-06", 35)).toBe("2026-12-11");
    expect(shiftDate("2026-12-20", 35)).toBe("2027-01-24");
    expect(shiftDate("2028-02-28", 1)).toBe("2028-02-29");
    expect(daysBetween("2026-11-06", "2026-12-11")).toBe(35);
  });

  it("keeps the time of day on a date with a time", () => {
    expect(shiftDate("2026-11-05T18:00:00Z", 35)).toBe("2026-12-10T18:00:00Z");
    expect(shiftDate("2026-11-04T08:19:00.000Z", 35)).toBe("2026-12-09T08:19:00.000Z");
    expect(shiftDate("2026-11-06T09:00", 1)).toBe("2026-11-07T09:00");
  });

  it("leaves everything that is not a date alone", () => {
    for (const v of ["2026.11", "SAMPLE-0101", "Due Nov 12, 2026", "2026-02-30", "2026-11", "w12"])
      expect(shiftDate(v, 35)).toBe(v);
  });

  it("moves every date in a record and nothing else, keeping the order of its keys", () => {
    const stored = {
      id: "w2",
      created: "2026-11-04",
      issuedAt: null,
      job: { showOpen: "2027-03-09", budget: 250000, jobno: "SAMPLE-0101" },
      meetings: [{ date: "2026-11-03", mins: 23 }],
      time: [{ u: "Liz Tran", s: "2026-11-04T08:19:00.000Z", secs: 7022 }],
      rcv: "2026.11",
    };
    const shown = shiftDates(stored, 35);
    expect(shown).toEqual({
      id: "w2",
      created: "2026-12-09",
      issuedAt: null,
      job: { showOpen: "2027-04-13", budget: 250000, jobno: "SAMPLE-0101" },
      meetings: [{ date: "2026-12-08", mins: 23 }],
      time: [{ u: "Liz Tran", s: "2026-12-09T08:19:00.000Z", secs: 7022 }],
      rcv: "2026.11",
    });
    expect(Object.keys(shown)).toEqual(Object.keys(stored));
    // The stored record itself is never changed.
    expect(stored.created).toBe("2026-11-04");
  });

  it("is undone exactly when an admin saves: the stored set stays as of Nov 6", () => {
    const stored = { due: "2026-11-12", at: "2026-10-26T16:00:00Z", list: ["2027-02-28", 3] };
    for (const days of [1, 35, 59, 365, 800])
      expect(JSON.stringify(shiftDates(shiftDates(stored, days), -days))).toBe(
        JSON.stringify(stored),
      );
  });
});

describe("what counts as an admin's edit in the sample set", () => {
  it("is nothing when the record is as saved", () => {
    expect(drawnOrEdit("a", "a", true, true)).toBe("none");
  });
  it("is not an edit when only viewing time was logged", () => {
    expect(drawnOrEdit("a", "b", true, true)).toBe("drawn");
  });
  it("is not an edit while a version is only being opened", () => {
    expect(drawnOrEdit("a", "b", false, false)).toBe("drawn");
  });
  it("is an edit when something other than time changed on a record a person can reach", () => {
    expect(drawnOrEdit("a", "b", false, true)).toBe("edit");
  });
});

describe("proposal room address", () => {
  it("is the client's name and the job number's digits, as the Proposal step shows it", () => {
    expect(roomSlug("Sample Co.", "SAMPLE-0101", "abcdefghjk")).toBe("sample-co-0101-abcdefghjk");
    expect(roomSlug("  Acme & Sons, Inc. ", "26-1234", "23456789ab")).toBe(
      "acme-sons-inc-261234-23456789ab",
    );
  });
  it("only accepts letters, digits and dashes", () => {
    expect(isRoomSlug("sample-co-0101-abcdefghjk")).toBe(true);
    expect(isRoomSlug("sample-co-0101")).toBe(false);
    expect(isRoomSlug("sample-co-0101-wrongkey")).toBe(false);
    for (const bad of ["", "-x", "Sample", "a/b", "a.b", "a b", "a%27"])
      expect(isRoomSlug(bad)).toBe(false);
  });
  it("is open through its valid-until day and closed from the day after", () => {
    expect(roomOpen("2026-12-25", "2026-12-11")).toBe(true);
    expect(roomOpen("2026-12-11", "2026-12-11")).toBe(true);
    expect(roomOpen("2026-12-10", "2026-12-11")).toBe(false);
    expect(roomOpen("not a date", "2026-12-11")).toBe(false);
  });
  it("is published again when a concept is published again or the address changes", () => {
    const p = { client: "Sample Co.", jobno: "SAMPLE-0101", pub: { at: "2026-12-11T10:00:00Z" } };
    expect(roomStamp({ client: "Sample Co.", jobno: "SAMPLE-0101" })).toBeNull();
    const first = roomStamp(p);
    expect(first).toBe('["sample-co-0101",[["","2026-12-11T10:00:00Z"]]]');
    expect(roomStamp({ ...p, pub: { at: "2026-12-12T10:00:00Z" } })).not.toBe(first);
    expect(roomStamp({ ...p, jobno: "SAMPLE-0102" })).not.toBe(first);
    expect(roomStamp({ ...p, roomKey: "abcdefghjk" })).not.toBe(first);
    expect(
      roomStamp({
        ...p,
        concepts: ["A", "B"],
        pub: undefined,
        pubc: { B: { at: "2" }, A: { at: "1" } },
      }),
    ).toBe('["sample-co-0101",[["A","1"],["B","2"]]]');
  });
});

describe("shared inventory refresh date", () => {
  it("accepts the admin's complete calendar date, not malformed values", () => {
    expect(inventoryDate("2026-12-11")).toBe("2026-12-11");
    expect(inventoryDate("2026-02-30")).toBeNull();
    expect(inventoryDate("today")).toBeNull();
    expect(inventoryDate(null)).toBeNull();
  });
});

describe("the proposal domain serves proposal rooms only", () => {
  const P = "proposal.exhibithappy.com";
  const E = "https://estimating.exhibithappy.com";
  it("serves a room address and the files a page needs", () => {
    for (const path of [
      "/sample-co-0101",
      "/room/sample-co-0101",
      "/legacy/hub-2.css",
      "/legacy/img/chip-light.png",
      "/assets/index-abc.js",
      "/favicon.ico",
      "/_serverFn/abc",
    ])
      expect(proposalHostRedirect(P, path)).toBeNull();
  });
  it("sends every other path to the Estimating Hub", () => {
    expect(proposalHostRedirect(P, "/")).toBe(`${E}/`);
    expect(proposalHostRedirect(P, "/reset-password", "?x=1")).toBe(`${E}/reset-password?x=1`);
    expect(proposalHostRedirect(P, "/capacity/abc123")).toBe(`${E}/capacity/abc123`);
    expect(proposalHostRedirect(P, "/a/b/c")).toBe(`${E}/a/b/c`);
    expect(proposalHostRedirect(P, "/Not_A_Room")).toBe(`${E}/Not_A_Room`);
  });
  it("leaves every other domain alone", () => {
    for (const host of [
      "estimating.exhibithappy.com",
      "localhost:8080",
      "estimatinghub.lovable.app",
    ])
      expect(proposalHostRedirect(host, "/")).toBeNull();
  });
});
