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
