// The standby switch (Settings > Team members). The caller is checked by the server function;
// everything here runs with the service role: the live team record and the audit line. The
// person's account, role and sign-in are not changed by it (Alex, Dec 14 2026).
import type { SupabaseClient } from "@supabase/supabase-js";

import { supabaseAdmin } from "@/integrations/supabase/client.server";

import {
  OPEN_STATUSES,
  onStandby,
  sameEmail,
  standDownProblem,
  withStandby,
  type TeamDoc,
} from "./team-rules";

const admin = supabaseAdmin as unknown as SupabaseClient;

export interface OpenShow {
  id: string;
  client: string;
  show: string;
  set: "live" | "sample";
}
export type StandbyResult =
  | { ok: true; id: string; updated_at: string }
  | { ok: false; why?: string; shows?: OpenShow[] };

export async function setStandby(
  by: { id: string; name: string },
  email: string,
  standby: boolean,
): Promise<StandbyResult> {
  const team = await admin.from("team").select("id,name,doc,updated_at").eq("dataset", "live");
  if (team.error) throw team.error;
  const row = (team.data as { id: string; name: string; doc: TeamDoc; updated_at: string }[]).find(
    (r) => sameEmail(r.doc?.["hub"], email),
  );
  if (!row) return { ok: false, why: "That person isn’t on the live team list." };

  if (standby) {
    const open = await admin
      .from("projects")
      .select("dataset,id,client,show")
      .eq("estimator", row.name)
      .in("status", [...OPEN_STATUSES])
      .order("dataset")
      .order("due");
    if (open.error) throw open.error;
    const shows = (
      open.data as { dataset: "live" | "sample"; id: string; client: string | null; show: string | null }[]
    ).map((p) => ({ id: p.id, client: p.client ?? "", show: p.show ?? "", set: p.dataset }));
    if (standDownProblem(shows.length)) return { ok: false, shows };
  }

  const was = onStandby(row.doc) ? "Standby" : row.doc["active"] === false ? "Deactivated" : "Active";
  const saved = await admin
    .from("team")
    .update({ doc: withStandby(row.doc, standby), active: !standby })
    .match({ dataset: "live", id: row.id })
    .eq("updated_at", row.updated_at)
    .select("updated_at");
  if (saved.error) throw saved.error;
  const at = (saved.data as { updated_at: string }[])[0]?.updated_at;
  if (!at) return { ok: false, why: "Someone else just changed the team list. Reload and try again." };

  const logged = await admin.from("audit_log").insert({
    table_name: "team",
    record_id: row.id,
    action: "update",
    tool: standby ? "Stand down" : "Bring in",
    dataset: "live",
    actor: by.id,
    actor_name: by.name,
    before: { name: row.name, status: was },
    after: { name: row.name, status: standby ? "Standby" : "Active" },
  });
  if (logged.error) throw logged.error;
  return { ok: true, id: row.id, updated_at: at };
}
