// What the prototype's I&D step asks for when "Check with Chip" is pressed: one check of the
// schedule against the two rule sheets, run on the server (/api/labor-rules).
import { supabase } from "@/integrations/supabase/client";
import { CHIP_LIMIT_TEXT } from "@/lib/chip-rules";
import type { RulesEvent, RulesRequest, RulesReview } from "@/lib/labor-rules";

const DOWN = "Chip could not check the labor rules. Try again in a minute.";

async function check(payload: Omit<RulesRequest, "turn">): Promise<RulesReview> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Sign in to use Chip.");
  const res = await fetch("/api/labor-rules", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ ...payload, turn: crypto.randomUUID() }),
  });
  if (res.status === 429) throw new Error(CHIP_LIMIT_TEXT);
  if (res.status === 401 || res.status === 403) throw new Error("Sign in to use Chip.");
  if (!res.ok || !res.body) throw new Error(DOWN);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let cut = buffer.indexOf("\n\n");
    while (cut >= 0) {
      const line = buffer.slice(0, cut);
      buffer = buffer.slice(cut + 2);
      cut = buffer.indexOf("\n\n");
      if (!line.startsWith("data: ")) continue;
      const event = JSON.parse(line.slice(6)) as RulesEvent;
      if (event.t === "done") return event.review;
      if (event.t === "error") throw new Error(event.message);
    }
  }
  throw new Error(DOWN);
}

export function installLaborRules(): void {
  (window as unknown as { EH_rules: unknown }).EH_rules = { check };
}
