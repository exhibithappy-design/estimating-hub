// Bring in and Stand down (Settings > Team members). The caller is checked by the server
// function; everything here runs with the service role: the live team record, the person's
// account (role and sign-in) and the audit line.
import type { SupabaseClient } from "@supabase/supabase-js";

import { supabaseAdmin } from "@/integrations/supabase/client.server";

import {
  OPEN_STATUSES,
  onStandby,
  roleForAccess,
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

// Far longer than anyone's time on the team; "none" lifts it.
const BAN = "876000h";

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

  const profile = await admin.from("profiles").select("user_id,email");
  if (profile.error) throw profile.error;
  const userId =
    (profile.data as { user_id: string; email: string }[]).find((p) => sameEmail(p.email, email))
      ?.user_id ?? null;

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
    const problem = standDownProblem(shows.length, userId === by.id);
    if (problem === "open shows") return { ok: false, shows };
    if (problem) return { ok: false, why: problem };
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

  if (userId) {
    try {
      await account(userId, standby, row.doc["access"]);
    } catch (error) {
      // The account did not change, so the record goes back to what it was.
      await admin.from("team").update({ doc: row.doc, active: row.doc["active"] !== false }).match({ dataset: "live", id: row.id });
      throw error;
    }
  }

  const logged = await admin.from("audit_log").insert({
    table_name: "team",
    record_id: row.id,
    action: "update",
    tool: standby ? "Stand down" : "Bring in",
    dataset: "live",
    actor: by.id,
    actor_name: by.name,
    before: { name: row.name, status: was },
    after: { name: row.name, status: standby ? "Standby" : "Active", account: userId !== null },
  });
  if (logged.error) throw logged.error;
  return { ok: true, id: row.id, updated_at: at };
}

/** On standby the account has no role and cannot sign in; brought in, it gets both back. */
async function account(userId: string, standby: boolean, access: unknown): Promise<void> {
  if (standby) {
    const gone = await admin.from("user_roles").delete().eq("user_id", userId);
    if (gone.error) throw gone.error;
  } else {
    const has = await admin.from("user_roles").select("id").eq("user_id", userId);
    if (has.error) throw has.error;
    if (!has.data?.length) {
      const added = await admin.from("user_roles").insert({ user_id: userId, role: roleForAccess(access) });
      if (added.error) throw added.error;
    }
  }
  const banned = await supabaseAdmin.auth.admin.updateUserById(userId, {
    ban_duration: standby ? BAN : "none",
  });
  if (banned.error) throw banned.error;
}
