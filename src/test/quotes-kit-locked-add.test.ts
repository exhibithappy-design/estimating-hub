// @vitest-environment jsdom
// Naomi's notes of Dec 22 2026, approved by Alex: what a vendor quote includes, the show kit
// notes on the proposal, and the add-line rows on a locked version.
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const source = readFileSync("public/legacy/hub-app.js", "utf8");

function lineStarting(start: string): string {
  const line = source.split("\n").find((l) => l.startsWith(start));
  if (!line) throw new Error(`Not in hub-app.js: ${start}`);
  return line;
}

function between(start: string, end: string): string {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from);
  if (from < 0 || to < 0) throw new Error(`Not in hub-app.js: ${start}`);
  return source.slice(from, to);
}

type Notes = { rental?: string; ind?: string; transportation?: string };
const kitNotes = new Function(
  "TODAY",
  `${between("const KIT_OPTS = ", "function tlKit(")}\nreturn kitNotes;`,
)("2026-12-22") as (kit: string | undefined, showOpen: string, today?: string) => Notes;

describe("show kit notes on the proposal", () => {
  it("adds nothing while neither show kit box is ticked", () => {
    expect(kitNotes(undefined, "2027-06-01")).toEqual({});
  });

  for (const kit of ["prev", "none"]) {
    it(`says on-site supervision and I&D are not guaranteed (${kit})`, () => {
      const notes = kitNotes(kit, "2027-01-10");
      expect(notes.rental).toBe(
        "Show Kit And/Or Target Maps Not Yet Released. Pricing For On-Site Supervision Is Based On Estimated Move In/Out Dates, And Is NOT GUARANTEED.",
      );
      expect(notes.ind).toBe(
        "Show Kit And/Or Target Maps Not Yet Released. Pricing For Installation & Dismantle Labor Is Based On Estimated Move In/Out Dates, And Is NOT GUARANTEED.",
      );
      expect(notes.transportation).toBeUndefined();
    });
  }

  it("adds the transportation note only when the show is more than 60 days out", () => {
    expect(kitNotes("none", "2027-02-20").transportation).toBeUndefined(); // 60 days
    expect(kitNotes("none", "2027-02-21").transportation).toBe(
      "Due To The Extreme Volatility Of The Transportation Market, Transportation Is Not Guaranteed This Far Out From Event. Rates Must Be Evaluated Closer To Ship Date And Adjustment Made According To Current Market.",
    ); // 61 days
  });
});

const cxIncRows = new Function(`${lineStarting("function cxIncRows(")}\nreturn cxIncRows;`)() as (
  text: string,
) => string[][];

describe("what a vendor quote includes", () => {
  it("becomes one proposal row per item, with the quantity typed in front", () => {
    expect(cxIncRows('(2) 43" monitors, (1) LED wall; 3 x floor stands\ncabling')).toEqual([
      ["2", '43" monitors'],
      ["1", "LED wall"],
      ["3", "floor stands"],
      ["1", "cabling"],
    ]);
  });

  it("does not read a size as a quantity", () => {
    expect(cxIncRows('43" monitors')).toEqual([["1", '43" monitors']]);
  });

  it("gives no rows when nothing is typed", () => {
    expect(cxIncRows("  ")).toEqual([]);
  });
});

describe("add-line rows on a locked version", () => {
  const make = (reopen: boolean, next: boolean) =>
    new Function(
      "W",
      "canReopen",
      "lockNext",
      "ico",
      `${lineStarting("const addLk = ")}\nreturn addLk;`,
    )(
      {},
      () => reopen,
      () => next,
      () => "",
    ) as (label: string, span: number, lead?: string) => string;

  it("stays pressable inside the locked form and opens the lock prompt", () => {
    document.body.innerHTML = `<fieldset disabled><table><tbody>${make(true, false)("Add graphic", 8, "<td></td>")}</tbody></table><input></fieldset>`;
    const link = document.querySelector("a.addln");
    if (!link) throw new Error("No add row");
    expect(link.textContent).toBe("Add graphic");
    expect(link.matches(":disabled")).toBe(false);
    let asked = 0;
    new Function("event", "lockAsk", link.getAttribute("onclick") ?? "")(
      { preventDefault() {} },
      () => {
        asked++;
      },
    );
    expect(asked).toBe(1);
    expect(document.querySelector("input")?.matches(":disabled")).toBe(true);
  });

  it("is left out when the version can neither be reopened nor followed by a new one", () => {
    expect(make(false, false)("Add line", 8)).toBe("");
  });

  it("is used by every step that adds lines", () => {
    for (const label of ["Add custom line", "Add line", "Add freight line", "Add logo", "Add vendor quote or custom item"])
      expect(source).toContain(`addLk('${label}',`);
    expect(source).toContain("ro ? addLk(label, 8, '<td></td>')");
  });
});
