import { useEffect, useState } from "react";

import { leaveProposalHost, showRoom } from "./public";

declare global {
  interface Window {
    // One load per document: a second run of the legacy scripts would throw.
    __ehRoomLoad?: Promise<"shown" | "none">;
  }
}

// Renders nothing while the room shows: #layer belongs to the legacy scripts, not to React.
export function PublicRoom({ slug }: { slug: string }) {
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    window.__ehRoomLoad ??= showRoom(slug);
    window.__ehRoomLoad
      .then((result) => {
        // On the proposal domain, an address that is not a room goes to the Estimating Hub.
        if (result === "none" && !leaveProposalHost()) setMissing(true);
      })
      .catch((error: unknown) => {
        console.error(error);
        setMissing(true);
      });
  }, [slug]);
  if (!missing) return null;
  return (
    <div className="pubv">
      <div className="pubempty">
        <h1>This link is not available</h1>
        <p className="mut">Ask your Exhibit Happy team for a current link.</p>
      </div>
    </div>
  );
}
