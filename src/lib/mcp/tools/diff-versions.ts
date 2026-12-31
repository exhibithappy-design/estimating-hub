import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";

import { openHub } from "../hub";
import { NO_VERSION, READ_ONLY, datasetArg, problem, reply } from "../tool-helpers";

export default defineTool({
  name: "diff_versions",
  title: "Compare two versions line by line",
  description:
    "What changed between two versions: lines added, removed and repriced, the change by Main row, and the effect on the total and margin. Use it when asked what changed between rounds, or why the price moved. Give two workbook ids (version_a is the earlier one).",
  inputSchema: {
    version_a: z.string().describe("The earlier version's workbook id, for example w1."),
    version_b: z.string().describe("The later version's workbook id, for example w2."),
    ...datasetArg,
  },
  annotations: READ_ONLY,
  handler: async ({ dataset, version_a, version_b }, ctx) => {
    const hub = await openHub(ctx, dataset, [{workbook:version_a},{workbook:version_b}]);
    const out = hub.engine.diff({ workbook: version_a }, { workbook: version_b });
    return out ? reply(hub.dataset, out) : problem(NO_VERSION);
  },
});
