import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, it, expect } from "vitest";
import { loadFailureNotice, loadFailureOf } from "../legacy/storage-rules";

const STORE_KEY = "eh-pw-v3-state-11";
const SOURCE = readFileSync("public/legacy/hub-app.js", "utf8");

/** Runs the prototype with a browser storage that refuses anything over `limit` characters. */
function hub(seed: Record<string, unknown>, limit = Infinity) {
  const store = new Map<string, string>();
  const refused: string[] = [];
  const node = () => ({
    style: {},
    classList: { add() {}, remove() {}, toggle() {} },
    setAttribute() {},
    appendChild() {},
    addEventListener() {},
    querySelectorAll: () => [],
    querySelector: () => null,
    insertAdjacentHTML() {},
  });
  const ctx = createContext({
    console,
    setTimeout,
    clearTimeout,
    setInterval() {
      return 0;
    },
    clearInterval() {},
    navigator: { userAgent: "" },
    location: { hash: "", href: "", search: "" },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (v.length > limit) {
          refused.push(k);
          throw new Error("QuotaExceededError");
        }
        store.set(k, v);
      },
      removeItem: (k: string) => void store.delete(k),
    },
    document: {
      readyState: "loading",
      addEventListener() {},
      removeEventListener() {},
      getElementById: node,
      querySelector: node,
      querySelectorAll: () => [],
      createElement: node,
      body: node(),
      documentElement: node(),
    },
    addEventListener() {},
    removeEventListener() {},
    ...seed,
  });
  (ctx as Record<string, unknown>)["window"] = ctx;
  runInContext(SOURCE, ctx);
  return { run: (s: string) => runInContext(s, ctx), store, refused };
}

/** A saved state as the prototype itself writes it, with one show renamed so it can be told apart. */
function savedState(): string {
  const first = hub({});
  first.run("PROJ[0].show = 'From Lovable Cloud'; saveNow()");
  const saved = first.store.get(STORE_KEY);
  if (!saved) throw new Error("the prototype saved nothing");
  return saved;
}

describe("signed-in state stays in memory", () => {
  const saved = savedState();

  it("load() takes the state handed over in memory, before anything in browser storage", () => {
    const h = hub({ __ehState: saved, __ehCloud: true }, 1000);
    expect(h.run("PROJ[0].show")).toBe("From Lovable Cloud");
    expect(h.run("typeof globalThis.__ehState")).toBe("undefined");
    expect(h.store.has(STORE_KEY)).toBe(false);
  });

  it("saveNow() keeps no browser copy while signed in, and still reports saved", () => {
    const h = hub({ __ehState: saved, __ehCloud: true }, 1000);
    h.run("PROJ[0].show = 'Edited'; saveNow()");
    expect(h.store.has(STORE_KEY)).toBe(false);
    expect(h.refused).not.toContain(STORE_KEY);
    expect(h.run("SAVE.status")).toBe("saved");
  });

  it("signed out, the browser copy is read and written as before", () => {
    const again = hub({});
    again.store.set(STORE_KEY, saved);
    again.run("load()");
    expect(again.run("PROJ[0].show")).toBe("From Lovable Cloud");
    again.run("PROJ[0].show = 'Local edit'; saveNow()");
    expect(JSON.parse(again.store.get(STORE_KEY) ?? "{}").PROJ[0].show).toBe("Local edit");
  });
});

describe("load failure notices", () => {
  it("a timeout, a failed request and a mismatch each have their own message and code", () => {
    expect(loadFailureOf(true)).toBe("timeout");
    expect(loadFailureOf(false)).toBe("request");
    const all = (["timeout", "request", "mismatch"] as const).map(loadFailureNotice);
    expect(all.map((n) => n.code)).toEqual(["EH-TIMEOUT", "EH-REQUEST", "EH-MISMATCH"]);
    expect(new Set(all.map((n) => n.text)).size).toBe(3);
  });
});
