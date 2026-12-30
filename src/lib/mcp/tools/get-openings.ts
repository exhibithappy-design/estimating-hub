import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";

import { openHub } from "../hub";
import { READ_ONLY, datasetArg, reply } from "../tool-helpers";

export default defineTool({
  name: "get_openings",
  title: "Get likely openings",
  description:
    'When estimating could likely pick up a new show: each likely opening with its start date, end date and the number of estimators open (estimators_with_room), the next opening, when the queue was last updated, and a status of "ok" or "queue_not_current". An estimator is open on a working day when none of their jobs is running, from its start date through its due date (through today when it is late), and they have no time off; a half day off counts as out. An opening needs enough estimators open on the same day for enough working days in a row (both in rules), after one estimator is taken off for each job nobody is assigned to yet. Weekends and company holidays are skipped. It is the same calculation as the public capacity page. When the status is "queue_not_current" no openings are returned: say the queue is not up to date and to ask in the P2E channel. A forecast, not a promise: give the start date, and do not promise the whole range. It never returns prices, client or show names, planned hours or time-off reasons.',
  inputSchema: {
    from: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .describe("First day to look at, YYYY-MM-DD. Leave out for today; a past date is read as today."),
    weeks: z
      .number()
      .int()
      .min(1)
      .max(12)
      .optional()
      .describe("How many weeks ahead to look. Leave out for 8."),
    ...datasetArg,
  },
  annotations: READ_ONLY,
  handler: async ({ from, weeks, dataset }, ctx) => {
    const hub = await openHub(ctx, dataset);
    return reply(hub.dataset, hub.engine.openings({ ...(from ? { from } : {}), ...(weeks ? { weeks } : {}) }));
  },
});
