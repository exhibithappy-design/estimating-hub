// Data health (Alex, Dec 13 2026): the counts, and the rule that an accepted report goes into
// the draft rate card only. Run against the server copy of the prototype's own script, the
// same functions the page and the MCP tools call.
import { beforeAll, describe, expect, it } from "vitest";

import { startEngine, type HubEngine } from "../lib/mcp/engine";

const TODAY = "2026-11-06";
type Item = { sku: string; cat: string; cost: number; retail: number; owned: number; hrs: number | null };
type Card = { inventory: Item[]; letters: { name: string; check?: string }[] } & Record<string, unknown>;

let e: HubEngine;
beforeAll(async () => {
  // Proposal names live in the Hub since Dec 22 2026: one reviewed for #A, one for an item that does not exist.
  e = await startEngine(TODAY, {
    "eh-pnames": JSON.stringify({
      "#A": { name: "Client name for A", sku: "#A", src: "glossary" },
      "#Z": { name: "No such item", sku: "#Z", src: "glossary" },
    }),
  });
});

const item = (sku: string, o: Partial<Item>): Item & { name: string } => ({
  sku,
  name: `Item ${sku}`,
  cat: "Exhibit",
  cost: 10,
  retail: 100,
  owned: 2,
  hrs: 0.5,
  ...o,
});
const card = {
  inventory: [
    item("#A", { hrs: null }), // owned and priced, no hours
    item("#B", { hrs: null, owned: 0 }), // not owned
    item("#C", { hrs: null, cost: 0, retail: 0 }), // not priced
    item("#D", { cat: "Constru", cost: 0, retail: 0 }), // the Hub prices Constru itself
    item("#E", {}),
    item("#F", { hrs: 0 }),
  ],
  freight_lanes: [
    { city: "No date", updated: null },
    { city: "91 days", updated: "2026-08-07" },
    { city: "90 days", updated: "2026-08-08" },
  ],
  letters: [
    { name: "PVC", check: "Check it against the detailing minimum. [VERIFY minimum]" },
    { name: "Acrylic", check: "Minimum stroke 1/4 inch." },
  ],
};
const ids = (rows: { id: string }[] | undefined): string[] => (rows ?? []).map((r) => r.id);

describe("Data health counts", () => {
  it("counts owned, priced items with 0 install hours", () => {
    expect(ids(e.dhLists(card, TODAY)["hrs"])).toEqual(["#A", "#F"]);
  });

  it("counts items with no cost or retail and leaves out Constru", () => {
    expect(ids(e.dhLists(card, TODAY)["price"])).toEqual(["#C"]);
  });

  it("counts freight lanes with no quote date or a quote older than 90 days", () => {
    expect(ids(e.dhLists(card, TODAY)["freight"])).toEqual(["No date", "91 days"]);
  });

  it("counts 3D letter rows whose detailing minimum is still marked [VERIFY]", () => {
    expect(ids(e.dhLists(card, TODAY)["letters"])).toEqual(["PVC"]);
  });

  it("counts items whose proposal name is not reviewed, and reviewed names with no matching item", () => {
    const lists = e.dhLists(card, TODAY);
    expect(ids(lists["noname"])).toEqual(["#B", "#C", "#D", "#E", "#F"]);
    expect(ids(lists["orphan"])).toEqual(["#Z"]);
  });

  it("matches the published rate card, counted separately", () => {
    const rc = e.published() as Card;
    const lists = e.dhLists();
    const none = (v: unknown): boolean => v == null || v === "" || Number(v) === 0;
    expect(lists["hrs"]?.length).toBe(
      rc.inventory.filter((i) => i.owned > 0 && i.retail > 0 && none(i.hrs)).length,
    );
    expect(lists["price"]?.length).toBe(
      rc.inventory.filter((i) => i.cat !== "Constru" && (none(i.cost) || none(i.retail))).length,
    );
    expect(lists["letters"]?.length).toBe(
      rc.letters.filter((l) => (l.check ?? "").includes("[VERIFY")).length,
    );
    const health = e.dataHealth({}) as { counts: { key: string; count: number }[] };
    expect(health.counts.find((c) => c.key === "no_install_hours")?.count).toBe(lists["hrs"]?.length);
  });

  it("lists the top gaps with the most job lines hit first", () => {
    const top = (e.dataHealth({ limit: 50 }) as { top_gaps: { job_lines_hit: number }[] }).top_gaps;
    const hits = top.map((t) => t.job_lines_hit);
    expect(hits).toEqual([...hits].sort((a, b) => b - a));
    expect(hits.every((n) => n > 0)).toBe(true);
  });
});

describe("An accepted data gap report", () => {
  it("is written to the draft rate card only, never the published one", () => {
    const gap = e.dhLists()["hrs"]?.[0];
    if (!gap) throw new Error("the seed rate card has no install-hour gap");
    const find = (rc: unknown): Item | undefined =>
      (rc as Card).inventory.find((i) => i.sku === gap.id);
    const published = JSON.stringify(e.published());
    const plan = e.dhPlan({ rc_table: "inventory", field: "hrs", item: gap.id }, "0.5");
    expect(plan.error).toBeUndefined();
    expect(find(e.draft())?.hrs ?? null).toBeNull(); // planning writes nothing
    plan.write?.();
    expect(find(e.draft())?.hrs).toBe(0.5);
    expect(find(e.published())?.hrs ?? null).toBeNull();
    expect(JSON.stringify(e.published())).toBe(published);
    expect(plan.applied).toMatchObject({ table: "inventory", field: "hrs", to: 0.5, added: false });
  });

  it("needs a value above zero, and a letter row that still exists", () => {
    const sku = e.dhLists()["price"]?.[0]?.id ?? "";
    expect(e.dhPlan({ rc_table: "inventory", field: "cost", item: sku }, "0").error).toBeTruthy();
    expect(e.dhPlan({ rc_table: "inventory", field: "cost", item: sku }, "").error).toBeTruthy();
    expect(e.dhPlan({ rc_table: "letters", field: "check", item: "No such letter" }, "x").error).toBeTruthy();
  });
});

describe("Suggested data fixes", () => {
  it("give a reason for each value and never change the rate card", async () => {
    const fresh = await startEngine(TODAY, {});
    const before = JSON.stringify([fresh.draft(), fresh.published()]);
    const out = fresh.suggestFixes(undefined, 25);
    expect(out.suggestions.length).toBeGreaterThan(0);
    expect(out.suggestions.length).toBeLessThanOrEqual(25);
    for (const s of out.suggestions) {
      expect(s.reason.length).toBeGreaterThan(10);
      expect(String(s.value).length).toBeGreaterThan(0);
    }
    expect(JSON.stringify([fresh.draft(), fresh.published()])).toBe(before);
  });
});
