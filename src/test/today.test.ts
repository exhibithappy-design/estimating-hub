import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { todayIn, withToday } from "@/legacy/today";

describe("today's date", () => {
  it("is the date in Los Angeles, not the browser's or UTC's", () => {
    // 06:30 UTC on Dec 12 is still Dec 11 in Los Angeles.
    expect(todayIn(new Date("2026-12-12T06:30:00Z"))).toBe("2026-12-11");
    expect(todayIn(new Date("2026-12-12T08:00:00Z"))).toBe("2026-12-12");
    // Daylight time: midnight in Los Angeles is 07:00 UTC.
    expect(todayIn(new Date("2027-07-01T06:59:00Z"))).toBe("2027-06-30");
    expect(todayIn(new Date("2027-07-01T07:00:00Z"))).toBe("2027-07-01");
  });

  it("replaces only the prototype's date line", () => {
    const source = "const A = 1;\nconst TODAY = '2026-11-06';\nconst B = TODAY;\n";
    expect(withToday(source, "2026-12-11")).toBe(
      "const A = 1;\nconst TODAY = '2026-12-11';\nconst B = TODAY;\n",
    );
    expect(withToday(source, "2026-11-06")).toBe(source);
  });

  it("refuses when the line is missing, repeated, or the date is malformed", () => {
    expect(withToday("const TODAY = today();\n", "2026-12-11")).toBeNull();
    const twice = "const TODAY = '2026-11-06';\nconst TODAY = '2026-11-06';\n";
    expect(withToday(twice, "2026-12-11")).toBeNull();
    expect(withToday("const TODAY = '2026-11-06';", "12/11/2026")).toBeNull();
  });

  it("finds the line in the committed prototype script, and changes nothing else", () => {
    const source = readFileSync("public/legacy/hub-app.js", "utf8");
    const dated = withToday(source, "2027-01-02");
    expect(dated).not.toBeNull();
    expect(dated?.length).toBe(source.length);
    expect(dated?.replace("2027-01-02", "2026-11-06")).toBe(source);
    expect(source.includes("2026-11-06'")).toBe(true);
  });
});
