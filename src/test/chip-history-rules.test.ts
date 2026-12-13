import { describe, expect, it } from "vitest";

import { chipTitle, cleanTitle, fromKept, historyGroup, toKept } from "@/lib/chip-history-rules";

describe("a conversation's title", () => {
  it("is the first question, as it is when short", () => {
    expect(chipTitle("  Where do I log\n time off?  ")).toBe("Where do I log time off?");
  });
  it("is cut to about 50 characters, at a word", () => {
    const title = chipTitle(
      "What is still open on this workbook before it can lock and go to the client?",
    );
    expect(title.length).toBeLessThanOrEqual(51);
    expect(title.endsWith("…")).toBe(true);
    expect(title).toBe("What is still open on this workbook before it can…");
  });
  it("falls back to the attached file's name", () => {
    expect(chipTitle("", ["freight-quotes.xlsx"])).toBe("freight-quotes.xlsx");
  });
  it("a rename is trimmed, and an empty one is refused", () => {
    expect(cleanTitle("  Freight   lanes ")).toBe("Freight lanes");
    expect(cleanTitle("   ")).toBeNull();
  });
});

describe("History groups", () => {
  const now = new Date(2026, 11, 13, 9, 30);
  const at = (y: number, m: number, d: number, h = 12): string =>
    new Date(y, m, d, h).toISOString();
  it("Today, Yesterday, Previous 7 days and Older, by calendar day", () => {
    expect(historyGroup(at(2026, 11, 13, 0), now)).toBe("Today");
    expect(historyGroup(at(2026, 11, 12, 23), now)).toBe("Yesterday");
    expect(historyGroup(at(2026, 11, 11), now)).toBe("Previous 7 days");
    expect(historyGroup(at(2026, 11, 6), now)).toBe("Previous 7 days");
    expect(historyGroup(at(2026, 11, 5), now)).toBe("Older");
  });
});

describe("what is saved of a message", () => {
  it("keeps an attached file's name and never its contents", () => {
    const kept = toKept({
      role: "user",
      text: "Update the lanes from this file.",
      files: [{ name: "rates.csv", kind: "text", text: "Chicago,1200", blob: { secret: true } }],
    });
    expect(kept.files).toEqual([{ name: "rates.csv", kind: "text" }]);
    expect(JSON.stringify(kept)).not.toContain("Chicago");
    expect(JSON.stringify(kept)).not.toContain("secret");
  });
  it("keeps the step notes and a summary of rate card changes", () => {
    const kept = toKept({
      role: "assistant",
      text: "Done.",
      steps: ["Checked the workbook"],
      changes: [{ name: "Chicago", field: "Rate", from: 1100, to: 1200, table: "Freight" }],
      undo: [{ t: "freight", i: 0 }],
    });
    expect(kept.steps).toEqual(["Checked the workbook"]);
    expect(kept.changes).toEqual({
      count: 1,
      rows: [{ name: "Chicago", field: "Rate", from: "1100", to: "1200" }],
      undone: false,
    });
  });
  it("a reopened change cannot be undone", () => {
    const kept = toKept({
      role: "assistant",
      text: "Done.",
      steps: [],
      changes: [{ name: "Chicago", field: "Rate", from: 1100, to: 1200 }],
      undo: [{ t: "freight", i: 0 }],
    });
    const back = fromKept({ ...kept });
    expect(back["undo"]).toBeNull();
    expect(back["old"]).toBe(true);
    expect(back.changes).toHaveLength(1);
    expect(back.text).toBe("Done.");
  });
});
