import { createFileRoute, redirect } from "@tanstack/react-router";

// Links handed out before Dec 15 2026 carried a code (/capacity/<code>). Every one of them is
// sent on to the page's one permanent address, so old bookmarks keep working.
export const Route = createFileRoute("/capacity/$token")({
  beforeLoad: () => {
    throw redirect({ to: "/capacity", statusCode: 301 });
  },
});
