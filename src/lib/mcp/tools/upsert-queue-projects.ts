import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";

import { QUEUE_TWO_STEP, WRITES, datasetArg, writeArgs } from "../tool-helpers";
import { runWrite } from "../write";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const project = z
  .object({
    name_answers: z.record(z.string(),z.unknown()).optional().describe('Only explicit person-selected client/show {id} or {separate:true}; never choose a match yourself.'),
    project_id: z
      .string()
      .optional()
      .describe(
        "Only after a dry run returned a conflict for this row: the project_id of the candidate the person picked.",
      ),
    client: z.string().min(1).describe("Client name, as the team writes it."),
    show_name: z.string().min(1).describe("Show name, for example CES 2027."),
    job_number: z.string().optional().describe("Job number, when one exists. Matched first."),
    width_ft: z.number().positive().optional().describe("Booth width in feet."),
    depth_ft: z.number().positive().optional().describe("Booth depth in feet."),
    city: z.string().optional().describe('Show city as "City, ST", for example "Las Vegas, NV".'),
    venue: z.string().optional(),
    show_open: day.optional().describe("YYYY-MM-DD."),
    show_close: day.optional().describe("YYYY-MM-DD."),
    estimator: z
      .string()
      .optional()
      .describe(
        'Name or work email of someone on the estimating team, or "Unassigned". A name that is not on the team stops the call with the list of valid names; it never creates a person.',
      ),
    brand_rep: z
      .string()
      .optional()
      .describe("Name or work email of someone on the Hub's cross-department list."),
    pricing_type: z.enum(["Fast Lane", "Guaranteed", "Revision"]).optional(),
    status: z
      .enum(["queued", "progress", "design", "client", "hold"])
      .optional()
      .describe(
        "queued, progress (in progress), design (coming from design), client (with client) or hold (on hold). Left out, a new show is queued.",
      ),
    p2e_date: day.optional().describe("P2E meeting date, YYYY-MM-DD."),
    start_date: day
      .optional()
      .describe(
        "When pricing starts, YYYY-MM-DD. Left out, the show occupies its estimator from the day after the P2E through the due date.",
      ),
    due_date: day
      .optional()
      .describe("YYYY-MM-DD. A due date earlier than the P2E date is refused for that row."),
    planned_hours: z
      .number()
      .positive()
      .optional()
      .describe(
        "Hours of pricing this show needs. Left out, the Hub uses its default for the pricing type and booth size, and marks the show as using default hours.",
      ),
    source: z
      .enum(["whiteboard", "p2e_channel", "manual"])
      .describe(
        "Where this row came from: a photo of the estimating whiteboard, the P2E Zoom channel, or the person telling you.",
      ),
    source_ref: z
      .string()
      .optional()
      .describe("Where exactly, for example the Zoom message id or the photo's date."),
    notes: z.string().optional(),
  })
  .strict();

export default defineTool({
  name: "upsert_queue_projects",
  title: "Add or update queue shows",
  description:
    "Keep the estimating queue current from outside the Hub: add shows that are not in it yet, or update shows that have no version yet, from the P2E Zoom channel, a photo of the estimating whiteboard, or what the person tells you. Up to 50 shows in one call, so a whole sync is one preview. Each row is matched to an existing show by job number first, then by client, show name and booth size. If more than one show could match, the row comes back as a conflict with the candidates and is not changed: show the candidates to the person and resend that row with the project_id they choose. Never resolve a conflict by guessing. A show that already has a version comes back as the match and is skipped, so a duplicate is never made. A field a person typed or edited in the app is never overwritten; it comes back under skipped_fields. A new show carries a From P2E channel, From whiteboard or Manual label in the queue until a person links it to a project or starts pricing it. Anyone on the estimating team and any admin can use it. This tool never deletes; use close_queue_projects to take a show out of the queue." +
    QUEUE_TWO_STEP,
  inputSchema: {
    projects: z.array(project).min(1).max(50).describe("One entry per show, 50 at most."),
    ...writeArgs,
    ...datasetArg,
  },
  annotations: WRITES,
  handler: ({ dataset, dry_run, preview_id, projects }, ctx) =>
    runWrite(ctx, {
      tool: "upsert_queue_projects",
      dataset,
      dryRun: dry_run,
      previewId: preview_id,
      args: { projects },
      notFound: "Nothing to plan.",
      inTheApp:
        "Each new show is in the queue with its source label until a person links it to a project or starts its first version. Shows without their own planned hours say default hours.",
      undoNote:
        "undo_batch with this batch_id puts every show back as it was, as long as nobody has changed them since. A show this batch added is closed as cancelled, never deleted.",
      plan: (hub, meta) => hub.engine.planQueue(meta, projects),
    }),
});
