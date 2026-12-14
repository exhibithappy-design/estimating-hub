// Standby (Alex, Dec 13 2026): on standby a team member is on the team list in Settings and
// nowhere else; brought in they are an estimator like the others; Stand down is refused while
// they have open shows. Run against the server copy of the prototype's own script.
import { readFileSync } from "node:fs";

import { activityByEmail } from "../legacy/activity-rules";
import { beforeAll, describe, expect, it } from "vitest";

import { startEngine, type HubEngine } from "../lib/mcp/engine";
import {
  liveStatuses,
  onStandby,
  putStatus,
  sameEmail,
  standDownProblem,
  withStandby,
} from "../lib/team-rules";

const TODAY = "2026-11-06";
const ADAM = "Adam Forbes";
type Capacity = { estimators: { estimator: { name: string } }[] };
const inCapacity = (e: HubEngine): string[] =>
  (e.capacity() as unknown as Capacity).estimators.map((x) => x.estimator.name);

let e: HubEngine;
beforeAll(async () => {
  e = await startEngine(TODAY, {});
});

describe("a team member on standby", () => {
  it("is on the team list, on standby", () => {
    expect(e.people().team.find((t) => t.name === ADAM)).toEqual({ name: ADAM, active: false, standby: true });
  });

  it("is in no estimator list, picker or capacity load, and their time off is not shown", () => {
    e.addTimeOff(ADAM, TODAY, TODAY);
    const p = e.people();
    expect(p.estimators).not.toContain(ADAM);
    expect(p.pickers).not.toContain(ADAM);
    expect(p.off).not.toContain(ADAM);
    expect(inCapacity(e)).not.toContain(ADAM);
  });

  it("brought in, is an estimator everywhere the others are", () => {
    expect(e.standby(ADAM, false)).toEqual({ ok: true });
    const p = e.people();
    expect(p.team.find((t) => t.name === ADAM)).toEqual({ name: ADAM, active: true, standby: false });
    expect(p.estimators).toContain(ADAM);
    expect(p.pickers).toContain(ADAM);
    expect(p.off).toContain(ADAM);
    expect(inCapacity(e)).toContain(ADAM);
  });

  it("cannot be stood down while they have an open show", () => {
    expect(e.assign("p110", ADAM)).toBe(true);
    expect(e.standby(ADAM, true)).toEqual({ ok: false, shows: ["p110"] });
    expect(e.people().estimators).toContain(ADAM);
  });

  it("is stood down once the show is reassigned, and leaves the lists again", () => {
    e.assign("p110", "Unassigned");
    expect(e.standby(ADAM, true)).toEqual({ ok: true });
    const p = e.people();
    expect(p.estimators).not.toContain(ADAM);
    expect(p.pickers).not.toContain(ADAM);
    expect(inCapacity(e)).not.toContain(ADAM);
  });
});

describe("standby rules", () => {
  it("only an explicit true is standby", () => {
    expect(onStandby({ standby: true })).toBe(true);
    expect(onStandby({ standby: false })).toBe(false);
    expect(onStandby({ active: false })).toBe(false);
  });

  it("bringing in makes the record active, standing down inactive, and keeps the rest", () => {
    const doc = { name: ADAM, hub: "adamf@exhibithappy.com", active: false, standby: true };
    expect(withStandby(doc, false)).toEqual({ ...doc, active: true, standby: false });
    expect(withStandby(withStandby(doc, false), true)).toEqual(doc);
  });

  it("stand down is refused only with open shows", () => {
    expect(standDownProblem(2)).toBe("open shows");
    expect(standDownProblem(0)).toBeNull();
  });

  // Alex, Dec 14 2026: standby is about estimating only. Adam signs in as an admin either way.
  it("the standby person has admin access, and the switch never touches an account", () => {
    const app = readFileSync("public/legacy/hub-app.js", "utf8");
    expect(app).toMatch(/name:'Adam Forbes'[^}]*access:'Admin'[^}]*standby:true/);
    const server = readFileSync("src/lib/team.server.ts", "utf8");
    expect(server).not.toMatch(/user_roles|ban_duration|auth\.admin/);
  });

  it("someone with an account and no time on record has not signed in yet", () => {
    const seen = activityByEmail([
      { email: "NaomiM@exhibithappy.com ", first_seen_at: "2026-12-14T19:30:55+00:00", last_seen_at: "2026-12-14T20:10:00+00:00" },
      { email: "sofiac@exhibithappy.com", first_seen_at: null, last_seen_at: null },
    ]);
    expect(seen.get("naomim@exhibithappy.com")).toEqual({ first: "2026-12-14T19:30:55+00:00", last: "2026-12-14T20:10:00+00:00" });
    expect(seen.get("sofiac@exhibithappy.com")).toEqual({ first: null, last: null });
    expect(seen.get("nobody@exhibithappy.com")).toBeUndefined();
  });

  it("the sample team shows the live status and keeps its own for saving", () => {
    const live = liveStatuses([
      { name: ADAM, active: true, standby: false },
      { name: "Liz Tran" },
    ]);
    expect([...live.keys()]).toEqual([ADAM]);
    const own = { active: false, standby: true };
    const shown = { name: ADAM, ...live.get(ADAM) };
    expect(putStatus(shown, own)).toEqual({ name: ADAM, active: false, standby: true });
    expect(putStatus({ name: "x", active: false }, { active: undefined, standby: undefined })).toEqual({ name: "x" });
  });

  it("people are matched by work email, whatever its case", () => {
    expect(sameEmail("AdamF@exhibithappy.com ", "adamf@exhibithappy.com")).toBe(true);
    expect(sameEmail("", "")).toBe(false);
    expect(sameEmail(undefined, "adamf@exhibithappy.com")).toBe(false);
  });
});
