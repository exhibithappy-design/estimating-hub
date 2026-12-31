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
      ["city", "client", "d", "due", "efNo", "est", "id", "jobno", "p2e", "pubRep", "show", "status", "w"],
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
    expect(source).toContain("S.capsrc || (DMODE==='clean' ? 'live' : 'sample');");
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

// Alex, Dec 15 2026: other teams must not see how many hours go to which shows, and the
// practice shows' P2E date sits at most 3 days before their due date.
describe("the public capacity page's content", () => {
  const source = readFileSync("public/legacy/hub-app.js", "utf8");
  const view = source.slice(source.indexOf("function capView(){"), source.indexOf("// Rep teams:"));
  const gantt = source.slice(source.indexOf("function qGantt(rows, V){"), source.indexOf("// ---- Work blocks"));
  const cal = source.slice(source.indexOf("function qCal(rows){"), source.indexOf("function qEmpty(){"));

  it("shows no hours, no Updated line and no bar across the top", () => {
    expect(view).not.toMatch(/ hrs\b|hours/i);
    expect(view).not.toContain("Updated");
    expect(view).not.toContain("pubhd");
    // Estimator details stay, without an availability judgment or meter.
    expect(view).not.toContain("Has room");
    expect(view).not.toContain("Busy");
    expect(view).not.toContain('class="qbar"');
    expect(view).not.toContain("pubgauge");
    expect(view).toContain("'Next due '");
  });

  it("keeps planned hours off the Gantt and calendar when the page is public", () => {
    expect(gantt).not.toContain("title=");
    expect(cal).not.toContain("title=");
    expect(source).toContain("pl = S.pub || e.kind==='p2e' ? null : qPlan(q)");
    expect(cal).toContain("wk.load[i] > 0.05 && !S.pub");
    expect(cal).toContain("${S.pub ? '' : `<div class=\"card\"><h3>Next two weeks</h3>");
  });

  it("groups the list by status, estimator or rep, with no height cap", () => {
    expect(view).toContain("[['status','Status'],['est','Estimator'],['rep','Rep']]");
    expect(readFileSync("public/legacy/hub-2.css", "utf8")).toContain(".pubbody .tw.flat{max-height:none");
  });

  it("puts every practice show's P2E date at most 3 days before its due date", () => {
    const rows = (e.capSnap({}, { status: {} }) as unknown as {
      doc: { rows: { due: string; p: { p2e: { date: string } } }[] };
    }).doc.rows;
    const dated = rows.filter((r) => r.p.p2e.date);
    expect(dated.length).toBeGreaterThan(5);
    for (const r of dated) {
      const days = (Date.parse(r.due) - Date.parse(r.p.p2e.date)) / 864e5;
      expect(days).toBeGreaterThanOrEqual(0);
      expect(days).toBeLessThanOrEqual(3);
    }
  });
});
