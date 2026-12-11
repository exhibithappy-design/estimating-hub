// Loads the prototype's committed files from /legacy/ unchanged, in the brief's order.
// The files are never imported: stylesheets are <link> tags (see the / route head),
// the shell markup is inserted as direct children of <body>, and the two scripts run
// as classic scripts so they share one global scope.

import { installAuthHooks, prepareSession } from "./auth";
import { installStorage } from "./storage";
import { todayIn, withToday } from "./today";

const BASE = "/legacy/";
const STYLES = ["hub-1.css", "hub-2.css", "hub-3.css", "hub-4.css"] as const;
const SCRIPTS = ["hub-app.js", "hub-summary.js"] as const;

declare global {
  interface Window {
    // Survives hot reloads and remounts: a second run of the legacy scripts would throw.
    __ehLegacyLoad?: Promise<void>;
  }
}

function styleReady(file: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const link = document.querySelector<HTMLLinkElement>(
      `link[rel="stylesheet"][href="${BASE}${file}"]`,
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

async function prepareScript(file: string): Promise<void> {
  const response = await fetch(BASE + file);
  if (!response.ok) throw new Error(`Legacy script failed: ${file} ${response.status}`);
  if (file !== DATED) {
    await response.blob();
    return;
  }
  const dated = withToday(await response.text(), todayIn(new Date()));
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
    script.src = sources.get(file) ?? BASE + file;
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
async function runScriptsLikeParser(): Promise<void> {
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
  // The first render and the sign-in check run in those held callbacks.
  installAuthHooks();
  installStorage();
  const event = new Event("DOMContentLoaded");
  for (const listener of held) {
    listener.call(document, event);
  }
}

async function start(): Promise<void> {
  const [shell] = await Promise.all([
    fetch(BASE + "shell.html").then((r) => {
      if (!r.ok) throw new Error(`Legacy shell failed: ${r.status}`);
      return r.text();
    }),
    ...STYLES.map(styleReady),
    // Fetched ahead so the scripts execute back to back.
    ...SCRIPTS.map(prepareScript),
    // hub-app.js reads the signed-in person and its data from browser storage as it loads.
    prepareSession(),
  ]);
  if (!document.getElementById("shell")) {
    document.body.insertAdjacentHTML("afterbegin", shell);
  }
  await runScriptsLikeParser();
}

export function loadLegacy(): Promise<void> {
  window.__ehLegacyLoad ??= start();
  return window.__ehLegacyLoad;
}
