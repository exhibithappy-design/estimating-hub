import { defineTool } from "@lovable.dev/mcp-js";

import { openHub } from "../hub";
import { READ_ONLY, datasetArg, reply } from "../tool-helpers";

export default defineTool({
  name: "get_capacity",
  title: "Get estimating capacity",
  description:
    'Each estimator\'s load for the next two weeks: active shows, planned hours against the hours they have (time off already taken out), percent booked and next due date, plus the team total. Use it for "who has room for a new show" or "how booked is estimating". It never returns prices or time-off reasons.',
  inputSchema: { ...datasetArg },
  annotations: READ_ONLY,
  handler: async ({ dataset }, ctx) => {
    const hub = await openHub(ctx, dataset);
    return reply(hub.dataset, hub.engine.capacity());
  },
});
