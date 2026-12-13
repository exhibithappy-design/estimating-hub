// What the prototype's Out of office window asks for: when BambooHR was last synced, and an
// admin's "Sync now". The sync runs on the server; this page only fetches the result.
import { syncBambooNow } from "@/lib/bamboo.functions";

import { bambooState, checkBamboo } from "./storage";

interface Result {
  ok: boolean;
  added: number;
  changed: number;
  removed: number;
}

export function installBamboo(): void {
  (window as unknown as { EH_bamboo: unknown }).EH_bamboo = {
    last: (): string | null => bambooState().at,
    failed: (): boolean => !bambooState().ok,
    sync: async (): Promise<Result> => {
      const out = await syncBambooNow();
      await checkBamboo(true);
      return { ok: out.ok, added: out.added, changed: out.changed, removed: out.removed };
    },
  };
}
