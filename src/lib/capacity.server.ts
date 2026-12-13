// The public capacity page's published copy, made on the server from live data by the
// prototype's own functions. Run after every BambooHR sync and, within a minute, after any
// change to a live show, version, team member, setting or time-off entry. Nobody needs to
// have the app open. The sample set is never published.
import type { SupabaseClient } from "@supabase/supabase-js";

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { mergeMe } from "@/legacy/auth-rules";
import {
  buildBlob,
  buildRCS,
  buildTimeOff,
  modeOf,
  type RateCardRow,
} from "@/legacy/storage-rules";
import { todayIn } from "@/legacy/today";

import {
  CAPACITY_KEY,
  CAPACITY_STALE_KEY,
  capacityDue,
  type CapacityState,
} from "./capacity-rules";
import { ME_KEY, STORE_KEY, startEngine, type HubEngine } from "./mcp/engine";

const admin = supabaseAdmin as unknown as SupabaseClient;
type Doc = Record<string, unknown>;

// The page is drawn for nobody in particular: no person's own photo or queue filter applies.
const NOBODY = { key: "server", name: "Capacity page", email: "", role: "Admin" } as const;

/** The live Hub as the server reads it. */
async function openLive(today: string): Promise<HubEngine> {
  const [projects, workbooks, rates, team, contacts, settings, off] = await Promise.all([
    admin.from("projects").select("id,doc").eq("dataset", "live").order("seq"),
    admin.from("workbooks").select("id,doc").eq("dataset", "live").order("seq"),
    admin
      .from("rate_cards")
      .select("version,status,published_at,published_by,note,doc,meta")
      .order("updated_at"),
    admin.from("team").select("name,doc").eq("dataset", "live").order("sort_order"),
    admin.from("contacts").select("id,doc").eq("dataset", "live").order("seq"),
    admin.from("settings").select("key,doc").eq("dataset", "live").eq("key", "TCFG"),
    // Dates only: the reasons are never read here.
    admin.from("time_off").select("id,doc").order("created_at").order("id"),
  ]);
  const failed = [projects, workbooks, rates, team, contacts, settings, off].find((r) => r.error);
  if (failed?.error) throw new Error(failed.error.message);

  const PROJ = ((projects.data ?? []) as { doc: Doc }[]).map((r) => r.doc);
  const WBK: Record<string, Doc> = {};
  for (const r of (workbooks.data ?? []) as { id: string; doc: Doc }[])
    WBK[r.id] = r.doc;
  const RCS = buildRCS((rates.data ?? []) as RateCardRow[]);
  if (!RCS) throw new Error("No published rate card was found");
  const ooo = buildTimeOff(
    ((off.data ?? []) as { id: string; doc: Doc | null }[]).filter((r) => r.doc),
    new Map(),
  );
  const tcfg = ((settings.data ?? []) as { doc: Doc }[])[0]?.doc;
  const teamRows = (team.data ?? []) as { doc: Doc }[];
  const contactRows = (contacts.data ?? []) as { doc: Doc }[];
  const blob = buildBlob({
    RCS,
    mode: modeOf("live"),
    current: { PROJ, WBK, NOTES: [], MARKS: null },
    alt: null,
    TEAM: teamRows.length ? teamRows.map((r) => r.doc) : null,
    DIR: contactRows.length ? { contacts: contactRows.map((r) => r.doc), feedback: [] } : null,
    TCFG: { ...(tcfg ?? { weekHrs: 30 }), ooo },
  });
  return startEngine(today, {
    [STORE_KEY]: JSON.stringify(blob),
    [ME_KEY]: JSON.stringify(mergeMe(null, { ...NOBODY })),
  });
}

/** Everyone's saved profile photo by name, as the app shows it in place of a team photo. */
async function savedPhotos(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const profiles = await admin.from("profiles").select("name,avatar_path");
  if (profiles.error) throw new Error(profiles.error.message);
  for (const p of (profiles.data ?? []) as { name: string | null; avatar_path: string | null }[]) {
    if (!p.name || !p.avatar_path) continue;
    const file = await admin.storage.from("avatars").download(p.avatar_path);
    if (file.error || !file.data) continue;
    const bytes = new Uint8Array(await file.data.arrayBuffer());
    let text = "";
    for (let i = 0; i < bytes.length; i += 0x8000)
      text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    out[p.name] = `data:${file.data.type || "image/jpeg"};base64,${btoa(text)}`;
  }
  return out;
}

async function readState(key: string): Promise<{ doc: Doc; updated_at: string } | null> {
  const row = await admin.from("sync_state").select("doc,updated_at").eq("key", key).maybeSingle();
  if (row.error) throw new Error(row.error.message);
  return (row.data as { doc: Doc; updated_at: string } | null) ?? null;
}

/** Makes the published copy again from live data and saves it. */
export async function refreshCapacity(): Promise<boolean> {
  const started = new Date();
  const today = todayIn(started);
  const [engine, photos] = await Promise.all([openLive(today), savedPhotos()]);
  const snap = engine.capSnap(photos);
  // No link has been made yet: there is no page to refresh.
  if (snap) {
    const saved = await admin
      .from("capacity_page")
      .upsert({ id: true, doc: snap.doc, photos: snap.photos }, { onConflict: "id" });
    if (saved.error) throw new Error(saved.error.message);
  }
  const state = await admin.from("sync_state").upsert({
    key: CAPACITY_KEY,
    doc: { at: started.toISOString(), day: today },
    updated_at: new Date().toISOString(),
  });
  if (state.error) throw new Error(state.error.message);
  return Boolean(snap);
}

/** The every-minute check: refreshes only when live data changed or the day turned. */
export async function refreshCapacityIfDue(): Promise<boolean> {
  const [state, stale] = await Promise.all([readState(CAPACITY_KEY), readState(CAPACITY_STALE_KEY)]);
  const due = capacityDue(
    (state?.doc as CapacityState | undefined) ?? null,
    stale?.updated_at ?? null,
    todayIn(new Date()),
  );
  if (due) await refreshCapacity();
  return due;
}
