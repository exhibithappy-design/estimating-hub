import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";

import { openHub } from "../hub";
import { READ_ONLY, datasetArg, reply } from "../tool-helpers";

export default defineTool({
  name: "list_queue",
  title: "List the estimating queue",
  description:
    'Shows in estimating right now, soonest due first: pricing type (Fast Lane, Guaranteed, Revision), status, P2E, start and due date, planned hours (and whether they are a default nobody has adjusted), estimator, brand rep, and for a show Claude added from outside the Hub its source (whiteboard, p2e_channel, manual) and source_ref. With include_closed it also returns shows closed as delivered or cancelled, with their closed_date. Call it before upsert_queue_projects to see what is already there. Use it for "what\'s in the queue", "what is Naomi working on" or "what\'s due this week". Filter by estimator, status or due date range. It never returns prices; use get_summary for those.',
  inputSchema: {
    estimator: z
      .string()
      .optional()
      .describe('Estimator name, part of a name, "me", or "Unassigned".'),
    status: z
      .enum(["queued", "progress", "design", "client", "hold"])
      .optional()
      .describe(
        "queued, progress (in progress), design (coming from design), client (with client) or hold (on hold).",
      ),
    due_from: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .describe("Earliest due date, YYYY-MM-DD."),
    due_to: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .describe("Latest due date, YYYY-MM-DD."),
    source: z
      .enum(["whiteboard", "p2e_channel", "manual"])
      .optional()
      .describe("Only shows that upsert_queue_projects added or updated from this source."),
    include_closed: z
      .boolean()
      .optional()
      .describe(
        "true: also return delivered and cancelled shows (closed_shows), with closed_date and outcome. Default false.",
      ),
    ...datasetArg,
  },
  annotations: READ_ONLY,
  handler: async ({ dataset, ...filter }, ctx) => {
    const hub = await openHub(ctx, dataset);
    return reply(hub.dataset, hub.engine.queue(filter));
  },
});
