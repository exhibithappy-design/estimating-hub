import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";

import { openHub } from "../hub";
import { NO_PROJECT, READ_ONLY, datasetArg, problem, reply } from "../tool-helpers";

export default defineTool({
  name: "get_proposal_room",
  title: "Get a show's proposal room",
  description:
    "Whether a show's proposal room is published, which version it shows, its valid-until date, and what the client can see there (sections and prices, timeline, design deck, options). The room's link and key are returned only to admins and the show's estimator.",
  inputSchema: {
    project: z.string().min(1).describe("Project id (for example p101) or job number."),
    ...datasetArg,
  },
  annotations: READ_ONLY,
  handler: async ({ project, dataset }, ctx) => {
    const hub = await openHub(ctx, dataset);
    const found = hub.engine.room(project);
    return found ? reply(hub.dataset, found) : problem(NO_PROJECT);
  },
});
