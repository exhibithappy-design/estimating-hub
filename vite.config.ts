// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { loadEnv } from "vite";
import { VitePWA } from "vite-plugin-pwa";

import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { mcpPlugin } from "@lovable.dev/mcp-js/stacks/tanstack/vite";

import { hubEnginePlugin } from "./src/lib/mcp/engine-plugin";

// A short content hash per prototype file, put on its address (src/legacy/files.ts): a changed
// file gets a new address, so a saved copy of the old one is never served in its place.
const legacyVersions = Object.fromEntries(
  readdirSync("public/legacy", { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => [
      entry.name,
      createHash("sha256")
        .update(readFileSync(path.join("public/legacy", entry.name)))
        .digest("hex")
        .slice(0, 12),
    ]),
);

export default defineConfig({
  vite: {
    define: { __EH_LEGACY__: JSON.stringify(legacyVersions) },
    resolve: {
      alias: [
        {
          find: "entities/lib/decode.js",
          replacement: path.resolve("node_modules/entities/lib/decode.js"),
        },
        {
          find: "entities/lib/encode.js",
          replacement: path.resolve("node_modules/entities/lib/encode.js"),
        },
        { find: /^entities$/, replacement: path.resolve("node_modules/entities") },
      ],
    },
  },
  // hubEnginePlugin: the server copy of the prototype's script the MCP tools run.
  // mcpPlugin: generates the /mcp route from src/lib/mcp/index.ts.
  plugins: [
    {
      name: "estimating-hub-email-server-env",
      config(_config, { mode }) {
        // Server configuration stays in process.env, never in client define values.
        Object.assign(process.env, loadEnv(mode, process.cwd(), ""));
      },
    },
    hubEnginePlugin(),
    mcpPlugin(),
    // The installed app's saved files (estimating.exhibithappy.com only; src/legacy/pwa.ts is
    // the only place that registers it). Pages are always asked from the network first; only
    // files whose address changes with their content are served from the saved copy first.
    // Sign-in, the database, /mcp, /api and the public pages' data match no rule: never saved.
    VitePWA({
      outDir: "dist/client",
      filename: "sw.js",
      registerType: "autoUpdate",
      injectRegister: null,
      manifest: false,
      devOptions: { enabled: false },
      workbox: {
        navigateFallback: null,
        cleanupOutdatedCaches: true,
        globPatterns: ["assets/**/*.{js,css}"],
        runtimeCaching: [
          {
            urlPattern: ({ request, url }) => request.mode === "navigate" && url.pathname === "/",
            handler: "NetworkFirst",
          },
          {
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin &&
              url.pathname.startsWith("/legacy/") &&
              !url.pathname.startsWith("/legacy/img/") &&
              url.searchParams.has("v"),
            handler: "CacheFirst",
            options: { cacheName: "eh-legacy", expiration: { maxEntries: 32 } },
          },
          {
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin &&
              (/^\/(legacy\/img|icons|fonts)\//.test(url.pathname) ||
                url.pathname === "/favicon.png"),
            handler: "StaleWhileRevalidate",
            options: { cacheName: "eh-pictures", expiration: { maxEntries: 80 } },
          },
          {
            urlPattern: ({ url }) => url.origin === "https://fonts.googleapis.com",
            handler: "StaleWhileRevalidate",
            options: { cacheName: "eh-font-styles" },
          },
          {
            urlPattern: ({ url }) => url.origin === "https://fonts.gstatic.com",
            handler: "CacheFirst",
            options: {
              cacheName: "eh-font-files",
              expiration: { maxEntries: 20 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
