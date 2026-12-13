// The public capacity page is refreshed by the server. Pure decisions, tested in
// src/test/capacity-rules.test.ts.

export const CAPACITY_KEY = "capacity";
/** Stamped by the database whenever live data the page shows changes. */
export const CAPACITY_STALE_KEY = "capacity_stale";

export interface CapacityState {
  /** When the last refresh started. */
  at?: string;
  /** The Los Angeles day that refresh was made for. */
  day?: string;
}

/**
 * A refresh is due when there never was one, when the day has changed since, or when live data
 * changed after the last refresh started.
 */
export function capacityDue(
  state: CapacityState | null,
  staleAt: string | null,
  today: string,
): boolean {
  const last = state?.at ? Date.parse(state.at) : NaN;
  if (!Number.isFinite(last)) return true;
  if (state?.day !== today) return true;
  const stale = staleAt ? Date.parse(staleAt) : NaN;
  return Number.isFinite(stale) && stale >= last;
}
