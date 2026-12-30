// The public capacity page update (Alex, Dec 30 2026): likely openings, the rep on every job,
// no unassigned work on the page, and never an empty or out-of-date queue shown as room.
// The rule runs in the prototype's own script (capOpenCalc, capOpenings, capQueue, capView); the
// page is drawn from its published copy the way a visitor's browser draws it (capTake).
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

import { ME_KEY, STORE_KEY, startEngine, type HubEngine } from "../lib/mcp/engine";

const TODAY = "2026-11-06"; // a Friday
const ADAM = "Adam Forbes";
type Doc = Record<string, unknown>;
type Row = { est: string; state: string; p: { id: string; client: string; show: string; pubRep: Doc | null } };
type Copy = { doc: Doc & { rows: Row[]; team: { name: string }[]; ooo: Doc[]; repOrder: string[] }; photos: Doc };
const copyOf = (e: HubEngine, live = false): Copy => (live ? e.capSnap({}) : e.capSnap({}, { status: {} })) as unknown as Copy;
const page = (e: HubEngine, view?: Doc, live = false) => {
  const c = copyOf(e, live);
  return e.pubPage({ doc: c.doc, photos: c.photos, sample: !live }, view);
};
const body = (html: string) => html.slice(html.indexOf('class="pubbody"'), html.indexOf("pubfoot"));
const day = (n: number) => new Date(Date.UTC(2026, 10, 9 + n)).toISOString().slice(0, 10); // Mon Nov 9 + n

// ---------- the rule on plain numbers ----------
describe("how an opening is worked out", () => {
  let e: HubEngine;
  let F = 0;
  const PER = 6;
  // Two weeks, Mon Nov 9 to Sun Nov 22. Each person: hours they have, and the hours planned on a day.
  const days = Array.from({ length: 14 }, (_, i) => day(i));
  const wd = days.filter((d) => ![0, 6].includes(new Date(d + "T12:00:00Z").getUTCDay()));
  interface Who { load?: Record<string, number>; design?: Record<string, number>; off?: Record<string, number> }
  const calc = (people: Record<string, Who>, un: Record<string, number> = {}, need = 2, run = 2) =>
    e.openCalc({
      days,
      people: Object.entries(people).map(([name, w]) => ({
        name,
        off: w.off ?? {},
        cap: Object.fromEntries(wd.map((d) => [d, PER * (1 - (w.off?.[d] ?? 0))])),
        load: Object.fromEntries(wd.map((d) => [d, (w.load?.[d] ?? PER) + (w.design?.[d] ?? 0)])),
        design: w.design ?? {},
      })),
      un,
      focus: F,
      need,
      run,
    });
  const free = (...ds: number[]) => ({ load: Object.fromEntries(ds.map((n) => [day(n), 0])) });
  beforeAll(async () => {
    e = await startEngine(TODAY, {});
    F = e.openFocus();
  });

  it("reads the hours one show takes in a day from the code", () => {
    const source = readFileSync("public/legacy/hub-app.js", "utf8");
    expect(F).toBe(Number(/const QFOCUS = (\d+(?:\.\d+)?);/.exec(source)?.[1]));
    const rule = source.slice(source.indexOf("function capOpenCalc("), source.indexOf("function capQueue("));
    expect(rule).toContain("focus:QFOCUS");
    expect(rule).not.toMatch(/>=\s*3\b|\*\s*3\b/);
  });

  it("has no opening when everyone is booked", () => {
    const r = calc({ A: {}, B: {}, C: {} });
    expect(r.openings).toEqual([]);
    expect(new Set(wd.map((d) => r.team[d]?.state))).toEqual(new Set(["booked"]));
    expect(r.cells["A"]?.[day(0)]?.state).toBe("booked");
  });

  it("does not call one free estimator an opening", () => {
    const r = calc({ A: free(0, 1, 2, 3, 4), B: {}, C: {} });
    expect(r.openings).toEqual([]);
    expect(r.cells["A"]?.[day(1)]?.state).toBe("open");
    // Some estimators have room, but there is no likely opening: hatched, not blank.
    expect(r.team[day(1)]).toMatchObject({ state: "part", held: false });
  });

  it("does not call two free estimators for one day an opening", () => {
    const r = calc({ A: free(1), B: free(1), C: {} });
    expect(r.openings).toEqual([]);
    expect(r.team[day(1)]?.state).toBe("part");
  });

  it("calls two free estimators for two days in a row an opening", () => {
    const r = calc({ A: free(1, 2), B: free(1, 2, 3), C: {} });
    expect(r.openings).toEqual([{ from: day(1), to: day(2), n: 2 }]);
    expect(r.team[day(1)]?.state).toBe("open");
    expect(r.team[day(2)]?.state).toBe("open");
    expect(r.team[day(3)]?.state).toBe("part");
    expect(r.team[day(0)]?.state).toBe("booked");
  });

  it("counts Friday and Monday as days in a row, and skips the weekend", () => {
    const r = calc({ A: free(4, 7), B: free(4, 7), C: {} });
    expect(r.openings).toEqual([{ from: day(4), to: day(7), n: 2 }]);
    expect(r.team[day(5)]).toBeUndefined();
    expect(r.team[day(6)]).toBeUndefined();
  });

  it("takes half the hours off for a half day", () => {
    const half = { [day(1)]: 0.5 };
    // Half of 6 hours is exactly the hours one show takes: room, with half the cell out.
    const open = calc({ A: { off: half, load: { [day(1)]: 0 } }, B: {} });
    expect(open.cells["A"]?.[day(1)]).toMatchObject({ state: PER / 2 >= F ? "open" : "part", half: true });
    // With an hour already planned, what is left is less than one show needs.
    const part = calc({ A: { off: half, load: { [day(1)]: 1 } }, B: {} });
    expect(part.cells["A"]?.[day(1)]).toMatchObject({ state: "part", half: true });
    // A whole day off is out, and never room.
    const out = calc({ A: { off: { [day(1)]: 1 }, load: { [day(1)]: 0 } }, B: {} });
    expect(out.cells["A"]?.[day(1)]).toMatchObject({ state: "out", half: false, spare: 0 });
  });

  it("has no opening on days when several people are out in the same week", () => {
    const out = { [day(1)]: 1, [day(2)]: 1, [day(3)]: 1 };
    const all = free(0, 1, 2, 3, 4, 7, 8);
    const r = calc({ A: { ...all, off: out }, B: { ...all, off: out }, C: { ...all, off: out }, D: all });
    expect(r.cells["B"]?.[day(2)]?.state).toBe("out");
    expect([1, 2, 3].map((n) => r.team[day(n)]?.state)).toEqual(["part", "part", "part"]);
    // Monday alone is one day; Friday and the next Monday and Tuesday are three in a row.
    expect(r.openings).toEqual([{ from: day(4), to: day(8), n: 4 }]);
  });

  it("takes unassigned work off the team's room, and says the day is held for incoming work", () => {
    const two = { A: free(1, 2), B: free(1, 2), C: {} };
    // 12 spare hours between them; the opening needs 2 estimators at the hours one show takes.
    const held = calc(two, { [day(1)]: 2 * PER - 2 * F + 0.5, [day(2)]: 2 * PER - 2 * F + 0.5 });
    expect(held.openings).toEqual([]);
    expect(held.team[day(1)]).toMatchObject({ state: "part", held: true });
    const still = calc(two, { [day(1)]: 2 * PER - 2 * F, [day(2)]: 0 });
    expect(still.openings).toEqual([{ from: day(1), to: day(2), n: 2 }]);
    expect(still.team[day(1)]).toMatchObject({ state: "open", held: false });
    // Unassigned work on one of the two days leaves a single day, which is not an opening.
    const one = calc(two, { [day(2)]: 2 * PER });
    expect(one.openings).toEqual([]);
    expect(one.team[day(1)]?.held).toBe(true);
  });

  it("hatches a day closed only by work still coming from design, and never counts it as room", () => {
    const r = calc({ A: { load: { [day(1)]: 0 }, design: { [day(1)]: PER } }, B: free(1, 2), C: free(1, 2) });
    expect(r.cells["A"]?.[day(1)]?.state).toBe("part");
    expect(r.cells["A"]?.[day(1)]?.spare).toBe(0);
    expect(r.openings).toEqual([{ from: day(1), to: day(2), n: 2 }]);
  });

  it("is solid with no spare hours and hatched with some, but less than one show needs", () => {
    const r = calc({ A: { load: { [day(1)]: PER, [day(2)]: PER - F + 0.5, [day(3)]: PER - F } }, B: {} });
    expect(r.cells["A"]?.[day(1)]?.state).toBe("booked");
    expect(r.cells["A"]?.[day(2)]?.state).toBe("part");
    expect(r.cells["A"]?.[day(3)]?.state).toBe("open");
  });

  it("follows the two settings", () => {
    const people = { A: free(1), B: {}, C: {} };
    expect(calc(people, {}, 1, 1).openings).toEqual([{ from: day(1), to: day(1), n: 1 }]);
    expect(calc(people, {}, 1, 2).openings).toEqual([]);
    const source = readFileSync("public/legacy/hub-app.js", "utf8");
    expect(source).toContain("'Estimators needed for an opening'");
    expect(source).toContain("'Working days in a row'");
  });
});

// ---------- the practice shows ----------
describe("openings from the queue", () => {
  it("leaves a standby person out, and counts them once brought in", async () => {
    const e = await startEngine(TODAY, {});
    expect(body(page(e).html)).not.toContain(ADAM);
    expect(e.standby(ADAM, false).ok).toBe(true);
    const c = e.capSnap({}, { status: { [ADAM]: { active: true, standby: false } } }) as unknown as Copy;
    expect(body(e.pubPage({ doc: c.doc, photos: c.photos, sample: true }).html)).toContain(ADAM);
  });

  it("names an opening in week three while the page shows two weeks", async () => {
    const e = await startEngine(TODAY, {});
    // Everyone is out through Tue Nov 17: the two weeks on screen (Nov 2 to Nov 15) have no room.
    for (const n of e.people().estimators) e.addTimeOff(n, TODAY, "2026-11-17");
    const p = page(e);
    expect(p.html).toContain("--n:14");
    expect(p.html).toMatch(/<button class="on"[^>]*>2 weeks<\/button>/);
    expect(p.html).toContain("Next likely opening: Wed Nov 18 to ");
    expect(e.openings({}) as Doc).toMatchObject({ status: "ok", next_opening: { from: "2026-11-18" } });
  });

  it("says so when there is no opening in the next 8 weeks", async () => {
    const e = await startEngine(TODAY, {});
    for (const n of e.people().estimators) e.addTimeOff(n, TODAY, "2027-01-31");
    expect(page(e).html).toContain(
      "No likely opening in the next 8 weeks. Check with estimating before you promise a date.",
    );
    expect(e.openings({}) as Doc).toMatchObject({ status: "ok", openings: [], next_opening: null });
  });

  it("holds the team's room for shows nobody is assigned to yet", async () => {
    // Three of five estimators are out from Nov 23; the two left have room, so those days are an opening...
    const scene = async (unassigned: boolean) => {
      const e = await startEngine(TODAY, {});
      const names = e.people().estimators;
      for (const n of names.slice(0, names.length - 2)) e.addTimeOff(n, "2026-11-23", "2027-01-31");
      if (unassigned) {
        // ...until three shows with no estimator each need a full show's hours on those days.
        const rows = e.openRows();
        const un = rows.filter((r) => r.est === "Unassigned").map((r) => r.id);
        const more = rows.find((r) => r.est !== "Unassigned" && r.state === "queued");
        e.assign(more?.id ?? "", "");
        for (const id of [...un, more?.id ?? ""].slice(0, 3)) e.planHrs(id, 400);
      }
      return e;
    };
    const inDec = (e: HubEngine) =>
      (e.openings({}) as { openings: { from: string; to: string }[] }).openings.filter((o) => o.to >= "2026-12-07");
    expect(inDec(await scene(false)).length).toBeGreaterThan(0);
    const e = await scene(true);
    expect(inDec(e)).toEqual([]);
    const p = page(e, { qweeks: 8 });
    expect(p.tips.some((t) => t.endsWith("held for incoming work"))).toBe(true);
    expect(p.html).not.toContain("400");
    expect(p.html).not.toContain("Unassigned");
  });
});

// ---------- a live queue that is empty or out of date ----------
describe("never showing an empty queue as availability", () => {
  let saved = "";
  const FRESH = "2026-11-05T20:00:00+00:00";
  const stamps = (at: string) => {
    const s = JSON.parse(saved) as { PROJ: { id: string }[] };
    return JSON.stringify({ p: Object.fromEntries(s.PROJ.map((p) => [p.id, at])), w: {} });
  };
  const live = (at?: string) =>
    startEngine(TODAY, {
      [STORE_KEY]: saved,
      [ME_KEY]: JSON.stringify({ key: "alex", name: "Alex Lancuba", email: "alexl@exhibithappy.com", role: "Admin", avatar: "" }),
      ...(at ? { "eh-queue-at": stamps(at) } : {}),
    });
  beforeAll(() => {
    const storage = new Map<string, string>();
    const app = createContext({
      window: { addEventListener() {}, innerWidth: 1440, location: { hash: "" } },
      document: { readyState: "loading", addEventListener() {} },
      localStorage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v) },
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
    runInContext(readFileSync("public/legacy/hub-app.js", "utf8"), app);
    // The practice shows, read as the live set, with the names switch off.
    saved = runInContext(
      `JSON.stringify({RCS: packRCS(RCS), PROJ, WBK, TEAM, NOTES: [], DIR: null, MARKS: null, mode: 'clean', alt: null, TCFG: {...TCFG, cap: {on: true, names: false}}})`,
      app,
    ) as string;
  });

  it("counts a queue as current for 3 working days after its last change", async () => {
    const e = await live(FRESH);
    // Today is Fri Nov 6: three working days back is Tue Nov 3 (Los Angeles).
    expect(e.queueCheck("2026-11-03T20:00:00+00:00").ok).toBe(true);
    expect(e.queueCheck("2026-11-03T07:30:00+00:00")).toMatchObject({ ok: false, why: "stale" }); // still Nov 2 in Los Angeles
    expect(e.queueCheck("2026-10-30T20:00:00+00:00")).toMatchObject({ ok: false, why: "stale" });
    expect(e.queueCheck("")).toMatchObject({ ok: false, why: "stale" });
  });

  it("returns no openings from get_openings, and shows none on the page, when the queue is stale", async () => {
    const e = await live("2026-10-20T20:00:00+00:00");
    const o = e.openings({}) as Doc;
    expect(o).toMatchObject({ status: "queue_not_current", openings: [], next_opening: null });
    expect(o["queue_last_updated"]).toBe("2026-10-20T20:00:00+00:00");
    const p = page(e, undefined, true);
    expect(p.html).toContain("queue isn&#39;t up to date, so openings can&#39;t be shown yet. Ask in the P2E channel.");
    expect(p.html).toContain("Queue last updated Oct 20, 2026");
    expect(p.html).not.toContain("Next likely opening");
    expect(p.html).not.toContain("Room to take work");
    expect(p.html).not.toContain("Has room");
    expect(p.html).not.toMatch(/<b>\d+%<\/b>/);
    expect(p.tips).toEqual([]);
    // Projects, List and Calendar still show what is loaded.
    expect(page(e, { capmode: "proj" }, true).html).toContain('class="qbarb');
    expect(page(e, { capv: "list" }, true).html).toContain("In progress");
    expect(page(e, { capv: "calendar" }, true).html).toContain('class="qcb');
  });

  it("treats a live queue with no shows as not current", async () => {
    const e = await live(FRESH);
    for (const r of e.openRows()) e.shut(r.id);
    expect(e.queueCheck(FRESH)).toMatchObject({ ok: false, why: "empty" });
    expect(e.openings({}) as Doc).toMatchObject({ status: "queue_not_current", openings: [] });
  });

  it("treats a live queue where every show is unassigned as not current", async () => {
    const e = await live(FRESH);
    for (const r of e.openRows()) e.assign(r.id, "");
    expect(e.openRows().every((r) => r.est === "Unassigned")).toBe(true);
    expect(e.queueCheck(FRESH)).toMatchObject({ ok: false, why: "empty" });
    expect(e.openings({}) as Doc).toMatchObject({ status: "queue_not_current", openings: [] });
    const p = page(e, undefined, true);
    expect(p.html).toContain("openings can&#39;t be shown yet");
    expect(p.html).not.toContain("Needs an estimator");
  });

  it("gives the same dates on the page and from get_openings, with the queue's last update", async () => {
    const e = await live(FRESH);
    const tool = e.openings({}) as { status: string; openings: { from: string; to: string; estimators_with_room: number }[]; queue_last_updated: string };
    expect(tool.status).toBe("ok");
    expect(tool.openings.length).toBeGreaterThan(0);
    const c = copyOf(e, true);
    const onPage = e.pubOpenings({ doc: c.doc, photos: c.photos }, TODAY, 8);
    expect(onPage.map((o) => [o.from, o.to, o.n])).toEqual(tool.openings.map((o) => [o.from, o.to, o.estimators_with_room]));
    expect(c.doc["queueAt"]).toBe(tool.queue_last_updated);
    expect(page(e, undefined, true).html).toContain("Queue last updated Nov 5, 2026");
    // A later start and a shorter window stay inside the same answer.
    const later = e.openings({ from: "2026-11-16", weeks: 2 }) as { openings: { from: string; to: string }[] };
    expect(e.pubOpenings({ doc: c.doc, photos: c.photos }, "2026-11-16", 2).map((o) => [o.from, o.to])).toEqual(later.openings.map((o) => [o.from, o.to]));
    // The tool's answer names no show, client, hours, price or reason.
    expect(Object.keys(tool).sort()).toEqual(["next_opening", "note", "openings", "queue_last_updated", "rules", "status", "today", "window"]);
    for (const r of e.openRows()) expect(JSON.stringify(tool)).not.toContain(r.client);
    expect(JSON.stringify(tool)).not.toMatch(/hour|hrs|price|cost|\$|reason/i);
  });

  it("shows rep names when the Client and show names switch is off", async () => {
    const e = await live(FRESH);
    const first = e.openRows().find((r) => r.est !== "Unassigned");
    e.setRep(first?.id ?? "", "Dana Whitlock", "");
    const p = page(e, { capv: "list" }, true);
    expect(p.html).toContain("Dana Whitlock");
    expect(p.html).toMatch(/<b>\d+x\d+ booth<\/b>/);
    for (const x of (JSON.parse(saved) as { PROJ: { client: string }[] }).PROJ)
      expect(p.html).not.toContain(`<b>${x.client.replace(/&/g, "&amp;")}</b>`);
  });
});

// ---------- reps, and what the page leaves out ----------
describe("the rep on every job", () => {
  let e: HubEngine;
  let ids: string[] = [];
  beforeAll(async () => {
    e = await startEngine(TODAY, {});
    const rows = e.openRows().filter((r) => r.est !== "Unassigned");
    for (const r of e.openRows()) e.setRep(r.id, "", "");
    ids = rows.map((r) => r.id);
    e.setRep(ids[0] ?? "", "Dana Whitlock", "Priya Raman"); // a brand rep, and an account manager too
    e.setRep(ids[1] ?? "", "", "Priya Raman"); // only an account manager
    e.setRep(ids[2] ?? "", "Matt Biby", ""); // Key accounts
    e.setRep(ids[3] ?? "", "Lance Randall", ""); // Leadership
  });
  const repOf = (c: Copy, id: string) => c.doc.rows.find((r) => r.p.id === id)?.p.pubRep ?? null;

  it("is the brand rep, or the account manager when no brand rep is set, or nobody", () => {
    const c = copyOf(e);
    expect(repOf(c, ids[0] ?? "")).toMatchObject({ name: "Dana Whitlock", role: "Brand rep" });
    expect(repOf(c, ids[1] ?? "")).toMatchObject({ name: "Priya Raman", role: "Account manager", team: "Client services" });
    expect(repOf(c, ids[4] ?? "")).toBeNull();
    const list = page(e, { capv: "list" }).html;
    expect(list).toContain("<th>Rep</th>");
    expect(list).toContain("Dana Whitlock");
    expect(list).toContain("No rep set");
  });

  it("carries only the rep's name, role, team and photo, never an email or a phone number", () => {
    const c = copyOf(e);
    expect(Object.keys(repOf(c, ids[0] ?? "") ?? {}).sort()).toEqual(["avatar", "name", "role", "team"]);
    expect(Object.keys(c.doc).sort()).toEqual(
      ["capOpen", "faces", "names", "ooo", "queueAt", "repOrder", "rows", "team", "today", "weekHrs"],
    );
    expect(Object.keys(c.doc.rows[0]?.p ?? {}).sort()).toEqual(
      ["city", "client", "d", "due", "efNo", "est", "id", "jobno", "p2e", "pubRep", "show", "status", "w"],
    );
    const keys = new Set<string>();
    const text = JSON.stringify(c.doc, (k, v: unknown) => (keys.add(k), v));
    expect([...keys].filter((k) => /price|cost|retail|margin|markup|budget|subtotal|total|email|phone|reason/i.test(k))).toEqual([]);
    expect(text).not.toMatch(/@|\(\d{3}\) \d{3}/);
    for (const o of c.doc.ooo) expect(Object.keys(o).sort()).toEqual(["from", "half", "id", "name", "to"]);
  });

  it("groups the list by rep in the queue's team order, with No rep set last and no Rep column", () => {
    const html = page(e, { capv: "list", capgrp: "rep" }).html;
    expect(html).not.toContain("<th>Rep</th>");
    const heads = [...html.matchAll(/<tr class="sub"><td colspan="6">(.*?) <span class="mut">(\d+)<\/span><\/td>/g)].map((m) => [
      (m[1] ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
      Number(m[2]),
    ]);
    // Business development, Key accounts, Client services, Leadership; then the jobs with nobody set.
    expect(heads.map((h) => h[0])).toEqual([
      "MB Matt Biby Key accounts",
      "DW Dana Whitlock Client services",
      "PR Priya Raman Client services",
      "LR Lance Randall Leadership",
      "No rep set",
    ]);
    const shown = copyOf(e).doc.rows.filter((r) => r.est !== "Unassigned").length;
    expect(heads.reduce((a, h) => a + (h[1] as number), 0)).toBe(shown);
    // Grouped by estimator the Rep column stays.
    expect(page(e, { capv: "list", capgrp: "est" }).html).toContain("<th>Rep</th>");
    const source = readFileSync("public/legacy/hub-app.js", "utf8");
    expect(source).toContain("[['status','Status'],['est','Estimator'],['rep','Rep']]");
  });

  it("names the rep and their role in the Projects and Calendar hover cards, and puts their photo or initials on the bar", () => {
    const proj = page(e, { capmode: "proj", qweeks: 2 });
    expect(proj.cards.some((c) => c.includes("<dt>Rep</dt>") && c.includes("Dana Whitlock") && c.includes("Brand rep"))).toBe(true);
    expect(proj.cards.some((c) => c.includes("No rep set"))).toBe(true);
    expect(proj.html).toMatch(/<button class="qbarb[^>]*><span class="qav[^"]*xs[^"]*">/);
    const cal = page(e, { capv: "calendar" });
    expect(cal.cards.some((c) => c.includes("Priya Raman") && c.includes("Account manager"))).toBe(true);
  });
});

describe("what the public page shows", () => {
  let e: HubEngine;
  let un: string[] = [];
  const VIEWS: [string, Doc][] = [
    ["Openings", {}],
    ["Projects", { capmode: "proj", qweeks: 8 }],
    ["List by status", { capv: "list" }],
    ["List by estimator", { capv: "list", capgrp: "est" }],
    ["List by rep", { capv: "list", capgrp: "rep" }],
    ["Calendar", { capv: "calendar" }],
  ];
  beforeAll(async () => {
    e = await startEngine(TODAY, {});
    const rows = e.openRows();
    // A name only the unassigned shows carry, so finding it anywhere means one leaked.
    rows.filter((r) => r.est === "Unassigned").forEach((r, i) => e.setRep(r.id, `Unassigned Rep ${i}`, ""));
    const mine = new Set(rows.filter((r) => r.est !== "Unassigned").flatMap((r) => [r.client, r.show]));
    un = rows.filter((r) => r.est === "Unassigned").flatMap((r) => [r.client, r.show]).filter((n) => !mine.has(n));
    expect(un.length).toBeGreaterThan(0);
  });

  it("opens on Gantt at 2 weeks with Openings on, in the order Gantt, List, Calendar", () => {
    const html = page(e).html;
    expect(html).toMatch(/aria-label="View"><button class="on"[^>]*>Gantt<\/button><button class=""[^>]*>List<\/button><button class=""[^>]*>Calendar<\/button>/);
    expect(html).toMatch(/aria-label="Gantt shows"><button class="on"[^>]*>Openings<\/button><button class=""[^>]*>Projects<\/button>/);
    expect(html).toMatch(/<button class="on"[^>]*>2 weeks<\/button>/);
    expect(html).toContain("--n:14");
    expect(html).toContain("Team availability");
    expect(html).toContain("A forecast, not a promise. Estimating confirms the date in the P2E channel.");
    for (const l of ["Booked", "Partly booked", "Out", "Open"]) expect(html).toContain(`</i>${l}</span>`);
  });

  it("keeps the 4, 6 and 8 week buttons working in both Gantt views", () => {
    for (const mode of ["open", "proj"])
      for (const w of [4, 6, 8]) {
        const html = page(e, { capmode: mode, qweeks: w }).html;
        expect(html).toContain(`--n:${w * 7}`);
        expect(html).toMatch(new RegExp(`<button class="on"[^>]*>${w} weeks</button>`));
      }
    // Inside the Hub the Gantt still opens on 4 weeks.
    expect(readFileSync("public/legacy/hub-app.js", "utf8")).toContain("const weeks = S.qweeks || (S.pub ? 2 : 4),");
  });

  it("shows no Unassigned row, group or job in any view, and tiles that match the jobs shown", () => {
    const c = copyOf(e);
    const shown = c.doc.rows.filter((r) => r.est !== "Unassigned");
    expect(shown.length).toBeLessThan(c.doc.rows.length);
    const work = (r: Row) => r.state === "queued" || r.state === "progress";
    for (const [name, view] of VIEWS) {
      const p = page(e, view);
      const all = p.html + p.tips.join(" ") + p.cards.join(" ");
      expect(all, name).not.toContain("Unassigned");
      expect(all, name).not.toContain("Needs an estimator");
      expect(all, name).not.toContain("Not assigned yet");
      for (const n of un) expect(all, `${name}: ${n}`).not.toContain(n.replace(/&/g, "&amp;"));
      const tiles = [...p.html.matchAll(/<div class="qtile"><b class="num">(\d+)<\/b><span>([^<]+)<\/span>/g)].map((m) => [m[2], Number(m[1])]);
      expect(Object.fromEntries(tiles), name).toMatchObject({
        Active: shown.filter(work).length,
        "In progress": shown.filter((r) => r.state === "progress").length,
        Queued: shown.filter((r) => r.state === "queued").length,
        "Coming from design": shown.filter((r) => r.state === "design").length,
      });
    }
    // Every job in the list is one of the jobs counted.
    const list = page(e, { capv: "list" }).html;
    const jobs = [...body(list).matchAll(/<tr><td><b>/g)].length;
    expect(jobs).toBe(shown.filter((r) => ["queued", "progress", "design"].includes(r.state)).length);
  });

  it("keeps the Unassigned group in the signed-in queue", () => {
    expect(e.queuePage()).toContain("Needs an estimator");
    expect(e.people().pickers).toContain("Unassigned");
  });

  it("shows no client, show or rep name in the Openings view, hover cards included", () => {
    for (const r of e.openRows().filter((x) => x.est !== "Unassigned").slice(0, 3)) e.setRep(r.id, "Dana Whitlock", "");
    for (const w of [2, 8]) {
      const p = page(e, { qweeks: w });
      const seen = body(p.html) + p.tips.join(" ");
      expect(p.cards).toEqual([]);
      expect(p.tips.length).toBeGreaterThan(0);
      for (const t of p.tips) expect(t).toMatch(/^[A-Z][a-z]{2} \d{1,2}( to [A-Z][a-z]{2} \d{1,2})?, (booked|partly booked|out|open|likely opening|held for incoming work|out for half the day, (booked|partly booked|open))$/);
      for (const r of e.openRows()) {
        expect(seen).not.toContain(r.client.replace(/&/g, "&amp;"));
        expect(seen).not.toContain(r.show.replace(/&/g, "&amp;"));
      }
      expect(seen).not.toContain("Dana Whitlock");
      expect(seen).not.toMatch(/\bhrs?\b|hours/i);
    }
    // The rep does show on the other views.
    expect(page(e, { capv: "list" }).html).toContain("Dana Whitlock");
  });

  it("carries no prices, planned hours, contact details or time-off reasons in any view", () => {
    for (const [name, view] of VIEWS) {
      const p = page(e, view);
      // The logo and photos are inline image data; everything else is what a visitor reads.
      const seen = (p.html + p.tips.join(" ") + p.cards.join(" ")).replace(/src="data:[^"]*"/g, "").replace(/<[^>]+>/g, " ");
      expect(seen, name).not.toMatch(/\$\s?\d|\bhrs?\b|\bhours\b|@|\(\d{3}\) \d{3}|PTO|Personal/);
    }
  });

  it("says in the office, not available, on the team line", () => {
    const html = page(e, { capv: "list" }).html;
    expect(html).toMatch(/Team capacity [a-z ]+: \d of \d estimators in the office\./);
    expect(html).not.toContain("estimators available");
  });
});
