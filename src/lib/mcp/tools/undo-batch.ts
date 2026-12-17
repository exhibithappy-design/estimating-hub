import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";

import { TWO_STEP, WRITES, datasetArg, writeArgs } from "../tool-helpers";
import { BATCH, runWrite } from "../write";

export default defineTool({
  name: "undo_batch",
  title: "Undo one batch",
  description:
    "Reverse one saved batch from a write tool, by the batch_id it returned: its lines are removed or put back as they were. Use it when the person says a load or change was wrong. It is refused, and nothing changes, if anyone edited one of those lines since; accepting a line does not count as editing it. For a batch from upsert_queue_projects or close_queue_projects it puts each show's fields back; a show that batch added is closed as cancelled, never deleted." +
    TWO_STEP,
  inputSchema: {
    batch_id: z.string().uuid().describe("The batch_id a write tool returned when it saved."),
    ...writeArgs,
    ...datasetArg,
  },
  annotations: { ...WRITES, destructiveHint: true },
  handler: ({ dataset, dry_run, preview_id, batch_id }, ctx) =>
    runWrite(ctx, {
      tool: "undo_batch",
      dataset,
      dryRun: dry_run,
      previewId: preview_id,
      args: { batch_id },
      notFound: "No saved batch has that id in this data set.",
      plan: async (hub, meta) => {
        const [batch, undone] = await Promise.all([
          hub.db
            .from("mcp_changes")
            .select("tool,dataset,target_table,target_id,undo,applied_at")
            .eq("id", batch_id)
            .maybeSingle(),
          hub.db
            .from("mcp_changes")
            .select("id")
            .eq("undoes", batch_id)
            .not("applied_at", "is", null)
            .limit(1),
        ]);
        const row = batch.data as {
          tool: string;
          dataset: string;
          target_table: string;
          target_id: string;
          undo: unknown[];
          applied_at: string | null;
        } | null;
        if (!row || row.dataset !== hub.dataset) return null;
        if (!row.applied_at)
          return {
            ok: false as const,
            error: "That is a preview that was never saved, so there is nothing to undo.",
          };
        if (row.tool === "undo_batch")
          return {
            ok: false as const,
            error: "An undo cannot be undone. Run the original tool again instead.",
          };
        if (undone.data?.length)
          return { ok: false as const, error: "That batch was already undone." };
        // A queue batch covers several shows; the shows it added are closed, never deleted.
        if (row.target_id === BATCH) return hub.engine.planQueueUndo(meta, row.undo ?? []);
        return hub.engine.planUndo(row.target_table, row.target_id, meta, row.undo ?? []);
      },
    }),
});
