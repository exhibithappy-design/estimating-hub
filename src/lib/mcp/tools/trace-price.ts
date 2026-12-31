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
  name: "trace_price",
  title: "Explain one line's price",
  description:
    'Why one line costs what it does: the rate card row and rate, quantity, markup, the Deal step\'s discount, tax, and any manual override or job-only rate. Use it when asked why a number is what it is. Take line_id from get_workbook (for example "Flooring#0").',
  inputSchema: {
    ...workbookArgs,
    line_id: z.string().describe("A line_id from get_workbook."),
    ...datasetArg,
  },
  annotations: READ_ONLY,
  handler: async ({ dataset, line_id, ...ref }, ctx) => {
    const hub = await openHub(ctx, dataset, [workbookRef(ref)]);
    const out = hub.engine.trace(workbookRef(ref), line_id);
    if (!out) return problem(NO_VERSION);
    return typeof out["error"] === "string" ? problem(out["error"]) : reply(hub.dataset, out);
  },
});
