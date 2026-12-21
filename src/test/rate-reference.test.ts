// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("public/legacy/hub-app.js", "utf8");
const declaration = source.split("\n").find((line) => line.startsWith("const rcLink = "));
if (!declaration) throw new Error("Missing shared rate-reference link");
const rcLink = new Function(`${declaration}\nreturn rcLink;`)() as (tab: string, label: string) => string;

describe("rate references in locked workbooks", () => {
  for (const locked of [false, true]) {
    it(`opens freight rules with the workbook ${locked ? "locked" : "editable"} without enabling editing`, () => {
      document.body.innerHTML = `<fieldset ${locked ? "disabled" : ""}><input value="1">${rcLink("global:freight", "Freight rules")}</fieldset>`;
      const control = document.querySelector<HTMLElement>('[role="button"]');
      const input = document.querySelector("input");
      if (!control || !input) throw new Error("Missing freight controls");
      let opened = "";
      const click = control.getAttribute("onclick");
      if (!click) throw new Error("Missing reference action");
      const handler = new Function("event", "openRc", click) as (event: Event, open: (tab: string) => void) => void;
      control.onclick = (event) => handler(event, (tab) => { opened = tab; });
      expect(control.matches(":disabled")).toBe(false);
      control.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      expect(opened).toBe("global:freight");
      expect(input.matches(":disabled")).toBe(locked);
    });
  }
});