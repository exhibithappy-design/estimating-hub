import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** "Sync now" on the Inventory page: admins only. */
export const syncInventoryNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => ({
    dry: Boolean(d && typeof d === "object" && (d as { dry?: unknown }).dry === true),
  }))
  .handler(async ({ context, data }) => {
    const db = context.supabase as unknown as SupabaseClient;
    const [isAdmin, name] = await Promise.all([db.rpc("is_admin"), db.rpc("current_profile_name")]);
    if (isAdmin.error || isAdmin.data !== true)
      throw new Error("Only admins can sync inventory from ExhibitForce.");
    const { syncExhibitForce } = await import("./exhibitforce.server");
    return syncExhibitForce(
      { id: context.userId, name: typeof name.data === "string" && name.data ? name.data : "Admin" },
      { dry: data.dry },
    );
  });
