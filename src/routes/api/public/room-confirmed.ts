// Called by a proposal room after the client confirms their options. The room has no
// account, so nothing in the request is trusted: the address is looked up, and the email is
// made from what the room holds. Calling it again sends nothing new, and nothing comes back.
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const body = z.object({ slug: z.string().min(3).max(120), concept: z.string().max(4) });

export const Route = createFileRoute("/api/public/room-confirmed")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const parsed = body.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return new Response(null, { status: 400 });
        try {
          const { clientConfirmed } = await import("@/lib/app-emails.server");
          await clientConfirmed(parsed.data.slug, parsed.data.concept);
        } catch (error) {
          console.error("Room confirmation email failed", error);
        }
        return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
      },
    },
  },
});
