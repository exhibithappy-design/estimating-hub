import { describe, expect, it } from "vitest";
import { shotPath, shotProblem } from "@/legacy/feedback-shots-rules";

const MB = 1024 * 1024;

describe("feedback screenshots", () => {
  it("takes up to 5 images per note", () => {
    const png = { type: "image/png", size: 1000 };
    expect(shotProblem(png, 4)).toBe("");
    expect(shotProblem(png, 5)).toMatch(/up to 5 images/);
  });
  it("takes images of 5 MB or less", () => {
    expect(shotProblem({ type: "image/jpeg", size: 5 * MB }, 0)).toBe("");
    expect(shotProblem({ type: "image/jpeg", size: 5 * MB + 1, name: "big.jpg" }, 0)).toBe(
      "big.jpg is over 5 MB.",
    );
  });
  it("takes images only", () => {
    expect(shotProblem({ type: "application/pdf", size: 10 }, 0)).toMatch(/Only PNG, JPG/);
  });
  it("keeps each image in its sender's own folder", () => {
    expect(shotPath("user-1", "fabc", 0, "image/jpeg")).toBe("user-1/fabc/1.jpg");
  });
});
