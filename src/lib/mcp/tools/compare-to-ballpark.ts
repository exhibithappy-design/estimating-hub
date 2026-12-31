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
  name: "compare_to_ballpark",
  title: "Compare a version to the Fast Lane ballpark",
  description:
    "The Fast Lane ballpark against a priced version, by category, biggest gaps first, and whether the price landed inside the ballpark's range. Use it when asked how far the workbook moved from the Big Idea number, or which categories to explain to the client. Give the project (latest version) or a version.",
  inputSchema: { ...workbookArgs, ...datasetArg },
  annotations: READ_ONLY,
  handler: async ({ dataset, ...ref }, ctx) => {
    const hub = await openHub(ctx, dataset, [workbookRef(ref)]);
    const out = hub.engine.vsBallpark(workbookRef(ref));
    return out ? reply(hub.dataset, out) : problem(NO_VERSION);
  },
});
