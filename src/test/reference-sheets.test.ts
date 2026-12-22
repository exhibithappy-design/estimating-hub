// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";

const source = readFileSync("src/legacy/storage.ts", "utf8");
const section = source.slice(source.indexOf("const REF_SHEETS"), source.indexOf("/** Every record in memory"));
const javascript = ts.transpileModule(section, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;

function setup(failed = false) {
  const actions: { openRef?: (key: string) => void } = {};
  const sign = vi.fn().mockResolvedValue(failed
    ? { error: new Error("Unavailable"), data: null }
    : { error: null, data: { signedUrl: "https://example.test/reference" } });
  const tab = { location: { href: "" }, close: vi.fn() };
  const open = vi.fn(() => tab);
  const notice = vi.fn();
  new Function("legacy", "db", "window", "document", "notice", `${javascript}\ninstallRefs();`)(
    () => actions, { storage: { from: () => ({ createSignedUrl: sign }) } }, { open }, document, notice,
  );
  return { actions, sign, open, tab, notice };
}

describe("I&D reference downloads", () => {
  it("downloads the complete 2027 workbook without opening an empty tab", async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const { actions, sign, open } = setup();
    actions.openRef?.("nth-degree-selling-conditions-2027");
    await Promise.resolve();
    expect(sign).toHaveBeenCalledWith("nth-degree-selling-conditions-2027.xlsx", 300,
      { download: "Labor_Rates_2027_Selling_Conditions_Worldwide_Final.xlsx" });
    expect(open).not.toHaveBeenCalled();
    expect(click).toHaveBeenCalledOnce();
    expect(document.querySelector("a")).toBeNull();
    click.mockRestore();
  });
  it("still opens the separate 2026 holidays PDF in a tab", async () => {
    const { actions, sign, open, tab } = setup();
    actions.openRef?.("union-holidays-2026");
    expect(open).toHaveBeenCalledOnce();
    await Promise.resolve();
    expect(sign).toHaveBeenCalledWith("union-holidays-2026.pdf", 300, {});
    expect(tab.location.href).toBe("https://example.test/reference");
  });
  it("does not sign arbitrary file names", () => {
    const { actions, sign } = setup();
    actions.openRef?.("../private");
    actions.openRef?.("toString");
    expect(sign).not.toHaveBeenCalled();
  });
  it("reports a failed download without leaving an empty tab", async () => {
    const { actions, notice, open } = setup(true);
    actions.openRef?.("nth-degree-selling-conditions-2027");
    await Promise.resolve();
    expect(notice).toHaveBeenCalledOnce();
    expect(open).not.toHaveBeenCalled();
  });
});