// The two steps every write tool takes. A dry run plans the change inside a private copy of the
// app, stores exactly what it would change (mcp_changes) and saves nothing else. The same call
// with dry_run false and the preview id saves that stored change, as the signed-in person, if
// the preview is under 15 minutes old and the record has not been saved since. The database's
// own rules still decide: its policies refuse a show that is not the caller's, and its lock
// refuses an issued or signed version.
import type { ToolContext } from "@lovable.dev/mcp-js";

import { shiftDates, type Dataset } from "../../legacy/storage-rules";
import type { Plan, PlanMeta } from "./engine";
import { openHub, type Hub } from "./hub";
import { supabaseForUser } from "./supabase";
import { problem, reply } from "./tool-helpers";

export const PREVIEW_MINUTES = 15;
type Json = Record<string, unknown>;

export interface WriteCall {
  tool: string;
  dataset: Dataset | undefined;
  dryRun: boolean | undefined;
  previewId: string | undefined;
  /** Everything else the tool was called with; a real run must repeat it exactly. */
  args: Json;
  src?: string;
  plan(hub: Hub, meta: PlanMeta): Promise<Plan | null> | Plan | null;
  /** Runs after a real save, for work that is not part of the record (a PDF). */
  after?(hub: Hub, batchId: string): Promise<Json>;
  notFound: string;
}

/** Sorted keys, so the same arguments always give the same text. */
export function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.entries(v as Json)
      .filter(([, x]) => x !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, x]) => `${JSON.stringify(k)}:${stable(x)}`)
      .join(",")}}`;
  return JSON.stringify(v ?? null);
}
export async function argsHash(tool: string, dataset: string, args: Json): Promise<string> {
  const bytes = new TextEncoder().encode(stable({ tool, dataset, args }));
  const sum = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(sum)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Why a stored preview may not be applied now, or null when it may. */
export function previewProblem(
  row: {
    user_id: string;
    tool: string;
    dataset: string;
    args_hash: string;
    created_at: string;
    applied_at: string | null;
    base_updated_at: string;
  } | null,
  now: {
    userId: string;
    tool: string;
    dataset: string;
    hash: string;
    at: number;
    savedAt: string | null;
  },
): string | null {
  if (!row || row.user_id !== now.userId)
    return "No preview of yours has that id. Run the tool as a dry run first.";
  if (row.tool !== now.tool || row.dataset !== now.dataset)
    return `That preview is for ${row.tool} on ${row.dataset} data, not this call.`;
  if (row.applied_at)
    return "That preview was already applied. Run a new dry run for another change.";
  if (now.at - Date.parse(row.created_at) > PREVIEW_MINUTES * 60_000)
    return `That preview is older than ${PREVIEW_MINUTES} minutes. Run the dry run again.`;
  if (row.args_hash !== now.hash)
    return "The arguments differ from the dry run. Repeat the dry run's arguments exactly, or run a new dry run.";
  if (!now.savedAt) return "That record is no longer there.";
  if (Date.parse(now.savedAt) !== Date.parse(row.base_updated_at))
    return "It was changed after the preview was made. Run the dry run again to see the change against what is there now.";
  return null;
}

export const mayWriteSet = (dataset: Dataset, role: string): boolean =>
  dataset === "live" || role === "Admin";

export async function runWrite(ctx: ToolContext, call: WriteCall) {
  const dry = call.dryRun !== false;
  const hub = await openHub(ctx, call.dataset);
  const userId = ctx.getUserId();
  if (!userId) return problem("Sign in to the Estimating Hub first.");
  const hash = await argsHash(call.tool, hub.dataset, call.args);

  if (dry) {
    const batch = crypto.randomUUID();
    const meta: PlanMeta = { tool: call.tool, batch, at: new Date().toISOString() };
    if (call.src) meta.src = call.src;
    const plan = await call.plan(hub, meta);
    if (!plan) return problem(call.notFound);
    if (!plan.ok) return problem(plan.error);
    const changes = (plan.report["changes"] as unknown[] | undefined) ?? [];
    const sampleOnly = !mayWriteSet(hub.dataset, hub.me.role);
    const note = sampleOnly
      ? "Sample data is read only for estimators, so this preview cannot be saved. Use live data for a real run."
      : null;
    if (!changes.length || sampleOnly)
      return reply(hub.dataset, {
        dry_run: true,
        saved: false,
        preview_id: null,
        ...(note ? { cannot_save: note } : { nothing_to_change: true }),
        ...plan.report,
      });
    const base = hub.savedAt[plan.target.table].get(plan.target.id);
    if (!base) return problem("That record is no longer there.");
    const stored = await hub.db.from("mcp_changes").insert({
      id: batch,
      user_id: userId,
      actor_name: hub.me.name,
      dataset: hub.dataset,
      tool: call.tool,
      target_table: plan.target.table,
      target_id: plan.target.id,
      args_hash: hash,
      base_updated_at: base,
      // Sample rows are stored as of the sample day and shown moved forward.
      patch: shiftDates(plan.patch, -hub.days),
      patch_del: plan.gone,
      undo: plan.undo,
      report: plan.report,
      undoes: typeof call.args["batch_id"] === "string" ? call.args["batch_id"] : null,
    } as never);
    if (stored.error) {
      console.error("[mcp] preview not stored", stored.error.message);
      return problem("The preview could not be kept just now. Try again.");
    }
    return reply(hub.dataset, {
      dry_run: true,
      saved: false,
      preview_id: batch,
      preview_expires: new Date(Date.now() + PREVIEW_MINUTES * 60_000).toISOString(),
      next: "Nothing is saved yet. To save exactly this, call again with the same arguments, dry_run false and this preview_id.",
      ...plan.report,
    });
  }

  if (!call.previewId)
    return problem("A real run needs the preview_id from a dry run. Run it without dry_run first.");
  if (!mayWriteSet(hub.dataset, hub.me.role))
    return problem("Sample data is read only for estimators. Nothing was saved.");
  const found = await hub.db
    .from("mcp_changes")
    .select(
      "id,user_id,tool,dataset,target_table,target_id,args_hash,base_updated_at,patch,patch_del,report,created_at,applied_at",
    )
    .eq("id", call.previewId)
    .maybeSingle();
  if (found.error) return problem("The preview could not be read just now. Try again.");
  const row = found.data as
    | (Parameters<typeof previewProblem>[0] & {
        id: string;
        target_table: "workbooks" | "projects";
        target_id: string;
        patch: Json;
        patch_del: string[];
        report: Json;
      })
    | null;
  const current = row
    ? await hub.db
        .from(row.target_table)
        .select("doc,updated_at")
        .eq("dataset", hub.dataset)
        .eq("id", row.target_id)
        .maybeSingle()
    : null;
  const now = current?.data as { doc: Json; updated_at: string } | null | undefined;
  const no = previewProblem(row, {
    userId,
    tool: call.tool,
    dataset: hub.dataset,
    hash,
    at: Date.now(),
    savedAt: now?.updated_at ?? null,
  });
  if (no || !row || !now)
    return problem(`${no ?? "That record is no longer there."} Nothing was saved.`);

  const doc: Json = { ...now.doc, ...row.patch };
  for (const key of row.patch_del ?? []) delete doc[key];
  // The audit log takes the tool and the batch from these two headers.
  const db = supabaseForUser(ctx, { "x-hub-tool": `mcp:${call.tool}`, "x-hub-batch": row.id });
  const saved = await db
    .from(row.target_table)
    .update({ doc } as never)
    .eq("dataset", hub.dataset)
    .eq("id", row.target_id)
    .eq("updated_at", now.updated_at)
    .select("id");
  if (saved.error) {
    console.error("[mcp] write refused", saved.error.message);
    return problem(
      /issued|signed|locked|read only/i.test(saved.error.message)
        ? "That version is issued or signed, so it is read only. Nothing was saved."
        : "The Hub refused the change. Nothing was saved.",
    );
  }
  if (!saved.data?.length)
    return problem(
      "Nothing was saved: the record changed a moment ago, or it is not yours to change. Run the dry run again.",
    );
  await hub.db
    .from("mcp_changes")
    .update({ applied_at: new Date().toISOString() } as never)
    .eq("id", row.id);
  const extra = call.after ? await call.after(hub, row.id) : {};
  return reply(hub.dataset, {
    dry_run: false,
    saved: true,
    batch_id: row.id,
    undo: "undo_batch with this batch_id reverses it, as long as nobody has edited those lines since.",
    in_the_app:
      "Each line shows Filled by Claude until a person accepts it there. The version cannot be issued before that.",
    ...extra,
    ...row.report,
  });
}
