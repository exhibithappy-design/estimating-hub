// Loads the prototype's committed files from /legacy/ unchanged, in the brief's order.
// The files are never imported: stylesheets are <link> tags (see the / route head),
// the shell markup is inserted as direct children of <body>, and the two scripts run
// as classic scripts so they share one global scope.

import { hasSession, installAuthHooks, prepareSession } from "./auth";
import { installFeedbackShots } from "./feedback-shots";
import { installChipHistory } from "./chip-history";
import { installPush } from "./push";
import { installBamboo } from "./bamboo";
import { installPastJobs } from "./past-jobs";
import { installLaborRules } from "./labor-rules";
import { installExhibitForce } from "./exhibitforce";
import { installGaps } from "./gaps";
import { installActivity } from "./activity";
import { installMcpInfo } from "./mcp-info";
import { installTeam } from "./team";
import { LEGACY_SCRIPTS, LEGACY_STYLES, legacyUrl } from "./files";
import { installStorage } from "./storage";
import { todayIn, withToday } from "./today";
import { offerTourOnce } from "./tour-prompt";

const STYLES = LEGACY_STYLES;
const SCRIPTS = LEGACY_SCRIPTS;

declare global {
  interface Window {
    // Survives hot reloads and remounts: a second run of the legacy scripts would throw.
    __ehLegacyLoad?: Promise<void>;
  }
}

function styleReady(file: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const link = document.querySelector<HTMLLinkElement>(
      `link[rel="stylesheet"][href="${legacyUrl(file)}"]`,
    );
    if (!link) {
      reject(new Error(`Legacy stylesheet link missing: ${file}`));
      return;
    }
    if (link.sheet) {
      resolve();
      return;
    }
    link.addEventListener("load", () => resolve(), { once: true });
    link.addEventListener("error", () => reject(new Error(`Legacy stylesheet failed: ${file}`)), {
      once: true,
    });
  });
}

// The prototype's fixed date becomes today's. The committed file is not touched: the copy
// that runs is the same text with that one line changed, still a classic script.
const DATED = "hub-app.js";
const sources = new Map<string, string>();

async function prepareScript(file: string, today: string): Promise<void> {
  const response = await fetch(legacyUrl(file));
  if (!response.ok) throw new Error(`Legacy script failed: ${file} ${response.status}`);
  if (file !== DATED) {
    await response.blob();
    return;
  }
  const dated = withToday(await response.text(), today);
  if (dated === null) {
    // The script no longer has the fixed date line; it runs as committed.
    console.error("Legacy date line not found; the script keeps its own date.");
    return;
  }
  const blob = new Blob([dated], { type: "text/javascript;charset=utf-8" });
  sources.set(file, URL.createObjectURL(blob));
}

function runScript(file: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = sources.get(file) ?? legacyUrl(file);
    script.async = false;
    script.addEventListener("load", () => resolve(), { once: true });
    script.addEventListener("error", () => reject(new Error(`Legacy script failed: ${file}`)), {
      once: true,
    });
    document.body.appendChild(script);
  });
}

// In the prototype both scripts are parsed while the document is still loading, so
// hub-app.js defers its first render and sign-in check to DOMContentLoaded, which fires
// after hub-summary.js has wrapped render(). Here the document has long finished loading,
// so the same order is reproduced: the document reports "loading" while the two scripts
// execute, their DOMContentLoaded callbacks are held, and they run once both have loaded.
async function runScriptsLikeParser(beforeFirstRender: () => boolean): Promise<void> {
  const held: EventListener[] = [];
  const realAdd = document.addEventListener.bind(document);
  Object.defineProperty(document, "readyState", { configurable: true, get: () => "loading" });
  document.addEventListener = ((
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ) => {
    if (type === "DOMContentLoaded" && typeof listener === "function") {
      held.push(listener);
      return;
    }
    realAdd(type, listener, options);
  }) as typeof document.addEventListener;
  try {
    for (const file of SCRIPTS) {
      await runScript(file);
    }
  } finally {
    // Both were own properties shadowing the prototype's; deleting restores the real ones.
    Reflect.deleteProperty(document, "readyState");
    Reflect.deleteProperty(document, "addEventListener");
  }
  // The first render and the sign-in check run in those held callbacks. A public page draws
  // itself instead and never shows the sign-in screen, so there they are not run at all.
  if (!beforeFirstRender()) return;
  const event = new Event("DOMContentLoaded");
  for (const listener of held) {
    listener.call(document, event);
  }
}

function fetchShell(): Promise<string> {
  return fetch(legacyUrl("shell.html")).then((r) => {
    if (!r.ok) throw new Error(`Legacy shell failed: ${r.status}`);
    return r.text();
  });
}

function placeShell(shell: string): void {
  if (!document.getElementById("shell")) {
    document.body.insertAdjacentHTML("afterbegin", shell);
  }
}

// The public capacity page used to be linked as /#capacity-<token>. Old links still open:
// everyone, signed in or not, is sent on to /capacity, the page's one permanent address.
const CAPACITY_HASH = /^#capacity-([a-z0-9]+)$/;

async function start(): Promise<void> {
  // Before anything is fetched: an old link goes straight to the public page.
  const shared = CAPACITY_HASH.exec(window.location.hash);
  if (shared?.[1]) {
    window.location.replace("/capacity");
    return;
  }
  const today = todayIn(new Date());
  const [shell] = await Promise.all([
    fetchShell(),
    ...STYLES.map(styleReady),
    // Fetched ahead so the scripts execute back to back.
    ...SCRIPTS.map((file) => prepareScript(file, today)),
    // hub-app.js reads the signed-in person and its data from browser storage as it loads.
    prepareSession(),
  ]);
  placeShell(shell);
  await runScriptsLikeParser(() => {
    installAuthHooks();
    installStorage();
    installFeedbackShots();
    return true;
  });
  if (hasSession()) installPush();
  // "Last synced" and an admin's "Sync now" in the Out of office window.
  if (hasSession()) installBamboo();
  // "Check with Chip" on the I&D step.
  if (hasSession()) installLaborRules();
  if (hasSession()) installPastJobs();
  // Inventory "Sync now", reviewed proposal names, and the capacity page's "Refresh now".
  if (hasSession()) installExhibitForce();
  if (hasSession()) installGaps();
  // The standby switch in Settings > Team members, and "Last active" beside it.
  if (hasSession()) installTeam();
  if (hasSession()) installActivity();
  // Settings > Claude & MCP.
  if (hasSession()) installMcpInfo();
  // Chip's saved conversations, and the one this person left open.
  if (hasSession()) installChipHistory();
  // After the first draw: the first sign-in tour card, once per person.
  if (hasSession()) void offerTourOnce().catch((error: unknown) => console.error(error));
}

// Nothing a public page does may read or change what this browser keeps for the Hub itself,
// so the prototype's scripts get an empty store of their own, gone when the page closes.
function privateStore(): void {
  const kept = new Map<string, string>();
  const store: Storage = {
    get length() {
      return kept.size;
    },
    clear: () => kept.clear(),
    getItem: (key) => kept.get(key) ?? null,
    key: (index) => [...kept.keys()][index] ?? null,
    removeItem: (key) => {
      kept.delete(key);
    },
    setItem: (key, value) => {
      kept.set(key, String(value));
    },
  };
  Object.defineProperty(window, "localStorage", { configurable: true, value: store });
}

/**
 * A public page (capacity, proposal room): the prototype's files load as always, with no
 * account, no saved data and no saving. `draw` then gives the prototype what the page shows
 * and draws it. `today` is the day the page's content is as of.
 */
export async function loadLegacyPublic(today: string, draw: () => void): Promise<void> {
  const [shell] = await Promise.all([
    fetchShell(),
    ...STYLES.map(styleReady),
    ...SCRIPTS.map((file) => prepareScript(file, today)),
  ]);
  privateStore();
  placeShell(shell);
  await runScriptsLikeParser(() => {
    draw();
    return false;
  });
}

export function loadLegacy(): Promise<void> {
  window.__ehLegacyLoad ??= start();
  return window.__ehLegacyLoad;
}
