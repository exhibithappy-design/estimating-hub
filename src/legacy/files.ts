// Addresses of the prototype's files. Each carries a short hash of the file's content, worked
// out when the app is built (vite.config.ts), so a changed file gets a new address: the
// installed app's saved copy of the old address can then never be served for the new file.
declare const __EH_LEGACY__: Record<string, string> | undefined;

const VERSIONS: Record<string, string> = typeof __EH_LEGACY__ === "undefined" ? {} : __EH_LEGACY__;

export const LEGACY_BASE = "/legacy/";
export const LEGACY_STYLES = ["hub-1.css", "hub-2.css", "hub-3.css", "hub-4.css"] as const;
export const LEGACY_SCRIPTS = ["hub-app.js", "hub-summary.js"] as const;

export function legacyUrl(file: string): string {
  const version = VERSIONS[file];
  return version ? `${LEGACY_BASE}${file}?v=${version}` : LEGACY_BASE + file;
}

/** Plain stylesheet links in the prototype's order: Vite must never process these files. */
export const legacyStyleLinks = () =>
  LEGACY_STYLES.map((file) => ({ rel: "stylesheet", href: legacyUrl(file) }));

/** Starts the two scripts downloading with the page, ahead of the code that runs them. */
export const legacyScriptPreloads = () =>
  LEGACY_SCRIPTS.map((file) => ({
    rel: "preload",
    as: "fetch",
    href: legacyUrl(file),
    crossOrigin: "anonymous" as const,
  }));
