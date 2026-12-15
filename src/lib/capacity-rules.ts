// The public capacity page is refreshed by the server. Pure decisions, tested in
// src/test/capacity-rules.test.ts.

export const CAPACITY_KEY = "capacity";
/** Stamped by the database whenever live data the page shows changes. */
export const CAPACITY_STALE_KEY = "capacity_stale";
/** The sample page's own refresh record, and the stamp for changes to the sample set. */
export const CAPACITY_SAMPLE_KEY = "capacity_sample";
export const CAPACITY_SAMPLE_STALE_KEY = "capacity_sample_stale";

/** The later of two stamps: the sample page shows the sample shows and the live team. */
export function laterStamp(a: string | null, b: string | null): string | null {
  if (!a || !b) return a ?? b;
  return Date.parse(b) > Date.parse(a) ? b : a;
}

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

// The sample page is /capacity?sample=true. Anything else in the address is the live page.
export function wantsSample(value: unknown): boolean {
  return value === true || value === "true" || value === 1 || value === "1";
}

// Where an old /capacity/<something> address goes: "sample" to the sample page, every old
// code to the live page.
export function capacitySearch(token: string): { sample?: true } {
  return token === "sample" ? { sample: true } : {};
}
