import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";

import { openHub } from "../hub";
import { READ_ONLY, datasetArg, reply } from "../tool-helpers";

export default defineTool({
  name: "search_inventory",
  title: "Search inventory",
  description:
    "Find rental inventory items by SKU, name or category in the rate card: how many we own, cost, retail, install hours, category, sub-category, color, location, and the name the proposal uses with whether it has been reviewed for clients. The inventory is synced from ExhibitForce. Client-owned items (Client Specific, Client Items) are listed only when you ask for that category; in_exhibitforce false means the item is no longer in ExhibitForce and should not be suggested. Use it to check an item number or to see what we own before pricing. With no search text it lists the categories.",
  inputSchema: {
    query: z.string().optional().describe("Part of a SKU, item name or proposal name."),
    category: z.string().optional().describe("Category name, or part of one."),
    limit: z
      .number()
      .int()
      .min(1)
      .max(200)
      .optional()
      .describe("How many items to return. Defaults to 50."),
    version: z
      .string()
      .optional()
      .describe("Rate card version. Leave out for the latest published one."),
    ...datasetArg,
  },
  annotations: READ_ONLY,
  handler: async ({ dataset, ...filter }, ctx) => {
    const hub = await openHub(ctx, dataset);
    return reply(hub.dataset, hub.engine.inventory(filter));
  },
});
