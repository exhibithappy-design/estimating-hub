// The ExhibitForce inventory sync (Alex, Dec 22 2026). Expected values come from his brief:
// how rows become inventory, what the Hub keeps, and when a download is refused.
import { describe, expect, it } from "vitest";

import {
  EF_HEADERS,
  EF_TITLE,
  EfError,
  checkCount,
  efDue,
  efShouldNotify,
  mergeInventory,
  nextVersion,
  priceNote,
  readExport,
  type InvItem,
} from "@/lib/exhibitforce-rules";
import { packInventories, sampleRCS, savedCard, stockRCS } from "@/legacy/storage-rules";

const row = (qty: number, sku: string, name: string, cat = "Exhibit Solutions", cost = 10, retail = 100, loc = "") =>
  [qty, sku, name, cat, "Demo Stations", "", loc, cost, retail, 0, 0];
const sheet = (...rows: unknown[][]) => [
  [EF_TITLE, "", "", "", "", "", "", "", "", 46378, ""],
  [...EF_HEADERS],
  ...rows,
  ["", "", "", "", "", "", "", "", "Grand Totals:", 0, 0],
  [],
  ["Exhibit Solutions", 999, 99],
];
const check = (fn: () => unknown): string => {
  try {
    fn();
  } catch (e) {
    return e instanceof EfError ? e.check : "other";
  }
  return "passed";
};
const hub = (sku: string, more: Partial<InvItem> = {}): InvItem => ({
  sku,
  name: "Old name",
  cat: "Exhibit",
  cost: 10,
  retail: 100,
  owned: 2,
  hrs: 1.5,
  ...more,
});

describe("reading the ExhibitForce file", () => {
  it("reads items up to Grand Totals and keeps the Hub's # form", () => {
    const r = readExport(sheet(row(2, "DS-1", "Demo"), row(3, " #ds-2 ", "Other")));
    expect(r.exported).toBe("2026-12-22");
    expect(r.items.map((i) => i.sku)).toEqual(["#DS-1", "#ds-2"]);
    expect(r.items.map((i) => i.key)).toEqual(["#DS-1", "#DS-2"]);
  });
  it("stops and changes nothing when a heading changed", () => {
    const bad = sheet(row(1, "A", "A"));
    bad[1] = [...EF_HEADERS.slice(0, 8), "Retail Price", "Total Cost", "Total Retail"];
    expect(check(() => readExport(bad))).toBe("headers");
    expect(check(() => readExport([["<html>Sign in</html>"]]))).toBe("file");
  });
  it("adds the quantities of a repeated item number, prices it from the row that is not $0, and keeps every location", () => {
    const r = readExport(sheet(row(4, "A-1", "A", "BeMatrix", 9, 90, "53C"), row(2, "a-1", "A copy", "BeMatrix", 0, 0, "12A")));
    expect(r.items).toHaveLength(1);
    expect(r.items[0]).toMatchObject({ owned: 6, cost: 9, retail: 90, loc: "53C, 12A", name: "A" });
    expect(r.duplicates).toHaveLength(1);
  });
  it("takes the higher price when both rows are priced and differ, and says so", () => {
    const r = readExport(sheet(row(1, "A-1", "A", "X", 9, 90), row(1, "A-1", "A", "X", 12, 80)));
    expect(r.items[0]).toMatchObject({ cost: 12, retail: 90 });
    expect(r.duplicates[0]?.detail).toContain("prices differ");
  });
  it("counts a negative quantity as 0 and lists it", () => {
    const r = readExport(sheet(row(-4, "BM-BP", "Base plate")));
    expect(r.items[0]?.owned).toBe(0);
    expect(r.negative).toHaveLength(1);
  });
  it("skips rows with no item number and lists them", () => {
    const r = readExport(sheet(row(2, "", "Monitor Mount"), row(1, "A", "A")));
    expect(r.items).toHaveLength(1);
    expect(r.noNumber.map((x) => x.name)).toEqual(["Monitor Mount"]);
  });
  it("refuses a file with over 10% fewer items than the last good sync", () => {
    expect(check(() => checkCount(4216, 3794))).toBe("count");
    expect(check(() => checkCount(4216, 3795))).toBe("passed");
    expect(check(() => checkCount(null, 5))).toBe("passed");
  });
});

describe("bringing the Hub's inventory in line", () => {
  const ef = readExport(
    sheet(row(5, "A", "New name", "Exhibit Solutions", 12, 120, "4B"), row(1, "NEW", "Brand new"), row(3, "C-1", "Client thing", "Client Specific", 0, 0)),
  ).items;
  it("keeps install hours and notes, follows ExhibitForce for the rest", () => {
    const m = mergeInventory([hub("#A", { note: "admin note" })], ef, true);
    expect(m.inventory[0]).toMatchObject({ sku: "#A", name: "New name", cat: "Exhibit Solutions", sub: "Demo Stations", loc: "4B", owned: 5, cost: 12, retail: 120, hrs: 1.5, note: "admin note" });
  });
  it("never changes cost or retail on a published card, but reports each change", () => {
    const m = mergeInventory([hub("#A")], ef, false);
    expect(m.inventory[0]).toMatchObject({ cost: 10, retail: 100, owned: 5 });
    expect(m.prices).toEqual([
      { sku: "#A", name: "New name", field: "cost", from: 10, to: 12 },
      { sku: "#A", name: "New name", field: "retail", from: 100, to: 120 },
    ]);
    expect(priceNote(m.prices)).toContain("#A cost $10.00 to $12.00");
  });
  it("ExhibitForce's price is the source of truth, a $0 included (Alex, Dec 22)", () => {
    const zero = readExport(sheet(row(1, "A", "A", "X", 0, 0))).items;
    expect(mergeInventory([hub("#A")], zero, true).inventory[0]).toMatchObject({ cost: 0, retail: 0 });
  });
  it("adds new items with no install hours and tags client-owned property", () => {
    const m = mergeInventory([hub("#A")], ef, false);
    expect(m.added).toEqual(["#NEW", "#C-1"]);
    expect(m.inventory.find((i) => i.sku === "#NEW")).toMatchObject({ hrs: null, owned: 1 });
    expect(m.inventory.find((i) => i.sku === "#C-1")?.client).toBe(true);
  });
  it("never deletes an item ExhibitForce dropped: it is marked, and unmarked if it comes back", () => {
    const m = mergeInventory([hub("#A"), hub("#OLD")], ef, false);
    const old = m.inventory.find((i) => i.sku === "#OLD");
    expect(old).toMatchObject({ gone: true, hrs: 1.5, retail: 100, cat: "Exhibit Solutions" });
    expect(m.gone).toEqual(["#OLD"]);
    const back = mergeInventory([hub("#A", { gone: true })], ef, false);
    expect(back.inventory[0]?.gone).toBeUndefined();
    expect(back.returned).toEqual(["#A"]);
  });
  it("writes nothing when nothing changed", () => {
    const once = mergeInventory([hub("#A")], ef, true).inventory;
    const again = mergeInventory(once, ef, true);
    expect(again.changed).toBe(false);
    expect(again.prices).toEqual([]);
  });
  it("names the next version as the app's Publish does", () => {
    expect(nextVersion(["2026.11"], "2026-12-22")).toBe("2026.12");
    expect(nextVersion(["2026.11", "2026.12"], "2026-12-22")).toBe("2026.12.2");
    expect(nextVersion(["2026.12", "2026.12.2"], "2026-12-22")).toBe("2026.12.3");
  });
});

describe("when it runs", () => {
  const at = (iso: string) => new Date(iso);
  it("runs on Monday at 5:00 AM Pacific, winter and summer, and at no other time", () => {
    expect(efDue(at("2026-12-28T13:00:30Z"), null)).toBe("run"); // PST
    expect(efDue(at("2026-07-06T12:00:30Z"), null)).toBe("run"); // PDT
    expect(efDue(at("2026-12-28T12:00:30Z"), null)).toBeNull();
    expect(efDue(at("2026-12-29T13:00:30Z"), null)).toBeNull(); // Tuesday
  });
  it("tries once more an hour later after a failure, then waits", () => {
    const failed = { ok: false, failed_at: "2026-12-28T13:00:40Z", retried: false };
    expect(efDue(at("2026-12-28T14:00:30Z"), failed)).toBe("retry");
    expect(efDue(at("2026-12-28T14:00:30Z"), { ...failed, retried: true })).toBeNull();
    expect(efDue(at("2026-12-28T14:00:30Z"), { ok: true })).toBeNull();
  });
  it("tells admins once per run of failures", () => {
    expect(efShouldNotify({ ok: true })).toBe(true);
    expect(efShouldNotify({ ok: false })).toBe(false);
  });
});

describe("the sample set keeps its own inventory", () => {
  const make = () => {
    const old = [{ sku: "#S" }];
    const live = [{ sku: "#S" }, { sku: "#L" }];
    return {
      old,
      live,
      RCS: {
        versions: [
          { v: "2026.12", data: { inventory: old, labor: [] } },
          { v: "2026.12.2", data: { inventory: live, labor: [] } },
        ],
        draft: { inventory: structuredClone(live), labor: [] },
        log: [],
      } as Record<string, unknown>,
    };
  };
  const inv = (RCS: Record<string, unknown>, i: number) =>
    ((RCS["versions"] as { data: { inventory: unknown[] } }[])[i]?.data.inventory ?? []).length;
  it("shows the sample inventory on the sample set and the live one back on live", () => {
    const { RCS } = make();
    stockRCS(RCS, "sample", "2026.12");
    expect(inv(RCS, 1)).toBe(1);
    expect((RCS["draft"] as { inventory: unknown[] }).inventory).toHaveLength(1);
    stockRCS(RCS, "live", "2026.12");
    expect(inv(RCS, 1)).toBe(2);
  });
  it("always saves a rate card with the live inventory, even one made while sample data showed", () => {
    const { RCS } = make();
    stockRCS(RCS, "sample", "2026.12");
    const draft = RCS["draft"] as Record<string, unknown>;
    expect((savedCard(RCS, draft, "sample", "2026.12")["inventory"] as unknown[]).length).toBe(2);
    expect(JSON.stringify(draft)).not.toContain("#L"); // the live list is not copied into browser storage
    const discarded = JSON.parse(JSON.stringify(draft)) as Record<string, unknown>;
    RCS["draft"] = discarded;
    expect((savedCard(RCS, discarded, "sample", "2026.12")["inventory"] as unknown[]).length).toBe(2);
  });
  it("gives the server the sample set's view without touching the card before the sync", () => {
    const { RCS, old } = make();
    sampleRCS(RCS, "2026.12");
    expect(inv(RCS, 1)).toBe(1);
    expect(inv(RCS, 0)).toBe(old.length);
  });
  it("stores a later card as the rows that differ from the one before", () => {
    const base = Array.from({ length: 50 }, (_, i) => ({ sku: `#${i}`, owned: 1 }));
    const next = base.map((r, i) => (i === 3 ? { ...r, owned: 9 } : r)).concat([{ sku: "#new", owned: 1 }]);
    const packed = packInventories({ versions: [{ v: "a", data: { inventory: base } }, { v: "b", data: { inventory: next } }], draft: { inventory: next } });
    const b = (packed["versions"] as { data: { inventory: { ch: unknown[]; add: unknown[] } } }[])[1]?.data.inventory;
    expect(b?.ch).toHaveLength(1);
    expect(b?.add).toHaveLength(1);
  });
});
