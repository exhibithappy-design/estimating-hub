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

- `public/legacy/` holds the prototype's own files and may be edited directly (Alex, Dec 13 2026): change only the lines the request needs, never reformat, lint, minify, bundle or rename, and rewrite that file's size and SHA-256 prefix in `public/legacy/checksums.json` in the same change. Why: the files still arrive through Git and must keep matching the record.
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
- "View as" changes only what the screens show; access is decided by the database policies. There is no Bypass login. Why: anything in the browser can be edited by the person using it.
- Sign-ups are off; accounts are created by an admin and get a `profiles` row plus a `user_roles` row. Why: company staff only, and a session without a role is signed out again.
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
- App emails: rules, hooks and the "only Alex until told" switch are in `src/legacy/AGENTS.md` (App emails). Why: nobody outside the company, and nobody before Alex says so, may be emailed.

## App sharing

- Keep the app share card as the supplied JPEG in public/ and its absolute URL in the index route only; never inherit it into proposal routes. Why: app and proposal previews are distinct.
- Generate icon sizes from the unchanged public/icons/chip-source.png using tools/chip_icons.py; preserve proportions, transparency and the whole drawing, declare actual square sizes and keep maskable artwork inside the safe circle. Why: Chrome installability requires suitable icons, and Alex approved resizing without redrawing.


- Settings owns its scrolling via `ehsettings`; tabs must not animate the frame.

## V2.5 past-job parsing

- `src/lib/v25.ts` is a read-only parser shared by future app/MCP callers; inject the existing Hub engine, never copy pricing formulas or use Proposal PDF/category targets as calculated prices. Preserve source cells and explicitly entered line-total overrides separately. Find columns by their heading and rows by their label, never by a fixed address alone; real workbooks stay out of the repository and are tested through `V25_FIXTURE_DIR`. Why: reconciliation must reveal genuine historical-rule differences without altering current pricing or sample jobs.

- Past jobs use `past-jobs.ts` and `v25.ts` in browser and MCP, with the existing engine injected. Frozen cards stay on their own immutable workbooks, never in `rate_cards`; `apply_past_plan` atomically saves explicit history or linked new drafts. Why: historical issued formulas and private source files must not alter current rates or operational work.

- All dates use the classic Hub dateIn/dpPop calendar; floating choices retain each field’s existing options and mount under #layer. File picker/drop capture bytes immediately. Why: one appearance without changing eligibility or delayed file reads.

- Imported job details change only through `update_past_job_details`, with internal role checks and owner-context trigger guards; Archive shares the engine outcome rules. Why: direct updates must never alter historical prices or bypass Not set metrics.

- Version and past-job deletion/restoration, live version metadata and past renders use protected atomic hub_delete_restore, never legacy save or MCP writes. Expiry runs daily; ordinary reads filter tombstones, restore reads are role-gated. Why: retain immutable issued pricing and prevent stale browsers restoring deleted data.

- Past-import variance tags never block readable files; clearance uses `past_job_reviews`, role-checked and audited, gating Comparables/repricing without changing issued data. Why: history stays locked.
