# src/lib/mcp (the Estimating Hub's MCP server)

- Tools never work numbers out themselves: they call the prototype's own functions through `engine-bridge.js`. Why: `hub-app.js` is the pricing spec, and a tool must return what the app shows.
- The server runs a build-time copy of `public/legacy/hub-app.js` (`engine-plugin.ts`, module `virtual:hub-engine`): the date line takes the caller's today, inline image payloads are dropped, the bridge is appended. The file itself is never changed. Why: Workers cannot evaluate script text at run time.
- Import `virtual:hub-engine` only with `await import()` inside `startEngine`; use relative imports in this folder. Why: the manifest extractor loads `index.ts` without the project's Vite plugins or aliases.
- Each call opens its own engine over data read with the caller's token (`openHub`), built into the saved shape with the app's own rules (`buildBlob`, `shiftDates`, `withViewTime`). Why: the database policies decide access, and no state may pass between people.
- No service-role client and no anonymous reads here. Why: every call runs as the signed-in person.
- Read tools have `readOnlyHint`. Live data unless the call passes `dataset: "sample"`.
- Write tools (Step 9) go through `runWrite` in `write.ts` only: a dry run plans the change in the engine (`plan*` in the bridge, which never saves) and stores it in `mcp_changes`; `dry_run: false` with that `preview_id` saves the stored patch. Why: what is saved must be exactly what was shown.
- A preview is refused after `PREVIEW_MINUTES`, for different arguments, for another person, twice, or when the record's `updated_at` moved; the update itself is filtered on that `updated_at`. Tested in `src/test/mcp-write.test.ts`.
- Writes use the caller's token with `x-hub-tool: mcp:<tool>` and `x-hub-batch` headers; `write_audit()` copies both to `audit_log`. The batch id is the preview's id. Why: every write is traceable and `undo_batch` finds its lines.
- Drafts only, and only the show's estimator or an admin (`__mayWrite`), checked before planning and again by the database's policies and lock trigger. Sample data is saved only by admins (`mayWriteSet`).
- A line a person entered or edited is skipped, never overwritten (`__putList`, `__putMap`, `__putField`). Every line written gets a mark in `W.ai` (the app's own `aiLine`/`aiOpen`); only a person in the app clears it. There is no accept tool, by Alex's decision.
- `import_pre_estimator` (`pre-estimator.ts`, built on job 10809's file, in `src/test/fixtures/`) takes quantities, sizes, dates and names only; a line with no rate-card row is flagged `need: "price"` on its mark and listed under `needs_a_price` with the app's own `aiSuggest` rows; double-time hours go on their own I&D day flagged `need: "dt"`, never into overtime. Both block issuing in the app (`aiNeed`, `aiBlock`) and no suggestion is applied by a tool. Why: no price may come from the export, and no line may sit at $0 unnoticed. A changed column heading fails the whole read.
- Only the changed top-level parts of a record are written, over the stored row. Why: the server's copy carries view time and room confirmations that are not the tool's to save.
- Queue, capacity and time-off output is built field by field and holds no money and no reason the person may not see; the room link and key go only to admins and the show's estimator. Tested in `src/test/mcp-engine.test.ts`.
- Output is plain: dollars as numbers to the cent, dates `YYYY-MM-DD`, people as `{name, email}`.
- Tool names are fixed by the MCP design doc and the Claude plugins drafted against it; do not rename them.
- After any change here run the manifest extraction, then tell Alex to publish.
- OAuth: `/.lovable/oauth/consent` and `/login` are React pages drawn with the sign-in screen's classes (`src/legacy/AuthPage.tsx`); `/login` follows only `oauthReturnPath(next)`. Why: a person must land back on the request they came to answer.
