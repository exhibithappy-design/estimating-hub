import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";

import { openHub } from "../hub";
import { READ_ONLY, datasetArg, problem, reply } from "../tool-helpers";

export default defineTool({
  name: "get_rate_card",
  title: "Get a rate card",
  description:
    "A published rate card version: who published it and when, and its tables (labor, I&D rates by city, freight, flooring, AV, markups and so on). Name one table to get only that table, which is faster. Leave version out for the latest. The whole card lists the inventory as a count; use search_inventory for items.",
  inputSchema: {
    version: z
      .string()
      .optional()
      .describe("Rate card version, for example 2026.11. Leave out for the latest."),
    table: z
      .string()
      .optional()
      .describe("One table name, for example id_rates, labor, flooring, av or global."),
    ...datasetArg,
  },
  annotations: READ_ONLY,
  handler: async ({ dataset, ...filter }, ctx) => {
    const hub = await openHub(ctx, dataset);
    const card = hub.engine.rateCard(filter);
    return typeof card["error"] === "string" ? problem(card["error"]) : reply(hub.dataset, card);
  },
});
