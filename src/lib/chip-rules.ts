// Chip AI: what the browser sends for one model turn, and the hourly limit. Client-safe.
import { z } from "zod";

/** Questions a person may ask Chip in any one hour. */
export const CHIP_HOURLY_LIMIT = 60;
/** Model turns one question may take while Chip works through its tools. */
export const CHIP_TURN_CALLS = 20;

export const CHIP_LIMIT_TEXT =
  "You have reached Chip's limit of 60 requests an hour. Try again a little later.";

const item = z.discriminatedUnion("k", [
  z.object({
    k: z.literal("user"),
    text: z.string().max(400_000),
    images: z.array(z.string().startsWith("data:image/").max(8_000_000)).max(6).optional(),
  }),
  z.object({ k: z.literal("assistant"), text: z.string().max(400_000) }),
  z.object({
    k: z.literal("call"),
    id: z.string().min(1).max(200),
    name: z.string().min(1).max(64),
    args: z.string().max(400_000),
  }),
  z.object({
    k: z.literal("result"),
    id: z.string().min(1).max(200),
    output: z.string().max(400_000),
  }),
]);

export const chipRequest = z.object({
  turn: z.string().uuid(),
  kind: z.enum(["chat", "json"]),
  items: z.array(item).min(1).max(200),
  tools: z
    .array(
      z.object({
        name: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
        description: z.string().max(4000),
        parameters: z.record(z.string(), z.unknown()),
      }),
    )
    .max(40)
    .default([]),
});
export type ChipRequest = z.infer<typeof chipRequest>;
export type ChipItem = z.infer<typeof item>;

/** One line of the reply stream, as the browser reads it. */
export type ChipEvent =
  | { t: "delta"; text: string }
  | { t: "call"; id: string; name: string; args: string }
  | { t: "done" }
  | { t: "error"; message: string };

/**
 * May this request run? `turns` are the question ids of this person's requests in the last
 * hour, one per model turn. A question already under way may go on (up to its own cap); a
 * new one is refused once 60 questions were asked within the hour.
 */
export function chipAllowed(turns: readonly string[], turn: string): boolean {
  const calls = turns.filter((t) => t === turn).length;
  if (calls > 0) return calls < CHIP_TURN_CALLS;
  return new Set(turns).size < CHIP_HOURLY_LIMIT;
}
