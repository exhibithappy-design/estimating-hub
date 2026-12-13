import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";

import { openHub } from "../hub";
import { supabaseForUser } from "../supabase";
import { WRITES, datasetArg, problem, reply } from "../tool-helpers";

const KINDS = ["install_hours", "cost", "proposal_name"] as const;
const same = (a: string, b: string): boolean =>
  a.replace(/\s+/g, "").toUpperCase() === b.replace(/\s+/g, "").toUpperCase();

export default defineTool({
  name: "suggest_data_fixes",
  title: "Suggest data fixes",
  description:
    "Suggest values for gaps in the published rate card: install hours or a cost or retail price taken from the closest inventory items (same family and size, with the reason), and a proposal name drafted from the inventory name. Items that hit the most job lines come first. Call it first without dry_run to see the suggestions and show them to the person; only after they agree call it again with dry_run false, which files them in the Data gaps queue as reports from Claude. It never writes to the rate card: an admin accepts or rejects each report in the app, and an accepted one goes into the draft rate card only.",
  inputSchema: {
    kinds: z
      .array(z.enum(KINDS))
      .optional()
      .describe("Which gaps to suggest for. All three when left out."),
    limit: z
      .number()
      .int()
      .min(1)
      .max(25)
      .optional()
      .describe("How many suggestions, most job lines hit first. 10 when left out, 25 at most."),
    dry_run: z
      .boolean()
      .optional()
      .describe("Leave out or true: return the suggestions and file nothing. false: file them as reports."),
    ...datasetArg,
  },
  annotations: WRITES,
  handler: async ({ dataset, kinds, limit, dry_run }, ctx) => {
    const hub = await openHub(ctx, dataset);
    const found = hub.engine.suggestFixes(kinds, limit);
    const open = await hub.db
      .from("data_gaps")
      .select("item,field")
      .eq("dataset", hub.dataset)
      .eq("status", "open");
    if (open.error) return problem("The Data gaps queue could not be read. Nothing was filed.");
    const waiting = (open.data ?? []) as { item: string; field: string }[];
    const fresh = found.suggestions.filter(
      (s) => !waiting.some((w) => w.field === s.field && same(w.item, s.item)),
    );
    const shown = fresh.map((s) => ({
      item: s.item,
      name: s.item_name,
      missing: s.problem,
      suggested: s.value,
      field: s.field,
      reason: s.reason,
      job_lines_hit: s.lines_hit,
    }));
    const base = {
      rate_card: found.rate_card,
      already_waiting_in_the_queue: found.suggestions.length - fresh.length,
      more_not_shown: found.more,
      items_with_no_close_match: found.no_close_item,
    };
    if (dry_run !== false)
      return reply(hub.dataset, {
        ...base,
        dry_run: true,
        suggestions: shown,
        next: "Nothing is filed yet. To send these to the Data gaps queue, call again with the same arguments and dry_run false.",
      });
    if (!fresh.length)
      return reply(hub.dataset, { ...base, dry_run: false, filed: 0, suggestions: [] });
    const db = supabaseForUser(ctx, { "x-hub-tool": "mcp:suggest_data_fixes" });
    const saved = await db.from("data_gaps").insert(
      fresh.map((s) => ({
        dataset: hub.dataset,
        area: s.area,
        gap: s.gap,
        rc_table: s.rc_table,
        item: s.item,
        item_name: s.item_name || null,
        field: s.field,
        problem: s.problem,
        used_value: String(s.value),
        source: "claude",
        reason: s.reason,
        reported_by: ctx.getUserId(),
      })),
    );
    if (saved.error) return problem("The suggestions could not be filed. Nothing was saved.");
    return reply(hub.dataset, {
      ...base,
      dry_run: false,
      filed: fresh.length,
      suggestions: shown,
      note: "Filed in Data health, Data gaps, as reports from Claude. The rate card has not changed: an admin accepts or rejects each one in the app.",
    });
  },
});
