import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";

import { NO_PROJECT, TWO_STEP, WRITES, datasetArg, writeArgs } from "../tool-helpers";
import { runWrite } from "../write";

export default defineTool({
  name: "import_fast_lane",
  title: "Log a Fast Lane ballpark on a show",
  description:
    "Log the Fastlane Lite ballpark on a show: the low and high, its split by category, and the PDF. Use it as the last step of a Fast Lane run. It shows on the queue, the project page and the Compare step, and never creates workbook lines. by_category takes dollars per category (rental, graphics, flooring, av, furniture, transportation, i&d, client purchase, random item); GC and tax are left out, as on Main." +
    TWO_STEP,
  inputSchema: {
    project: z.string().describe("Project id (for example p101) or job number."),
    ballpark: z
      .object({
        low: z.number().positive(),
        high: z.number().positive(),
        total: z
          .number()
          .positive()
          .optional()
          .describe(
            "The single number, when the run gives one. Otherwise the split's sum, or the midpoint.",
          ),
        note: z.string().optional(),
        minutes: z.number().positive().optional().describe("Minutes the run took."),
      })
      .strict(),
    by_category: z.record(z.string(), z.number()).optional(),
    pdf: z
      .object({
        file_name: z.string().regex(/\.pdf$/i),
        base64: z.string().max(8_000_000).describe("The PDF's bytes, base64."),
      })
      .strict()
      .optional(),
    ...writeArgs,
    ...datasetArg,
  },
  annotations: WRITES,
  handler: ({ dataset, dry_run, preview_id, project, ballpark, by_category, pdf }, ctx) =>
    runWrite(ctx, {
      tool: "import_fast_lane",
      dataset,
      dryRun: dry_run,
      previewId: preview_id,
      // The file is named in the arguments by its size, not carried in the preview.
      args: {
        project,
        ballpark,
        by_category,
        pdf: pdf ? { file_name: pdf.file_name, size: pdf.base64.length } : null,
      },
      src: "Fast Lane",
      notFound: NO_PROJECT,
      plan: (hub, meta) =>
        hub.engine.planFastLane(project, meta, {
          ...ballpark,
          by_category: by_category ?? {},
          pdf_name: pdf?.file_name ?? null,
        }),
      after: async (hub) => {
        if (!pdf) return { pdf_attached: false };
        const found = hub.engine.findProject(project);
        if (!found) return { pdf_attached: false };
        let bytes: Uint8Array;
        try {
          bytes = Uint8Array.from(atob(pdf.base64), (c) => c.charCodeAt(0));
        } catch {
          return {
            pdf_attached: false,
            pdf_note:
              "The PDF was not valid base64, so it was not attached. The ballpark is saved.",
          };
        }
        const up = await hub.db.storage
          .from("decks")
          .upload(`${hub.dataset}/fl-${found.id}.pdf`, bytes, {
            contentType: "application/pdf",
            upsert: true,
          });
        return up.error
          ? {
              pdf_attached: false,
              pdf_note:
                "The PDF could not be stored. The ballpark is saved; attach the PDF in the app.",
            }
          : { pdf_attached: true };
      },
    }),
});
