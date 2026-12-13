// Chip's saved conversations: what is kept of a message, how a conversation is named and
// where it sits in the History list. Client-safe, no I/O.

/** A conversation is named after its first question, cut to about this many characters. */
export const TITLE_LENGTH = 50;
export const TITLE_MAX = 120;
const BODY_MAX = 200_000;
const CHANGES_KEPT = 40;

const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

/** The first question as a title: one line, cut at a word where it can be. */
export function chipTitle(text: string, fileNames: readonly string[] = []): string {
  const line = oneLine(text) || oneLine(fileNames[0] ?? "") || "New conversation";
  if (line.length <= TITLE_LENGTH) return line;
  const cut = line.slice(0, TITLE_LENGTH);
  const space = cut.lastIndexOf(" ");
  return `${(space > TITLE_LENGTH * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** A name a person typed for a conversation, or null when it is empty. */
export function cleanTitle(input: string): string | null {
  const line = oneLine(input).slice(0, TITLE_MAX);
  return line || null;
}

export type HistoryGroup = "Today" | "Yesterday" | "Previous 7 days" | "Older";
export const HISTORY_GROUPS: readonly HistoryGroup[] = [
  "Today",
  "Yesterday",
  "Previous 7 days",
  "Older",
];

const dayStart = (d: Date): number =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const daysAgo = (at: string, now: Date): number =>
  Math.round((dayStart(now) - dayStart(new Date(at))) / 86_400_000);

/** Which heading a conversation last used at `at` goes under, by the person's own calendar days. */
export function historyGroup(at: string, now: Date): HistoryGroup {
  const days = daysAgo(at, now);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  return days <= 7 ? "Previous 7 days" : "Older";
}

/** The time shown on a row: the hour today and yesterday, the date before that. */
export function historyWhen(at: string, now: Date): string {
  const d = new Date(at);
  if (daysAgo(at, now) <= 1)
    return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

/** A message as the Chip panel holds it in memory. */
export interface PanelMessage {
  role: string;
  text?: string;
  files?: { name?: unknown; kind?: unknown; [more: string]: unknown }[];
  steps?: unknown[];
  changes?: {
    name?: unknown;
    field?: unknown;
    from?: unknown;
    to?: unknown;
    [more: string]: unknown;
  }[];
  chgN?: number;
  undone?: boolean;
  [more: string]: unknown;
}

export interface KeptChange {
  name: string;
  field: string;
  from: string | null;
  to: string | null;
}
export interface KeptChanges {
  count: number;
  rows: KeptChange[];
  undone: boolean;
}
export interface KeptFile {
  name: string;
  kind: string;
}
/** A message as it is saved. An attached file is its name and kind, never what was in it. */
export interface KeptMessage {
  role: "user" | "assistant";
  body: string;
  steps: string[];
  changes: KeptChanges | null;
  files: KeptFile[];
}

const cell = (value: unknown): string | null =>
  value === null || value === undefined ? null : String(value).slice(0, 200);

export function keptChanges(message: PanelMessage): KeptChanges | null {
  const rows = message.changes ?? [];
  if (!rows.length) return null;
  return {
    count: Math.max(message.chgN ?? 0, rows.length),
    rows: rows.slice(0, CHANGES_KEPT).map((c) => ({
      name: cell(c.name) ?? "",
      field: cell(c.field) ?? "",
      from: cell(c.from),
      to: cell(c.to),
    })),
    undone: message.undone === true,
  };
}

export function toKept(message: PanelMessage): KeptMessage {
  const body = (message.text ?? "").slice(0, BODY_MAX);
  if (message.role === "user")
    return {
      role: "user",
      body,
      steps: [],
      changes: null,
      files: (message.files ?? []).slice(0, 20).map((f) => ({
        name: String(f.name ?? "").slice(0, 200),
        kind: String(f.kind ?? "").slice(0, 20),
      })),
    };
  return {
    role: "assistant",
    body,
    steps: (message.steps ?? []).slice(0, 60).map((s) => String(s).slice(0, 200)),
    changes: keptChanges(message),
    files: [],
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * A saved message as the panel draws it. A reopened answer is marked `old`: its rate card
 * changes are shown, and can no longer be undone from here.
 */
export function fromKept(row: {
  role: string;
  body: string;
  steps: unknown;
  changes: unknown;
  files: unknown;
}): PanelMessage {
  if (row.role === "user")
    return {
      role: "user",
      text: row.body,
      files: (Array.isArray(row.files) ? row.files : []).filter(isRecord).map((f) => ({
        name: String(f["name"] ?? ""),
        kind: String(f["kind"] ?? ""),
      })),
      kept: true,
    };
  const changes = isRecord(row.changes) ? row.changes : null;
  const rows = changes && Array.isArray(changes["rows"]) ? changes["rows"].filter(isRecord) : [];
  return {
    role: "assistant",
    text: row.body,
    steps: (Array.isArray(row.steps) ? row.steps : []).map(String),
    changes: rows.map((c) => ({
      name: String(c["name"] ?? ""),
      field: String(c["field"] ?? ""),
      from: c["from"] ?? null,
      to: c["to"] ?? null,
    })),
    chgN: Math.max(Number(changes?.["count"] ?? 0) || 0, rows.length),
    undo: null,
    undone: changes?.["undone"] === true,
    kept: true,
    old: true,
  };
}
