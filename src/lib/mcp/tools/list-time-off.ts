import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";

import { openHub } from "../hub";
import { READ_ONLY, datasetArg, reply } from "../tool-helpers";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export default defineTool({
  name: "list_time_off",
  title: "List time off",
  description:
    "Who on the estimating team is out and when, for a date range (today and the next 60 days when no dates are given): dates, half days and where the entry came from. The reason is included only for the person themself, whoever entered it, and admins, the same as in the app.",
  inputSchema: {
    from: day.optional().describe("First day of the range, YYYY-MM-DD. Defaults to today."),
    to: day
      .optional()
      .describe("Last day of the range, YYYY-MM-DD. Defaults to 60 days after from."),
    person: z.string().optional().describe('A name, part of a name, or "me".'),
    ...datasetArg,
  },
  annotations: READ_ONLY,
  handler: async ({ dataset, ...filter }, ctx) => {
    const hub = await openHub(ctx, dataset);
    return reply(hub.dataset, hub.engine.timeOff(filter));
  },
});
