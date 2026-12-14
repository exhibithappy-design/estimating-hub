// Standby (Alex, Dec 13 2026): a team member who steps in when the team is at capacity. On
// standby they are in no estimator list and show nowhere but Settings > Team members; brought
// in, they are an estimator like the others. Since Dec 14 it changes nothing about the
// person's account: sign-in and access stay as they are. The status lives on the live team record.
export type TeamDoc = Record<string, unknown>;

export interface TeamStatus {
  active: unknown;
  standby: unknown;
}

/** The show statuses that count as open, as the app's own isOpen() has them. */
export const OPEN_STATUSES = ["active", "hold"] as const;

export const sameEmail = (a: unknown, b: unknown): boolean =>
  typeof a === "string" &&
  typeof b === "string" &&
  a.trim() !== "" &&
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** Is this person on standby now? Only an explicit true counts. */
export const onStandby = (doc: TeamDoc): boolean => doc["standby"] === true;

/** A team record brought in (standby false, active) or stood down (standby true, inactive). */
export function withStandby<T extends TeamDoc>(doc: T, standby: boolean): T {
  return { ...doc, active: !standby, standby };
}

/** A copy of a record carrying another record's status; a status key that is not set is left out. */
export function putStatus<T extends TeamDoc>(doc: T, status: TeamStatus): T {
  const out: TeamDoc = { ...doc };
  for (const key of ["active", "standby"] as const) {
    if (status[key] === undefined) delete out[key];
    else out[key] = status[key];
  }
  return out as T;
}

/** The status of everyone on the live team who has ever been on standby, by name. */
export function liveStatuses(liveTeam: readonly TeamDoc[]): Map<string, TeamStatus> {
  const found = new Map<string, TeamStatus>();
  for (const t of liveTeam)
    if (typeof t["standby"] === "boolean")
      found.set(String(t["name"]), { active: t["active"], standby: t["standby"] });
  return found;
}

/** May this person be stood down? Never while they have open shows. */
export function standDownProblem(openShows: number): "open shows" | null {
  return openShows > 0 ? "open shows" : null;
}
