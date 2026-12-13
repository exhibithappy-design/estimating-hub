// What the prototype's Settings > Team members asks for when someone is brought in or stood
// down (window.EH_team). The server changes the live team record, the account and the audit
// log; this page then shows what was saved.
import { setTeamStandby } from "@/lib/team.functions";

import { applyStandby, datasetOnScreen, storageIdle } from "./storage";

interface Shown {
  id: string;
  client: string;
  show: string;
  set: string;
  here: boolean;
}
type Result = { ok: true } | { ok: false; why?: string; shows?: Shown[] };

export function installTeam(): void {
  (window as unknown as { EH_team: unknown }).EH_team = {
    standby: async (email: string, _name: string, standby: boolean): Promise<Result> => {
      // Anything the person changed just before is saved first.
      (window as unknown as { flushSave?: () => void }).flushSave?.();
      await storageIdle();
      const out = await setTeamStandby({ data: { email: email.trim().toLowerCase(), standby } });
      if (out.ok) {
        applyStandby(email, standby, { id: out.id, updated_at: out.updated_at });
        return { ok: true };
      }
      const here = datasetOnScreen();
      return {
        ok: false,
        ...(out.why ? { why: out.why } : {}),
        ...(out.shows ? { shows: out.shows.map((s) => ({ ...s, here: s.set === here })) } : {}),
      };
    },
  };
}
