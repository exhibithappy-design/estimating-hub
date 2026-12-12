import { createFileRoute, notFound } from "@tanstack/react-router";

import { requestHost } from "../legacy/host";
import { publicHead } from "../legacy/public-head";
import { PublicRoom } from "../legacy/PublicRoom";
import { PROPOSAL_HOST } from "../legacy/storage-rules";

// proposal.exhibithappy.com/<address>: the proposal room's own link, as the Proposal step
// shows it. Anywhere else a single unknown path segment is simply a page that does not exist.
export const Route = createFileRoute("/$slug")({
  loader: () => {
    if (requestHost() !== PROPOSAL_HOST) throw notFound();
  },
  head: () => publicHead("Proposal room · Exhibit Happy", "Your proposal from Exhibit Happy."),
  component: RoomPage,
});

function RoomPage() {
  const { slug } = Route.useParams();
  return <PublicRoom slug={slug} />;
}
