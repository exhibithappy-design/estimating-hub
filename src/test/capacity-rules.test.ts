import { describe, expect, it } from "vitest";

import { capacityDue } from "@/lib/capacity-rules";

const state = { at: "2026-12-13T05:00:00.000Z", day: "2026-12-12" };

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
  it("refreshes when the day has turned", () => {
    expect(capacityDue(state, null, "2026-12-13")).toBe(true);
  });
});
