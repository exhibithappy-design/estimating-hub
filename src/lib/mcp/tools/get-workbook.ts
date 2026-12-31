import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";

import { openHub } from "../hub";
import {
  NO_VERSION,
  READ_ONLY,
  datasetArg,
  problem,
  reply,
  workbookArgs,
  workbookRef,
} from "../tool-helpers";

export default defineTool({
  name: "get_workbook",
  title: "Get a workbook version",
  description:
    "One version of a workbook, line by line: every priced line with its quantity, cost, markup, price, booth section and source stamp, grouped by step. Give the steps you want (for example flooring, av, i-and-d, steelhead-items, graphics, gc, client-info) or leave steps out for all of them. Use get_summary instead when only totals are needed.",
  inputSchema: {
    ...workbookArgs,
    steps: z
      .array(z.string())
      .optional()
      .describe(
        'Step ids or names to return, for example ["flooring", "av"]. Leave out for every step.',
      ),
    ...datasetArg,
  },
  annotations: READ_ONLY,
  handler: async ({ dataset, steps, ...ref }, ctx) => {
    const hub = await openHub(ctx, dataset, [workbookRef(ref)]);
    const found = hub.engine.workbook(workbookRef(ref), steps ?? []);
    return found ? reply(hub.dataset, found) : problem(NO_VERSION);
  },
});
