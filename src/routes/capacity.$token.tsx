import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";

import { showCapacity } from "../legacy/public";
import { publicHead } from "../legacy/public-head";

declare global {
  interface Window {
    // One load per document: a second run of the legacy scripts would throw.
    __ehCapacityLoad?: Promise<void>;
  }
}

// The read-only capacity page for anyone with the link: load, dates and status, never prices.
export const Route = createFileRoute("/capacity/$token")({
  head: () =>
    publicHead(
      "Capacity · Exhibit Happy estimating",
      "How busy the estimating team is, read only.",
    ),
  component: CapacityPage,
});

// Renders nothing: #layer belongs to the legacy scripts, not to React.
function CapacityPage() {
  const { token } = Route.useParams();
  useEffect(() => {
    window.__ehCapacityLoad ??= showCapacity(token);
    window.__ehCapacityLoad.catch((error: unknown) => {
      console.error(error);
    });
  }, [token]);
  return null;
}
