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
  name: "set_booth_sections",
  title: "Add, rename or reorder booth sections",
  description:
    "Add, rename or reorder the booth sections of a draft version (Reception, Main tower, Meeting room…), before lines go in. Give the sections in the order wanted; a section not listed stays, after the listed ones. Nothing is ever removed, and lines keep their section. Use rename_from to rename one." +
    TWO_STEP,
  inputSchema: {
    ...workbookArgs,
    sections: z
      .array(
        z
          .object({
            name: z.string().min(1).describe("The section's name."),
            rename_from: z.string().optional().describe("Its current name, when renaming."),
          })
          .strict(),
      )
      .min(1)
      .max(40),
    ...writeArgs,
    ...datasetArg,
  },
  annotations: WRITES,
  handler: ({ dataset, dry_run, preview_id, sections, ...ref }, ctx) =>
    runWrite(ctx, {
      tool: "set_booth_sections",
      dataset,
      dryRun: dry_run,
      previewId: preview_id,
      args: { ...ref, sections },
      notFound: NO_VERSION,
      plan: (hub, meta) => hub.engine.planSections(workbookRef(ref), meta, sections),
    }),
});
