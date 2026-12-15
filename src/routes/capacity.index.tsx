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

// The read-only capacity page, at one permanent address for anyone: load, dates and status,
// never prices. No code in the address, so the link never has to be remade.
export const Route = createFileRoute("/capacity/")({
  head: () =>
    publicHead(
      "Capacity · Exhibit Happy estimating",
      "How busy the estimating team is, read only.",
    ),
  component: CapacityPage,
});

// Renders nothing: #layer belongs to the legacy scripts, not to React.
function CapacityPage() {
  useEffect(() => {
    window.__ehCapacityLoad ??= showCapacity();
    window.__ehCapacityLoad.catch((error: unknown) => {
      console.error(error);
    });
  }, []);
  return null;
}
