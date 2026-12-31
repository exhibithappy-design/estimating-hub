// The badge beside the due date on the Gantt's hover card (Alex, Dec 31 2026): working days only, with weekends and
// the company holidays in Settings left out, counted from the P2E date (not counted) to the due date (counted).
// The same function draws it in the Hub and on the public page, from the same saved holiday list.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

let run: (source: string) => unknown;
const NEW_YEAR = "[{d:'2027-01-01',name:\"New Year's Day\"}]";
const show = (p2e: string, due: string, state = "progress", start = p2e) =>
  `({p:{id:'x',client:'Acme',show:'ISC West',w:20,d:20,p2e:{date:'${p2e}',status:'done'},pubRep:{name:'Dana Whitlock',role:'Brand rep',team:'Business development'}},style:'guaranteed',state:'${state}',start:'${start}',due:'${due}',est:'Liz Tran',cur:null,req:null})`;
const badge = (q: string, today: string) => run(`(b=>b?b.t:null)(capDueBadge(${q},'${today}'))`);

beforeAll(() => {
  const ctx = createContext({
    console,
    window: { addEventListener() {}, innerWidth: 1440, location: { hash: "" } },
    document: { readyState: "loading", addEventListener() {} },
    localStorage: { getItem: () => null, setItem() {} },
    location: { hash: "" },
    setInterval: () => 0,
    setTimeout: () => 0,
    clearInterval() {},
    clearTimeout() {},
    requestAnimationFrame() {},
    URL,
    Uint32Array,
    crypto: globalThis.crypto,
  });
  runInContext(readFileSync("public/legacy/hub-app.js", "utf8"), ctx);
  run = (source) => runInContext(source, ctx);
  run(`TCFG.holidays=${NEW_YEAR}`);
});

describe("working days on the due date badge", () => {
  it("counts from the P2E date to the due date, skipping weekends and New Year's Day", () => {
    expect(badge(show("2026-12-30", "2027-01-08"), "2026-12-30")).toBe("6 working days");
    expect(badge(show("2026-12-30", "2027-01-04"), "2026-12-30")).toBe("2 working days");
    expect(badge(show("2026-12-30", "2026-12-31"), "2026-12-30")).toBe("1 working day");
  });

  it("after the P2E date says how many are left, with the full wording for screen readers", () => {
    expect(badge(show("2026-12-30", "2027-01-08"), "2027-01-04")).toBe("4 of 6 left");
    expect(run(`capDueBadge(${show("2026-12-30", "2027-01-08")},'2027-01-04').a`)).toBe("4 of 6 working days left");
  });

  it("follows the holiday list in Settings: removing New Year's Day makes it 7", () => {
    run("TCFG.holidays=[]");
    expect(badge(show("2026-12-30", "2027-01-08"), "2026-12-30")).toBe("7 working days");
    run(`TCFG.holidays=${NEW_YEAR}`);
    expect(badge(show("2026-12-30", "2027-01-08"), "2026-12-30")).toBe("6 working days");
  });

  it("past due on a weekend says Past due, and one working day late on Monday", () => {
    expect(badge(show("2026-12-30", "2027-01-08"), "2027-01-09")).toBe("Past due");
    expect(badge(show("2026-12-30", "2027-01-08"), "2027-01-10")).toBe("Past due");
    expect(badge(show("2026-12-30", "2027-01-08"), "2027-01-11")).toBe("1 working day late");
    expect(badge(show("2026-12-30", "2027-01-08"), "2027-01-12")).toBe("2 working days late");
    expect(run(`capDueBadge(${show("2026-12-30", "2027-01-08")},'2027-01-11').late`)).toBe(true);
  });

  it("uses the first rule that fits: finished work, due today, then the P2E date", () => {
    expect(badge(show("2026-12-30", "2027-01-08", "client"), "2027-01-20")).toBe("6 working days");
    expect(badge(show("2026-12-30", "2027-01-08", "client"), "2027-01-08")).toBe("6 working days");
    expect(badge(show("2026-12-30", "2027-01-08"), "2027-01-08")).toBe("Due today");
    expect(badge(show("2027-01-04", "2027-01-08"), "2026-12-30")).toBe("4 working days");
    expect(badge(show("2027-01-04", "2027-01-08"), "2027-01-04")).toBe("4 working days");
  });

  it("shows no badge for a total of 0, unless the show is due today or past due", () => {
    expect(badge(show("2027-01-08", "2027-01-08", "client"), "2027-01-05")).toBeNull();
    expect(badge(show("2027-01-08", "2027-01-08"), "2027-01-05")).toBeNull();
    expect(badge(show("2027-01-08", "2027-01-08"), "2027-01-08")).toBe("Due today");
    expect(badge(show("2027-01-08", "2027-01-08"), "2027-01-11")).toBe("1 working day late");
  });

  it("counts from the start of the bar when there is no P2E date", () => {
    expect(badge(show("", "2027-01-08", "progress", "2026-12-30"), "2026-12-30")).toBe("6 working days");
  });

  it("the public page and the Hub show the same count for the same show, from the same saved holidays", () => {
    const q = show("2026-12-30", "2027-01-08");
    const hub = badge(q, "2027-01-04");
    // The public page takes its holidays from the published copy; an older copy without the list falls back to the Hub's default.
    run(`capTake({doc:{team:[],weekHrs:30,ooo:[],names:true,rows:[${q}],holidays:${NEW_YEAR}},photos:{}});S.pub=true`);
    expect(badge("capRows()[0]", "2027-01-04")).toBe(hub);
    expect(badge("capRows()[0]", "2026-12-30")).toBe("6 working days");
    run(`capTake({doc:{team:[],weekHrs:30,ooo:[],names:true,rows:[${q}]},photos:{}})`);
    expect(badge("capRows()[0]", "2026-12-30")).toBe("6 working days");
  });

  it("the hover card shows the rep's name without a role, and the badge beside the due date", () => {
    const html = run(`qTipHtml({q:capRows()[0],kind:'work'})`) as string;
    expect(html).toContain("<dt>Rep</dt>");
    expect(html).toContain("Dana Whitlock");
    expect(html).not.toMatch(/Brand rep|Account manager/);
    expect(html).toMatch(/<dt>Due<\/dt><dd class="[^"]*"><span>[^<]+<\/span><span class="qtc-b/);
    expect(html).not.toMatch(/in \d+ days?|days? ago|&#183; today/);
  });

  it("leaves the schedule's own counting alone", () => {
    const source = readFileSync("public/legacy/hub-app.js", "utf8");
    const fn = source.slice(source.indexOf("function capDueBadge"), source.indexOf("function qTipHtml"));
    expect(fn).not.toMatch(/qWd\(|bizBetween\(|dueIn\(|qBizSub\(/);
    expect(source.slice(source.indexOf("const capWorkDay"), source.indexOf("function capDueBadge"))).not.toMatch(/qWd\(|bizBetween\(|dueIn\(/);
  });
});
