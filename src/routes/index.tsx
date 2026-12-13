import { createFileRoute } from "@tanstack/react-router";

import shareCard from "../assets/estimating-hub-share-card.png.asset.json";
import { LegacyShell } from "../legacy/LegacyShell";

const TITLE = "Estimating Hub - Exhibit Happy";
const DESCRIPTION =
  "Where the Exhibit Happy team prices custom trade show exhibits, runs the estimating queue and sends client proposals. Staff sign-in required.";
// Link previews need a full address; the card is 1200 x 630 and hosted with the app's assets.
const SHARE_IMAGE = `https://estimating.exhibithappy.com${shareCard.url}`;

// Follows public/legacy/head-meta.html (the title and share tags are Alex's, Dec 13 2026), then
// links the legacy stylesheets in order. Plain links only: Vite must never process these files.
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { name: "claude:viewport-fit-sides", content: "cover" },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Exhibit Happy" },
      { property: "og:image", content: SHARE_IMAGE },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      {
        property: "og:image:alt",
        content: "Estimating Hub by Exhibit Happy, with Chip, the estimating guide",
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
