// Shapes shared by the app's Data health page and the MCP tools.
import type { Json } from "@/integrations/supabase/types";

export const GAP_COLUMNS =
  "id,dataset,area,gap,rc_table,item,item_name,field,problem,used_value,job,project_id,workbook_id,source,reason,reporter_name,status,decider_name,decided_at,decision_note,applied,created_at";

export type Decision = "accepted" | "rejected" | "duplicate";

export interface GapReport {
  area: string;
  gap: string;
  rc_table: string;
  item: string;
  item_name: string | null;
  field: string;
  problem: string;
  used_value: string | null;
  job: string | null;
  project_id: string | null;
  workbook_id: string | null;
}

export interface TrendPoint {
  version: string;
  published_at: string | null;
  counts: Json;
}

/** The area labels as the page shows them, in its order. */
export const AREAS = ["inventory", "letters", "glossary", "freight", "publishing"] as const;
