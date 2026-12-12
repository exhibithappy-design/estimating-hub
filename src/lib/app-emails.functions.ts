// What the app tells the server after a save, so the right people get an email. Each call
// names only the show or version; the server reads the rest and decides who is told.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { callerOf, needsApproval, roomPublished, showAssigned } from "./app-emails.server";

const projectId = z.string().regex(/^p\d{1,9}$/);
const versionId = z.string().regex(/^w\d{1,9}$/);

async function staff(userId: string) {
  const caller = await callerOf(userId);
  if (!caller) throw new Error("Unauthorized");
  return caller;
}

export const emailShowAssigned = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ projectId }).parse(d))
  .handler(async ({ data, context }) => {
    await showAssigned(data.projectId, await staff(context.userId));
    return { ok: true };
  });

export const emailRoomPublished = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ projectId }).parse(d))
  .handler(async ({ data, context }) => {
    await roomPublished(data.projectId, await staff(context.userId));
    return { ok: true };
  });

export const emailNeedsApproval = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        versionId,
        quoted: z.number().positive().max(1e9),
        lowest: z.number().positive().max(1e9),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await needsApproval(data, await staff(context.userId));
    return { ok: true };
  });
