import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";

import { showCapacity } from "../legacy/public";
import { publicHead } from "../legacy/public-head";
import { wantsSample } from "../lib/capacity-rules";

declare global {
  interface Window {
    // One load per document: a second run of the legacy scripts would throw.
    __ehCapacityLoad?: Promise<void>;
  }
}

// The read-only capacity page, at one permanent address for anyone: load, dates and status,
// never prices. No code in the address, so the link never has to be remade.
// /capacity?sample=true is the same page drawn from the sample set: practice shows with made-up
// clients, for demos and training, open while the live page's Public link is on.
export const Route = createFileRoute("/capacity/")({
  validateSearch: (search: Record<string, unknown>): { sample?: true } =>
    wantsSample(search["sample"]) ? { sample: true } : {},
  head: ({ match }) =>
    match.search.sample
      ? publicHead(
          "Capacity, sample data · Exhibit Happy estimating",
          "The estimating capacity page shown with practice shows, read only.",
        )
      : publicHead(
          "Capacity · Exhibit Happy estimating",
          "How busy the estimating team is, read only.",
        ),
  component: CapacityPage,
});

// Renders nothing: #layer belongs to the legacy scripts, not to React.
function CapacityPage() {
  const { sample } = Route.useSearch();
  useEffect(() => {
    window.__ehCapacityLoad ??= showCapacity(sample === true);
    window.__ehCapacityLoad.catch((error: unknown) => {
      console.error(error);
    });
  }, [sample]);
  return null;
}
