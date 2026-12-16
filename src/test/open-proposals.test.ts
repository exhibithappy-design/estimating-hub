// Open proposals on the dashboard and the proposal documents' fonts (Alex, Dec 15 2026).
// The rules live in the prototype's own script, so they are run from the committed file.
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

type Flags = { exp: string; rush: string };
const opFlags = new Function(`${lineStarting("const opFlags = ")}\nreturn opFlags;`)() as (
  exp: string,
  gfx: string,
  today: string,
  left: number,
) => Flags;

describe("an open proposal's expiry", () => {
  it("is plain while more than 5 business days are left", () => {
    expect(opFlags("2026-12-29", "", "2026-12-15", 10).exp).toBe("");
  });

  it("is expiring soon in its last 5 business days, the last day included", () => {
    expect(opFlags("2026-12-22", "", "2026-12-15", 5).exp).toBe("soon");
    expect(opFlags("2026-12-15", "", "2026-12-15", 0).exp).toBe("soon");
  });

  it("is expired from the day after its valid-until date", () => {
    expect(opFlags("2026-12-14", "", "2026-12-15", 0).exp).toBe("late");
  });
});

describe("an open proposal's rush warning", () => {
  it("says the rush window opens while the proposal stays valid past the graphics due date", () => {
    expect(opFlags("2026-12-29", "2026-12-20", "2026-12-15", 10).rush).toBe("near");
  });

  it("says it is in the rush window once the graphics due date has passed", () => {
    expect(opFlags("2026-12-29", "2026-12-14", "2026-12-15", 10).rush).toBe("in");
    expect(opFlags("2026-12-10", "2026-12-14", "2026-12-15", 0).rush).toBe("in");
  });

  it("says nothing when the proposal runs out on or before the graphics due date, or there is none", () => {
    expect(opFlags("2026-12-20", "2026-12-20", "2026-12-15", 3).rush).toBe("");
    expect(opFlags("2026-12-29", "2027-01-15", "2026-12-15", 10).rush).toBe("");
    expect(opFlags("2026-12-29", "", "2026-12-15", 10).rush).toBe("");
  });
});

// The graphics due date is the Timeline step's: pre-stage less the graphics window in Settings,
// pre-stage being a week before install in Las Vegas and two weeks out of state.
describe("the graphics due date behind the rush warning", () => {
  interface Version {
    pid: string;
    vno: number;
    job: { city: string; installStart?: string; ms?: Record<string, string> };
  }
  const make = (project: Record<string, unknown>, versions: Version[], weeks: number) =>
    new Function(
      "project",
      "versions",
      "weeks",
      `${lineStarting("const addDays = ")}\n${lineStarting("const isoOf = d =>")}
       const TL_MS_KEYS = ['gfx','pre','ship','pay'], CITIES = {'Las Vegas, NV': {local: true}, 'Chicago, IL': {}};
       const WBK = Object.fromEntries(versions.map((v, i) => ['w' + i, v])), projOf = () => project, tlCfg = () => ({rushWeeks: weeks});
       ${between("function opGfx(w){", "// Expiry: late once")}
       return opGfx;`,
    )(project, versions, weeks) as (w: Version) => string;

  it("is 3 weeks before a pre-stage one week ahead of a Las Vegas install", () => {
    const w: Version = { pid: "p1", vno: 1, job: { city: "Las Vegas, NV", installStart: "2027-03-10" } };
    expect(make({ id: "p1" }, [w], 3)(w)).toBe("2027-02-10");
  });

  it("is 3 weeks before a pre-stage two weeks ahead of an out-of-state install", () => {
    const w: Version = { pid: "p1", vno: 1, job: { city: "Chicago, IL", installStart: "2027-03-10" } };
    expect(make({ id: "p1" }, [w], 3)(w)).toBe("2027-02-03");
  });

  it("follows the graphics window set in Settings and dates set by hand on the timeline", () => {
    const w: Version = { pid: "p1", vno: 1, job: { city: "Chicago, IL", installStart: "2027-03-10" } };
    expect(make({ id: "p1" }, [w], 2)(w)).toBe("2027-02-10");
    expect(make({ id: "p1", tl: { v: 1, ms: { pre: "2027-03-01" } } }, [w], 3)(w)).toBe("2027-02-08");
    expect(make({ id: "p1", tl: { v: 1, ms: { gfx: "2027-01-20" } } }, [w], 3)(w)).toBe("2027-01-20");
  });

  it("is empty for a show with no install date, and never builds the show's timeline", () => {
    const project: Record<string, unknown> = { id: "p1" };
    const w: Version = { pid: "p1", vno: 1, job: { city: "Chicago, IL" } };
    expect(make(project, [w], 3)(w)).toBe("");
    expect(project).toEqual({ id: "p1" });
  });
});

describe("the dashboard's open proposals", () => {
  const rows = between("function opRows(who){", "const opRep = ");

  it("lists only open shows, never a signed version or a ballpark", () => {
    expect(rows).toContain("isOpen(p)");
    expect(rows).toContain("w.signedAt) return");
    expect(rows).toContain("kind!=='ballpark'");
  });

  it("opens the room the client sees in one click", () => {
    expect(between("function opRoom(id){", "\n")).toContain("openCP('pub')");
    expect(between("function opRow(x){", "function opCard(")).toContain("opRoom('${x.pub.wbId}')");
  });
});

describe("the proposal documents' fonts", () => {
  it("take the heading font from the app's linked stylesheets", () => {
    const faces = between("function proposalFaces(){", "function proposalHTML(");
    expect(faces).toContain("document.styleSheets");
    expect(faces).toContain("font-family:'EHHead'");
  });

  it("never name the heading font without a fallback, so nothing can drop to a serif", () => {
    const uses = source.match(/font-family:'EHHead'[^;"}]*/g) ?? [];
    expect(uses.length).toBeGreaterThan(20);
    expect(uses.filter((u) => u !== "font-family:'EHHead','Poppins',Arial,sans-serif")).toEqual([
      "font-family:'EHHead'", // the @font-face rule's own name
    ]);
  });
});
