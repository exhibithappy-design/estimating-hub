// The MCP tools run a build-time copy of the prototype's script on the server. These tests
// hold the rules Alex set for them: same numbers as the app's engine, no prices on queue or
// capacity, time-off reasons and room keys only for the people allowed to see them.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { beforeAll, describe, expect, it } from "vitest";

import { ME_KEY, STORE_KEY, startEngine, type HubEngine } from "../lib/mcp/engine";

const TODAY = "2026-11-06";
const person = (name: string, email: string, role: string) =>
  JSON.stringify({ key: name.split(" ")[0]?.toLowerCase(), name, email, role, avatar: "" });
const ALEX = person("Alex Lancuba", "alexl@exhibithappy.com", "Admin");
const LIZ = person("Liz Tran", "elizabetht@exhibithappy.com", "Estimator");
const NAOMI = person("Naomi Maggio", "naomim@exhibithappy.com", "Estimator");

let saved: string; // the sample set as the app saves it, with one published room on Naomi's show
beforeAll(() => {
  const storage = new Map<string, string>();
  const context = createContext({
    window: { addEventListener() {}, innerWidth: 1440, location: { hash: "" } },
    document: { readyState: "loading", addEventListener() {} },
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    },
    location: { hash: "" },
    setInterval: () => 0,
    setTimeout: () => 0,
    clearInterval() {},
    clearTimeout() {},
    URL,
    Uint32Array,
    crypto: globalThis.crypto,
  });
  runInContext(readFileSync("public/legacy/hub-app.js", "utf8"), context);
  saved = runInContext(
    `(() => { const p = PROJ.find(x => x.id === 'p117');
      p.roomKey = 'abcdefghjk';
      p.pub = {wbId: p.wbs[0], vno: 1, at: '2026-11-05T10:00:00.000Z', by: 'Naomi Maggio', n: 1,
        snap: {kind: 'proposal', expires: '2026-12-01', title: 'Room', buckets: [], subtotal: 1, tax: 0, total: 1}};
      return JSON.stringify({RCS: packRCS(RCS), PROJ, WBK, TEAM, NOTES: [], DIR: null, MARKS: null, mode: 'sample', alt: null, TCFG}); })()`,
    context,
  ) as string;
});

const open = (me: string): Promise<HubEngine> =>
  startEngine(TODAY, { [STORE_KEY]: saved, [ME_KEY]: me });
const MONEY =
  /"(price|cost|budget|margin|markup|total|low|high|reason|room_key|roomKey)[a-z_]*"\s*:/i;

describe("MCP server engine", () => {
  it("is the prototype's own engine: the V2.5 benchmarks hold in the server copy", async () => {
    const e = await startEngine(TODAY, {});
    const w = e.makeW({
      id: "parity",
      client: "Parity",
      show: "Parity",
      city: "Las Vegas, NV",
      w: 40,
      d: 40,
      showOpen: "2027-01-10",
      installStart: "2027-01-08",
      jobno: "1",
    }) as Record<string, unknown>;
    w["floor"] = { "SQFT - Standard 32oz carpet": 1600, "SQFT Vinyl": 200 };
    w["padOvr"] = 8;
    const floor = e.compute(w, e.RC0)["floor"] as { cost: number; price: number };
    expect([floor.cost.toFixed(2), floor.price.toFixed(2)]).toEqual(["4155.00", "8310.00"]);
    const chi = e.clone(w);
    (chi["job"] as Record<string, unknown>)["city"] = "Chicago, IL";
    Object.assign(chi["idd"] as object, {
      city: "Chicago",
      tax: 10.25,
      genie: 0,
      days: [
        { kind: "Install", date: "2027-01-08", stP: 4, stH: 10, otP: 4, otH: 2 },
        { kind: "Install", date: "2027-01-09", stP: 6, stH: 8, otP: 0, otH: 0 },
        { kind: "Dismantle", date: "2027-01-13", stP: 4, stH: 8, otP: 2, otH: 3 },
      ],
    });
    const id = e.compute(chi, e.RC0)["id"] as { cost: number; price: number };
    expect([id.cost.toFixed(2), id.price.toFixed(2)]).toEqual(["31550.66", "41015.86"]);
  }, 30_000);

  it("uses the date it is given as today", async () => {
    expect((await startEngine("2027-02-03", {})).today).toBe("2027-02-03");
  });

  it("never returns prices or time-off reasons from the queue or capacity", async () => {
    const e = await open(ALEX);
    const queue = e.queue({}) as { count: number };
    expect(queue.count).toBeGreaterThan(0);
    expect(JSON.stringify(queue)).not.toMatch(MONEY);
    expect(JSON.stringify(e.capacity())).not.toMatch(MONEY);
  });

  it("shows a time-off reason only to the person, whoever entered it, and admins", async () => {
    type Off = { entries: { person: { name: string }; reason?: string | null }[] };
    const admin = (await open(ALEX)).timeOff({}) as Off;
    expect(admin.entries.length).toBeGreaterThan(1);
    expect(admin.entries.every((x) => "reason" in x)).toBe(true);
    const liz = (await open(LIZ)).timeOff({}) as Off;
    expect(liz.entries.length).toBe(admin.entries.length);
    for (const x of liz.entries) expect("reason" in x).toBe(x.person.name === "Liz Tran");
  });

  it("returns the room key only to admins and the show's estimator", async () => {
    type Room = { published: boolean; link?: string; room_key?: string };
    const forLiz = (await open(LIZ)).room("p117") as Room;
    expect(forLiz.published).toBe(true);
    expect(JSON.stringify(forLiz)).not.toContain("abcdefghjk");
    for (const me of [ALEX, NAOMI]) {
      const room = (await open(me)).room("p117") as Room;
      expect(room.room_key).toBe("abcdefghjk");
      expect(room.link).toMatch(/^https:\/\/proposal\.exhibithappy\.com\/.+-abcdefghjk$/);
    }
    // And never through the project itself.
    expect(JSON.stringify((await open(LIZ)).project("p117"))).not.toContain("abcdefghjk");
    expect(JSON.stringify((await open(ALEX)).project("p117"))).not.toContain("abcdefghjk");
  });

  it("shows an estimator their own logged time, and an admin everyone's", async () => {
    type Time = { by_person: { person: { name: string } }[] };
    const liz = (await open(LIZ)).time({}) as Time;
    expect(liz.by_person.map((x) => x.person.name)).toEqual(["Liz Tran"]);
    expect(((await open(ALEX)).time({}) as Time).by_person.length).toBeGreaterThan(1);
  });

  it("keeps a version's lines adding up to its section, to the cent", async () => {
    type Step = {
      cost: number;
      price: number;
      rows: { lines: { cost: number; price_after_discount: number }[] }[];
    };
    const wb = (await open(ALEX)).workbook({ project: "p101" }, ["flooring", "av"]) as {
      steps: Step[];
    };
    expect(wb.steps.length).toBe(2);
    for (const step of wb.steps) {
      const lines = step.rows.flatMap((r) => r.lines);
      expect(lines.reduce((a, l) => a + l.cost, 0)).toBeCloseTo(step.cost, 1);
      expect(lines.reduce((a, l) => a + l.price_after_discount, 0)).toBeCloseTo(step.price, 1);
    }
  });
});
