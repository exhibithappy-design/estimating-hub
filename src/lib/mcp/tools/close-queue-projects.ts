import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";

import { QUEUE_TWO_STEP, WRITES, datasetArg, writeArgs } from "../tool-helpers";
import { runWrite } from "../write";

const closing = z
  .object({
    project: z.string().min(1).describe("Project id (for example p101) or job number."),
    outcome: z
      .enum(["delivered", "cancelled"])
      .describe("delivered: the pricing went out and the work is done. cancelled: it is not happening."),
    closed_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .describe("The day it was delivered or cancelled, YYYY-MM-DD."),
    note: z.string().optional().describe("One line on why, kept with the show."),
  })
  .strict();

export default defineTool({
  name: "close_queue_projects",
  title: "Close queue shows",
  description:
    "Move shows out of the active queue and out of capacity without deleting them: each is marked delivered or cancelled with the day it closed. Closed shows stay in the client's history and in reporting, and list_queue returns them with include_closed. Use it when the whiteboard or the P2E channel shows a job is done or dropped. A show nobody has started a version on can be closed by anyone on the estimating team or an admin; a show that has a version can be closed only by its estimator or an admin, and otherwise comes back as skipped with the reason. A row that matches no show is skipped, never guessed. There is no delete tool: nothing here or anywhere else removes a show." +
    QUEUE_TWO_STEP,
  inputSchema: {
    projects: z.array(closing).min(1).max(50).describe("One entry per show to close, 50 at most."),
    ...writeArgs,
    ...datasetArg,
  },
  annotations: WRITES,
  handler: ({ dataset, dry_run, preview_id, projects }, ctx) =>
    runWrite(ctx, {
      tool: "close_queue_projects",
      dataset,
      dryRun: dry_run,
      previewId: preview_id,
      args: { projects },
      notFound: "Nothing to plan.",
      inTheApp:
        "The shows are out of the queue and the capacity views and show as Delivered or Cancelled on their client's page. A person can reopen one from its status badge.",
      undoNote:
        "undo_batch with this batch_id reopens them as they were, as long as nobody has changed them since.",
      plan: (hub, meta) => hub.engine.planClose(meta, projects),
    }),
});
