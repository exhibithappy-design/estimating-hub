import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** "Sync now" in the Out of office window: admins only. */
export const syncBambooNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = context.supabase as unknown as SupabaseClient;
    const [isAdmin, name] = await Promise.all([db.rpc("is_admin"), db.rpc("current_profile_name")]);
    if (isAdmin.error || isAdmin.data !== true) throw new Error("Only admins can sync BambooHR.");
    const { syncBamboo } = await import("./bamboo.server");
    return syncBamboo({
      id: context.userId,
      name: typeof name.data === "string" && name.data ? name.data : "Admin",
    });
  });
