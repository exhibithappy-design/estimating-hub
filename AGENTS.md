<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Legacy prototype (Phase 1 port)

- `public/legacy/` is read-only and arrives through Git: never edit, reformat, lint, minify, bundle, rename or recreate its files. Why: the port is pixel-identical only because it is the same bytes; verify against `public/legacy/checksums.json`.
- Load `hub-app.js` then `hub-summary.js` as classic `<script src>` tags from `/legacy/`, in order, once per document; never import them. Why: inline `onclick` handlers and top-level `const`/`let` need one shared global scope, and a second run throws.
- Link the legacy stylesheets with plain `<link>` tags; never `@import` or import them in JS. Why: Vite must not process them.
- Do not load `src/styles.css` (Tailwind, shadcn) globally; only non-legacy React screens link it. Why: its base reset would shift the legacy screens.
- React must not render or own `#shell` or `#layer`; insert `shell.html` as direct children of `<body>`. Why: the legacy scripts write these nodes' contents directly.
- Run the two legacy scripts through `src/legacy/loader.ts` only; keep its "document still loading" shim. Why: the prototype's first render runs at DOMContentLoaded, after `hub-summary.js` has wrapped `render()`; without the shim the boot order and the order of the floating panels in `<body>` differ.
- Keep router `scrollRestoration` and `defaultHashScrollIntoView` off. Why: the legacy scripts set the `#hash` and scroll position themselves.
- Reference material sits at the repo root: `screens/` (46 screenshots), `assets/` (decoded assets and `manifest.json`), `seed/`, and the single-file prototype. Why: compare against these, never against memory.
