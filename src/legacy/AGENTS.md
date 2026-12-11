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
