import { describe, expect, it } from "vitest";

import { chipAllowed } from "@/lib/chip-rules";

const questions = (n: number): string[] => Array.from({ length: n }, (_, i) => `q${i}`);

describe("Chip's hourly limit", () => {
  it("lets a person ask 60 questions in an hour and refuses the 61st", () => {
    expect(chipAllowed(questions(59), "new")).toBe(true);
    expect(chipAllowed(questions(60), "new")).toBe(false);
  });

  it("lets a question already under way go on while Chip uses its tools", () => {
    expect(chipAllowed([...questions(60), "q3", "q3"], "q3")).toBe(true);
  });

  it("stops one question from running without end", () => {
    expect(
      chipAllowed(
        Array.from({ length: 20 }, () => "same"),
        "same",
      ),
    ).toBe(false);
  });
});
