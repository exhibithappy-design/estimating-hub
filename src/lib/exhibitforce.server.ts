// The ExhibitForce inventory sync: downloads the rental inventory export, checks it, and brings
// the Hub's inventory in line. Run by the Monday schedule and by an admin's "Sync now". The Hub
// only reads the export. If any check fails, nothing in the Hub changes.
// The link carries an access token: it is read from the environment here and never logged.
import type { SupabaseClient } from "@supabase/supabase-js";

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { todayIn } from "@/legacy/today";

import {
  EF_CHECKS,
  EF_FAILED,
  EF_STATE_KEY,
  EF_TOOL,
  EfError,
  categoryMap,
  checkCount,
  efShouldNotify,
  mergeInventory,
  nextVersion,
  priceNote,
  readExport,
  type EfCheck,
  type EfRead,
  type InvItem,
  type Merge,
} from "./exhibitforce-rules";

const admin = supabaseAdmin as unknown as SupabaseClient;
const BUCKET = "exhibitforce";
type Doc = Record<string, unknown>;

export interface EfBy {
  id: string;
  name: string;
}
export interface EfOutcome {
  ok: boolean;
  at: string | null;
  /** Which check failed, in plain words. */
  problem: string | null;
  dry: boolean;
  exported: string | null;
  rows: number;
  items: number;
  matched: number;
  added: number;
  gone: number;
  owned: number;
  cost: number;
  retail: number;
  duplicates: number;
  negative: number;
  noNumber: number;
  /** The rate card version published by this run, when a cost or retail changed. */
  version: string | null;
  changed: boolean;
  categories: Record<string, string>;
}

interface RateRow {
  id: string;
  version: string;
  status: string;
  doc: Doc;
  meta: Doc | null;
  updated_at: string;
}

const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

/** The export as bytes. Errors say which check failed and nothing about the link. */
export async function download(fetcher: typeof fetch = fetch): Promise<Uint8Array> {
  const url = process.env["EXHIBITFORCE_INVENTORY_URL"];
  if (!url) throw new EfError("download", "The ExhibitForce link is not set.");
  let res: Response;
  try {
    res = await fetcher(url, { redirect: "follow", signal: AbortSignal.timeout(60_000) });
  } catch {
    throw new EfError("download", "ExhibitForce did not answer.");
  }
  if (res.status === 401 || res.status === 403)
    throw new EfError("token", `ExhibitForce answered ${res.status}.`);
  if (!res.ok) throw new EfError("download", `ExhibitForce answered ${res.status}.`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length < 512 || OLE.some((b, i) => bytes[i] !== b))
    throw new EfError("file", "The download is not an Excel .xls file.");
  return bytes;
}

/** Sheet1 of the workbook as rows of cells. */
export async function sheetOf(bytes: Uint8Array): Promise<unknown[][]> {
  try {
    const XLSX = await import("xlsx");
    const book = XLSX.read(bytes, { type: "array" });
    const first = book.SheetNames[0];
    const sheet = first ? book.Sheets[first] : undefined;
    if (!sheet) throw new Error("no sheet");
    return XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: "" }) as unknown[][];
  } catch {
    throw new EfError("file", "The download could not be read as Excel.");
  }
}

async function state(): Promise<Doc | null> {
  const row = await admin.from("sync_state").select("doc").eq("key", EF_STATE_KEY).maybeSingle();
  if (row.error) throw row.error;
  return (row.data?.doc as Doc | undefined) ?? null;
}
async function saveState(doc: Doc): Promise<void> {
  const saved = await admin
    .from("sync_state")
    .upsert({ key: EF_STATE_KEY, doc, updated_at: new Date().toISOString() });
  if (saved.error) throw saved.error;
}

const blank = (dry: boolean): EfOutcome => ({
  ok: false,
  at: null,
  problem: null,
  dry,
  exported: null,
  rows: 0,
  items: 0,
  matched: 0,
  added: 0,
  gone: 0,
  owned: 0,
  cost: 0,
  retail: 0,
  duplicates: 0,
  negative: 0,
  noNumber: 0,
  version: null,
  changed: false,
  categories: {},
});

async function failed(check: EfCheck, detail: string, dry: boolean, retry: boolean): Promise<EfOutcome> {
  console.error(`ExhibitForce sync failed (${check}): ${detail}`);
  const problem = EF_CHECKS[check];
  let previous: Doc | null = null;
  if (!dry) {
    try {
      previous = await state();
      const now = new Date().toISOString();
      await saveState({
        ...(previous ?? {}),
        ok: false,
        failed_at: now,
        check,
        problem,
        retried: retry,
      });
      if (efShouldNotify(previous)) {
        const id = `ef${Date.now().toString(36)}`;
        // Kind "assistant" is read by admins only (the notifications read policy).
        const note = await admin.from("notifications").insert({
          id,
          dataset: "live",
          kind: "assistant",
          doc: {
            id,
            kind: "assistant",
            text: `${EF_FAILED} ${problem}`,
            at: now,
            link: null,
            read: false,
          },
        });
        if (note.error) console.error("The ExhibitForce failure notice was not saved");
      }
    } catch {
      console.error("The ExhibitForce sync state was not saved");
    }
  }
  return {
    ...blank(dry),
    at: typeof previous?.["at"] === "string" ? previous["at"] : null,
    problem,
  };
}

const inventoryOf = (doc: Doc): InvItem[] =>
  Array.isArray(doc["inventory"]) ? (doc["inventory"] as InvItem[]) : [];

export interface EfOptions {
  dry?: boolean;
  /** True on the one automatic second try, so a second failure does not ask for a third. */
  retry?: boolean;
  /** Tests hand in the file instead of downloading it. */
  bytes?: Uint8Array;
}

/**
 * The sync. Everything is read and checked first; nothing is written unless all of it passed.
 * Owned counts, names, categories and new items go into the latest rate card as it stands.
 * A cost or retail change never alters a published card: it publishes a new version instead.
 */
export async function syncExhibitForce(by: EfBy | null, opts: EfOptions = {}): Promise<EfOutcome> {
  const dry = opts.dry === true;
  let bytes: Uint8Array;
  let read: EfRead;
  let previous: Doc | null;
  let rows: RateRow[];
  try {
    bytes = opts.bytes ?? (await download());
    read = readExport(await sheetOf(bytes));
    previous = await state();
    checkCount(typeof previous?.["items"] === "number" ? previous["items"] : null, read.items.length);
    const found = await admin
      .from("rate_cards")
      .select("id,version,status,doc,meta,updated_at")
      .order("updated_at");
    if (found.error) throw new EfError("save", "The rate cards could not be read.");
    rows = (found.data ?? []) as RateRow[];
  } catch (error) {
    if (error instanceof EfError) return failed(error.check, error.message, dry, opts.retry === true);
    return failed("save", "The sync state could not be read.", dry, opts.retry === true);
  }
  const published = rows.filter((r) => r.status === "published");
  const latest = published.at(-1);
  const draft = rows.find((r) => r.status === "draft");
  if (!latest) return failed("save", "No published rate card was found.", dry, opts.retry === true);

  const today = todayIn(new Date());
  const cats = categoryMap(inventoryOf(latest.doc), read.items);
  // What differs from the latest published card: the numbers the report gives.
  const inPlace = mergeInventory(inventoryOf(latest.doc), read.items, false, cats);
  const priced: Merge | null = inPlace.prices.length
    ? mergeInventory(inventoryOf(latest.doc), read.items, true, cats)
    : null;
  const version = priced ? nextVersion(published.map((r) => r.version), today) : null;
  const draftMerge = draft ? mergeInventory(inventoryOf(draft.doc), read.items, true, cats) : null;
  const changed = inPlace.changed || Boolean(priced) || Boolean(draftMerge?.changed);
  const now = new Date().toISOString();
  const outcome: EfOutcome = {
    ok: true,
    at: now,
    problem: null,
    dry,
    exported: read.exported,
    rows: read.rows,
    items: read.items.length,
    matched: inPlace.matched,
    added: inPlace.added.length,
    gone: inPlace.gone.length,
    owned: inPlace.owned,
    cost: inPlace.cost,
    retail: inPlace.retail,
    duplicates: read.duplicates.length,
    negative: read.negative.length,
    noNumber: read.noNumber.length,
    version,
    changed,
    categories: cats,
  };
  if (dry) return outcome;

  try {
    if (priced && version) {
      // A cost or retail changed: the published card stays as it is and a new version follows it.
      const made = await admin.from("rate_cards").insert({
        version,
        status: "published",
        published_at: today,
        published_by: EF_TOOL,
        note: priceNote(inPlace.prices),
        doc: { ...latest.doc, inventory: priced.inventory },
        meta: { changes: inPlace.prices.length, ef: true },
      });
      if (made.error) throw made.error;
    } else if (inPlace.changed) {
      const saved = await admin
        .from("rate_cards")
        .update({ doc: { ...latest.doc, inventory: inPlace.inventory } })
        .eq("id", latest.id)
        .eq("updated_at", latest.updated_at)
        .select("id");
      if (saved.error) throw saved.error;
      if (!saved.data?.length) throw new Error("The rate card changed while the sync ran.");
    }
    if (draft && draftMerge?.changed) {
      const saved = await admin
        .from("rate_cards")
        .update({ doc: { ...draft.doc, inventory: draftMerge.inventory } })
        .eq("id", draft.id)
        .eq("updated_at", draft.updated_at)
        .select("id");
      if (saved.error) throw saved.error;
      // Someone saved the draft while the sync ran: their copy stands, and the next sync merges it.
    }
    if (changed) {
      const logged = await admin.from("audit_log").insert({
        table_name: "rate_cards",
        record_id: version ?? latest.version,
        dataset: "live",
        action: version ? "insert" : "update",
        tool: EF_TOOL,
        actor: by?.id ?? null,
        actor_name: by?.name ?? EF_TOOL,
        before: { version: latest.version, items: inventoryOf(latest.doc).length },
        after: {
          version: version ?? latest.version,
          exported: read.exported,
          items: (priced ?? inPlace).inventory.length,
          added: inPlace.added.length,
          not_in_exhibitforce: inPlace.gone,
          back_in_exhibitforce: inPlace.returned,
          owned_changed: inPlace.owned,
          details_changed: inPlace.details,
          prices: inPlace.prices,
        },
      });
      if (logged.error) throw logged.error;
    }
    await saveState({
      ok: true,
      at: now,
      by: by?.name ?? "schedule",
      exported: read.exported,
      rows: read.rows,
      items: read.items.length,
      added: inPlace.added.length,
      gone: inPlace.gone.length,
      owned: inPlace.owned,
      cost: inPlace.cost,
      retail: inPlace.retail,
      version,
      // The first card the sync wrote into: the sample set keeps the inventory of the one before.
      sample_version:
        typeof previous?.["sample_version"] === "string" ? previous["sample_version"] : latest.version,
      duplicates: read.duplicates,
      negative: read.negative,
      no_number: read.noNumber,
    });
  } catch (error) {
    return failed(
      "save",
      error instanceof Error ? error.message : "The inventory could not be saved.",
      false,
      opts.retry === true,
    );
  }
  // The last good file is kept privately, so a bad sync can be traced.
  const kept = await admin.storage
    .from(BUCKET)
    .upload("last-good.xls", bytes, { contentType: "application/vnd.ms-excel", upsert: true });
  if (kept.error) console.error("The last good ExhibitForce file was not kept");
  return outcome;
}
