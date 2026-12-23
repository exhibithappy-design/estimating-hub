// Chip's labor rules check on the I&D step: what the browser sends, and how a reply is made
// safe to show and to apply. Client-safe. Rule (Alex, Dec 22 2026): Chip reads Union holidays
// 2026 and the Nth Degree 2027 workbook for the estimator and suggests; a day changes only
// when the person presses Apply.
import { z } from "zod";

const hours = z.number().min(0).max(999);
const day = z.object({
  kind: z.enum(["Install", "Show run", "Dismantle"]),
  date: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal("")]),
  stP: hours,
  stH: hours,
  otP: hours,
  otH: hours,
});
export type RulesDay = z.infer<typeof day>;

export const rulesRequest = z.object({
  turn: z.string().uuid(),
  city: z.string().max(160),
  venue: z.string().max(200),
  rateCity: z.string().max(160),
  st: z.number().min(0).max(100_000),
  ot: z.number().min(0).max(100_000),
  taxPct: z.number().min(0).max(100),
  days: z.array(day).min(1).max(60),
});
export type RulesRequest = z.infer<typeof rulesRequest>;

export const RULE_SOURCES = {
  h26: "Union holidays 2026",
  nth: "Nth Degree selling conditions 2027",
} as const;
export type RuleSource = keyof typeof RULE_SOURCES;

export interface RulesFix {
  stP: number;
  stH: number;
  otP: number;
  otH: number;
}
export interface RulesFinding {
  level: "flag" | "note";
  title: string;
  detail: string;
  source: string;
  /** 1-based day of the schedule, or null when it is about the whole job. */
  day: number | null;
  fix: RulesFix | null;
}
export interface RulesReview {
  /** The row of the sheets Chip used, empty when the city is in neither. */
  city: string;
  summary: string;
  findings: RulesFinding[];
}

/** One line of the reply stream. */
export type RulesEvent =
  | { t: "tick" }
  | { t: "done"; review: RulesReview }
  | { t: "error"; message: string };

const FIELDS = ["stP", "stH", "otP", "otH"] as const;
const text = (value: unknown, max: number): string =>
  typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";

function cleanFix(raw: unknown, was: RulesDay): RulesFix | null {
  if (!raw || typeof raw !== "object") return null;
  const from = raw as Record<string, unknown>;
  const fix = { stP: 0, stH: 0, otP: 0, otH: 0 };
  for (const field of FIELDS) {
    const value = from[field];
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
    // People up to 99, hours in a day up to 24, to two decimals like the Hub's own boxes.
    if (value > (field.endsWith("P") ? 99 : 24)) return null;
    fix[field] = Math.round(value * 100) / 100;
  }
  // A suggestion that changes nothing is no suggestion.
  if (FIELDS.every((field) => fix[field] === was[field])) return null;
  return fix;
}

/**
 * Turns what the model wrote into what the Hub may show. Anything out of shape is dropped
 * rather than repaired: a finding without words, a day that is not on the schedule, a
 * suggested change with a number the I&D table could not hold.
 */
export function cleanReview(raw: unknown, days: readonly RulesDay[]): RulesReview {
  const from = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const list = Array.isArray(from["findings"]) ? from["findings"] : [];
  const findings: RulesFinding[] = [];
  for (const entry of list.slice(0, 12)) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const title = text(item["title"], 140);
    const detail = text(item["detail"], 700);
    if (!title || !detail) continue;
    const n = item["day"];
    const was = typeof n === "number" && Number.isInteger(n) ? days[n - 1] : undefined;
    const key = text(item["source"], 10);
    const sheet = Object.hasOwn(RULE_SOURCES, key) ? RULE_SOURCES[key as RuleSource] : "";
    const where = text(item["where"], 240).replace(/[\s,;]+$/, "");
    findings.push({
      level: item["level"] === "flag" ? "flag" : "note",
      title,
      detail,
      source: [sheet, where].filter(Boolean).join(", "),
      day: was ? (n as number) : null,
      fix: was ? cleanFix(item["fix"], was) : null,
    });
  }
  // Flags first, each group in the order of the schedule.
  findings.sort((a, b) => Number(b.level === "flag") - Number(a.level === "flag"));
  return { city: text(from["rule_city"], 120), summary: text(from["summary"], 400), findings };
}

/** Person-hours of a day, straight time plus overtime. */
export const personHours = (d: RulesFix): number => d.stP * d.stH + d.otP * d.otH;
