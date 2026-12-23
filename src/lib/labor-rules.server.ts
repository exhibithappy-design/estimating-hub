// Chip's labor rules check on the server: reads the sheets' text from the private `reference`
// bucket, asks Lovable AI once, and returns only what `cleanReview` lets through.
import { streamResponse } from "@lovable.dev/ai-gateway";

import { CHIP_MODEL } from "./chip.server";
import { cleanReview, type RulesRequest, type RulesReview } from "./labor-rules";
import { RULES_INSTRUCTIONS, RULES_SCHEMA, rulesPrompt, type LaborRules } from "./labor-rules-prompt";

export interface RulesRun {
  review: RulesReview;
  input: number | null;
  output: number | null;
}

/** The sheets as text, as `tools/labor_rules.py` wrote them. */
async function loadRules(): Promise<LaborRules> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const file = await supabaseAdmin.storage.from("reference").download("labor-rules.json");
  if (file.error) throw new Error("The labor rule sheets could not be read");
  return JSON.parse(await file.data.text()) as LaborRules;
}

/**
 * One check. `tick` is called as the answer is written, so the browser's connection stays
 * open; the call always runs to its end.
 */
export async function reviewLaborRules(req: RulesRequest, tick: () => void): Promise<RulesRun> {
  const rules = await loadRules();
  const stream = await streamResponse({
    model: CHIP_MODEL,
    instructions: RULES_INSTRUCTIONS,
    input: [{ role: "user", content: [{ type: "input_text", text: rulesPrompt(rules, req) }] }],
    reasoning: { effort: "medium" },
    text: {
      format: { type: "json_schema", name: "labor_rules_review", schema: RULES_SCHEMA, strict: true },
    },
  });
  let written = "";
  const run: RulesRun = { review: { city: "", summary: "", findings: [] }, input: null, output: null };
  for await (const event of stream) {
    if (event.type === "response.output_text.delta") {
      written += event.delta;
      tick();
    } else if (event.type === "response.completed") {
      run.input = event.response.usage?.input_tokens ?? null;
      run.output = event.response.usage?.output_tokens ?? null;
    } else if (event.type === "response.incomplete") throw new Error("The answer was cut short");
  }
  run.review = cleanReview(JSON.parse(written), req.days);
  return run;
}
