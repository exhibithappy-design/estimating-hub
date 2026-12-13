import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";

import { openHub } from "../hub";
import { READ_ONLY, datasetArg, problem, reply, workbookArgs, workbookRef } from "../tool-helpers";

export default defineTool({
  name: "check_availability",
  title: "Check item availability for a show's dates",
  description:
    "For each item number and quantity: how many we own, how many are held on other shows the same weeks, how many are free and how many short. Use it before adding Steelhead items, or when asked whether we have enough of something for a show. Give show_open, or a version to use its show date (that show's own lines are then left out of the holds). No prices.",
  inputSchema: {
    items: z
      .array(z.object({ sku: z.string(), qty: z.number().nonnegative() }).strict())
      .min(1)
      .max(300),
    show_open: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .describe("The show's opening date, YYYY-MM-DD."),
    ...workbookArgs,
    ...datasetArg,
  },
  annotations: READ_ONLY,
  handler: async ({ dataset, items, show_open, ...ref }, ctx) => {
    const hub = await openHub(ctx, dataset);
    const out = hub.engine.availability({ items, show_open, ...workbookRef(ref) });
    return typeof out["error"] === "string" ? problem(out["error"]) : reply(hub.dataset, out);
  },
});
