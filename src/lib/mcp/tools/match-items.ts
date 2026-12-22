import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";

import { openHub } from "../hub";
import { READ_ONLY, datasetArg, problem, reply } from "../tool-helpers";

export default defineTool({
  name: "match_items",
  title: "Find the closest inventory items",
  description:
    "For an item number that is not in inventory, or a plain description, the closest inventory items with a short reason for each (same family, same or close size, matching words). Use it when an import or get_flags reports an item number not in inventory, to suggest what the estimator might swap in. Client-owned items and items no longer in ExhibitForce are never suggested. It suggests only; it changes nothing.",
  inputSchema: {
    sku: z.string().optional().describe("The item number to match."),
    description: z.string().optional().describe("Or words describing the item."),
    limit: z
      .number()
      .int()
      .min(1)
      .max(20)
      .optional()
      .describe("How many to return. Defaults to 5."),
    version: z
      .string()
      .optional()
      .describe("Rate card version. Leave out for the latest published one."),
    ...datasetArg,
  },
  annotations: READ_ONLY,
  handler: async ({ dataset, ...filter }, ctx) => {
    const hub = await openHub(ctx, dataset);
    const out = hub.engine.matchItems(filter);
    return typeof out["error"] === "string" ? problem(out["error"]) : reply(hub.dataset, out);
  },
});
