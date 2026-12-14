// "Last active" in Settings > Team members (Alex, Dec 14 2026): when each person first and
// last had the Estimating Hub open, signed in. The database keeps one line per person
// (`user_activity`), stamped by `mark_seen()` for the caller only; `team_activity()` answers
// admins and team leads. A browser driven by a check (navigator.webdriver) never stamps.
import type { SupabaseClient } from "@supabase/supabase-js";

import { supabase } from "@/integrations/supabase/client";

import { activityByEmail, type Seen } from "./activity-rules";

const db = supabase as unknown as SupabaseClient;
const AGAIN_MS = 10 * 60 * 1000;

type Hub = Window & { EH_activity?: { get(email: string): Seen | null | undefined }; render?: () => void };

async function refresh(): Promise<void> {
  const w = window as Hub;
  const { data, error } = await db.rpc("team_activity", {}, { get: true });
  // Estimators are not answered; the page then shows no "Last active" column.
  if (error || !Array.isArray(data)) return;
  const seen = activityByEmail(data as { email: unknown; first_seen_at: unknown; last_seen_at: unknown }[]);
  const first = !w.EH_activity;
  w.EH_activity = { get: (email) => seen.get(String(email).trim().toLowerCase()) ?? null };
  // Drawn again once, when the times first arrive; later refreshes show at the next draw.
  if (first && window.location.hash.startsWith("#settings")) w.render?.();
}

async function stamp(): Promise<void> {
  if (navigator.webdriver) return;
  const { error } = await db.rpc("mark_seen");
  if (error) console.error("[activity]", error.message);
}

export function installActivity(): void {
  const tick = (): void => {
    if (document.visibilityState !== "visible") return;
    void stamp()
      .then(refresh)
      .catch((error: unknown) => console.error(error));
  };
  tick();
  window.setInterval(tick, AGAIN_MS);
}
