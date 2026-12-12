# src/legacy

## Storage adapter (Lovable Cloud)

- `src/legacy/storage.ts` writes `eh-pw-v3-state-11` from the database before `hub-app.js` runs, then wraps `saveNow`, `scheduleSave`, `resetAll`, `setDataMode` and `deckPut`/`deckGet`/`deckDel`; state is reached through `window.__ehStore`. Why: storage moves without touching `public/legacy/`.
- Shapes and decisions live in `src/legacy/storage-rules.ts`, tested in `src/test/storage-rules.test.ts`. Why: the saved shape and "older never overwrites newer" must stay tested.
- A save sends only changed records; project and version updates are filtered on the `updated_at` the page started from. Why: an older copy must never overwrite a newer one.
- Inventory refresh uses the shared `settings` row `eh-inv-at`; load it before legacy boot, save through the admin button wrapper, and re-read in visible tabs every 15 seconds. Why: browser-only refresh dates disagree between staff.
- Baselines are taken from memory after `load()`; an issued or signed version sends the server's copy with only `time` replaced. Why: `normW` and the screens fill in fields, and the lock trigger rejects any other change.
- Live updates are a private broadcast doorbell (`hub:live`, `hub:sample`) carrying ids only; the row is fetched afterwards. Why: rows are large, and row-change events would skip row security on deletes.
- Signing in or out reloads the page; the browser-only copy waits in `eh-pw-v3-state-11.local` while signed in. Why: database data must never stay readable under Bypass login.
- Time off and contacts save from the live set only. Why: the sample set's seeded names and dates must not enter real data.
- Reset never deletes saved data. Why: it is a walkthrough tool and the database is shared.
- Deck PDFs are stored as `<dataset>/<id>.pdf` in `decks`. Why: ids repeat between the two sets.
- Everyone reads both data sets and opens on live; the set a browser was left on is kept in `eh-hub-data-mode`, cleared at sign-in. Only admins save the sample set (`maySave`, and the database policies); for others it stays in memory, PDFs included. Why: the sample set is the showcase the tours run on, and must never be changed by practice or reach live data.
- A save request made while the prototype is drawing is never treated as a person's edit to someone else's record. Why: drawing fills in fields and logs time, and a false "not saved" notice followed.
- Time spent in a live version that is someone else's to change is saved to `view_time` (own row per person and version), added to `doc.time` on load, each sitting once (person + start). Why: the version itself is not theirs to save, and the owner's next save folds it in.
- Client rows are made by the `projects_link_client` trigger, from live projects only; the Hub sync goes through `upsert_hub_client` (matches `hub_client_id`, else adopts the same name). Why: the adapter moves projects, and sample clients must stay out of the list.
- A person's photo is `avatars/<user id>/avatar.jpg`, its path set through `set_my_avatar_path`; a saved photo wins over the browser's copy. Why: only admins may update `profiles`.
- The sample set is stored as of `SAMPLE_DAY` (2026-11-06) and shown moved forward to today: `shiftDates` on every sample row read, and back by the same days on every sample row written. Why: it must always read as it did that day, and the stored rows must never change because of it.
- In the sample set an admin's save sends only records in `touched`: a change present when the prototype asks to save outside a draw (`drawnOrEdit`). What a draw fills in, tracked time, and the starter mark labels are taken as the saved copy instead. Why: opening or looking at a sample version must save nothing.
- Saved profile photos are put on `TEAM[].avatar` and `AVATARS` after load (`avSrc` is a `const`, so it cannot be replaced); `teamDoc()` puts a team record's own photo back before it is compared or saved. Why: everyone's photo shows everywhere, and a profile photo must not overwrite the team record's.

## Public pages (no account)

- `/capacity/$token` and `/room/$token` (and `/$slug` on the proposal host) run the prototype's own `capView()` / `clientPage()` through `loadLegacyPublic`: an in-memory `localStorage`, no auth or storage hooks, and a `render()` that draws only the public page (`src/legacy/public.ts`). Why: same code as the screens, and nothing a visitor does may touch the Hub's data in that browser.
- What they show is a published copy with named fields only, built by `PUBLIC_BRIDGE` in `storage.ts` from the live set: `capacity_page` (refreshed on any staff save or load in live mode) and `rooms` (written when a project's publish stamp changes, `roomStamp`). Why: no prices or time-off reasons on capacity, and of a version only what its room draws; the sample set is never published.
- The public reads them only through `public_capacity(token)` and `public_room(slug)`; a room past `valid_until` (Los Angeles) comes back without `body`. Why: the link is the only key, and expiry is decided by the server, not the visitor's clock.
- Proposal addresses include the project's persisted random room key; keyless published projects wait for their next deliberate publish. Why: a client name and job number are not sufficient proof to read a room.
- Expired rooms remove the proposal body variant and inherit the legacy near-black page and white text. Why: no extra stylesheet or change to the committed prototype is needed.
- Public pages use `publicClient()`, never the app's Supabase client. Why: it keeps no session, so a signed-in person's session is never refreshed into the throwaway store.
- A client's confirmed options live in `rooms.confirmed` (`room_confirm`), are shown on the version at load, and staff changes to them go back to the room. Why: issued versions are read only, and the client has no account.
- `proposalHostRedirect` (in `src/start.ts` request middleware) sends everything on `proposal.exhibithappy.com` that is not a room or a page file to the same path on `estimating.exhibithappy.com`. Why: that domain serves proposal rooms only.
