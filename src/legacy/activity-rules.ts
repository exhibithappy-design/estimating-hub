// What Settings > Team members shows under "Last active", by email. A person with an account
// and no line yet has not signed in: `last` is null and the page says "Not signed in yet".
export interface Seen {
  first: string | null;
  last: string | null;
}

export function activityByEmail(
  rows: readonly { email: unknown; first_seen_at: unknown; last_seen_at: unknown }[],
): Map<string, Seen> {
  const out = new Map<string, Seen>();
  for (const row of rows) {
    if (typeof row.email !== "string" || !row.email.trim()) continue;
    out.set(row.email.trim().toLowerCase(), {
      first: typeof row.first_seen_at === "string" ? row.first_seen_at : null,
      last: typeof row.last_seen_at === "string" ? row.last_seen_at : null,
    });
  }
  return out;
}
