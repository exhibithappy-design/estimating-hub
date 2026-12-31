import { defineTool } from "@lovable.dev/mcp-js";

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
  name: "get_timeline",
  title: "Get a show's timeline",
  description:
    "The show's milestones in order: dates, who owns each (client, Steelhead or together), whether it is done, whether the timeline has been approved for the proposal, and whether the dates rest on this year's show kit, with the not-guaranteed notes the proposal carries when they do not. Use it for production and client due dates, not for estimating due dates (those are in list_queue).",
  inputSchema: { ...workbookArgs, ...datasetArg },
  annotations: READ_ONLY,
  handler: async ({ dataset, ...ref }, ctx) => {
    const hub = await openHub(ctx, dataset, [workbookRef(ref)]);
    const found = hub.engine.timeline(workbookRef(ref));
    return found ? reply(hub.dataset, found) : problem(NO_VERSION);
  },
});
