import {allPages,loadLightWorkbooks,pagedQuery} from './past-summary';
// The public capacity page's published copy, made on the server from live data by the
// prototype's own functions. Run after every BambooHR sync and, within a minute, after any
// change to a live show, version, team member, setting or time-off entry. Nobody needs to
// have the app open. A second copy, made the same way from the sample set, is the sample page
// (/capacity?sample=true): practice shows with made-up clients, kept apart from the live copy.
import type { SupabaseClient } from "@supabase/supabase-js";

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { mergeMe } from "@/legacy/auth-rules";
import {
  visibleProject,
  buildBlob,
  buildRCS,
  buildTimeOff,
  modeOf,
  sampleShift,
  shiftDates,
  type Dataset,
  type RateCardRow,
} from "@/legacy/storage-rules";
import { todayIn } from "@/legacy/today";

import {
  CAPACITY_FORMAT,
  CAPACITY_KEY,
  CAPACITY_SAMPLE_KEY,
  CAPACITY_SAMPLE_STALE_KEY,
  CAPACITY_STALE_KEY,
  capacityDue,
  queueSavedAt,
  laterStamp,
  type CapacityState,
} from "./capacity-rules";
import { ME_KEY, STORE_KEY, startEngine, type HubEngine } from "./mcp/engine";
import { liveStatuses, type TeamStatus } from "./team-rules";

const admin = supabaseAdmin as unknown as SupabaseClient;
type Doc = Record<string, unknown>;

// The page is drawn for nobody in particular: no person's own photo or queue filter applies.
const NOBODY = { key: "server", name: "Capacity page", email: "", role: "Admin" } as const;

interface Opened {
  engine: HubEngine;
  /** The live team's standby status by name, which the sample team shows too. */
  status: Record<string, TeamStatus>;
}

/**
 * One data set as the server reads it, put together as the app does: the sample set's dates
 * moved forward to today, its own team and settings, the live people, and time off on live only.
 */
async function openSet(dataset: Dataset, today: string): Promise<Opened> {
  const live = dataset === "live";
  const [projects, workbooks, rates, team, liveTeam, contacts, settings, off] = await Promise.all([
    allPages(o=>admin.from("projects").select("id,doc,updated_at").is("deleted_at",null).eq("dataset",dataset).order("id").range(o,o+199)),
    loadLightWorkbooks(admin,[dataset]),
    admin
      .from("rate_cards")
      .select("version,status,published_at,published_by,note,doc,meta")
      .order("updated_at"),
    admin.from("team").select("name,doc").eq("dataset", dataset).order("sort_order"),
    admin.from("team").select("name,doc").eq("dataset", "live").order("sort_order"),
    pagedQuery<any>(admin.from("contacts").select("id,doc").eq("dataset", "live").order("seq")),
    admin.from("settings").select("key,doc").eq("dataset", dataset).eq("key", "TCFG"),
    // Dates only: the reasons are never read here.
    pagedQuery<any>(admin.from("time_off").select("id,doc").order("created_at").order("id")),
  ]);
  const failed = [projects, workbooks, rates, team, liveTeam, contacts, settings, off].find(
    (r) => r.error,
  );
  if (failed?.error) throw new Error(failed.error.message);

  const days = sampleShift(dataset, today);
  const PROJ = ((projects.data ?? []) as { doc: Doc }[]).map((r) => shiftDates(r.doc, days));
  const WBK: Record<string, Doc> = {};
  for (const r of (workbooks.data ?? []) as { id: string; doc: Doc }[])
    WBK[r.id] = shiftDates(r.doc, days);
  const built = buildRCS((rates.data ?? []) as RateCardRow[]);
  if (!built) throw new Error("No published rate card was found");
  // One inventory for both data sets: the live ExhibitForce list.
  const RCS = built;
  const ooo = buildTimeOff(
    ((off.data ?? []) as { id: string; doc: Doc | null }[]).filter((r) => r.doc),
    new Map(),
  );
  const tcfg = ((settings.data ?? []) as { doc: Doc }[])[0]?.doc;
  const teamRows = (team.data ?? []) as { doc: Doc }[];
  const contactRows = (contacts.data ?? []) as { doc: Doc }[];
  PROJ.splice(0,PROJ.length,...PROJ.map(p=>visibleProject(p,WBK)));
  const blob = buildBlob({
    RCS,
    mode: modeOf(dataset),
    current: { PROJ, WBK, NOTES: [], MARKS: null },
    alt: null,
    TEAM: teamRows.length ? teamRows.map((r) => r.doc) : null,
    DIR:
      !live || contactRows.length
        ? { contacts: contactRows.map((r) => r.doc), feedback: [] }
        : null,
    TCFG: live ? { ...(tcfg ?? { weekHrs: 30 }), ooo } : (tcfg ?? { weekHrs: 30 }),
  });
  const engine = await startEngine(today, {
    [STORE_KEY]: JSON.stringify(blob),
    [ME_KEY]: JSON.stringify(mergeMe(null, { ...NOBODY })),
    "eh-queue-at": JSON.stringify(queueSavedAt(projects.data, workbooks.data)),
  });
  const status = Object.fromEntries(
    liveStatuses(((liveTeam.data ?? []) as { doc: Doc }[]).map((r) => r.doc)),
  );
  return { engine, status };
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
  const [{ engine }, photos] = await Promise.all([openSet("live", today), savedPhotos()]);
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
    doc: { at: started.toISOString(), day: today, v: CAPACITY_FORMAT },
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

/** Makes the sample page's copy again from the sample set and saves it. Live data is only read. */
export async function refreshSampleCapacity(): Promise<boolean> {
  const started = new Date();
  const today = todayIn(started);
  const [{ engine, status }, photos] = await Promise.all([openSet("sample", today), savedPhotos()]);
  const snap = engine.capSnap(photos, { status });
  if (snap) {
    const saved = await admin
      .from("capacity_sample_page")
      .upsert(
        { id: true, doc: snap.doc, photos: snap.photos, updated_at: new Date().toISOString() },
        { onConflict: "id" },
      );
    if (saved.error) throw new Error(saved.error.message);
  }
  const state = await admin.from("sync_state").upsert({
    key: CAPACITY_SAMPLE_KEY,
    doc: { at: started.toISOString(), day: today, v: CAPACITY_FORMAT },
    updated_at: new Date().toISOString(),
  });
  if (state.error) throw new Error(state.error.message);
  return Boolean(snap);
}

/**
 * The sample page's turn in the every-minute check: due when a sample show changed, when
 * anything the live page watches changed (the team, photos), or when the day turned, since the
 * sample set's dates move with today.
 */
export async function refreshSampleCapacityIfDue(): Promise<boolean> {
  const [state, sample, live] = await Promise.all([
    readState(CAPACITY_SAMPLE_KEY),
    readState(CAPACITY_SAMPLE_STALE_KEY),
    readState(CAPACITY_STALE_KEY),
  ]);
  const due = capacityDue(
    (state?.doc as CapacityState | undefined) ?? null,
    laterStamp(sample?.updated_at ?? null, live?.updated_at ?? null),
    todayIn(new Date()),
  );
  if (due) await refreshSampleCapacity();
  return due;
}
