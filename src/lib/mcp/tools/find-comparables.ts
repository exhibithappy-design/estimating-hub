import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";

import { openHub } from "../hub";
import { READ_ONLY, datasetArg, reply } from "../tool-helpers";

export default defineTool({
  name: "find_comparables",
  title: "Find comparable past jobs",
  description:
    "Past signed jobs near a booth size and city: price, price per square foot and the install and dismantle crew history. Use it to sanity-check a new price. It returns nothing until signed jobs exist in the data set; the type filter is accepted but not applied yet.",
  inputSchema: {
    sq_ft: z
      .number()
      .positive()
      .optional()
      .describe("Booth area in square feet, for example 1200 for a 30x40."),
    city: z.string().optional().describe("Show city, or part of it."),
    type: z.string().optional().describe("Booth type. Accepted for later; not used to filter yet."),
    tolerance_percent: z
      .number()
      .min(0)
      .max(100)
      .optional()
      .describe("How far from sq_ft a job may be. Defaults to 30."),
    limit: z
      .number()
      .int()
      .min(1)
      .max(50)
      .optional()
      .describe("How many jobs to return. Defaults to 10."),
    ...datasetArg,
  },
  annotations: READ_ONLY,
  handler: async ({ dataset, ...filter }, ctx) => {
    const hub = await openHub(ctx, dataset);
    return reply(hub.dataset, hub.engine.comparables(filter));
  },
});
