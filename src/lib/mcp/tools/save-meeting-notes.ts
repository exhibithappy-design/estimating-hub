import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";

import {
  NO_VERSION,
  TWO_STEP,
  WRITES,
  datasetArg,
  workbookArgs,
  workbookRef,
  writeArgs,
} from "../tool-helpers";
import { runWrite } from "../write";

export default defineTool({
  name: "save_meeting_notes",
  title: "File a meeting into Meeting Notes",
  description:
    "File a P2E or other meeting into the Meeting Notes step of a draft version: the summary on top, the full transcript underneath, with the date, who attended and a link to the recording. Use it after summarising a Zoom or Wispr transcript for a job. It adds a dated entry and never changes what the estimator typed; calling it again for the same meeting_id updates the entry it made." +
    TWO_STEP,
  inputSchema: {
    ...workbookArgs,
    kind: z.string().describe("P2E, Design review, Client call or Internal."),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .describe("The meeting date, YYYY-MM-DD."),
    title: z.string().optional(),
    meeting_id: z
      .string()
      .optional()
      .describe("The meeting's id at its source (Zoom), so a re-run updates the same entry."),
    attendees: z.array(z.string()).optional(),
    summary: z
      .string()
      .min(1)
      .describe(
        "The estimating summary, one point per line: scope and quantities, dates, budget, client asks.",
      ),
    decisions: z.string().optional().describe("Decisions and must-haves, one per line."),
    actions: z.string().optional().describe("Open items and actions, one per line."),
    transcript: z
      .string()
      .max(400_000)
      .optional()
      .describe('The full transcript, as "Speaker: text" lines or a Zoom .vtt.'),
    source_link: z.string().url().optional().describe("Link to the recording."),
    ...writeArgs,
    ...datasetArg,
  },
  annotations: WRITES,
  handler: (
    { dataset, dry_run, preview_id, workbook_id, project, version, concept, ...meeting },
    ctx,
  ) => {
    const ref = { workbook_id, project, version, concept };
    return runWrite(ctx, {
      tool: "save_meeting_notes",
      dataset,
      dryRun: dry_run,
      previewId: preview_id,
      args: { ...ref, ...meeting },
      src: meeting.source_link ?? "a meeting",
      notFound: NO_VERSION,
      plan: (hub, meta) => hub.engine.planMeeting(workbookRef(ref), meta, meeting),
    });
  },
});
