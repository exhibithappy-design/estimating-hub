// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("public/legacy/hub-app.js", "utf8");
const header = source.split("\n").find((line) => line.startsWith("  const propCard = "));
if (!header) throw new Error("Missing Deal card header");
const html = header.slice(header.indexOf("`") + 1).replace("${ico('arrow-r')}", "→");

describe("Deal navigation through a workbook lock", () => {
  for (const locked of [false, true]) {
    it(`opens Proposal while editing stays ${locked ? "locked" : "available"}`, () => {
      document.body.innerHTML = `<fieldset ${locked ? "disabled" : ""}>${html}<input></div></fieldset>`;
      const arrow = document.querySelector<HTMLElement>('[aria-label="Go to the Proposal step"]');
      const input = document.querySelector("input");
      if (!arrow || !input) throw new Error("Missing Deal controls");
      const action = arrow.getAttribute("onclick");
      if (!action) throw new Error("Missing Proposal action");
      let destination = "";
      const run = new Function("event", "go", action) as (event: Event, go: (step: string) => void) => void;
      arrow.onclick = (event) => run(event, (step) => { destination = step; });
      expect(arrow.matches(":disabled")).toBe(false);
      arrow.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      expect(destination).toBe("proposal");
      expect(input.matches(":disabled")).toBe(locked);
    });
  }
});