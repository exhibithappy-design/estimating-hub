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
  name: "get_flags",
  title: "Get a version's open flags",
  description:
    "Open flags on one version, grouped by step: items not in inventory, more than we own, overbooked, missing or stale freight quotes, an item no longer in ExhibitForce, and a margin below the floor. names_not_reviewed lists items whose client-facing name nobody has reviewed; it is a warning only and never blocks issuing. Flags someone has already reviewed are left out. Use it before a version is issued, or when asked what still needs checking.",
  inputSchema: { ...workbookArgs, ...datasetArg },
  annotations: READ_ONLY,
  handler: async ({ dataset, ...ref }, ctx) => {
    const hub = await openHub(ctx, dataset, [workbookRef(ref)]);
    const found = hub.engine.flags(workbookRef(ref));
    return found ? reply(hub.dataset, found) : problem(NO_VERSION);
  },
});
