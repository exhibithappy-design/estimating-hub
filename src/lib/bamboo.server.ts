// The BambooHR sync itself: reads approved time off through Lovable's BambooHR connection and
// brings the Hub's synced entries in line. Run by the hourly schedule and by an admin's
// "Sync now". If BambooHR cannot be read, nothing in the Hub changes.
import type { SupabaseClient } from "@supabase/supabase-js";

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { todayIn } from "@/legacy/today";

import {
  BAMBOO_FAILED,
  BAMBOO_STATE_KEY,
  BAMBOO_TOOL,
  bambooRow,
  entriesFrom,
  matchPeople,
  planSync,
  shouldNotifyFailure,
  syncWindow,
  type HubPerson,
  type TimeOffStored,
} from "./bamboo-rules";

const admin = supabaseAdmin as unknown as SupabaseClient;
const GATEWAY = "https://connector-gateway.lovable.dev/bamboohr";
type Doc = Record<string, unknown>;

export interface SyncOutcome {
  ok: boolean;
  at: string | null;
  added: number;
  changed: number;
  removed: number;
}
export interface SyncBy {
  id: string;
  name: string;
}

async function bamboo(path: string): Promise<unknown> {
  const key = process.env["LOVABLE_API_KEY"];
  const connection = process.env["BAMBOOHR_API_KEY"];
  if (!key || !connection) throw new Error("BambooHR is not connected");
  const res = await fetch(`${GATEWAY}${path}`, {
    headers: { Authorization: `Bearer ${key}`, "X-Connection-Api-Key": connection },
    signal: AbortSignal.timeout(15_000),
  });
  // Error bodies are HTML or empty; the status says what happened.
  if (!res.ok) throw new Error(`BambooHR answered ${res.status} for ${path.split("?")[0]}`);
  return res.json();
}

/** The Hub team: live team records and accounts, by work email. */
async function hubPeople(): Promise<HubPerson[]> {
  const [team, profiles] = await Promise.all([
    admin.from("team").select("name,doc").eq("dataset", "live"),
    admin.from("profiles").select("name,email"),
  ]);
  if (team.error || profiles.error) throw team.error ?? profiles.error;
  const people: HubPerson[] = [];
  for (const t of (team.data ?? []) as { name: string; doc: Doc | null }[]) {
    const email = t.doc?.["hub"];
    if (typeof email === "string" && email) people.push({ name: t.name, email });
  }
  for (const p of (profiles.data ?? []) as { name: string | null; email: string | null }[])
    if (p.name && p.email) people.push({ name: p.name, email: p.email });
  return people;
}

async function state(): Promise<Doc | null> {
  const row = await admin.from("sync_state").select("doc").eq("key", BAMBOO_STATE_KEY).maybeSingle();
  if (row.error) throw row.error;
  return (row.data?.doc as Doc | undefined) ?? null;
}
async function saveState(doc: Doc): Promise<void> {
  const saved = await admin
    .from("sync_state")
    .upsert({ key: BAMBOO_STATE_KEY, doc, updated_at: new Date().toISOString() });
  if (saved.error) throw saved.error;
}

async function failed(reason: unknown): Promise<SyncOutcome> {
  console.error("BambooHR sync failed:", reason instanceof Error ? reason.message : reason);
  let previous: Doc | null = null;
  try {
    previous = await state();
    const now = new Date().toISOString();
    await saveState({ ...(previous ?? {}), ok: false, failed_at: now });
    if (shouldNotifyFailure(previous)) {
      const id = `bh${Date.now().toString(36)}`;
      // Kind "assistant" is read by admins only (the notifications read policy).
      const note = await admin.from("notifications").insert({
        id,
        dataset: "live",
        kind: "assistant",
        doc: { id, kind: "assistant", text: BAMBOO_FAILED, at: now, link: null, read: false },
      });
      if (note.error) console.error("The BambooHR failure notice was not saved", note.error.message);
    }
  } catch (error) {
    console.error("The BambooHR sync state was not saved", error);
  }
  const at = typeof previous?.["at"] === "string" ? previous["at"] : null;
  return { ok: false, at, added: 0, changed: 0, removed: 0 };
}

/** The sync, then the public capacity page made again from what is now in the Hub. */
export async function syncBamboo(by: SyncBy | null): Promise<SyncOutcome> {
  const outcome = await runSync(by);
  try {
    const { refreshCapacity } = await import("./capacity.server");
    await refreshCapacity();
  } catch (error) {
    console.error("Capacity page refresh failed:", error instanceof Error ? error.message : error);
  }
  return outcome;
}

async function runSync(by: SyncBy | null): Promise<SyncOutcome> {
  const window = syncWindow(todayIn(new Date()));
  let entries;
  try {
    // Everything is read first. Nothing is written unless all of it arrived.
    const [directory, requests, people] = await Promise.all([
      bamboo("/employees/directory"),
      bamboo(`/time_off/requests?start=${window.start}&end=${window.end}&status=approved`),
      hubPeople(),
    ]);
    const employees = (directory as { employees?: unknown } | null)?.employees;
    if (!Array.isArray(employees) || !employees.length)
      throw new Error("BambooHR returned no employee directory");
    const { matched } = matchPeople(people, employees);
    if (!matched.length) throw new Error("Nobody on the Hub team was found in BambooHR");
    entries = entriesFrom(requests, matched, window);
  } catch (error) {
    return failed(error);
  }

  try {
    const stored = await admin
      .from("time_off")
      .select("id,person,date_from,date_to,half_day,source,bamboohr_request_id,created_at")
      .eq("source", "bamboohr");
    if (stored.error) throw stored.error;
    const plan = planSync(entries, (stored.data ?? []) as TimeOffStored[], window);
    const now = new Date().toISOString();
    const log = async (action: string, id: string, before: unknown, after: unknown) => {
      const written = await admin.from("audit_log").insert({
        table_name: "time_off",
        record_id: id,
        dataset: "live",
        action,
        tool: BAMBOO_TOOL,
        actor: by?.id ?? null,
        actor_name: by?.name ?? BAMBOO_TOOL,
        before: before ?? null,
        after: after ?? null,
      });
      if (written.error) throw written.error;
    };
    for (const entry of plan.add) {
      const row = bambooRow(entry, now);
      const saved = await admin.from("time_off").insert(row);
      if (saved.error) throw saved.error;
      await log("insert", row.id, null, row);
    }
    for (const { entry, before } of plan.change) {
      const { id: _id, created_at: _created, ...row } = bambooRow(entry, before.created_at ?? now);
      const saved = await admin.from("time_off").update(row).eq("id", before.id);
      if (saved.error) throw saved.error;
      await log("update", before.id, before, { id: before.id, ...row });
    }
    for (const before of plan.remove) {
      const gone = await admin
        .from("time_off")
        .delete()
        .eq("id", before.id)
        .eq("source", "bamboohr");
      if (gone.error) throw gone.error;
      await log("delete", before.id, before, null);
    }
    const outcome = {
      ok: true,
      at: now,
      added: plan.add.length,
      changed: plan.change.length,
      removed: plan.remove.length,
    };
    await saveState({ ...outcome, by: by?.name ?? "schedule" });
    return outcome;
  } catch (error) {
    return failed(error);
  }
}
