import { createFileRoute } from "@tanstack/react-router";

import { publicHead } from "../legacy/public-head";
import { PublicRoom } from "../legacy/PublicRoom";

// A published proposal room, open to anyone with its address until its valid-until date.
// On the proposal domain the same page is served at /<address> (see $slug.tsx).
export const Route = createFileRoute("/room/$token")({
  head: () =>
    publicHead("Published proposal · Exhibit Happy", "Your published proposal from Exhibit Happy."),
  component: RoomPage,
});

function RoomPage() {
  const { token } = Route.useParams();
  return <PublicRoom slug={token} />;
}
