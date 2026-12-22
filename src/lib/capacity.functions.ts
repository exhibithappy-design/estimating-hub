import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

interface Made {
  ok: boolean;
  live: string | null;
  sample: string | null;
}

async function stamps(): Promise<{ live: string | null; sample: string | null }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const found = await supabaseAdmin
    .from("sync_state")
    .select("key,doc")
    .in("key", ["capacity", "capacity_sample"]);
  const at = (key: string): string | null => {
    const doc = (found.data ?? []).find((r) => r.key === key)?.doc as { at?: unknown } | undefined;
    return typeof doc?.at === "string" ? doc.at : null;
  };
  return { live: at("capacity"), sample: at("capacity_sample") };
}

/** "Refresh now" in the Share department capacity box: admins only. Makes the page again at once. */
export const refreshCapacityNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => ({
    sample: Boolean(d && typeof d === "object" && (d as { sample?: unknown }).sample === true),
  }))
  .handler(async ({ context, data }): Promise<Made> => {
    const db = context.supabase as unknown as SupabaseClient;
    const isAdmin = await db.rpc("is_admin");
    if (isAdmin.error || isAdmin.data !== true)
      throw new Error("Only admins can refresh the capacity page.");
    const { refreshCapacity, refreshSampleCapacity } = await import("./capacity.server");
    try {
      if (data.sample) await refreshSampleCapacity();
      else await refreshCapacity();
      return { ok: true, ...(await stamps()) };
    } catch (error) {
      console.error("Capacity page refresh failed:", error instanceof Error ? error.message : error);
      return { ok: false, ...(await stamps()) };
    }
  });

/**
 * Asked by the app shortly after a save in live data, and by the public page when it opens and
 * about once a minute while it is showing: the page is made again only when live data it shows
 * has changed since the last time (or the day turned). It returns no Hub data, so it needs no
 * sign-in; a caller can at most cause a rebuild that was already due.
 */
export const capacityCheck = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => ({
    sample: Boolean(d && typeof d === "object" && (d as { sample?: unknown }).sample === true),
  }))
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    const { refreshCapacityIfDue, refreshSampleCapacityIfDue } = await import("./capacity.server");
    try {
      if (data.sample) await refreshSampleCapacityIfDue();
      else await refreshCapacityIfDue();
      return { ok: true };
    } catch (error) {
      console.error("Capacity page refresh failed:", error instanceof Error ? error.message : error);
      return { ok: false };
    }
  });
