// Chip's saved conversations. The prototype's Chip panel asks `window.EH_chipHistory` to keep,
// list, open, rename and delete them; they live in Lovable Cloud, private to the person.
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import {
  chipTitle,
  cleanTitle,
  fromKept,
  historyGroup,
  historyWhen,
  keptChanges,
  toKept,
  type HistoryGroup,
  type PanelMessage,
} from "@/lib/chip-history-rules";

interface Conversation {
  id: string;
  messages: PanelMessage[];
}
interface HistoryRow {
  id: string;
  title: string;
  about: string;
  when: string;
  group: HistoryGroup;
}
interface About {
  show?: string;
  version?: string;
  projectId?: string;
  workbookId?: string;
  dataset?: string;
}
interface KeepRequest {
  id: string | null;
  about: About | null;
  /** `i` is the message's place in the conversation. */
  messages: { i: number; m: PanelMessage }[];
}

const fail = (what: string, error: { message: string }): Error => {
  console.error(`[chip history] ${what}:`, error.message);
  return new Error(what);
};
const text = (value: string | undefined, max: number): string | null =>
  value?.trim() ? value.trim().slice(0, max) : null;

async function load(id: string): Promise<Conversation> {
  const { data, error } = await supabase
    .from("chip_messages")
    .select("role, body, steps, changes, files, position")
    .eq("conversation_id", id)
    .order("position", { ascending: true });
  if (error) throw fail("load", error);
  // Places are kept as they were saved, so the next message lands after the last one.
  const messages: PanelMessage[] = [];
  for (const row of data) messages[row.position] = fromKept(row);
  return {
    id,
    messages: Array.from(
      messages,
      (m) => m ?? { role: "assistant", text: "", steps: [], changes: [], kept: true, old: true },
    ),
  };
}

const history = {
  /** The conversation this person has open, on any device. */
  async current(): Promise<Conversation | null> {
    const { data, error } = await supabase
      .from("chip_conversations")
      .select("id")
      .eq("is_current", true)
      .order("updated_at", { ascending: false })
      .limit(1);
    if (error) throw fail("current", error);
    const id = data[0]?.id;
    return id ? load(id) : null;
  },

  async list(): Promise<HistoryRow[]> {
    const { data, error } = await supabase
      .from("chip_conversations")
      .select("id, title, about_show, about_version, updated_at")
      .order("updated_at", { ascending: false })
      .limit(300);
    if (error) throw fail("list", error);
    const now = new Date();
    return data.map((row) => ({
      id: row.id,
      title: row.title,
      about: [row.about_show, row.about_version].filter(Boolean).join(" · "),
      when: historyWhen(row.updated_at, now),
      group: historyGroup(row.updated_at, now),
    }));
  },

  async open(id: string): Promise<Conversation> {
    // Only a conversation this person can read opens; one deleted elsewhere does not.
    const found = await supabase.from("chip_conversations").select("id").eq("id", id);
    if (found.error) throw fail("open", found.error);
    if (!found.data.length) throw new Error("not found");
    const conversation = await load(id);
    const { error } = await supabase.rpc("set_chip_current", { _id: id });
    if (error) console.error("[chip history] current:", error.message);
    return conversation;
  },

  /** Saves new messages, starting the conversation with the first. Returns its id. */
  async keep(request: KeepRequest): Promise<string> {
    let id = request.id;
    if (!id) {
      const first = request.messages.find((x) => x.m.role === "user")?.m;
      const about = request.about ?? {};
      const made = await supabase
        .from("chip_conversations")
        .insert({
          title: chipTitle(
            first?.text ?? "",
            (first?.files ?? []).map((f) => String(f.name ?? "")),
          ),
          about_show: text(about.show, 200),
          about_version: text(about.version, 80),
          project_id: text(about.projectId, 80),
          workbook_id: text(about.workbookId, 80),
          dataset: about.dataset === "sample" ? "sample" : "live",
        })
        .select("id");
      const madeId = made.data?.[0]?.id;
      if (made.error || !madeId) throw fail("start", made.error ?? { message: "no id" });
      id = madeId;
      const marked = await supabase.rpc("set_chip_current", { _id: id });
      if (marked.error) console.error("[chip history] current:", marked.error.message);
    }
    const conversationId = id;
    const rows = request.messages.map(({ i, m }) => {
      const kept = toKept(m);
      return {
        conversation_id: conversationId,
        position: i,
        role: kept.role,
        body: kept.body,
        steps: kept.steps as unknown as NonNullable<Json>,
        changes: kept.changes as unknown as Json,
        files: kept.files as unknown as NonNullable<Json>,
      };
    });
    if (rows.length) {
      const { error } = await supabase.from("chip_messages").insert(rows);
      if (error) throw fail("keep", error);
    }
    return conversationId;
  },

  /** A rate card change that was undone afterwards is saved as undone. */
  async amend(id: string, position: number, message: PanelMessage): Promise<void> {
    const { error } = await supabase
      .from("chip_messages")
      .update({ changes: keptChanges(message) as unknown as Json })
      .eq("conversation_id", id)
      .eq("position", position);
    if (error) throw fail("amend", error);
  },

  /** New chat: no conversation is the open one any more. The old one stays in History. */
  async fresh(): Promise<void> {
    const { error } = await supabase
      .from("chip_conversations")
      .update({ is_current: false })
      .eq("is_current", true);
    if (error) throw fail("new chat", error);
  },

  async rename(id: string, title: string): Promise<string> {
    const clean = cleanTitle(title);
    if (!clean) throw new Error("empty");
    const { error } = await supabase
      .from("chip_conversations")
      .update({ title: clean })
      .eq("id", id);
    if (error) throw fail("rename", error);
    return clean;
  },

  async remove(id: string): Promise<void> {
    const { data, error } = await supabase
      .from("chip_conversations")
      .delete()
      .eq("id", id)
      .select("id");
    if (error) throw fail("delete", error);
    if (!data.length) throw new Error("not deleted");
  },
};

/** Gives the Chip panel its history, and hands it the conversation the person left open. */
export function installChipHistory(): void {
  Object.assign(window, { EH_chipHistory: history });
  const resume = (window as unknown as { agResume?: (c: Conversation) => void }).agResume;
  void history
    .current()
    .then((conversation) => {
      if (conversation && resume) resume(conversation);
    })
    .catch(() => undefined);
}
