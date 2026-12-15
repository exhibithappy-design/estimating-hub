import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";

import { showCapacity } from "../legacy/public";
import { publicHead } from "../legacy/public-head";

// The capacity page drawn from the sample set: practice shows with made-up clients, for demos
// and training. Read only, no sign-in, never prices; open while the live page's Public link is on.
export const Route = createFileRoute("/capacity/sample")({
  head: () =>
    publicHead(
      "Capacity, sample data · Exhibit Happy estimating",
      "The estimating capacity page shown with practice shows, read only.",
    ),
  component: SampleCapacityPage,
});

// Renders nothing: #layer belongs to the legacy scripts, not to React.
function SampleCapacityPage() {
  useEffect(() => {
    window.__ehCapacityLoad ??= showCapacity(true);
    window.__ehCapacityLoad.catch((error: unknown) => {
      console.error(error);
    });
  }, []);
  return null;
}
