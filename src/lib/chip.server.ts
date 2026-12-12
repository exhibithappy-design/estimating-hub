// Chip AI on the server: one model turn through Lovable AI. The tool loop itself runs in the
// browser, where the prototype's tools live; this only asks the model and streams its reply.
import { streamResponse, type ResponsesInputItem } from "@lovable.dev/ai-gateway";

import type { ChipEvent, ChipItem, ChipRequest } from "./chip-rules";

export const CHIP_MODEL = "openai/gpt-6-astra";

function toInput(items: readonly ChipItem[]): ResponsesInputItem[] {
  return items.map((it): ResponsesInputItem => {
    if (it.k === "user")
      return {
        role: "user",
        content: [
          { type: "input_text", text: it.text },
          ...(it.images ?? []).map((image_url) => ({
            type: "input_image" as const,
            image_url,
            detail: "auto" as const,
          })),
        ],
      };
    if (it.k === "assistant") return { role: "assistant", content: it.text };
    if (it.k === "call")
      return { type: "function_call", call_id: it.id, name: it.name, arguments: it.args };
    return { type: "function_call_output", call_id: it.id, output: it.output };
  });
}

export interface ChipUsage {
  input: number | null;
  output: number | null;
}

/**
 * Runs one model turn and hands each piece to `send`. Resolves with the token counts when the
 * model has finished; a failure is sent as an error line, in plain words, and logged here.
 */
export async function runChipTurn(
  body: ChipRequest,
  signal: AbortSignal,
  send: (event: ChipEvent) => void,
): Promise<ChipUsage> {
  const usage: ChipUsage = { input: null, output: null };
  try {
    const stream = await streamResponse(
      {
        model: CHIP_MODEL,
        input: toInput(body.items),
        reasoning: { effort: "low" },
        ...(body.kind === "json" ? { text: { format: { type: "json_object" as const } } } : {}),
        ...(body.tools.length
          ? {
              tools: body.tools.map((t) => ({
                type: "function" as const,
                name: t.name,
                description: t.description,
                parameters: t.parameters,
                strict: false,
              })),
            }
          : {}),
      },
      { signal },
    );
    for await (const event of stream) {
      if (event.type === "response.output_text.delta") send({ t: "delta", text: event.delta });
      else if (event.type === "response.output_item.done") {
        const done = event.item;
        if (done.type === "function_call")
          send({ t: "call", id: done.call_id, name: done.name, args: done.arguments });
      } else if (event.type === "response.completed") {
        usage.input = event.response.usage?.input_tokens ?? null;
        usage.output = event.response.usage?.output_tokens ?? null;
      } else if (event.type === "response.incomplete") {
        // A failed answer is thrown by the stream itself and handled below.
        send({ t: "error", message: "Chip could not finish that answer. Try again." });
      }
    }
    send({ t: "done" });
  } catch (error) {
    if (!signal.aborted) {
      console.error("[chip]", error);
      send({ t: "error", message: "Chip could not be reached. Try again in a minute." });
    }
  }
  return usage;
}
