import { createFileRoute } from "@tanstack/react-router";

import { LegacyShell } from "../legacy/LegacyShell";

// Mirrors public/legacy/head-meta.html, then links the legacy stylesheets in order.
// Plain links only: Vite must never process these files.
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Estimating Hub" },
      { name: "description", content: "Estimating Hub" },
      { name: "claude:viewport-fit-sides", content: "cover" },
      { property: "og:title", content: "Estimating Hub" },
      { property: "og:description", content: "Estimating Hub" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap",
      },
      { rel: "stylesheet", href: "/legacy/hub-1.css" },
      { rel: "stylesheet", href: "/legacy/hub-2.css" },
      { rel: "stylesheet", href: "/legacy/hub-3.css" },
      { rel: "stylesheet", href: "/legacy/hub-4.css" },
      // Our own changes on top of the prototype's look; the legacy files stay as committed.
      { rel: "stylesheet", href: "/hub-overrides.css" },
    ],
  }),
  component: LegacyShell,
});
