import { createFileRoute } from "@tanstack/react-router";

import { legacyScriptPreloads, legacyStyleLinks } from "../legacy/files";
import { LegacyShell } from "../legacy/LegacyShell";

const TITLE = "Estimating Hub - Exhibit Happy";
const DESCRIPTION =
  "Where the Exhibit Happy team prices custom trade show exhibits, runs the estimating queue and sends client proposals. Staff sign-in required.";
// Alex's supplied 1200 x 630 JPEG is served unchanged from public/, for the app only.
const SHARE_IMAGE = "https://estimating.exhibithappy.com/estimating-hub-share-card-2026-12-12.jpg";

// Follows public/legacy/head-meta.html (the title and share tags are Alex's, Dec 13 2026), then
// links the legacy stylesheets in order. Plain links only: Vite must never process these files.
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { name: "claude:viewport-fit-sides", content: "cover" },
      // The dark sidebar's colour, for the installed app's title bar.
      { name: "theme-color", content: "#1a1a1a" },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Exhibit Happy" },
      { property: "og:image", content: SHARE_IMAGE },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      {
        property: "og:image:alt",
        content: "Estimating Hub by Exhibit Happy: internal estimating and client proposals",
      },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESCRIPTION },
      { name: "twitter:image", content: SHARE_IMAGE },
    ],
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap",
      },
      ...legacyStyleLinks(),
      // Our own changes on top of the prototype's look; the legacy files stay as committed.
      { rel: "stylesheet", href: "/hub-overrides.css" },
      ...legacyScriptPreloads(),
      { rel: "apple-touch-icon", sizes: "180x180", href: "/icons/apple-touch-icon.png?v=sized-chip-1" },
    ],
  }),
  component: LegacyShell,
});
