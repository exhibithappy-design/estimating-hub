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

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const fields = z
  .object({
    width_ft: z.number().positive().optional(),
    depth_ft: z.number().positive().optional(),
    booth_no: z.string().optional(),
    city: z
      .string()
      .optional()
      .describe(
        'Show city as "City, ST", for example "Austin, TX". It drives tax, freight and I&D rates.',
      ),
    venue: z.string().optional(),
    hall: z.string().optional(),
    install_start: day.optional(),
    show_open: day.optional(),
    show_close: day.optional(),
  })
  .strict();

export default defineTool({
  name: "set_job_details",
  title: "Set a draft's job details",
  description:
    "Set the Client Info fields of a draft version: booth size, booth number, show city, venue, hall, and the install, open and close dates. Use it when a P2E or an export gives these. Changing the city or size re-prices tax, freight, flooring and I&D, and the dry run shows the effect on the total. A field a person typed in the app is left alone and reported as skipped." +
    TWO_STEP,
  inputSchema: { ...workbookArgs, fields, ...writeArgs, ...datasetArg },
  annotations: WRITES,
  handler: ({ dataset, dry_run, preview_id, fields: f, ...ref }, ctx) =>
    runWrite(ctx, {
      tool: "set_job_details",
      dataset,
      dryRun: dry_run,
      previewId: preview_id,
      args: { ...ref, fields: f },
      notFound: NO_VERSION,
      plan: (hub, meta) => hub.engine.planJob(workbookRef(ref), meta, f),
    }),
});
