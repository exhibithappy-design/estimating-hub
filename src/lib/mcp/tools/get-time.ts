import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";

import { openHub } from "../hub";
import { READ_ONLY, datasetArg, problem, reply } from "../tool-helpers";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export default defineTool({
  name: "get_time",
  title: "Get logged time",
  description:
    "Hours logged in workbooks for a date range (the last 30 days when no dates are given), totalled by person, by project and by step. Filter by person, project or step. Admins and team leads see everyone's time; an estimator sees their own.",
  inputSchema: {
    from: day.optional().describe("First day, YYYY-MM-DD. Defaults to 30 days ago."),
    to: day.optional().describe("Last day, YYYY-MM-DD. Defaults to today."),
    person: z.string().optional().describe('A name, part of a name, or "me".'),
    project: z.string().optional().describe("Project id or job number."),
    step: z
      .string()
      .optional()
      .describe("Step id or name, for example flooring or steelhead-items."),
    ...datasetArg,
  },
  annotations: READ_ONLY,
  handler: async ({ dataset, ...filter }, ctx) => {
    const hub = await openHub(ctx, dataset);
    const time = hub.engine.time(filter);
    return typeof time["error"] === "string" ? problem(time["error"]) : reply(hub.dataset, time);
  },
});
