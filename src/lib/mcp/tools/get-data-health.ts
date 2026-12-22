import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";

import { openHub } from "../hub";
import { READ_ONLY, datasetArg, reply } from "../tool-helpers";

type Count = { owner_area: string } & Record<string, unknown>;

export default defineTool({
  name: "get_data_health",
  title: "Get data health",
  description:
    'Gaps in the published rate card and inventory, as the app\'s Data health page counts them: owned and priced items with 0 install hours (by category), items with no cost or retail (Constru left out), freight lanes with no quote in 90 days, 3D letter rows whose detailing minimum is still to verify, items whose proposal name has not been reviewed (the proposal shows their ExhibitForce name), and reviewed proposal names whose item number is not in the inventory. It also returns from_exhibitforce: when the inventory was last synced and what that file held (duplicate item numbers, negative quantities, rows without an item number, items at $0, items no longer in ExhibitForce). Each count comes with its owner and how many job lines it sat under in the last 90 days, plus the top gaps by job lines hit. Use it for "what is missing on the rate card" or "which gaps hurt real jobs most". Read only.',
  inputSchema: {
    limit: z
      .number()
      .int()
      .min(1)
      .max(50)
      .optional()
      .describe("How many top gaps to return, most job lines hit first. 10 when left out."),
    ...datasetArg,
  },
  annotations: READ_ONLY,
  handler: async ({ dataset, limit }, ctx) => {
    const hub = await openHub(ctx, dataset);
    const [owners, open] = await Promise.all([
      hub.db.from("data_health_owners").select("area,owner"),
      hub.db
        .from("data_gaps")
        .select("id", { count: "exact", head: true })
        .eq("dataset", hub.dataset)
        .eq("status", "open"),
    ]);
    const ownerOf = new Map(
      ((owners.data ?? []) as { area: string; owner: string }[]).map((r) => [r.area, r.owner]),
    );
    const health = hub.engine.dataHealth({ limit });
    const counts = (health["counts"] as Count[]).map((c) => ({
      ...c,
      owner: ownerOf.get(c.owner_area) || null,
    }));
    return reply(hub.dataset, {
      ...health,
      counts,
      publishing_owner: ownerOf.get("publishing") || null,
      // Admins see every open report; everyone else only their own.
      open_reports_you_can_see: open.count ?? 0,
    });
  },
});
