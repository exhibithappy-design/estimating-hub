import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Bring in / Stand down in Settings > Team members: admins and team leads only. */
export const setTeamStandby = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ email: z.string().email().max(200), standby: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as SupabaseClient;
    const [may, name] = await Promise.all([db.rpc("is_team_admin"), db.rpc("current_profile_name")]);
    if (may.error || may.data !== true) throw new Error("Only admins and team leads can change who is on standby.");
    const { setStandby } = await import("./team.server");
    return setStandby(
      { id: context.userId, name: typeof name.data === "string" && name.data ? name.data : "Admin" },
      data.email,
      data.standby,
    );
  });
