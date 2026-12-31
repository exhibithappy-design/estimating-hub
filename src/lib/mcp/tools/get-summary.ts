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
  name: "get_summary",
  title: "Get a version's price summary",
  description:
    'The money view of one version: cost, price, margin, markup and price with tax, in total, by section and by booth area. totals.price_with_tax is the total investment, the figure the client is quoted. Also the Deal step: the lowest price for the show\'s month, the list price before discounts (never the quoted total), the discount, the quoted price, and whether a manager\'s OK is needed before it goes out. For a past job every total is the issued value from the workbook (issued: sections, subtotal, tax, total investment), with the Hub\'s own recalculation and the difference apart under hub_recalculation; issued_values_captured false means only the recalculation exists and the job should be re-imported. Use it for "what\'s the margin on Kestrel" or "can this go out at that price".',
  inputSchema: { ...workbookArgs, ...datasetArg },
  annotations: READ_ONLY,
  handler: async ({ dataset, ...ref }, ctx) => {
    const hub = await openHub(ctx, dataset, [workbookRef(ref)]);
    const found = hub.engine.summary(workbookRef(ref));
    return found ? reply(hub.dataset, found) : problem(NO_VERSION);
  },
});
