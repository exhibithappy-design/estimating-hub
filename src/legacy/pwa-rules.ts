// Where the app may be installed and keep a saved copy of its files (Alex, Dec 13 2026):
// estimating.exhibithappy.com only. Never the proposal domain, a preview, or inside a frame.
export const INSTALL_HOST = "estimating.exhibithappy.com";

export const installHost = (hostname: string): boolean => hostname.toLowerCase() === INSTALL_HOST;

export function workerAllowed(at: {
  built: boolean;
  framed: boolean;
  hostname: string;
  search: string;
}): boolean {
  if (!at.built || at.framed || !installHost(at.hostname)) return false;
  return new URLSearchParams(at.search).get("sw") !== "off";
}

// The site keeps a browser on the version it first loaded for a day (the `__dpl` cookie), so the
// worker's own update check keeps seeing the old files. A newer version is found by comparing
// the worker file this browser is given with the one a browser without that cookie is given.
export const PIN_COOKIE = "__dpl";

export function newerVersion(mine: string | null, latest: string | null): boolean {
  return Boolean(mine) && Boolean(latest) && mine !== latest;
}
