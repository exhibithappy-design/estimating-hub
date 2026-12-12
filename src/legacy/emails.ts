// Tells the server that something happened which someone should get an email about. The
// server reads the show, version or room itself and decides who is told; a call that fails
// never gets in the way of saving. Live data only: the callers never ask for the sample set.
import {
  emailNeedsApproval,
  emailRoomPublished,
  emailShowAssigned,
} from "@/lib/app-emails.functions";

function quiet(call: Promise<unknown>): void {
  call.catch((error: unknown) => console.warn("An email notice was not sent", error));
}

export function tellAssigned(projectId: string): void {
  quiet(emailShowAssigned({ data: { projectId } }));
}

export function tellRoomPublished(projectId: string): void {
  quiet(emailRoomPublished({ data: { projectId } }));
}

// One ask per version and price in this browser; the server keeps the lasting record.
const asked = new Map<string, number>();

export function tellApproval(versionId: string, quoted: number, lowest: number): void {
  const cents = Math.round(quoted * 100);
  if (asked.get(versionId) === cents) return;
  asked.set(versionId, cents);
  quiet(emailNeedsApproval({ data: { versionId, quoted, lowest } }));
}

/** From a proposal room, after the client's confirmed options were saved with the room. */
export function tellConfirmed(slug: string, concept: string): void {
  quiet(
    fetch("/api/public/room-confirmed", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ slug, concept }),
      keepalive: true,
    }),
  );
}
