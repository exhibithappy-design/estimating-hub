# src/lib/mcp (the Estimating Hub's MCP server)

- Tools never work numbers out themselves: they call the prototype's own functions through `engine-bridge.js`. Why: `hub-app.js` is the pricing spec, and a tool must return what the app shows.
- The server runs a build-time copy of `public/legacy/hub-app.js` (`engine-plugin.ts`, module `virtual:hub-engine`): the date line takes the caller's today, inline image payloads are dropped, the bridge is appended. The file itself is never changed. Why: Workers cannot evaluate script text at run time.
- Import `virtual:hub-engine` only with `await import()` inside `startEngine`; use relative imports in this folder. Why: the manifest extractor loads `index.ts` without the project's Vite plugins or aliases.
- Each call opens its own engine over data read with the caller's token (`openHub`), built into the saved shape with the app's own rules (`buildBlob`, `shiftDates`, `withViewTime`). Why: the database policies decide access, and no state may pass between people.
- No service-role client and no anonymous reads here. Why: every call runs as the signed-in person.
- Read tools only until Alex starts the write step; every tool has `readOnlyHint`. Live data unless the call passes `dataset: "sample"`.
- Queue, capacity and time-off output is built field by field and holds no money and no reason the person may not see; the room link and key go only to admins and the show's estimator. Tested in `src/test/mcp-engine.test.ts`.
- Output is plain: dollars as numbers to the cent, dates `YYYY-MM-DD`, people as `{name, email}`.
- Tool names are fixed by the MCP design doc and the Claude plugins drafted against it; do not rename them.
- After any change here run the manifest extraction, then tell Alex to publish.
- OAuth: `/.lovable/oauth/consent` and `/login` are React pages drawn with the sign-in screen's classes (`src/legacy/AuthPage.tsx`); `/login` follows only `oauthReturnPath(next)`. Why: a person must land back on the request they came to answer.
