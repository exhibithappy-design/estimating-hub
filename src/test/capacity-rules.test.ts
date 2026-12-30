import { describe, expect, it } from "vitest";

import { CAPACITY_FORMAT, capacityDue, laterStamp } from "@/lib/capacity-rules";

const state = { at: "2026-12-13T05:00:00.000Z", day: "2026-12-12", v: CAPACITY_FORMAT };

describe("public capacity page refresh", () => {
  it("refreshes when it never has", () => {
    expect(capacityDue(null, null, "2026-12-12")).toBe(true);
    expect(capacityDue({}, null, "2026-12-12")).toBe(true);
  });
  it("does nothing while live data is unchanged on the same day", () => {
    expect(capacityDue(state, null, "2026-12-12")).toBe(false);
    expect(capacityDue(state, "2026-12-13T04:59:00.000Z", "2026-12-12")).toBe(false);
  });
  it("refreshes when a show, assignment, due date or time-off entry changed since", () => {
    expect(capacityDue(state, "2026-12-13T05:00:30.000Z", "2026-12-12")).toBe(true);
    // A change that landed while the last refresh was reading is picked up by the next one.
    expect(capacityDue(state, "2026-12-13T05:00:00.000Z", "2026-12-12")).toBe(true);
  });
  it("refreshes once when the copy was made before it carried reps and the openings settings", () => {
    expect(capacityDue({ at: state.at, day: state.day }, null, "2026-12-12")).toBe(true);
  });
  it("refreshes once when the copy was made while it still held planned hours", () => {
    expect(CAPACITY_FORMAT).toBe(4);
    expect(capacityDue({ ...state, v: 3 }, null, "2026-12-12")).toBe(true);
  });
  it("refreshes when the day has turned", () => {
    expect(capacityDue(state, null, "2026-12-13")).toBe(true);
  });
});

describe("the sample capacity page refresh", () => {
  it("goes by whichever changed last: a sample show or the live team", () => {
    const sample = "2026-12-13T05:00:30.000Z";
    const live = "2026-12-13T04:00:00.000Z";
    expect(laterStamp(sample, live)).toBe(sample);
    expect(laterStamp(live, sample)).toBe(sample);
    expect(laterStamp(null, live)).toBe(live);
    expect(laterStamp(sample, null)).toBe(sample);
    expect(laterStamp(null, null)).toBeNull();
    expect(capacityDue(state, laterStamp(sample, live), "2026-12-12")).toBe(true);
    expect(capacityDue(state, laterStamp(null, live), "2026-12-12")).toBe(false);
  });
});
