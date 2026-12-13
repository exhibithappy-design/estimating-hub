// Reads Blake's Pre-Estimator Full Audit CSV into plain values. Built against the export of
// job 10809 (ANA Powergen 40x40). Only quantities, sizes, dates and names are taken for the
// workbook; the export's own rates and prices are kept apart, for the gap report only.

export interface PreItem {
  key: string;
  label: string;
  sku: string;
  qty: number;
  shortage: number;
}
export interface PreDay {
  kind: "Install" | "Dismantle";
  date: string;
  hours: number;
  rate: "standard" | "overtime" | "doubletime";
}
export interface PreEstimate {
  city: string | null;
  complexity: string | null;
  doubleDeck: string | null;
  trucks: number | null;
  avTechDays: number | null;
  pickPoints: number | null;
  items: PreItem[];
  av: { key: string; name: string; qty: number }[];
  misc: { key: string; name: string; qty: number }[];
  graphics: { key: string; type: string; sqFt: number }[];
  letters: number;
  flooring: { key: string; material: string; sqFt: number; padRolls: number | null }[];
  furniture: { key: string; vendor: string; name: string; qty: number }[];
  days: PreDay[];
  /** The export's planning prices by category. A reference, never written as a price. */
  summary: { category: string; price: number }[];
  planningTotal: number | null;
}

export const PRE_SECTIONS = [
  "PROJECT ASSUMPTIONS",
  "ESTIMATE SUMMARY",
  "STEELHEAD RENTAL ITEMS",
  "VENDOR / AV ITEMS",
  "RENTAL MISC DETAIL",
  "RENTAL LABOR DETAIL",
  "GRAPHICS DETAIL",
  "FLOORING DETAIL",
  "INLAY DETAIL",
  "FURNITURE DETAIL",
  "TRANSPORTATION DETAIL",
  "I&D DETAIL",
  "MANUAL ENTRIES",
] as const;
const TITLE = "PRE-ESTIMATOR FULL AUDIT EXPORT";

/** RFC 4180 rows: quoted cells, doubled quotes, commas and line breaks inside quotes. */
export function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.map((r) => r.map((c) => c.trim()));
}

const num = (v: string | undefined): number | null => {
  const m = String(v ?? "")
    .replace(/[$,]/g, "")
    .match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
};
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9#.]+/g, "-")
    .replace(/^-|-$/g, "");

/** "#FF-LS-347x228x60 - A      FABRIC_FRAMES" and "BEMATRIX CUSTOM $110 (#BMAF-39.06x95.20)". */
export function skuOf(label: string): string {
  const inParens = label.match(/\((#[^)]+)\)/);
  if (inParens?.[1]) return inParens[1].trim();
  // The item number is everything before the run of spaces that starts the category. A
  // trailing " - A" is part of it: inventory lists such variants as their own items.
  return (label.split(/\s{2,}/)[0] ?? label).trim();
}

/** "1/18/2026 Doubletime Labor 32.00hr; 1/19/2026 Standard Labor 24.99hr" */
export function scheduleDays(text: string, kind: PreDay["kind"]): PreDay[] {
  const out: PreDay[] = [];
  for (const part of text.split(";")) {
    const m = part.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(.+?)\s+([\d.]+)\s*hr/i);
    if (!m) continue;
    const [, mo = "", d = "", y = "", label = "", hrs = ""] = m;
    const rate = /double/i.test(label)
      ? "doubletime"
      : /over/i.test(label)
        ? "overtime"
        : "standard";
    out.push({
      kind,
      date: `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`,
      hours: Number(hrs),
      rate,
    });
  }
  return out;
}

export function parsePreEstimator(text: string): PreEstimate {
  const rows = csvRows(text);
  const titles = new Set<string>(PRE_SECTIONS);
  const sections = new Map<string, string[][]>();
  let current: string[][] | null = null;
  let sawTitle = false;
  for (const r of rows) {
    const first = r[0] ?? "";
    if (first === TITLE) sawTitle = true;
    if (titles.has(first) && r.slice(1).every((c) => !c)) {
      current = [];
      sections.set(first, current);
      continue;
    }
    if (!r.some(Boolean)) {
      current = null;
      continue;
    }
    current?.push(r);
  }
  if (!sawTitle || !sections.has("PROJECT ASSUMPTIONS") || !sections.has("STEELHEAD RENTAL ITEMS"))
    throw new Error(
      'This is not a Pre-Estimator Full Audit export: the title line, "PROJECT ASSUMPTIONS" or "STEELHEAD RENTAL ITEMS" is missing. Nothing was read.',
    );
  // Each section's first row is its column headings.
  const body = (name: string) => (sections.get(name) ?? []).slice(1);
  const want = (name: string, ...heads: string[]) => {
    const head = (sections.get(name) ?? [])[0] ?? [];
    heads.forEach((h, i) => {
      if (sections.has(name) && (head[i] ?? "") !== h)
        throw new Error(
          `The export's "${name}" columns changed: expected "${h}" in column ${i + 1}, found "${head[i] ?? ""}". Nothing was read.`,
        );
    });
  };
  want("PROJECT ASSUMPTIONS", "Assumption", "Value");
  want("STEELHEAD RENTAL ITEMS", "Item / SKU", "Qty in Scene", "Qty Available", "Shortage");
  want("VENDOR / AV ITEMS", "Item", "Qty");
  want("RENTAL MISC DETAIL", "Material", "Qty / Basis");
  want("GRAPHICS DETAIL", "Graphic Type", "Measurement");
  want("FLOORING DETAIL", "Material", "Area", "Unit Cost", "Pad Rolls");
  want("FURNITURE DETAIL", "Vendor", "Category", "Qty");
  want("ESTIMATE SUMMARY", "Category", "Cost / Base", "M/U", "Margin %", "Final Price");

  const assume = new Map(body("PROJECT ASSUMPTIONS").map((r) => [r[0] ?? "", r]));
  const value = (k: string) => assume.get(k)?.[1] || null;
  const avTech = assume.get("AV Tech");
  const avDays =
    avTech && !/^(no|none|not)/i.test(avTech[1] ?? "")
      ? num((avTech[2] ?? "").match(/(\d+)\s*day/)?.[1])
      : null;
  const deck = value("Double Deck");

  const seen = new Map<string, number>();
  const keyed = (prefix: string, label: string) => {
    const base = `pre:${prefix}:${slug(label)}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}:${n}`;
  };
  const closing = /subtotal|total|^new build /i;

  const items: PreItem[] = body("STEELHEAD RENTAL ITEMS")
    .filter((r) => r[0] && !closing.test(r[0]) && (num(r[1]) ?? 0) > 0)
    .map((r) => ({
      key: keyed("items", r[0] ?? ""),
      label: (r[0] ?? "").replace(/\s{2,}/g, " · "),
      sku: skuOf(r[0] ?? ""),
      qty: num(r[1]) ?? 0,
      shortage: num(r[3]) ?? 0,
    }));
  const av = body("VENDOR / AV ITEMS")
    .filter((r) => r[0] && !closing.test(r[0]) && (num(r[1]) ?? 0) > 0)
    .map((r) => ({ key: keyed("av", r[0] ?? ""), name: r[0] ?? "", qty: num(r[1]) ?? 0 }));
  const misc = body("RENTAL MISC DETAIL")
    .filter(
      (r) => r[0] && !closing.test(r[0]) && !/^rental odc$/i.test(r[0]) && (num(r[1]) ?? 0) > 0,
    )
    .map((r) => ({ key: keyed("misc", r[0] ?? ""), name: r[0] ?? "", qty: num(r[1]) ?? 0 }));
  const gRows = body("GRAPHICS DETAIL").filter((r) => r[0] && !closing.test(r[0]));
  const graphics = gRows
    .filter((r) => /sq ft/i.test(r[1] ?? "") && (num(r[1]) ?? 0) > 0)
    .map((r) => ({ key: keyed("gfx", r[0] ?? ""), type: r[0] ?? "", sqFt: num(r[1]) ?? 0 }));
  const letters = num(gRows.find((r) => /dimensional letters/i.test(r[0] ?? ""))?.[1]) ?? 0;
  const flooring = body("FLOORING DETAIL")
    .filter((r) => r[0] && (num(r[1]) ?? 0) > 0)
    .map((r) => ({
      key: keyed("floor", r[0] ?? ""),
      material: r[0] ?? "",
      sqFt: num(r[1]) ?? 0,
      padRolls: num(r[3]),
    }));
  const furniture = body("FURNITURE DETAIL")
    .filter((r) => r[0] && !closing.test(r[0]) && (num(r[2]) ?? 0) > 0)
    .map((r) => ({
      key: keyed("furn", `${r[0]}-${r[1]}`),
      vendor: r[0] ?? "",
      name: r[1] ?? "",
      qty: num(r[2]) ?? 0,
    }));
  const pick = body("MANUAL ENTRIES").find((r) => /^pick points$/i.test(r[0] ?? ""));
  const summaryRows = body("ESTIMATE SUMMARY").filter((r) => r[0]);
  const total = summaryRows.find((r) => /^total/i.test(r[0] ?? ""));

  return {
    city: value("Show Location"),
    complexity: value("Build Complexity"),
    doubleDeck: deck && !/^none$/i.test(deck) ? deck : null,
    trucks: num(value("Transportation Trucks") ?? undefined),
    avTechDays: avDays,
    pickPoints: num(pick?.[1]) ?? num(value("Pick Points") ?? undefined),
    items,
    av,
    misc,
    graphics,
    letters,
    flooring,
    furniture,
    days: [
      ...scheduleDays(value("Install Labor") ?? "", "Install"),
      ...scheduleDays(value("Dismantle Labor") ?? "", "Dismantle"),
    ],
    summary: summaryRows
      .filter((r) => !/^total/i.test(r[0] ?? ""))
      .map((r) => ({ category: r[0] ?? "", price: num(r[4]) ?? 0 })),
    planningTotal: total ? num(total[4]) : null,
  };
}
