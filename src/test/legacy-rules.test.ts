// Rules that live in the prototype's own script (public/legacy/hub-app.js), run from the
// committed file so the test and the app can never disagree.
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

type Label = (key: string, markup: string) => string;
const pieces = [
  lineStarting("const esc = "),
  lineStarting("const unesc = "),
  between("const nmLabel = ", "const nm = "),
  lineStarting("function capTok()"),
].join("\n");
const made = new Function(`${pieces}\nreturn { nmLabel, capTok, esc };`)() as {
  nmLabel: Label;
  capTok: () => string;
  esc: (s: string) => string;
};

const select = (picked: string) =>
  `<select class="in" data-k="nb.0.mats.2.mat" aria-label="nb.0.mats.2.mat" onchange="x">` +
  [
    ["", "Pick a material"],
    ['Black - 1/2" - 4x8 - Acrylic', 'Black - 1/2" - 4x8 - Acrylic  $337.68'],
    ["Plywood & Co", "Plywood & Co  $67.20"],
  ]
    .map(
      ([v, l]) =>
        `<option value="${made.esc(v ?? "")}" ${v === picked ? "selected" : ""}>${made.esc(l ?? "")}</option>`,
    )
    .join("") +
  `</select>`;

describe("a line's note label", () => {
  it("is only the picked option of a dropdown, never the whole list", () => {
    expect(made.nmLabel("o:nb.0.mats.2", select("Plywood & Co"))).toBe("Plywood & Co $67.20");
    expect(made.nmLabel("o:nb.0.mats.2", select('Black - 1/2" - 4x8 - Acrylic'))).toBe(
      'Black - 1/2" - 4x8 - Acrylic $337.68',
    );
  });

  it('is "Material line" and the row number when nothing is picked', () => {
    expect(made.nmLabel("o:nb.0.mats.2", select(""))).toBe("Material line 3");
    expect(made.nmLabel("o:cp.1.mats.0", select(""))).toBe("Material line 1");
  });

  it("is a text box's value, or its placeholder when empty", () => {
    const box = (value: string) =>
      `<input class="cell" data-k="nb.0.misc.0.desc" value="${made.esc(value)}" placeholder="Misc item" onchange="x">`;
    expect(made.nmLabel("o:nb.0.misc.0", box("Hardware & fasteners"))).toBe("Hardware & fasteners");
    expect(made.nmLabel("o:nb.0.misc.0", box("  "))).toBe("Misc item");
    expect(made.nmLabel("o:x", `<textarea placeholder="Describe it">Two\nlines</textarea>`)).toBe(
      "Two lines",
    );
  });

  it("is the text of anything else, as before", () => {
    expect(
      made.nmLabel("main:x", `<button class="linkbtn" onclick="go('av')">AV &amp; power</button>`),
    ).toBe("AV & power");
  });

  it("is trimmed and never longer than 80 characters", () => {
    const long = made.nmLabel("o:x", `<input value="${"wide board ".repeat(20)}" placeholder="x">`);
    expect(long.length).toBeLessThanOrEqual(80);
    expect(long.endsWith("…")).toBe(true);
    expect(made.nmLabel("o:x", "  Counter  ")).toBe("Counter");
  });
});

describe("the public capacity link", () => {
  it("has a random code of 24 letters and digits", () => {
    const codes = new Set(Array.from({ length: 50 }, () => made.capTok()));
    expect(codes.size).toBe(50);
    for (const code of codes) expect(code).toMatch(/^[a-z0-9]{24}$/);
  });

  it("is a path, and an old #capacity- link is sent on to it", () => {
    expect(source).toContain("const capUrl = () => `${capBase()}/capacity/${capCfg().token}`;");
    expect(source).toContain("location.replace('/capacity/'+m[1])");
    expect(source).not.toContain("#capacity-${");
  });
});

describe("sign-in", () => {
  it("has no Bypass login and no shared prototype password", () => {
    expect(source).not.toContain("authBypass");
    expect(source).not.toContain("Bypass login</button>");
    expect(source).not.toContain("AUTH_PASSWORD");
    expect(source).not.toContain('class="bynote"');
  });
});
