import { createFileRoute, redirect } from "@tanstack/react-router";

import { capacitySearch } from "../lib/capacity-rules";

// Links handed out before Dec 15 2026 carried a code (/capacity/<code>). Every one of them is
// sent on to the page's one permanent address, so old bookmarks keep working; /capacity/sample,
// the sample page's first address, is sent on to /capacity?sample=true.
// Temporary and never stored: a browser keeps a 301 for good, and one kept from before the
// sample page existed sent /capacity/sample to the live page.
export const Route = createFileRoute("/capacity/$token")({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/capacity",
      search: capacitySearch(params.token),
      statusCode: 307,
      headers: { "Cache-Control": "no-store" },
    });
  },
});
