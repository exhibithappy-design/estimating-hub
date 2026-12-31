import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";

import { deckLink, openHub } from "../hub";
import { NO_PROJECT, READ_ONLY, datasetArg, problem, reply } from "../tool-helpers";

export default defineTool({
  name: "get_project",
  title: "Get a project",
  description:
    "One show by project id or job number: its versions (with price and margin), job team, booth sections, timeline and a link to the design deck PDF when one is attached. On a past job each version carries its issued values exactly as the workbook issued them, with the Hub's recalculation and the difference apart under hub_recalculation. Use it first when someone names a show, to find the version ids the other tools take.",
  inputSchema: {
    project: z.string().min(1).describe("Project id (for example p101) or job number."),
    ...datasetArg,
  },
  annotations: READ_ONLY,
  handler: async ({ project, dataset }, ctx) => {
    const hub = await openHub(ctx, dataset,[{project}]);
    const found = hub.engine.project(project);
    if (!found) return problem(NO_PROJECT);
    const deck = found["design_deck"] as { workbook_id: string; file_name: string | null } | null;
    const design_deck = deck
      ? { ...deck, link: await deckLink(hub, deck.workbook_id), link_valid_for: "1 hour" }
      : null;
    return reply(hub.dataset, { ...found, design_deck });
  },
});
