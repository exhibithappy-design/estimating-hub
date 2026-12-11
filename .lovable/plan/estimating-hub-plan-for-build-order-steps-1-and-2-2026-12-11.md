# Estimating Hub: plan for Build order Steps 1 and 2

Scope is Steps 1 and 2 of the brief only: confirm the prototype's files, then a React shell that loads them unchanged using the browser's own storage. No database, sign-in changes, date change or public pages. Nothing is changed until this plan is approved.

## Where the project stands today

- The project is still the empty starter: one placeholder home page, no backend.
- `public/legacy/` is not in the project yet, and there is no `repo-drop/` folder. Step 1 cannot be checked until those files arrive.
- I could not confirm from here whether this project is connected to GitHub.
- The single-file prototype (3.5 MB) is uploaded and readable. It is used for reference and comparison only.

## Needed from you before Step 1 can close

1. Connect this project to GitHub (if not already) and commit the package so the files land at `public/legacy/` in the repo root, not at `repo-drop/public/legacy/`. Expected files: `head-meta.html`, `hub-1.css` to `hub-4.css`, `shell.html`, `hub-app.js`, `hub-summary.js`, `checksums.json`.
2. The 46 reference screenshots are in the package's `reference/screens/` folder, which is not part of `repo-drop/`. To run the brief's Step 2 check against them, upload them to the chat or commit them outside `public/` (for example `reference/screens/`). Until they arrive, I compare against the uploaded single-file prototype rendered side by side, which covers the same screens.

## Step 1: confirm the committed files

No file in `public/legacy/` is opened for writing at any point.

1. Compute size and SHA-256 of every file in `public/legacy/` and compare with `checksums.json`. Report a table: file, expected, actual, match.
2. Cross-check against the uploaded single-file prototype: the style blocks, shell markup and two script blocks should appear in it byte for byte. Report any mismatch, do not repair it.
3. Protect the folder from tooling: add `public/legacy` to the Prettier ignore list and the ESLint ignore list, so a format or lint run can never rewrite those files.
4. Answer the brief's open question: run a production build and confirm the copies of `hub-app.js` and the stylesheets in the build output have the same SHA-256 as the committed ones (not minified, renamed or moved).

Check to close Step 1: every file matches `checksums.json`, in the repo and in the build output.

If the files are not in the project when the plan is approved, I stop after reporting that and do not start Step 2.

## Step 2: React shell that loads the prototype unchanged

What the home page (`/`) does on load, in this order:

1. Head: the tags from `head-meta.html` (title "Estimating Hub", viewport, Poppins font links) are in the document head from the first response.
2. Styles: `hub-1.css`, `hub-2.css`, `hub-3.css`, `hub-4.css` linked in that order, straight from `/legacy/`.
3. Body: the markup from `shell.html` is placed as direct children of the page body, exactly as in the prototype (`#shell` and `#layer` sit directly under body, with no wrapper element around them).
4. Scripts: `hub-app.js`, then `hub-summary.js` once the first has finished, as classic script tags from `/legacy/`, once per page load.
5. Storage: untouched. The prototype keeps reading and writing the browser's own storage, and sign-in keeps the prototype's own gate and Bypass login.

Keeping the app's own styles away from the prototype:

- The starter's Tailwind and shadcn stylesheet is currently linked on every page. It is removed from the global head so it never loads on the prototype page.
- Only the starter's "page not found" and "something went wrong" screens keep it, loaded by those screens themselves. Later React screens will opt in the same way.
- The Exhibit Happy UI skill is not applied to anything in this step. The prototype already carries that look in its own CSS.

Also updated: the browser tab title and description change from the starter's "Lovable App" to "Estimating Hub".

Not touched: anything in `public/legacy/`, the date line, sign-in functions, storage, routes other than `/`.

## Step 2 check

Run in a headless browser at 1440 px wide, production build, in light and dark mode where the prototype offers it.

1. Baseline: open the uploaded single-file prototype and the new app in the same browser, each with clean browser storage, and take the same screens in both.
2. Screens: Sign-in, then Bypass login, Dashboard, Queue, a workbook's Main step, Deal step and Proposal step, as the brief's first prompt lists. Then the rest of the 46 once the reference screenshots are available.
3. Compare pixel by pixel. The only accepted differences are the running timer digits and the sign-in slider's animation frame, as the brief states. To keep those from hiding real differences, both sides are captured at the same moment after load.
4. Behaviour: confirm the browser console shows no errors, a click on a sidebar item changes the address to the prototype's `#…` form, the back button returns, a reload keeps edits (browser storage), and Sign out brings the sign-in screen back.
5. Confirm no Tailwind or shadcn rule applies to any element inside `#shell`, `#layer` or the sign-in gate, by checking that the starter stylesheet is absent from the page.
6. Re-run the Step 1 checksum check to prove the legacy files are still untouched.

Report: a list of screens with match or the differing region. Differences are reported, not fixed by editing legacy files.

## Technical details

- Files changed: `src/routes/index.tsx` (the shell loader), `src/routes/__root.tsx` (head tags, remove global stylesheet link, keep it for the not-found and error components), `.prettierignore`, `eslint.config.js`, `AGENTS.md` (rules: legacy folder is read-only, classic scripts only, no global Tailwind). New: `src/legacy/LegacyShell.tsx` and a small loader helper.
- Head tags: `head()` of the root route mirrors `head-meta.html`. Because TanStack Start has no `index.html`, these few tags are declared in the route head; a check compares the rendered head with the file.
- Stylesheets: plain `<link rel="stylesheet" href="/legacy/hub-N.css">` entries in the `/` route's `head()`, in order. Not imported, so Vite never processes them.
- Shell markup: fetched from `/legacy/shell.html` on the client and inserted with `document.body.insertAdjacentHTML("afterbegin", …)` before any legacy script runs, so the committed file stays the single source and React never owns or re-renders `#shell` or `#layer`. The React component for `/` renders nothing visible.
- Scripts: created with `document.createElement("script")`, `src` set, `async = false`, appended in order, the second on the first's `load` event. Classic scripts share one global scope, which `hub-summary.js` needs (it reads `IC`, `S` and replaces `render`). A module-level guard keeps them from loading twice (React strict mode, hot reload), since a second run would fail on the top-level `const` declarations.
- `hub-app.js` starts itself (`load(); route(); render(); authBoot()`) when it executes, and needs `#shell` in the page first; the insert order above guarantees it.
- Server rendering: the page's server response holds the head and an empty body; the prototype draws on the client, as it does today. The scripts change `data-eh` and classes on `<html>` after React has started, which React leaves alone.
- External requests the prototype already makes are unchanged: Google Fonts (Poppins), and on demand pdf.js and SheetJS from cdnjs.
- Dev-only overlays (TanStack devtools) are excluded from the comparison by checking against the production build.
- Expected, to confirm when the files arrive: `hub-1.css` is the small reset from the prototype's outer head, `hub-2.css` the main styles with the Natom Pro fonts, `hub-3.css` and `hub-4.css` the two Summary style blocks.

## After approval

Step 1 runs first and must pass before Step 2 starts. Step 3 (Lovable Cloud tables) waits for your next message.
