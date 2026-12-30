// What the prototype asks the live app for since the ExhibitForce sync (Dec 22 2026):
// an admin's "Sync now" on the Inventory page, saving a reviewed proposal name, and the
// capacity page's "Updated" time with an admin's "Refresh now". The work runs on the server.
import type { SupabaseClient } from "@supabase/supabase-js";

import { supabase } from "@/integrations/supabase/client";
import { capacityCheck, refreshCapacityNow } from "@/lib/capacity.functions";
import { syncInventoryNow } from "@/lib/exhibitforce.functions";

const db = supabase as unknown as SupabaseClient;
const EF_KEY = "eh-ef-sync";
const CAP_KEY = "eh-cap-at";
/** How long after the last save in live data the capacity page is asked to catch up. */
const CAPACITY_WAIT_MS = 20_000;
type Doc = Record<string, unknown>;

const read = (key: string): Doc => {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? "null") as Doc | null) ?? {};
  } catch {
    return {};
  }
};

async function loadStates(): Promise<void> {
  const found = await db
    .from("sync_state")
    .select("key,doc")
    .in("key", ["exhibitforce", "capacity", "capacity_sample"]);
  if (found.error) return;
  const doc = (key: string): Doc | null =>
    ((found.data ?? []) as { key: string; doc: Doc | null }[]).find((r) => r.key === key)?.doc ?? null;
  try {
    localStorage.setItem(EF_KEY, JSON.stringify(doc("exhibitforce") ?? {}));
    localStorage.setItem(
      CAP_KEY,
      JSON.stringify({ live: doc("capacity")?.["at"] ?? null, sample: doc("capacity_sample")?.["at"] ?? null }),
    );
  } catch {
    // Storage can be full or blocked; the screens then show the dates they already had.
  }
}

export function installExhibitForce(): void {
  const w = window as unknown as { EH_ef: unknown; EH_cap: unknown; render: () => void };
  w.EH_ef = {
    sync: async () => {
      const out = await syncInventoryNow({ data: { dry: false } });
      await loadStates();
      return out;
    },
    /** One record per item number; the database lets only admins and the name reviewer save. */
    saveName: async (id: string, doc: Doc): Promise<boolean> => {
      const saved = await db.from("proposal_names").upsert({ id, doc }, { onConflict: "id" });
      if (saved.error) console.error(saved.error.message);
      return !saved.error;
    },
    /** An import: many names at once, each its own record, saved in batches. */
    saveNames: async (list: [string, Doc][]): Promise<boolean> => {
      for (let i = 0; i < list.length; i += 200) {
        const rows = list.slice(i, i + 200).map(([id, doc]) => ({ id, doc }));
        const saved = await db.from("proposal_names").upsert(rows, { onConflict: "id" });
        if (saved.error) {
          console.error(saved.error.message);
          return false;
        }
      }
      return true;
    },
  };
  w.EH_cap = {
    at: (sample: boolean): string | null => {
      const v = read(CAP_KEY)[sample ? "sample" : "live"];
      return typeof v === "string" ? v : null;
    },
    refresh: async (sample: boolean): Promise<boolean> => {
      const out = await refreshCapacityNow({ data: { sample } });
      try {
        localStorage.setItem(CAP_KEY, JSON.stringify({ live: out.live, sample: out.sample }));
      } catch {
        // Storage can be full or blocked.
      }
      return out.ok;
    },
  };
  // A save in live data: once things have been quiet for a moment, the public page catches up.
  // Several saves in a row ask once. Sample data never asks.
  let timer: number | undefined;
  window.addEventListener("eh:live-saved", () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      void capacityCheck({ data: { sample: false } })
        .then(loadStates)
        .catch(() => undefined);
    }, CAPACITY_WAIT_MS);
  });
}
