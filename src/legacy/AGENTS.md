# src/legacy

## Storage adapter (Lovable Cloud)

- `src/legacy/storage.ts` writes `eh-pw-v3-state-11` from the database before `hub-app.js` runs, then wraps `saveNow`, `scheduleSave`, `resetAll`, `setDataMode` and `deckPut`/`deckGet`/`deckDel`; state is reached through `window.__ehStore`. Why: storage moves without touching `public/legacy/`.
- Shapes and decisions live in `src/legacy/storage-rules.ts`, tested in `src/test/storage-rules.test.ts`. Why: the saved shape and "older never overwrites newer" must stay tested.
- A save sends only changed records; project and version updates are filtered on the `updated_at` the page started from. Why: an older copy must never overwrite a newer one.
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
