import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";

import { parsePreEstimator } from "../pre-estimator";
import {
  NO_VERSION,
  TWO_STEP,
  WRITES,
  datasetArg,
  problem,
  workbookArgs,
  workbookRef,
  writeArgs,
} from "../tool-helpers";
import { runWrite } from "../write";

export default defineTool({
  name: "import_pre_estimator",
  title: "Load Blake's pre-estimator export into a draft",
  description:
    "Fill a draft version from Blake's Pre-Estimator Full Audit CSV. Use it when the person says to load, import or port the pre-estimator or Blake's export. Quantities and sizes come from the export; every price comes from the Hub's rate card on that version, never from the export. It fills Client Info, Steelhead Items, AV, Rental Misc, Graphics, 3D Logos, Flooring, Furniture, Transportation, I&D and the pick points on GC. The dry run ends with a gap report (the export's planning numbers against the Hub's price, by category), the item numbers not in inventory, archived (items ExhibitForce no longer lists, which should not have been designed in: tell the person first), shortages, matches to confirm, and two lists that block issuing the version until a person deals with them in the app: needs_a_price (lines the rate card cannot price, written with no price and labelled \"Needs a price\", each with up to three suggested rate card rows from the same step that only a person can pick in the app) and double_time (double-time hours on their own I&D day with no price; they are never converted to overtime). Never tell the person a suggestion was applied; none ever is. Running it again on the same version updates the lines it wrote and adds no duplicates; lines a person entered or edited are skipped." +
    TWO_STEP,
  inputSchema: {
    ...workbookArgs,
    csv: z
      .string()
      .min(50)
      .max(600_000)
      .describe("The whole text of the Full Audit CSV file, unchanged."),
    ...writeArgs,
    ...datasetArg,
  },
  annotations: WRITES,
  handler: ({ dataset, dry_run, preview_id, csv, ...ref }, ctx) => {
    let parsed: ReturnType<typeof parsePreEstimator>;
    try {
      parsed = parsePreEstimator(csv);
    } catch (e) {
      return problem(e instanceof Error ? e.message : "That file could not be read.");
    }
    return runWrite(ctx, {
      tool: "import_pre_estimator",
      dataset,
      dryRun: dry_run,
      previewId: preview_id,
      args: { ...ref, csv },
      src: "the pre-estimator export",
      notFound: NO_VERSION,
      plan: (hub, meta) => hub.engine.planPre(workbookRef(ref), meta, parsed),
    });
  },
});
