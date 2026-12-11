// The one change to the prototype's script: its fixed date. The committed file keeps the
// line `const TODAY = '2026-11-06';` byte for byte; the copy that runs gets today's date.

const ZONE = "America/Los_Angeles";
const LINE = /^const TODAY = '\d{4}-\d{2}-\d{2}';/m;

/** Today as YYYY-MM-DD where the company works, whatever the browser's own time zone. */
export function todayIn(now: Date, timeZone: string = ZONE): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: string): string => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** The script with its date line set to `today`; null when the line is not there exactly once. */
export function withToday(source: string, today: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) return null;
  const found = source.match(new RegExp(LINE.source, "gm"));
  if (found?.length !== 1) return null;
  return source.replace(LINE, `const TODAY = '${today}';`);
}
