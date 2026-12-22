// The sync's safety net (Alex, Dec 22 2026): a bad download never wipes or changes the
// inventory, and admins are told once. Run against made-up rows; nothing is downloaded.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { EF_HEADERS, EF_TITLE } from "@/lib/exhibitforce-rules";

type Row = Record<string, unknown>;
const db: Record<string, Row[]> = {};
const writes: { table: string; kind: string; row: Row }[] = [];
let sheet: unknown[][] = [];

vi.mock("xlsx", () => ({
  read: () => ({ SheetNames: ["Sheet1"], Sheets: { Sheet1: {} } }),
  utils: { sheet_to_json: () => sheet },
}));
vi.mock("@/integrations/supabase/client.server", () => {
  const from = (table: string) => {
    let rows = [...(db[table] ?? [])];
    const q = {
      select: () => q,
      order: () => q,
      eq: (col: string, value: unknown) => {
        rows = rows.filter((r) => r[col] === value);
        return q;
      },
      maybeSingle: () => Promise.resolve({ data: rows[0] ?? null, error: null }),
      insert: (row: Row) => {
        writes.push({ table, kind: "insert", row });
        (db[table] ??= []).push(row);
        return Promise.resolve({ error: null });
      },
      upsert: (row: Row) => {
        writes.push({ table, kind: "upsert", row });
        db[table] = [...(db[table] ?? []).filter((r) => r["key"] !== row["key"]), row];
        return Promise.resolve({ error: null });
      },
      update: (row: Row) => {
        writes.push({ table, kind: "update", row });
        return q;
      },
      then: (done: (v: { data: Row[]; error: null }) => unknown) =>
        Promise.resolve({ data: rows, error: null }).then(done),
    };
    return q;
  };
  return {
    supabaseAdmin: {
      from,
      storage: { from: () => ({ upload: () => Promise.resolve({ error: null }) }) },
    },
  };
});

const { syncExhibitForce } = await import("@/lib/exhibitforce.server");
const bytes = new Uint8Array(600);
const good = (rows: unknown[][]): unknown[][] => [
  [EF_TITLE, "", "", "", "", "", "", "", "", 46378, ""],
  [...EF_HEADERS],
  ...rows,
  ["", "", "", "", "", "", "", "", "Grand Totals:", 0, 0],
];
const item = (sku: string, qty = 1, cost = 10, retail = 100) =>
  [qty, sku, `Item ${sku}`, "Exhibit Solutions", "Demo", "", "", cost, retail, 0, 0];
const card = (): Row => ({
  id: "r1",
  version: "2026.12",
  status: "published",
  updated_at: "2026-12-12T00:00:00Z",
  meta: null,
  doc: {
    labor: [{ role: "Showroom", cost: 45 }],
    inventory: [{ sku: "#A", name: "Item A", cat: "Exhibit", cost: 10, retail: 100, owned: 1, hrs: 2 }],
  },
});
const cardWrites = () => writes.filter((w) => w.table === "rate_cards");
const notices = () => writes.filter((w) => w.table === "notifications");

beforeEach(() => {
  for (const k of Object.keys(db)) delete db[k];
  writes.length = 0;
  db["rate_cards"] = [card()];
});

describe("a bad download never changes the inventory", () => {
  it("changed headings: nothing is written to the rate card, and admins get one notice", async () => {
    sheet = good([item("A")]);
    sheet[1] = ["Qty", "Item Number"];
    const first = await syncExhibitForce(null, { bytes });
    const second = await syncExhibitForce(null, { bytes });
    expect(first.ok).toBe(false);
    expect(first.problem).toBe("The column headings in the file have changed.");
    expect(second.ok).toBe(false);
    expect(cardWrites()).toEqual([]);
    expect(notices()).toHaveLength(1);
    expect(String((notices()[0]?.row["doc"] as Row)["text"])).toContain(
      "ExhibitForce inventory sync failed. Inventory may be out of date.",
    );
  });
  it("a file that is not the export: nothing changes", async () => {
    sheet = [["<html>Sign in</html>"]];
    const out = await syncExhibitForce(null, { bytes });
    expect(out.problem).toBe("The download was not the expected Excel file.");
    expect(cardWrites()).toEqual([]);
  });
  it("over 10% fewer items than the last good sync: nothing changes", async () => {
    db["sync_state"] = [{ key: "exhibitforce", doc: { ok: true, items: 100 } }];
    sheet = good([item("A")]);
    const out = await syncExhibitForce(null, { bytes });
    expect(out.problem).toBe("The file lists over 10% fewer items than the last good sync.");
    expect(cardWrites()).toEqual([]);
  });
  it("a dry run reports and writes nothing at all", async () => {
    sheet = good([item("A", 5), item("B")]);
    const out = await syncExhibitForce(null, { bytes, dry: true });
    expect(out).toMatchObject({ ok: true, dry: true, items: 2, matched: 1, added: 1, owned: 1 });
    expect(writes).toEqual([]);
  });
});

describe("a good file", () => {
  it("owned counts and new items go into the published card as it stands; no new version", async () => {
    sheet = good([item("A", 5), item("B")]);
    const out = await syncExhibitForce({ id: "u1", name: "Alex Lancuba" }, { bytes });
    expect(out).toMatchObject({ ok: true, version: null, added: 1, owned: 1 });
    const [w] = cardWrites();
    expect(w?.kind).toBe("update");
    const doc = w?.row["doc"] as { labor: unknown; inventory: Row[] };
    expect(doc.labor).toEqual([{ role: "Showroom", cost: 45 }]);
    expect(doc.inventory[0]).toMatchObject({ sku: "#A", owned: 5, hrs: 2, cost: 10 });
    expect(writes.find((x) => x.table === "audit_log")?.row["tool"]).toBe("ExhibitForce sync");
  });
  it("a cost or retail change publishes a new version and leaves the published card alone", async () => {
    sheet = good([item("A", 1, 12, 120)]);
    const out = await syncExhibitForce(null, { bytes });
    expect(out.version).toMatch(/^\d{4}\.\d{2}(\.\d+)?$/);
    const [w] = cardWrites();
    expect(w?.kind).toBe("insert");
    expect(w?.row["status"]).toBe("published");
    expect(String(w?.row["note"])).toContain("#A cost $10.00 to $12.00");
    expect((w?.row["doc"] as { inventory: Row[] }).inventory[0]).toMatchObject({ cost: 12, retail: 120, hrs: 2 });
  });
  it("nothing changed: only the synced time is written", async () => {
    sheet = good([item("A", 1)]);
    db["rate_cards"] = [
      { ...card(), doc: { inventory: [{ sku: "#A", name: "Item A", cat: "Exhibit Solutions", sub: "Demo", color: "", loc: "", cost: 10, retail: 100, owned: 1, hrs: 2 }] } },
    ];
    const out = await syncExhibitForce(null, { bytes });
    expect(out.changed).toBe(false);
    expect(writes.map((w) => w.table)).toEqual(["sync_state"]);
  });
});
