// The Hub's visual finish (Alex, Dec 22 2026): signed-in Hub only, styling only, no blur on tables.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("public/legacy/hub-3.css", "utf8");
const start = css.indexOf("/* ==== EH-POLISH START ====");
const end = css.indexOf("==== EH-POLISH END ==== */");
const block = css.slice(start, end).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[\s\S]*?\*\//, "");
const rules = [...block.replace(/@media[^{]*\{/g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
  selectors: (m[1] ?? "").split(/,(?![^()]*\))/).map((s) => s.trim()).filter(Boolean),
  body: m[2] ?? "",
}));

describe("Hub visual finish", () => {
  it("is present and has rules", () => {
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    expect(rules.length).toBeGreaterThan(40);
  });

  it("applies only to the signed-in Hub, never the sign-in screen or public pages", () => {
    const loose = rules.flatMap((r) => r.selectors).filter((s) => !/^(html\.ehx:not\(\.authon\)|:where\(\.ehx:not\(\.authon\)\))/.test(s));
    expect(loose).toEqual([]);
    expect(readFileSync("public/legacy/hub-app.js", "utf8")).toContain("document.documentElement.classList.add('ehx')");
    expect(readFileSync("src/legacy/public.ts", "utf8")).not.toContain("ehx");
  });

  it("changes styling only: no size, spacing or position that could move an element", () => {
    const moving = /(^|;|\s)(width|height|min-width|max-width|min-height|max-height|padding[a-z-]*|margin[a-z-]*|gap|font-size|line-height|letter-spacing|display|top|left|right|bottom|grid[a-z-]*|flex[a-z-]*|border-width|border)\s*:/;
    const offenders = rules.filter((r) => !r.selectors.every((s) => s.endsWith("body::before"))).filter((r) => moving.test(r.body)).map((r) => r.selectors.join(","));
    expect(offenders).toEqual([]);
  });

  it("keeps blur off tables, long lists and the full-screen rate card", () => {
    const blurred = rules.filter((r) => /backdrop-filter:\s*blur/.test(r.body)).flatMap((r) => r.selectors).join(" ");
    expect(blurred).not.toMatch(/\.tw|\.card|\.qboard|\.qgrp|table|\.invlay/);
    const solid = rules.find((r) => r.selectors.some((s) => s.includes(".modal:is(.rcm,.rcm2,.xl)")));
    expect(solid?.body).toContain("backdrop-filter:none");
  });
});
