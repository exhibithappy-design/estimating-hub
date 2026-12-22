// ExhibitForce is where the rental inventory comes from. These are the rules for reading its
// weekly Excel export and bringing the Hub's inventory in line. Pure: no network, no database.
// The Hub only ever reads the export. Install hours, proposal names and notes stay the Hub's.

export const EF_TOOL = "ExhibitForce sync";
export const EF_STATE_KEY = "exhibitforce";
export const EF_FAILED = "ExhibitForce inventory sync failed. Inventory may be out of date.";
export const EF_TITLE = "Steelhead Productions Rental Inventory";
export const EF_HEADERS = [
  "Qty",
  "Item#",
  "Item Name",
  "Category",
  "Sub-Category",
  "Color",
  "Location",
  "Cost",
  "Retail",
  "Total Cost",
  "Total Retail",
] as const;
/** Client-owned property: kept, tagged, and left out of the default view and every suggestion. */
export const EF_CLIENT_CATS = ["Client Specific", "Client Items"];
/** A sync that would lose more than this share of the items is refused. */
export const EF_MAX_DROP = 0.1;

export type EfCheck = "download" | "token" | "file" | "headers" | "count" | "save";
export class EfError extends Error {
  check: EfCheck;
  constructor(check: EfCheck, message: string) {
    super(message);
    this.check = check;
  }
}
/** What an admin reads when a check fails. Never the link, never the token. */
export const EF_CHECKS: Record<EfCheck, string> = {
  download: "The file could not be downloaded.",
  token: "ExhibitForce refused the access token.",
  file: "The download was not the expected Excel file.",
  headers: "The column headings in the file have changed.",
  count: "The file lists over 10% fewer items than the last good sync.",
  save: "The inventory could not be saved.",
};

type Row = Record<string, unknown>;
export interface InvItem extends Row {
  sku: string;
  name: string;
  cat: string;
  cost: number;
  retail: number;
  owned: number | null;
  hrs: number | null;
  sub?: string;
  color?: string;
  loc?: string;
  /** Client-owned property. */
  client?: boolean;
  /** No longer in ExhibitForce. Kept, because older versions price from it. */
  gone?: boolean;
}
export interface EfItem {
  key: string;
  sku: string;
  name: string;
  cat: string;
  sub: string;
  color: string;
  loc: string;
  owned: number;
  cost: number;
  retail: number;
}
export interface EfIssue {
  sku: string;
  name: string;
  cat: string;
  detail: string;
}
export interface EfRead {
  exported: string | null;
  rows: number;
  items: EfItem[];
  duplicates: EfIssue[];
  negative: EfIssue[];
  noNumber: EfIssue[];
}

const text = (v: unknown): string =>
  typeof v === "number"
    ? Number.isInteger(v)
      ? String(v)
      : String(v)
    : String(v ?? "").trim();
const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(String(v ?? "").replace(/[$,\s]/g, ""));
  return Number.isFinite(n) ? n : 0;
};
const cents = (n: number): number => Math.round(n * 100) / 100;
/** The Hub's way of comparing item numbers, with the "#" it keeps in front. */
export const efKey = (raw: unknown): string => {
  const s = String(raw ?? "")
    .replace(/\s+/g, "")
    .toUpperCase()
    .replace(/^#+/, "");
  return s ? `#${s}` : "";
};
const hubSku = (raw: string): string => `#${raw.trim().replace(/^#+/, "").trim()}`;
/** An Excel serial date as YYYY-MM-DD. */
export const excelDate = (v: unknown): string | null => {
  if (typeof v !== "number" || !(v > 20000) || !(v < 80000)) return null;
  return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10);
};
const money = (n: number): string => `$${cents(n).toFixed(2)}`;

/** The sheet's rows as items. Throws an EfError when the file is not the export we expect. */
export function readExport(sheet: unknown[][]): EfRead {
  const title = sheet[0] ?? [];
  if (text(title[0]) !== EF_TITLE)
    throw new EfError("file", "The first row is not the rental inventory title.");
  const head = (sheet[1] ?? []).map(text);
  if (head.length < EF_HEADERS.length || EF_HEADERS.some((h, i) => head[i] !== h))
    throw new EfError("headers", "Row 2 does not hold the expected column headings.");
  if (head.slice(EF_HEADERS.length).some(Boolean))
    throw new EfError("headers", "Row 2 holds columns the Hub does not know.");
  const end = sheet.findIndex((r, i) => i > 1 && r.some((c) => /^Grand Totals:/i.test(text(c))));
  if (end < 0) throw new EfError("file", 'The file has no "Grand Totals:" row.');

  const groups = new Map<string, { sku: string; rows: Omit<EfItem, "key" | "sku">[] }>();
  const negative: EfIssue[] = [];
  const noNumber: EfIssue[] = [];
  let rows = 0;
  for (const r of sheet.slice(2, end)) {
    if (!r.some((c) => text(c))) continue;
    rows++;
    const name = text(r[2]);
    const cat = text(r[3]);
    const key = efKey(r[1]);
    if (!key) {
      noNumber.push({ sku: "", name, cat, detail: `Qty ${num(r[0])}` });
      continue;
    }
    let owned = num(r[0]);
    if (owned < 0) {
      negative.push({ sku: hubSku(text(r[1])), name, cat, detail: `Qty ${owned}, counted as 0` });
      owned = 0;
    }
    const g = groups.get(key) ?? { sku: hubSku(text(r[1])), rows: [] };
    g.rows.push({
      name,
      cat,
      sub: text(r[4]),
      color: text(r[5]),
      loc: text(r[6]),
      owned,
      cost: cents(num(r[7])),
      retail: cents(num(r[8])),
    });
    groups.set(key, g);
  }
  if (!groups.size) throw new EfError("file", "The file lists no items.");

  const items: EfItem[] = [];
  const duplicates: EfIssue[] = [];
  for (const [key, g] of groups) {
    const priced = g.rows.filter((x) => x.cost > 0 || x.retail > 0);
    const lead = priced[0] ?? g.rows[0];
    if (!lead) continue;
    const cost = priced.length ? Math.max(...priced.map((x) => x.cost)) : 0;
    const retail = priced.length ? Math.max(...priced.map((x) => x.retail)) : 0;
    const locs = [...new Set(g.rows.map((x) => x.loc).filter(Boolean))];
    if (g.rows.length > 1) {
      const differ = priced.some((x) => x.cost !== cost || x.retail !== retail);
      duplicates.push({
        sku: g.sku,
        name: lead.name,
        cat: lead.cat,
        detail:
          `${g.rows.length} rows, quantities ${g.rows.map((x) => x.owned).join(" + ")}` +
          (differ ? `; prices differ, took cost ${money(cost)} and retail ${money(retail)}` : ""),
      });
    }
    items.push({
      key,
      sku: g.sku,
      name: lead.name,
      cat: lead.cat,
      sub: lead.sub,
      color: [...new Set(g.rows.map((x) => x.color).filter(Boolean))].join(", "),
      loc: locs.join(", "),
      owned: g.rows.reduce((a, x) => a + x.owned, 0),
      cost,
      retail,
    });
  }
  return { exported: excelDate(title[9]), rows, items, duplicates, negative, noNumber };
}

/** Refuses a file that lists far fewer items than the last good sync. */
export function checkCount(previous: number | null, now: number): void {
  if (previous && previous > 0 && now < previous * (1 - EF_MAX_DROP))
    throw new EfError("count", `The file lists ${now} items; the last good sync had ${previous}.`);
}

export interface PriceChange {
  sku: string;
  name: string;
  field: "cost" | "retail";
  from: number;
  to: number;
}
export interface Merge {
  inventory: InvItem[];
  matched: number;
  added: string[];
  gone: string[];
  returned: string[];
  owned: number;
  cost: number;
  retail: number;
  /** Name, category, sub-category, color or location. */
  details: number;
  prices: PriceChange[];
  changed: boolean;
}

/** Which ExhibitForce category most of each old Hub category's items moved to. */
export function categoryMap(hub: InvItem[], ef: EfItem[]): Record<string, string> {
  const by = new Map(ef.map((i) => [i.key, i.cat]));
  const tally: Record<string, Record<string, number>> = {};
  for (const h of hub) {
    const to = by.get(efKey(h.sku));
    const from = String(h["cat0"] ?? h.cat ?? "");
    if (!to || !from) continue;
    const t = (tally[from] ??= {});
    t[to] = (t[to] ?? 0) + 1;
  }
  const out: Record<string, string> = {};
  for (const [from, t] of Object.entries(tally)) {
    const top = Object.entries(t).sort((a, b) => b[1] - a[1])[0];
    if (top) out[from] = top[0];
  }
  return out;
}

const same = (a: unknown, b: unknown): boolean => (a ?? "") === (b ?? "");

/**
 * One rate card's inventory brought in line with the export. Owned counts, names, categories,
 * colors, locations and new items always follow ExhibitForce. Cost and retail follow it only
 * when `prices` is true (a new rate card version, or the draft); a published card keeps its own.
 * Install hours and anything else the Hub added are never touched. Nothing is ever removed.
 */
export function mergeInventory(
  hub: InvItem[],
  ef: EfItem[],
  prices: boolean,
  cats: Record<string, string> = categoryMap(hub, ef),
): Merge {
  const by = new Map(ef.map((i) => [i.key, i]));
  const seen = new Set<string>();
  const out: Merge = {
    inventory: [],
    matched: 0,
    added: [],
    gone: [],
    returned: [],
    owned: 0,
    cost: 0,
    retail: 0,
    details: 0,
    prices: [],
    changed: false,
  };
  for (const h of hub) {
    const key = efKey(h.sku);
    const e = seen.has(key) ? undefined : by.get(key);
    if (!e) {
      // Not in ExhibitForce any more: kept as it is, marked, and filed under today's category.
      const cat = cats[String(h.cat ?? "")] ?? h.cat;
      if (!h.gone) out.gone.push(h.sku);
      if (!h.gone || h.cat !== cat) out.changed = true;
      out.inventory.push({ ...h, cat, gone: true });
      continue;
    }
    seen.add(key);
    out.matched++;
    const next: InvItem = { ...h };
    if (h.gone) {
      delete next.gone;
      out.returned.push(h.sku);
      out.changed = true;
    }
    if ((h.owned ?? null) !== e.owned) {
      next.owned = e.owned;
      out.owned++;
      out.changed = true;
    }
    const client = EF_CLIENT_CATS.includes(e.cat);
    if (
      !same(h.name, e.name) ||
      !same(h.cat, e.cat) ||
      !same(h.sub, e.sub) ||
      !same(h.color, e.color) ||
      !same(h.loc, e.loc) ||
      Boolean(h.client) !== client
    ) {
      next.name = e.name;
      next.cat = e.cat;
      next.sub = e.sub;
      next.color = e.color;
      next.loc = e.loc;
      if (client) next.client = true;
      else delete next.client;
      out.details++;
      out.changed = true;
    }
    for (const f of ["cost", "retail"] as const) {
      const from = cents(Number(h[f]) || 0);
      if (from === e[f]) continue;
      out[f]++;
      out.prices.push({ sku: h.sku, name: e.name, field: f, from, to: e[f] });
      if (prices) {
        next[f] = e[f];
        out.changed = true;
      }
    }
    out.inventory.push(next);
  }
  for (const e of ef) {
    if (seen.has(e.key)) continue;
    out.added.push(e.sku);
    out.changed = true;
    out.inventory.push({
      sku: e.sku,
      name: e.name,
      cat: e.cat,
      cost: e.cost,
      retail: e.retail,
      owned: e.owned,
      hrs: null,
      sub: e.sub,
      color: e.color,
      loc: e.loc,
      ...(EF_CLIENT_CATS.includes(e.cat) ? { client: true } : {}),
    });
  }
  return out;
}

/** The next rate card version name, as the app's own Publish names it ("2026.12", "2026.12.2"). */
export function nextVersion(taken: string[], today: string): string {
  const base = `${today.slice(0, 4)}.${today.slice(5, 7)}`;
  if (!taken.includes(base)) return base;
  for (let n = 2; ; n++) if (!taken.includes(`${base}.${n}`)) return `${base}.${n}`;
}

/** The new version's note: every cost and retail change, item by item. */
export function priceNote(prices: PriceChange[]): string {
  const n = prices.length;
  return (
    `ExhibitForce sync: ${n} cost or retail ${n === 1 ? "change" : "changes"}. ` +
    prices.map((p) => `${p.sku} ${p.field} ${money(p.from)} to ${money(p.to)}`).join("; ")
  );
}

/** Monday 5:00 AM Pacific, and one more try an hour later when that run failed. */
export function efDue(
  now: Date,
  state: { ok?: unknown; failed_at?: unknown; retried?: unknown } | null,
): "run" | "retry" | null {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Los_Angeles",
      weekday: "short",
      hour: "numeric",
      hour12: false,
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  if (parts["weekday"] !== "Mon") return null;
  const hour = Number(parts["hour"]) % 24;
  if (hour === 5) return "run";
  if (hour !== 6 || !state || state.ok !== false || state.retried === true) return null;
  const failed = typeof state.failed_at === "string" ? Date.parse(state.failed_at) : NaN;
  return now.getTime() - failed < 2 * 3600e3 ? "retry" : null;
}

/** Admins hear about a run of failures once, not every time. */
export const efShouldNotify = (previous: { ok?: unknown } | null): boolean =>
  !previous || previous.ok !== false;
