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

const line = z
  .object({
    line_id: z
      .string()
      .optional()
      .describe("A line_id from an earlier result, to update that exact line."),
    key: z
      .string()
      .optional()
      .describe(
        "Your own stable key for the line; a later call with the same key updates it instead of adding another.",
      ),
    name: z
      .string()
      .optional()
      .describe(
        "The line's name. On Rental Misc, Flooring and AV use the rate card row's exact name to price from the rate card.",
      ),
    sku: z
      .string()
      .optional()
      .describe("Steelhead Items: the item number, for example #BMF-39.06x95.20."),
    qty: z.number().optional().describe("Quantity."),
    section: z.string().optional().describe("Booth section name; made if it does not exist yet."),
    cost: z
      .number()
      .optional()
      .describe(
        "Unit cost in dollars, only for a quote or custom line that is not on the rate card (furniture, random item, custom misc, flooring or AV).",
      ),
    markup: z.number().optional().describe("Markup multiplier for a custom line, for example 1.5."),
    vendor: z.string().optional().describe("Furniture: the vendor, for example AFR or Cort."),
    quote: z
      .boolean()
      .optional()
      .describe(
        "AV custom line: true when it is a vendor quote that already includes delivery and service.",
      ),
    includes: z
      .string()
      .optional()
      .describe(
        'Flooring or AV quote or custom line: what it includes, for the proposal, separated by commas, for example (2) 43" monitors, (1) LED wall.',
      ),
    substrate: z
      .string()
      .optional()
      .describe(
        "Graphics: the substrate, by rate card name or a common word (SEG, backlit, vinyl).",
      ),
    width_in: z.number().optional(),
    height_in: z.number().optional(),
    length_in: z.number().optional(),
    sides: z.number().optional(),
    kind: z
      .enum(["hanging", "buyout"])
      .optional()
      .describe(
        "Graphics: hanging for a hanging sign (length_ft, width_ft, height_ft). New Build: buyout for a bought item.",
      ),
    length_ft: z.number().optional(),
    width_ft: z.number().optional(),
    height_ft: z.number().optional(),
    double_sided: z.boolean().optional(),
    letter_type: z.string().optional().describe("3D Logos: the letter type, by rate card name."),
    letters: z.number().optional().describe("3D Logos: how many letters."),
    omc: z.boolean().optional(),
    group: z.string().optional().describe("GC: the group, for example Hanging Sign/Rigging."),
    rate: z.number().optional().describe("GC: the rate from the show kit."),
    notes: z.string().optional(),
    link: z.string().optional(),
    materials: z
      .array(z.object({ name: z.string(), qty: z.number().optional() }).strict())
      .optional()
      .describe("New Build or Client Purchase: materials by rate card name."),
    other_costs: z
      .array(z.object({ name: z.string(), cost: z.number(), qty: z.number().optional() }).strict())
      .optional(),
    production_hours: z.number().optional(),
    detailing_hours: z.number().optional(),
  })
  .strict();

export default defineTool({
  name: "upsert_lines",
  title: "Add or update lines on one step",
  description:
    "Add or update lines on one step of a draft version: steelhead-items, rental-misc, new-build, client-purchase, flooring, av, furniture, graphics, logos, random-item or gc. Use it when the person gives you items and quantities to type in. Prices come from the version's rate card; give a cost only for a quote or custom line. A line a person entered or edited is never overwritten: it comes back under skipped. Every line written shows Filled by Claude in the app until a person accepts it there." +
    TWO_STEP,
  inputSchema: {
    ...workbookArgs,
    step: z.string().describe("The step id, for example steelhead-items."),
    lines: z.array(line).min(1).max(300).describe("The lines to add or update."),
    ...writeArgs,
    ...datasetArg,
  },
  annotations: WRITES,
  handler: ({ dataset, dry_run, preview_id, step, lines, ...ref }, ctx) =>
    runWrite(ctx, {
      tool: "upsert_lines",
      dataset,
      dryRun: dry_run,
      previewId: preview_id,
      args: { ...ref, step, lines },
      notFound: NO_VERSION,
      plan: (hub, meta) => hub.engine.planLines(workbookRef(ref), meta, step, lines),
    }),
});
