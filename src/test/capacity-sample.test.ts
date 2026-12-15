// The sample capacity page (Alex, Dec 15 2026): the public page drawn from the practice shows,
// for demos. Like the live page it carries load, dates and status only. Run against the server
// copy of the prototype's own script, which starts on the built-in sample set.
import { readFileSync } from "node:fs";

import { beforeAll, describe, expect, it } from "vitest";

import { startEngine, type HubEngine } from "../lib/mcp/engine";

const TODAY = "2026-11-06";
const ADAM = "Adam Forbes";
const MONEY = /price|cost|retail|margin|markup|budget|subtotal|\$\s?\d/i;
interface Snap {
  doc: {
    names: boolean;
    today: string;
    team: { name: string }[];
    ooo: Record<string, unknown>[];
    rows: { p: { client: string; show: string } }[];
  };
}

let e: HubEngine;
beforeAll(async () => {
  e = await startEngine(TODAY, {});
});

describe("the sample capacity page's copy", () => {
  it("is never made by the live page's path", () => {
    expect(e.capSnap({})).toBeNull();
  });

  it("shows the practice shows with their made-up names, and no prices or time-off reasons", () => {
    const snap = e.capSnap({}, { status: {} }) as unknown as Snap;
    expect(snap.doc.names).toBe(true);
    expect(snap.doc.today).toBe(TODAY);
    expect(snap.doc.rows.length).toBeGreaterThan(0);
    expect(snap.doc.rows.some((r) => r.p.client === "Sample Co.")).toBe(true);
    // Show names may hold such words ("Outdoor Retail 2027"); no field may be named for money.
    const keys = new Set<string>();
    JSON.stringify(snap.doc, (key, value: unknown) => {
      keys.add(key);
      return value;
    });
    expect([...keys].filter((k) => MONEY.test(k))).toEqual([]);
    expect(Object.keys(snap.doc.rows[0]?.p ?? {}).sort()).toEqual(
      ["city", "client", "d", "due", "efNo", "est", "id", "jobno", "p2e", "show", "status", "w"],
    );
    for (const entry of snap.doc.ooo) expect(Object.keys(entry).sort()).toEqual(["from", "half", "id", "name", "to"]);
  });

  it("leaves a standby person out, and shows them once the live team has them brought in", () => {
    const names = (s: unknown) => (s as Snap).doc.team.map((t) => t.name);
    expect(names(e.capSnap({}, { status: {} }))).not.toContain(ADAM);
    const inNow = e.capSnap({}, { status: { [ADAM]: { active: true, standby: false } } });
    expect(names(inNow)).toContain(ADAM);
  });
});

describe("the share box and the Unassigned mark", () => {
  const source = readFileSync("public/legacy/hub-app.js", "utf8");
  const css = readFileSync("public/legacy/hub-2.css", "utf8");

  it("offers live shows or sample data, each with its own permanent address", () => {
    expect(source).toContain("[['live','Live shows'],['sample','Sample data']]");
    expect(source).toContain("const capSrc = () => S.capsrc || (DMODE==='clean' ? 'live' : 'sample');");
    expect(source).toContain("/capacity${src==='sample'?'?sample=true':''}");
  });

  it("keeps the avatar circle centred in the Gantt's estimator column", () => {
    expect(css).toContain(".qglab>span:not(.qav){display:flex;flex-direction:column");
    expect(css).not.toContain(".qglab>span{display:flex");
  });
});

describe("the sample page's address", () => {
  it("is /capacity?sample=true, and the first address is sent on to it", async () => {
    const { capacitySearch, wantsSample } = await import("../lib/capacity-rules");
    expect(wantsSample(true)).toBe(true);
    expect(wantsSample("true")).toBe(true);
    expect(wantsSample(undefined)).toBe(false);
    expect(wantsSample("false")).toBe(false);
    expect(capacitySearch("sample")).toEqual({ sample: true });
    expect(capacitySearch("sdgync6d1axbk6cw4aqb9z27")).toEqual({});
  });
});
