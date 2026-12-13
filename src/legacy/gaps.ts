// What the prototype's Data health page and its "Report data gap" form ask for:
// `window.EH_gaps`. Owners, the trend and the reports live in Lovable Cloud; the database
// decides who may read, send and decide (see the data_health_and_gaps migration).
import { supabase } from "@/integrations/supabase/client";
import type { Json, TablesInsert } from "@/integrations/supabase/types";
import { GAP_COLUMNS, type Decision, type GapReport, type TrendPoint } from "@/lib/data-health-rules";

type Dataset = "sample" | "live";

const fail = (what: string, error: { message: string }): Error => {
  console.error(`[data health] ${what}:`, error.message);
  return new Error(what);
};

async function trendRows(): Promise<TrendPoint[]> {
  const { data, error } = await supabase
    .from("data_health_trend")
    .select("version,published_at,counts")
    .order("published_at", { ascending: true, nullsFirst: true })
    .order("version", { ascending: true });
  if (error) throw fail("trend", error);
  return data as TrendPoint[];
}

const gaps = {
  async load(dataset: Dataset) {
    const [owners, reports, trend] = await Promise.all([
      supabase.from("data_health_owners").select("area,owner"),
      supabase
        .from("data_gaps")
        .select(GAP_COLUMNS)
        .eq("dataset", dataset)
        .order("created_at", { ascending: false })
        .limit(500),
      trendRows(),
    ]);
    if (owners.error) throw fail("owners", owners.error);
    if (reports.error) throw fail("reports", reports.error);
    const byArea: Record<string, string> = {};
    for (const row of owners.data) byArea[row.area] = row.owner;
    return { owners: byArea, trend, gaps: reports.data };
  },

  async report(input: GapReport & { dataset: Dataset }) {
    const { data: who } = await supabase.auth.getUser();
    if (!who.user) throw new Error("signed out");
    const row: TablesInsert<"data_gaps"> = { ...input, source: "person", reported_by: who.user.id };
    const { data, error } = await supabase.from("data_gaps").insert(row).select(GAP_COLUMNS).single();
    if (error) throw fail("report", error);
    return data;
  },

  /** Only a report that is still open can be decided; the second admin gets "decided". */
  async decide(id: string, status: Decision, note: string, applied: Json | null) {
    const { data, error } = await supabase
      .from("data_gaps")
      .update({ status, decision_note: note || null, applied })
      .eq("id", id)
      .eq("status", "open")
      .select(GAP_COLUMNS);
    if (error) throw fail("decide", error);
    const row = data[0];
    if (!row) throw new Error("decided");
    return row;
  },

  async owner(area: string, owner: string) {
    const { data, error } = await supabase
      .from("data_health_owners")
      .update({ owner })
      .eq("area", area)
      .select("area");
    if (error) throw fail("owner", error);
    if (!data.length) throw new Error("owner");
  },

  /** Adds the counts of rate cards that have none yet; one already recorded is left as it is. */
  async trend(points: TrendPoint[]) {
    const { error } = await supabase
      .from("data_health_trend")
      .upsert(points as TablesInsert<"data_health_trend">[], { onConflict: "version", ignoreDuplicates: true });
    if (error) throw fail("trend", error);
    return trendRows();
  },
};

export function installGaps(): void {
  (window as unknown as { EH_gaps: typeof gaps }).EH_gaps = gaps;
}
