// Chip AI. The prototype asks for `window.claude.use('sample')` and expects a function it can
// hand messages and tools to. This provides it on Lovable AI: the model runs on the server
// (/api/chip), and the tools, which are the prototype's own functions, run here in the browser.
import { supabase } from "@/integrations/supabase/client";
import { CHIP_LIMIT_TEXT, CHIP_TURN_CALLS, type ChipEvent, type ChipItem } from "@/lib/chip-rules";

interface Tool {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
  execute: (input: unknown) => unknown;
}
interface Message {
  role: string;
  content: string;
}
interface SampleOptions {
  tools?: Tool[];
  signal?: AbortSignal;
  onText?: (update: { text: string }) => void;
  images?: Blob[];
  modelTier?: string;
}
interface Sample {
  (messages: Message[], options?: SampleOptions): Promise<{ text: string }>;
  json: (prompt: string, options?: { modelTier?: string }) => Promise<unknown>;
  limits: () => Promise<{ images: boolean }>;
}

class ChipError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
  }
}

const NO_INPUT = { type: "object", properties: {} };
const MAX_SIDE = 1600;

/** A picture as the model takes it: a data URL, scaled down when it is very large. */
async function dataUrl(blob: Blob): Promise<string> {
  try {
    const bitmap = await createImageBitmap(blob);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    if (scale < 1 || blob.size > 1_500_000) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/jpeg", 0.85);
    }
  } catch {
    // Not a picture the browser can scale; it is sent as it is.
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new ChipError("That image could not be read.", "image"));
    reader.readAsDataURL(blob);
  });
}

interface Turn {
  text: string;
  calls: { id: string; name: string; args: string }[];
}

/** One model turn. Text arrives through `onDelta` as it is written. */
async function ask(
  body: { turn: string; kind: "chat" | "json"; items: ChipItem[]; tools: unknown[] },
  signal: AbortSignal | undefined,
  onDelta: (soFar: string) => void,
): Promise<Turn> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ChipError("Sign in to use Chip.", "not_granted");
  const res = await fetch("/api/chip", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
    ...(signal ? { signal } : {}),
  });
  if (res.status === 429) throw new ChipError(CHIP_LIMIT_TEXT, "rate_limited");
  if (res.status === 401 || res.status === 403)
    throw new ChipError("Sign in to use Chip.", "not_granted");
  if (!res.ok || !res.body) throw new ChipError("Chip could not be reached.", "failed");

  const turn: Turn = { text: "", calls: [] };
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;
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
      const event = JSON.parse(line.slice(6)) as ChipEvent;
      if (event.t === "delta") {
        turn.text += event.text;
        onDelta(turn.text);
      } else if (event.t === "call")
        turn.calls.push({ id: event.id, name: event.name, args: event.args });
      else if (event.t === "error") throw new ChipError(event.message, "failed");
      else finished = true;
    }
  }
  if (signal?.aborted) throw new DOMException("Stopped", "AbortError");
  if (!finished) throw new ChipError("Chip could not finish that answer.", "failed");
  return turn;
}

function output(value: unknown): string {
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value ?? "Done") ?? "Done";
  } catch {
    return String(value);
  }
}

const sample: Sample = Object.assign(
  async (messages: Message[], options: SampleOptions = {}): Promise<{ text: string }> => {
    const tools = options.tools ?? [];
    const images = await Promise.all((options.images ?? []).map(dataUrl));
    const lastUser = messages.map((m) => m.role).lastIndexOf("user");
    const items: ChipItem[] = messages.map((m, i) =>
      m.role === "user"
        ? { k: "user", text: m.content, ...(i === lastUser && images.length ? { images } : {}) }
        : { k: "assistant", text: m.content },
    );
    const body = {
      turn: crypto.randomUUID(),
      kind: "chat" as const,
      tools: tools.map((t) => ({
        name: t.name,
        description: t.description ?? "",
        parameters: t.inputSchema ?? NO_INPUT,
      })),
    };
    let said = "";
    const join = (more: string): string => (said && more ? `${said}\n\n${more}` : said || more);
    try {
      for (let round = 0; round < CHIP_TURN_CALLS; round++) {
        const turn = await ask({ ...body, items }, options.signal, (soFar) =>
          options.onText?.({ text: join(soFar) }),
        );
        said = join(turn.text);
        if (!turn.calls.length) return { text: said };
        if (turn.text) items.push({ k: "assistant", text: turn.text });
        for (const call of turn.calls)
          items.push({ k: "call", id: call.id, name: call.name, args: call.args });
        for (const call of turn.calls) {
          let result: string;
          try {
            const tool = tools.find((t) => t.name === call.name);
            if (!tool) throw new Error(`There is no tool named ${call.name}.`);
            result = output(await tool.execute(call.args ? JSON.parse(call.args) : {}));
          } catch (error) {
            result = `Error: ${error instanceof Error ? error.message : String(error)}`;
          }
          items.push({ k: "result", id: call.id, output: result.slice(0, 200_000) });
        }
      }
      return { text: join("I stopped there: that took more steps than I may take in one go.") };
    } catch (error) {
      // The hourly limit is said in Chip's own words, in place of an answer.
      if (error instanceof ChipError && error.code === "rate_limited")
        return { text: join(CHIP_LIMIT_TEXT) };
      throw error;
    }
  },
  {
    json: async (prompt: string): Promise<unknown> => {
      const turn = await ask(
        {
          turn: crypto.randomUUID(),
          kind: "json",
          items: [{ k: "user", text: `${prompt}\n\nReturn JSON only.` }],
          tools: [],
        },
        undefined,
        () => undefined,
      );
      return JSON.parse(turn.text) as unknown;
    },
    limits: async (): Promise<{ images: boolean }> => ({ images: true }),
  },
);

/**
 * Gives the prototype its `window.claude`. Chip needs a real account: under Bypass login
 * there is none, and the prototype then says Chip is not reachable.
 */
export function installChip(signedIn: () => boolean): void {
  const w = window as unknown as { claude?: { use: (name: string) => Promise<unknown> } };
  w.claude = {
    use: async (name: string) => (name === "sample" && signedIn() ? sample : null),
  };
}
