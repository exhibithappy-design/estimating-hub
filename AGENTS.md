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
- The date is set at load: `loader.ts` runs a copy of `hub-app.js` (a blob URL) whose `const TODAY = '…';` line holds today in America/Los_Angeles (`src/legacy/today.ts`, tested against the committed file); the file itself keeps its fixed date. Why: the file is replaced through Git and must keep matching `checksums.json`.
- Link the legacy stylesheets with plain `<link>` tags; never `@import` or import them in JS. Why: Vite must not process them.
- Do not load `src/styles.css` (Tailwind, shadcn) globally; only non-legacy React screens link it. Why: its base reset would shift the legacy screens.
- React must not render or own `#shell` or `#layer`; insert `shell.html` as direct children of `<body>`. Why: the legacy scripts write these nodes' contents directly.
- Run the two legacy scripts through `src/legacy/loader.ts` only; keep its "document still loading" shim. Why: the prototype's first render runs at DOMContentLoaded, after `hub-summary.js` has wrapped `render()`; without the shim the boot order and the order of the floating panels in `<body>` differ.
- Keep router `scrollRestoration` and `defaultHashScrollIntoView` off. Why: the legacy scripts set the `#hash` and scroll position themselves.
- Reference material sits at the repo root: `screens/` (46 screenshots), `assets/` (decoded assets and `manifest.json`), `seed/`, and the single-file prototype. Why: compare against these, never against memory.

## Sign-in (Lovable Cloud accounts)

- The prototype's sign-in functions (`authSubmit`, `authForgot`, `authBypass`, `signOut`, `switchUser`, `userCard`) are replaced from outside by `src/legacy/auth.ts`, after both scripts load and before their first render; `USERS` and `ME` are reached through a one-line classic script. Why: sign-in changes without touching `public/legacy/`.
- `prepareSession()` writes `eh-hub-session` and `eh-pw-me` from the session before `hub-app.js` runs. Why: the script reads the signed-in person from browser storage while it loads.
- Decisions about roles, company email and the account menu live in `src/legacy/auth-rules.ts` as pure functions with tests in `src/test/auth-rules.test.ts`. Why: an account without a role must get no access, and that must stay tested.
- "View as" and Bypass login change only what the screens show; access is decided by the database policies. Why: anything in the browser can be edited by the person using it.
- Sign-ups are off; accounts are created by an admin and get a `profiles` row plus a `user_roles` row. Why: company staff only, and a session without a role is signed out again.
- Bypass login is offered only where `bypassAllowed(hostname)` in `auth-rules.ts` says so (Lovable preview addresses and localhost); elsewhere `auth.ts` removes its button, "OR" and note after the prototype draws the sign-in screen, ignores a stored Bypass, and makes `authBypass()` do nothing. While Bypass is open a bottom bar (`#ehbypass`) says nothing saves. Why: Bypass has no account, so its changes are refused silently by the database.
- `window.EH_changePassword` (called by the prototype's Settings > Sign-in button) opens `src/legacy/password.ts`: a form on `<body>` built from the prototype's pop-up classes, sending `current_password` with the new one. Why: `#layer` is redrawn on every render, and Cloud requires the current password for a signed-in change.
- Password emails are requested with `redirectTo` on the Hub's own domain (`ESTIMATING_HOST`), never `window.location.origin`. Why: a link asked for from a preview must still open the real site.
- `/reset-password` is a public React route styled by the legacy stylesheets and the sign-in screen's classes, never Tailwind. Why: it must look like the sign-in screen.

## Database (Lovable Cloud)

- Every `doc` column is `json`, never `jsonb`. Why: `jsonb` reorders object keys, and the legacy screens list rows in key order; `json` returns the prototype's objects byte for byte.
- Roles live in `user_roles` (`admin`, `team_lead`, `estimator`), not on `profiles`; policies use `is_staff()`, `is_admin()`, `is_team_admin()`. Why: a role column on a profile row can be self-edited; an account without a role must see nothing.
- Ownership is by name: `projects.estimator = current_profile_name()`, so only admins may change `profiles`. Why: the prototype matches people by name (`ME.name`).
- `projects` and `workbooks` are keyed `(dataset, id)`. Why: the prototype numbers `p101`, `w1` per data set, so sample and live ids collide.
- `workbooks.status` is `draft`, `issued` or `signed`; a trigger rejects any doc change or delete on an issued or signed row unless the status changes in the same update. Why: locked versions are read only, yet sign and reopen must still work.
- Time off reasons live in `time_off_reasons`, apart from `time_off`. Why: fewer people may read the reason than the dates.
- Large seed or data SQL is generated into a `.sql` file and applied with the migration tool's `source_path`, never retyped. Why: retyping 300 KB of JSON drifts.

## More rules, by folder

- Storage adapter, the public capacity link and proposal rooms: `src/legacy/AGENTS.md`. Why: saved work must match the prototype's, and no prices, reasons or workbooks may leak.
- MCP server (`/mcp`, read tools, sign-in pages): `src/lib/mcp/AGENTS.md`. Why: tools must return what the app shows, as the signed-in person.

## Authentication emails

- Keep all six managed auth actions in the generated email handler; customize shared inline branding in `src/lib/email-templates/brand.tsx`, and pass `/lovable/*` through host middleware unchanged. Why: authentication emails must retain signature verification and serve without app redirects.
