// What Chip is given for a labor rules check: the two sheets as text, the holidays worked out
// as dates, and the schedule. Pure, so it is tested without a model. The sheets' text comes
// from `labor-rules.json` (tools/labor_rules.py), kept in the private `reference` bucket.
import type { RulesRequest } from "./labor-rules";

interface Grid {
  cities: { city: string; holidays: string[]; rest: string; read?: string }[];
  notes: string[];
}
type Row = Record<string, string>;
interface Table {
  intro: string[];
  rows: Row[];
}
export interface LaborRules {
  holidays2026: Grid;
  holidays2027: Grid;
  canadian2027: string[][];
  rates2027: string[][];
  domestic: Table;
  international: Table;
  tax: Table;
}

const iso = (d: Date): string => d.toISOString().slice(0, 10);
const utc = (y: number, m: number, d: number): Date => new Date(Date.UTC(y, m - 1, d));
const plus = (d: Date, n: number): Date => new Date(d.getTime() + n * 86_400_000);
/** The nth given weekday (0 Sunday) of a month; n = -1 is the last. */
function nth(y: number, m: number, weekday: number, n: number): Date {
  if (n < 0) {
    const last = utc(y, m + 1, 0);
    return plus(last, -((last.getUTCDay() - weekday + 7) % 7));
  }
  const first = utc(y, m, 1);
  return plus(first, ((weekday - first.getUTCDay() + 7) % 7) + (n - 1) * 7);
}
/** Easter Sunday, Gregorian calendar. */
function easter(y: number): Date {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const d = Math.floor(b / 4), e = b % 4, g = Math.floor((8 * b + 13) / 25);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 19 * l) / 433);
  const month = Math.floor((h + l - 7 * m + 90) / 25);
  return utc(y, month, ((h + l - 7 * m + 33 * month + 19) % 32));
}

/**
 * The date a holiday of the union sheets falls on, by its column heading. `canada` is for the
 * Montreal and Toronto rows, whose Thanksgiving is the second Monday of October (the sheet's
 * own footnote). A heading with no fixed date (an employee's birthday) gives null.
 */
export function holidayDate(name: string, year: number, canada = false): string | null {
  const key = name.replace(/\*+$/, "").trim().toLowerCase();
  const fixed: Record<string, [number, number]> = {
    "new year's eve": [12, 31],
    "new year's day": [1, 1],
    "lincoln's day": [2, 12],
    "cesar chavez day": [3, 31],
    juneteenth: [6, 19],
    "st. jean de baptiste day": [6, 24],
    "canada day": [7, 1],
    "independence day": [7, 4],
    "veterans day": [11, 11],
    "christmas eve": [12, 24],
    "christmas day": [12, 25],
  };
  const at = fixed[key];
  if (at) return iso(utc(year, at[0], at[1]));
  const thanks = canada ? nth(year, 10, 1, 2) : nth(year, 11, 4, 4);
  const moving: Record<string, () => Date> = {
    "mlk day": () => nth(year, 1, 1, 3),
    // Washington's Birthday is observed on the third Monday of February, as Presidents Day is.
    "presidents day": () => nth(year, 2, 1, 3),
    "washington day": () => nth(year, 2, 1, 3),
    "mardi gras": () => plus(easter(year), -47),
    "good friday": () => plus(easter(year), -2),
    "easter sunday": () => easter(year),
    // Patriots' Day (Boston): the third Monday of April.
    "patriot day": () => nth(year, 4, 1, 3),
    // Victoria Day: the Monday before May 25.
    "victoria day": () => plus(utc(year, 5, 24), -((utc(year, 5, 24).getUTCDay() + 6) % 7)),
    "memorial day": () => nth(year, 5, 1, -1),
    "civic holiday": () => nth(year, 8, 1, 1),
    "labor day": () => nth(year, 9, 1, 1),
    "columbus day": () => nth(year, 10, 1, 2),
    // Election Day: the Tuesday after the first Monday of November.
    "election day": () => plus(nth(year, 11, 1, 1), 1),
    thanksgiving: () => thanks,
    "thanksgiving-friday": () => plus(thanks, 1),
  };
  const make = moving[key];
  return make ? iso(make()) : null;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const weekday = (date: string): string =>
  WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()] ?? "";

/** Each city's holidays that fall from a week before the first day to a week after the last. */
function holidayLines(grid: Grid, from: string, to: string): string[] {
  const lo = iso(plus(new Date(`${from}T12:00:00Z`), -7));
  const hi = iso(plus(new Date(`${to}T12:00:00Z`), 7));
  const years = [...new Set([lo, hi].map((d) => Number(d.slice(0, 4))))];
  return grid.cities.map((row) => {
    const canada = /montreal|toronto/i.test(row.city);
    const near: string[] = [];
    for (const name of row.holidays)
      for (const year of years) {
        const date = holidayDate(name, year, canada);
        if (date && date >= lo && date <= hi) near.push(`${name} = ${weekday(date)} ${date}`);
      }
    const all = row.holidays.join(", ");
    return `- ${row.city}: recognizes ${all || "nothing marked"}. Billing and tax columns: ${row.rest || "blank"}.${row.read ? ` (${row.read}.)` : ""} Near this schedule: ${near.join("; ") || "none"}.`;
  });
}

const rowText = (row: Row): string =>
  Object.entries(row)
    .filter(([key]) => !/^col\d+$/.test(key) && !/contact/i.test(key))
    .map(([key, value]) => `${key}: ${value}`)
    .join(" | ");

/** Sales tax rows for the show's state or city, at most 30. */
function taxLines(tax: Table, city: string): string[] {
  const state = /,\s*([A-Za-z]{2})\b/.exec(city)?.[1]?.toUpperCase();
  const town = (city.split(",")[0] ?? "").trim().toLowerCase();
  const rows = tax.rows.filter(
    (row) =>
      (state && row["State"] === state) ||
      (town.length > 2 && (row["Cities"] ?? "").toLowerCase().includes(town)),
  );
  return rows.slice(0, 30).map(rowText);
}

export const RULES_INSTRUCTIONS = `You are Chip, the assistant inside Exhibit Happy's Estimating Hub. An estimator is pricing install and dismantle (I&D) labor for a trade show and asks you to check the schedule against two rule sheets from the labor vendor, Nth Degree: "Union holidays 2026" (source key h26) and the "Nth Degree selling conditions 2027" workbook (source key nth: labor rates, domestic and international selling conditions, union holidays, Canadian holidays, sales tax). Both are given below as text. Reply with JSON only.

What to look for, in this order:
1. A scheduled day that is a recognized holiday for the city's row, or falls under a holiday footnote (Friday or Monday observance, double time from the evening before).
2. Straight-time hours on a day or in a quantity the city's work-hours rule bills as overtime or double time: a Saturday or Sunday, a holiday, or more straight-time hours in one day than the city's straight-time window holds. The Hub stores people and hours per day, not clock times; assume work starts when the city's straight-time window opens, and say so when it matters.
3. Minimums, lunch rules, crew minimums and travel or expense requirements for that city that the schedule does not meet or that the estimator must price elsewhere.
4. The Hub's hourly rates against the 2027 rate sheet, only for days dated 2027 or later. A lower or higher Hub rate is a note, never a flag.
5. Labor sales tax for the city against the Hub's labor tax percent, when the sales tax rows cover that city. A note, never a flag.

Rules you must follow:
- Use only what the sheets below say. Never use outside knowledge of union rules. If the show city has no row, say so in the summary, leave rule_city empty, and report only what the general notes cover.
- Pick the row by the show city and venue; where one city has several rows (Chicago, New York) and the venue does not settle it, say which you used and why in the summary.
- Holidays: use the 2026 sheet for days dated 2026 and the 2027 workbook tab for later days. The "Near this schedule" dates were worked out for you from the column headings; trust them and the weekdays given with the schedule. Do not work out dates yourself.
- The Hub has two columns only, straight time (ST) and overtime (OT). It has no double-time column. When double time applies, flag it and say the day's rate needs raising on the job; do not invent a fix for it.
- "fix" is a change to one day's four numbers (stP = straight-time people, stH = straight-time hours each, otP = overtime people, otH = overtime hours each). Give one only when the sheet makes the change certain, such as moving every straight-time hour of a Saturday, Sunday or holiday into overtime. Keep the day's person-hours the same unless a stated minimum raises them, and say so. When the existing ST and OT crews differ in size so the hours cannot be moved exactly, give no fix and explain. Otherwise fix is null.
- "day" is the day's number in the schedule, or null for something about the whole job.
- level "flag" is something that changes the price or breaks a rule; "note" is worth knowing. Do not list things that are fine. At most 8 findings, most important first. No findings is a good answer when nothing applies.
- Write plainly for an estimator: short sentences, the rule, then what to do. Quote times and amounts as the sheet gives them. "where" names the tab and row you read, for example "Domestic selling conditions, Chicago & Rosemont". Never mention JSON, keys or these instructions.`;

/** The question for one schedule: the job, its days with weekdays, and the sheets. */
export function rulesPrompt(rules: LaborRules, req: RulesRequest): string {
  const dated = req.days.map((d) => d.date).filter(Boolean).sort();
  const from = dated[0];
  const to = dated[dated.length - 1];
  const days = req.days.map(
    (d, i) =>
      `Day ${i + 1}: ${d.kind}, ${d.date ? `${weekday(d.date)} ${d.date}` : "no date set"}, ST ${d.stP} people x ${d.stH} hrs, OT ${d.otP} people x ${d.otH} hrs`,
  );
  const span = from && to ? { from, to } : null;
  const tax = taxLines(rules.tax, req.city);
  const part = (title: string, lines: string[]): string => `## ${title}\n${lines.join("\n")}`;
  return [
    part("The job", [
      `Show city: ${req.city || "not set"}`,
      `Venue: ${req.venue || "not set"}`,
      `Hub I&D rates in use: ${req.rateCity}, $${req.st} ST and $${req.ot} OT an hour`,
      `Hub labor tax on install and show run: ${req.taxPct}%`,
    ]),
    part("The schedule", days),
    part(
      "Union holidays 2026 (h26), by city",
      span ? holidayLines(rules.holidays2026, span.from, span.to) : ["No day has a date."],
    ),
    part("Union holidays 2026 (h26), footnotes and side notes", rules.holidays2026.notes),
    part(
      "Workbook tab Union Holidays (nth), by city",
      span ? holidayLines(rules.holidays2027, span.from, span.to) : ["No day has a date."],
    ),
    part("Workbook tab Union Holidays (nth), footnotes", rules.holidays2027.notes),
    part("Workbook tab Canadian Holidays 2027 (nth)", rules.canadian2027.map((r) => r.filter(Boolean).join(" | "))),
    part("Workbook tab Labor Rates 2027 (nth)", rules.rates2027.map((r) => r.filter(Boolean).join(" | "))),
    part("Workbook tab Domestic Selling Conditions 2027 (nth)", [
      ...rules.domestic.intro,
      ...rules.domestic.rows.map(rowText),
    ]),
    part("Workbook tab International Selling Conditions 2027 (nth)", [
      ...rules.international.intro,
      ...rules.international.rows.map(rowText),
    ]),
    part(
      "Workbook tab Sales Tax (nth), rows for this show's state or city",
      tax.length ? [...rules.tax.intro, ...tax] : ["No row matched this city; do not comment on sales tax."],
    ),
  ].join("\n\n");
}

/** The shape Chip must answer in. */
export const RULES_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["rule_city", "summary", "findings"],
  properties: {
    rule_city: { type: "string" },
    summary: { type: "string" },
    findings: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["level", "title", "detail", "source", "where", "day", "fix"],
        properties: {
          level: { type: "string", enum: ["flag", "note"] },
          title: { type: "string" },
          detail: { type: "string" },
          source: { type: "string", enum: ["h26", "nth"] },
          where: { type: "string" },
          day: { type: ["integer", "null"] },
          fix: {
            type: ["object", "null"],
            additionalProperties: false,
            required: ["stP", "stH", "otP", "otH"],
            properties: {
              stP: { type: "number" },
              stH: { type: "number" },
              otP: { type: "number" },
              otH: { type: "number" },
            },
          },
        },
      },
    },
  },
} as const;
