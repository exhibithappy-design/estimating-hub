# src/legacy

## Storage adapter (Lovable Cloud)

- `src/legacy/storage.ts` hands the state from the database to `load()` in memory (`window.__ehState`, read once and removed) before `hub-app.js` runs, and sets `window.__ehCloud` so `saveNow()` keeps no browser copy; signed in, `eh-pw-v3-state-11` is never written and a copy an earlier page left is removed. Signed out, the prototype reads and writes that entry as before. Why: the state is over 3 million characters, more than a phone's browser storage holds. Every other browser write around loading is wrapped so a full or blocked storage never stops the page. The adapter then wraps `saveNow`, `scheduleSave`, `resetGo`, `setDataMode` and `deckPut`/`deckGet`/`deckDel`; state is reached through `window.__ehStore`. Why: storage moves without touching `public/legacy/`.
- Shapes and decisions live in `src/legacy/storage-rules.ts`, tested in `src/test/storage-rules.test.ts`. Why: the saved shape and "older never overwrites newer" must stay tested.
- A save sends only changed records; project and version updates are filtered on the `updated_at` the page started from. Why: an older copy must never overwrite a newer one.
- Inventory refresh uses the shared `settings` row `eh-inv-at`; load it before legacy boot, save through the admin button wrapper, and re-read in visible tabs every 15 seconds. Why: browser-only refresh dates disagree between staff.
- Baselines are taken from memory after `load()`; an issued or signed version sends the server's copy with only `time` replaced. Why: `normW` and the screens fill in fields, and the lock trigger rejects any other change.
- Live updates are a private broadcast doorbell (`hub:live`, `hub:sample`) carrying ids only; the row is fetched afterwards. Why: rows are large, and row-change events would skip row security on deletes.
- Signing in or out reloads the page; the browser-only copy waits in `eh-pw-v3-state-11.local` while signed in. Why: database data must never stay readable in a signed-out browser.
- Time off and feedback are live data, one list each. Team, contacts, settings and the T&C setup are per data set (`dataset` column; team keyed `(dataset, id)`, the id kept on the in-memory object by `teamIds`); switching sets swaps them through `setShared`. Why: sample and live must never write over each other, and a rename must change the same row.
- Lists a person edits in place (team, contacts, settings, feedback, time off) are tracked by `look()`: after every draw, at start-up and after a set switch what is in memory is taken as seen; when the prototype asks to save or is about to draw, what differs is the person's edit and goes to that list's outbox. Only outbox rows are sent, one row at a time, guarded on the `updated_at` that was loaded. Why: saves are per row, and start-up defaults (`dirInit`, `tlCfg`, `rwCfg`, `tcStore`, `capCfg`, made eagerly by the bridge's `init`) are never saved on their own.
- A row is deleted only when it was seen and a person removed it; a list that is missing is skipped, and several rows gone at once is refused with a notice (`removedByPerson`, and the same for projects and versions through `gone`). Every delete request carries `x-client-info: estimating-hub-person-delete`, and restrictive delete policies (`person_delete()`) refuse any other. Why: a browser that merely lacks rows must never delete them, and older builds must not be able to.
- T&C lives in `settings` as `tc`, `tc:version:<n>` and `tc:var:<id>` rows; the directory's other settings as `DIR`. Why: removing one template must remove one row.
- Contacts the prototype builds from the shows get `seedId(name, role)` at start-up. Why: its random ids would make two browsers save two copies of the same person.
- A failed, timed-out or mismatched load calls `blockApp(kind)`: a covering notice with Reload, its own message and code per cause (`loadFailureNotice` in `storage-rules.ts`: `EH-TIMEOUT`, `EH-REQUEST`, `EH-MISMATCH`), and `saveNow`/`scheduleSave` do nothing. Why: nothing may be saved from a page that did not load from Cloud.
- `write_audit()` triggers log every insert, update and delete on contacts, team, settings, projects and workbooks to `audit_log` (who, tool, before, after); for projects and workbooks an update logs only the changed top-level keys of `doc`, and time-only changes to a version are skipped. Why: changes must be traceable and undoable without storing every large document twice.
- Browser checks import `tools/browser/live_guard.py` and run their writes with Sample data on; cleanup removes only the ids the check sent. Why: test scripts must never touch live data.
- Reset shows with Sample data on only, asks first (`resetAll`), then `resetGo` reloads the page so the stored sample set is fetched again; the adapter's wrapper stops sends from the leaving page (`leaving`) and nothing else. It never deletes or writes a row and never stops a data set saving; there is no Clear. Tested in `src/test/legacy-rules.test.ts`. Why: it is a practice tool, the database is shared, and a reset that blocked saving lost work.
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

- `/capacity` and `/room/$token` (and `/$slug` on the proposal host) run the prototype's own `capView()` / `clientPage()` through `loadLegacyPublic`: an in-memory `localStorage`, no auth or storage hooks, and a `render()` that draws only the public page (`src/legacy/public.ts`). Why: same code as the screens, and nothing a visitor does may touch the Hub's data in that browser.
- What they show is a published copy with named fields only, built by `PUBLIC_BRIDGE` in `storage.ts` from the live set: `capacity_page` (made on the server, see below; the browser no longer writes it) and `rooms` (written when a project's publish stamp changes, `roomStamp`). Why: no prices or time-off reasons on capacity, and of a version only what its room draws; the sample set never reaches the live copy (it has a copy and an address of its own, see the sample capacity page below).
- The public reads them only through `public_capacity_page()` and `public_room(slug)`; capacity is served only from the live set while `cap.on` is true, and a room past `valid_until` (Los Angeles) comes back without `body`. Why: nothing but the published copy may leave, and switches and expiry are decided by the server, not the visitor.
- Proposal addresses include the project's persisted random room key; keyless published projects wait for their next deliberate publish. Why: a client name and job number are not sufficient proof to read a room.
- Expired rooms remove the proposal body variant and inherit the legacy near-black page and white text. Why: no extra stylesheet or change to the committed prototype is needed.
- Public pages use `publicClient()`, never the app's Supabase client. Why: it keeps no session, so a signed-in person's session is never refreshed into the throwaway store.
- A client's confirmed options live in `rooms.confirmed` (`room_confirm`), are shown on the version at load, and staff changes to them go back to the room. Why: issued versions are read only, and the client has no account.
- `proposalHostRedirect` (in `src/start.ts` request middleware) sends everything on `proposal.exhibithappy.com` that is not a room or a page file to the same path on `estimating.exhibithappy.com`. Why: that domain serves proposal rooms only.

## Sign-in

- There is no Bypass login and no prototype password, on any address (Dec 13 2026): the prototype's sign-in screen has only the form, `hasSession()` is true only with a Cloud session, and a leftover `eh-hub-bypass` flag is cleared at start. Checks sign in with a real test session. Why: Alex wants everyone on their own account; Bypass saved nothing, silently.
- `window.EH_changePassword` (called by the prototype's Settings > Sign-in button) opens `src/legacy/password.ts`: a form on `<body>` built from the prototype's pop-up classes, sending `current_password` with the new one. Why: `#layer` is redrawn on every render, and Cloud requires the current password for a signed-in change.
- Password emails are requested with `redirectTo` on the Hub's own domain (`ESTIMATING_HOST`), never `window.location.origin`. Why: a link asked for from a preview must still open the real site.
- The emailed set-password and invite link is built by `passwordLink()` (`password-link.ts`): the Hub's own `/reset-password?token_hash=…&type=…`, never the sign-in service's link; the same email prints the 6-digit code. `/reset-password` sends the proof or the code only when "Set my password" is pressed. Why: mail scanners (Microsoft 365 Safe Links) open every link and used the one-time link up.
- `public/hub-overrides.css` stays linked after `hub-4.css` and is empty: look changes now go into the prototype's own CSS, with `checksums.json` updated. Why: Alex folded the earlier overrides into the prototype and allows direct edits.
- With a real account the tray's account menu has no user list for anyone (`accountMenu`); an admin's "View as" is the Dashboard picker. Why: Alex asked for the list out of the menu.
- An account whose password was set for the person carries `set_own_password: true` in its user metadata; `authSubmit` then draws "Set your own password" (`first-password.ts`) in the sign-in screen before the app opens, holding the typed password in memory only. Saving, skipping, Change password and `/reset-password` each clear the mark. Why: asked once, and Cloud needs the current password for a signed-in change; the mark decides only what is shown.

## One live list for people (Dec 13)

- Cross-department people (`contacts`) are one live list shown in both data sets (`oneList`); the sample set gets a `DIR` built from it, and a sample show's own names stay plain text. Edits save to `dataset: "live"`, admins only when Sample data is on (`listSaves`). Why: Alex keeps one list of real people.
- Team photos are one live set: sample team rows show the live row's photo (`mirrorLivePhotos`) and keep their own stored one (`teamDoc`); an admin's photo change with Sample data on goes to the live team row (`sendLivePhotos`). Why: same people, and the stored sample rows must not change.

## Chip AI

- `window.claude.use('sample')` is supplied by `src/legacy/chip.ts`: the tool loop runs in the browser, each model call goes to `/api/chip` (`src/lib/chip.server.ts`, Lovable AI). Why: the tools are the prototype's own functions and act on the screen.
- `/api/chip` takes the session's bearer token, requires `is_staff`, allows `CHIP_HOURLY_LIMIT` questions an hour per person (a tool round inside a question is not counted again) and logs each call to `chip_usage` without any message text. Rules in `src/lib/chip-rules.ts`, tested.

## Notifications and feedback

- Both arrive live through the id-only doorbell (`ring_hub_note`, `ring_hub_feedback`) and are fetched afterwards (`takeNotes`, `takeFeedback`). Read marks and "Clear all" (`cleared:<time>` in `user_marks.read_notes`) are per person and data set.
- `assistant` and `rates` notifications are for admins (`adminOnlyNote`, and the read policy). One an estimator causes is kept off their panel and sent to live with a plain insert (`sendHiddenNotes`). Why: an insert naming a conflict rule is checked against the read policy and refused.
- Feedback is read by team admins and by its sender only.

## App emails (Dec 12)

- The five internal emails are sent by `src/lib/app-emails.server.ts` only; the browser names the show, version or room (`src/legacy/emails.ts`) and the server reads the rest and picks the people. Why: no recipient or content may come from a browser.
- Hooks: `ownerSaved` (a saved change of a live show's estimator), `syncRooms` (a publish), `askApproval` (a live draft below the month's lowest with its reason saved, not while `#dnote` has focus), the room page after `room_confirm`, and the daily schedule `room-expiring-emails`. Live data only.
- Rules in `src/lib/app-email-rules.ts`, tested: company addresses only, each person's switch (`profiles.notify`, the prototype's `ME.np`, saved through `set_my_notify`), and `EMAIL_ONLY_TO` (Alex only until he says so).
- Each event is written once to `audit_log` (`table_name` `email`, `record_id` the event key) with who was sent and who was held; a key already there is not sent again. Why: one email per event, and a trace without a new table.
- All eleven emails share `EmailLayout` in `src/lib/email-templates/brand.tsx`; the logo is the prototype's PNG set on white, the heading font `public/fonts/natom-pro-bold.otf` (assets/02-font.otf, byte for byte).

## Lines filled by Claude (Step 9, Dec 12)

- The marks, the Accept controls, the sidebar count and the block on issuing are in `public/legacy/hub-app.js` (`aiLine`, `aiOpen`, `aiAccept`, `aiAcceptStep`, `aiNav`, `aiPaint`; guards in `issue` and `issueNow`), styled in `hub-2.css`. Why: the MCP engine runs the same file, so the app and the tools agree on what a line is.
- `aiPaint()` runs after every draw and finds a line by the `data-k` of its inputs; a marked line with no input on the step is listed under the step's heading with its own Accept. Why: every marked line must have an Accept control.
- Accepting is done only in the app. Why: Alex's decision; the connector has no accept tool.

## Dec 13 additions

- Feedback screenshots: the prototype's form (`fbAdd`, `fbSubmit`, `fbPaint`) asks `window.EH_fbShots` (`feedback-shots.ts`, limits in `feedback-shots-rules.ts`) to check, upload and fetch images; they live in the private `feedback-shots` bucket under `<user id>/<note id>/`, and the note's `doc.shots` holds the paths. Why: only the sender and admins may open them, and a note is sent with all its images or not at all.
- A guided tour switches Sample data on in `tourStart` and back in `tourEnd`; while it runs `document.documentElement.dataset.ehTourBack` holds the setting to return to, and `sync()` remembers that one. Why: a tour must never leave a browser on the sample set, and never touches live data.
- "New here? Take the tour." (`tour-prompt.ts`) is decided by `tourOfferDue` from the account's own metadata (`getUser`, not the cached session) and marks `tour_offered` once shown. Why: once per person, on any browser, and only after "Set your own password".
- App emails: `EMAIL_ESSENTIAL` names the kinds sent without the email service's unsubscribe link; the service allows that only for an email the reader needs to complete or keep a record of something. Templates never add an unsubscribe link of their own. A contact's `emails: false` (the switch in Settings > Cross-department) stops every app email to that person.

## Install, load speed, phone and motion (Dec 13 2026)

- The service worker is built by `vite-plugin-pwa` (`vite.config.ts`) and registered only by `src/legacy/pwa.ts`, only where `workerAllowed` (`pwa-rules.ts`, tested) says so: the built app on estimating.exhibithappy.com, not framed, without `?sw=off`. The manifest link is added by the same module, on that host only. Why: the proposal domain and the previews must never install or keep saved files.
- Pages are network-first; only addresses that change with their content are served cache-first. Legacy files get that through `legacyUrl()` (`files.ts`): `?v=` plus a content hash worked out at build (`__EH_LEGACY__`). Link, fetch or preload a legacy file only through it. Why: a saved copy of an old file must never be served for a new one, also when Alex replaces a file through Git.
- No rule in the worker may match sign-in, the database, storage, `/mcp`, `/api`, `/lovable`, or the public pages' data. Why: those must always come from the network.
- Pictures the prototype carried inline live in `public/legacy/img/` (the decoded files from `assets/`, byte for byte); the logos stay inline because the first screen and the printed documents draw them at once. The sign-in slides load the first at once, the rest after it, none while the photo panel is hidden.
- The phone and tablet rules are the last section of `hub-4.css`, written by `tools/phone_css.py` (text sizes, from the stylesheets) and `tools/phone_hand.css` (tap targets and fixes). Change those two and run the tool, then `tools/legacy_checksums.py`; never edit the section by hand, and keep every rule inside a max-width query of 820 px or less. Why: desktop must not change.
- Never give `button` a min-width or min-height without checking flex and grid parents: it switches off their automatic minimum and multi-line buttons collapse (seen in the notification list and the settings tabs).
- Motion is CSS only, in `hub-4.css` before the phone section: under 250 ms, ease-out, opacity and transform. `render()` adds `.pgin` to `#main` once per page or step change and `.noanim` to pop-ups on a re-draw; `html.ehtouring` switches it off during a tour. Why: a re-draw must never replay an entrance, and the tour's highlight measures the page.

## Dec 13 additions, evening

- The public capacity link is one permanent address, `https://estimating.exhibithappy.com/capacity` (`capUrl`, `capBase`), with no code and no way to remake it; `/capacity/<anything>` and an old `/#capacity-<code>` link are sent on to it (`capacity.$token.tsx`, `loader.ts`, `route()` in the prototype). Why: Alex (Dec 15 2026) wants a link that is always the same and never has to be recreated.
- The sample capacity page is `/capacity?sample=true` (`capacity.index.tsx` search, `wantsSample`, `showCapacity(true)`, `public_capacity_sample()`): the server's copy of the sample set in `capacity_sample_page`, made by `refreshSampleCapacity` with `capSnap(photos, { status })` (the live team's standby status by name, names always shown), in a job run of its own when the live page had nothing to do. It is open only while the live `cap.on` is true and is marked "Sample data". The share box picks the address with `capSrc()` / `S.capsrc` (Live shows or Sample data, starting on the set on screen); the two switches still show only with Sample data off, and the names switch only for Live shows. Sample changes stamp `capacity_sample_stale`, never `capacity_stale`. Tested in `src/test/capacity-sample.test.ts`. Redirects under `/capacity/` (`capacity.$token.tsx`) are 307 with `Cache-Control: no-store`, never 301, and `/capacity/sample` goes to `/capacity?sample=true`. Why: Alex (Dec 15 2026) wants to share the page with practice shows without touching the live page or its link; a browser keeps a 301 for good, and one kept from before the sample page existed sent its first address to the live page.
- The Share box's switches (`capSet`) work on live data only; with Sample data on the box shows the link and a note instead. Why: the page is always the live set, and the practice set's own settings must not look like the page's.
- A line's note label comes from `nmLabel()`: a dropdown's picked option, a text box's value or placeholder, else the text, at most 80 characters. Tested from the committed file in `src/test/legacy-rules.test.ts`. Why: stripping tags from a dropdown listed every option.
- On phones `.capt` switches keep their own size and get a 40 px press area (`tools/phone_hand.css`).
- The site pins a browser to the version it first loaded for a day (`__dpl` cookie), so the worker's own update check never sees a new publish. `pwa.ts` compares the worker file with and without that cookie every 5 minutes and when the tab is shown (`newerVersion`), and the notice's Reload clears the cookie first. Why: found Dec 13 when the notice did not appear after three real publishes.

## Device alerts and Sample data navigation

- `push.ts` supplies `EH_push` to the legacy Settings > Notifications card; device permission is requested only on a click, the own-device subscription is revoked before sign-out, and separate choices persist in `push_preferences`. Why: browser permission and app preferences are different controls.
- `setDataMode` keeps S.page, tab, detail ids and the URL; a missing show/version draws an unavailable notice without replacing the route. Why: switching back must return to the same location rather than Dashboard.

## Chip panel, saved conversations and the Sample data transition (Dec 13, night)

- The class `render()` puts on `#agent` when the panel opens is `agopen`, never a name a stylesheet already uses (`agin` is the message box and drew its border around the whole widget). Why: Alex saw an outline around Chip.
- Open, `#agent` holds the panel and under it the same Chip button, which closes it; the button never moves. Why: Chip is the one place to click to open and to dismiss.
- Conversations live in `chip_conversations` and `chip_messages`, read and written only by their owner (no admin policy, no audit trigger, no doorbell); `chip_usage` still holds no text. Why: nobody else may read them, admins included.
- The panel (`agKeep`, `agNew`, `agOpen`, `agHist*` in `hub-app.js`) asks `window.EH_chipHistory` (`chip-history.ts`); what is kept, titles and groups are in `src/lib/chip-history-rules.ts`, tested. A message is saved once, at its index in the conversation; a file is saved as name and kind only; a reopened answer is `old` and shows its changes without Undo.
- The open conversation is the row with `is_current` (`set_chip_current`); `installChipHistory` hands it to `agResume` after the first draw, and New chat clears it.
- The Sample data switch calls `dataSwap`: it draws the other set at once with no page entrance (`PREV_PAGE` untouched, no `.pgin`), compares the new `#hdr`, `#top` and `#main` with a copy of the old ones and puts `.dsin` (a 180 ms fade, no movement) only on the parts that differ. Nothing fades out, nothing that is the same in both sets is animated, scroll stays. Immediate during a tour and with reduced motion. Why: Alex rejected the fade-out and re-entrance as a page refresh; he wants the data to appear in place.


## BambooHR time off (Dec 13)

- Synced entries are `time_off` rows with `source = 'bamboohr'`, id `bh-<request id>`, and a prototype entry with `src: 'bamboo'`; only the server sync writes them (restrictive policies refuse every app insert, update and delete of such a row). Why: they are changed in BambooHR, never in the Hub.
- `window.EH_bamboo` (`bamboo.ts`) gives the Out of office window "Last synced" and an admin's "Sync now" (`oooSyncBar`, `oooSync` in `hub-app.js`, live data only). `checkBamboo` in `storage.ts` reads `sync_state` once a minute and, when a sync ran, swaps only the `src: 'bamboo'` entries in memory (`pullBamboo`); manual entries and their unsaved edits are left alone.
- `oooDay` takes the fullest entry for a day, so a manual entry overlapping a synced one counts once.
- The tour bar's progress line and Next button use `--eh-pink` (hover `--eh-pink-dark`), like every primary button.

## Capacity page refresh (Dec 13, night)

- `capacity_page` is written only by the server (`src/lib/capacity.server.ts`, the bridge's `capSnap` in `src/lib/mcp/engine-bridge.js`): after every BambooHR sync, and by the every-minute job `/api/public/jobs/capacity-refresh` when `capacityDue` says so. Why: the public page must never depend on someone having the app open.
- Database triggers stamp `sync_state` key `capacity_stale` on any change to live projects, workbooks, team, settings, time off or profiles; the job compares it with `capacity.at`. A browser's write to `capacity_page` is skipped by a trigger, not refused. Why: an old open tab must neither overwrite the page nor show a save error.
- The page shows no "Updated" time (Alex, Dec 15 2026). An open page asks for the copy every 20 seconds while its tab is showing (`followCapacity` in `public.ts`) and redraws in place through `window.__ehCapacityTake` when `updated_at` differs; a new day reloads. Why: Alex wants the page to follow the Hub without a reload, and `TODAY` is set once at load.
- "Client and show names" starts on (`capCfg`) and is set on again by "Make a new link" (`capSet('reset')`); an admin's off choice holds for that link only. Tested in `src/test/legacy-rules.test.ts`. Why: Alex wants names shown unless an admin hides them; prices and time-off reasons are left out by `capSnap` whatever the switch says.

## Data health and data gaps (Dec 13, late)

- The counts live in `hub-app.js` (`dhLists`, `dhHits`, `DH_COUNTS`) and read the published rate card (`latest().data`); the page (`healthView`, admins only) and the MCP tools call the same functions. Tested in `src/test/data-health.test.ts`. Why: the page and the tools must never disagree.
- Hits are lines on versions of the data set on screen that were started, issued, signed or worked on in the last `DH_STALE` days.
- An accepted report is written by `dhPlan` to `RCS.draft` only, with a line in the draft's change log; nothing may write to `RCS.versions`. The decision is saved first (guarded on `status = open`), then the draft. Why: Alex's rule, and two admins must not both accept.
- Reports, owners and the trend are `data_gaps`, `data_health_owners`, `data_health_trend`, reached through `window.EH_gaps` (`src/legacy/gaps.ts`). The database fills in the reporter's and decider's names, raises the admin-only notification (kind `rates`, link `{health}`; its text is HTML-escaped because the bell draws it as HTML; a sample notice is stored moved back to `SAMPLE_DAY`), and writes every report and decision to `audit_log`. No email.
- Reports carry the data set they were sent from, and any staff member may send one from the sample set. Why: a report is not sample data, and the rate card is one for both sets.
- The trend gets one row per published rate card, added by an admin's browser at publish and when the page opens (`dhTrendSync`); a row already there is never rewritten.
- "Report data gap" sits on flags that carry a `gap` (`exceptions()`): no install-hour standard, item not in inventory, item priced at $0 (new flag, Constru left out), no or stale freight quote.

## Standby team members (Dec 13, night)

- A team record with `standby: true` (and `active: false`) is on standby: listed in Settings > Team members only. `activeTeam()` leaves them out; `manageView`, the team page, `oooShown()` and the capacity copy (`capSnap`) leave out `standby === true` too. `standby: false` marks someone brought in, whose row offers Stand down instead of Deactivate. Tested in `src/test/team-standby.test.ts`. Why: Alex wants a standby person nowhere else, and their past shows and time left alone.
- The standby switch (`sbToggle`, `standDown`, `sbGo` in `hub-app.js`; tools `Bring in` / `Stand down` in the audit log) asks `window.EH_team` (`team.ts`), which calls the server (`src/lib/team.server.ts`) and then `applyStandby` in `storage.ts`: the saved status is put on the records in memory and taken as seen, never sent by the page. Why: the record and the audit line must change together, and the page's own save would be refused as older.
- Standby never changes an account: no role, ban or sign-in change (Alex, Dec 14 2026; tested). Why: the standby person is an admin who signs in either way.
- "Last active" under Status in Settings > Team members comes from `window.EH_activity` (`activity.ts`): `mark_seen()` stamps the caller's own `user_activity` line, `team_activity()` answers admins and team leads only. A browser driven by a check (`navigator.webdriver`) never stamps. Why: auth's own last sign-in is set by test sessions too.
- Settings > Claude & MCP (`setMcp`, under Workspace, for everyone) draws `window.EH_mcp` (`mcp-info.ts`), built from the public overview page's catalog and plugin list; tested in `src/test/mcp-overview.test.ts`. Why: the two must never disagree.
- The status is one live truth: sample team records show the live record's status (`mirrorLiveStatus`) and `teamDoc()` saves the one they were stored with. The sample set has no team rows, so the standby person is in `TEAM0`. Why: one person, one status, and stored sample rows must not change.
- Stand down is refused while the person has open shows in either data set, by the page for the set on screen and by the server for both; the confirm box lists them (`sbRefuse`, `confirmAsk` with `only`).
- The Settings header (`.sethead`) never wraps: the title and description take the remaining width, whatever follows keeps its size. Why: a longer button label dropped the button under the description.

## Public capacity page content (Dec 15 2026)

- `capView()` shows no hours: a meter and a word per estimator (`capLvl`), counts, "Next due". `qGantt` and `qCal` leave out planned hours, the day totals and "Next two weeks" when `S.pub`. Tested in `src/test/capacity-sample.test.ts`. Why: Alex does not want other teams to see how many hours go to which shows. The published copy still carries each show's planned hours (`plan`), because the meter and the bars are drawn from them.
- Gantt and calendar bars carry `data-qt` (an index into `QT`, refilled on every draw) and never `title`; one handler in `hub-app.js` draws the `.qtcard` hover card (`qTipHtml`). Why: the plain tooltip listed hours and did not match the app.
- The practice shows' P2E date is `due - 3 days` for every open show, in the seed (`freshData`, after `directory`) and in the stored sample rows. Why: Alex's rule that P2E to due is at most 3 days.

## Open proposals and proposal fonts (Dec 15 2026)

- The dashboard's "Open proposals" card (`opRows`, `opRow`, `opCard` in `hub-app.js`) replaces "With the client" and the side "Proposal rooms" card: one row per open show whose published room, or issued latest version, is unsigned; ballparks are left out. Rules in `opFlags` and `opGfx`, tested in `src/test/open-proposals.test.ts`. Why: Alex wants every proposal out with a client, and its expiry, in one place.
- `opGfx` reads the graphics due date without calling `tlPj`, `tlRows` or `milestones`. Why: those build `pj.tl` on first use, and drawing the dashboard must never change a show.
- The rush warning uses the Timeline settings' own rule (graphics due = pre-stage less `rushWeeks`), never a number of its own; it only warns, the fee stays the per-version note on the Timeline step. Why: one rush rule, and sales makes the call.
- "Open room" (`opRoom`) opens the Proposal step of the version the room was published from, then `openCP('pub')`. "Price it again" (`opReprice`) queues a revision; the new version takes the published rate card (`newVersion`). "Email <rep>" (`opNudge`) only opens a mail draft.
- Proposal documents draw in a frame of their own: `proposalFaces()` copies the bold Natom Pro face from `document.styleSheets` (the app links its stylesheets; the single-file prototype's inline `<style>` is the fallback) as `EHHead`, and every `font-family:'EHHead'` in the document CSS carries `'Poppins',Arial,sans-serif` after it. Why: with no face and no fallback the browser drew those lines in its default serif.

## Queue entries from outside the Hub, planned hours, closed shows (Dec 17 2026)

- A show Claude adds to the queue carries `p.src` (`kind`, `ref`, `notes`, `made`, `f`: the values the tool wrote). `srcTag` draws "From P2E channel", "From whiteboard" or "Manual" only while `made`, not `linked`, and the show has no version. Why: the label marks an entry nobody in the Hub has picked up yet.
- `blankCreate` and `cloneShow` call `srcMatch` first (same job number, or same client and show) and ask "This matches a queue entry. Link to it?" (`srcAsk`, `confirmAsk` with a second choice `alt`); Link reuses the entry's record and id and sets `src.linked`. `projNew` is the one place that makes a show with no version; the MCP tool calls it too. Why: one show must never be in the queue twice.
- Planned hours: `qExp(q)` is the show's own `p.planHrs`, else `TCFG.capDef[style][band]` (Settings > Capacity defaults, `setCapDef`, bands `capBand`), else the team's average (`expectedSecs`). `capDefAt` never writes `TCFG.capDef`; only `capDefSet` does. Why: start-up defaults are never saved on their own, and a default of 0 must not plan a show at no hours.
- `delivered` and `cancelled` are closed statuses (`STATUS`); `isOpen` is false for them, so they leave the queue, capacity and the public page, and show under "Closed" on the client's page. Why: closed through Claude, never deleted.
- Public capacity page: `capOut` draws the "Out" badge with dates beside an estimator, `capAvail` the "Team capacity …: N of M estimators available" line for the window on screen (`capWin`); the public calendar shades a day when anyone is out (`pout`). Dates only, never a reason. Tested in `src/test/mcp-queue.test.ts`.

## Constru connectors and lighting (beta feedback Part A, Dec 17 2026)

- Connectors are `construConn(length, spacing, rule)` unless `connMan(w)` is true (a person typed a quantity, or Claude's stamp `m:misc:<connectors>` is on the line); spacing and rounding are rate card globals `constru_conn_spacing` and `constru_conn_round` (1 up, 2 nearest, 3 down). Why: an admin changes them in the rate card, never in code.
- `normW` sets `connMan` once: true on issued and signed versions and on drafts that already hold a quantity. `makeW` (sample and benchmark versions) keeps `connMan:true` and four sides; only `newVersion`'s first version starts at one side lit and calculated connectors. Why: no existing total may move, and the V2.5 parity cases price four sides.
- `connMan` is `2` when a person typed the count (`setConn`) and `true` when an older version only kept the one it had. A kept count equal to the calculation reads as calculated (`connKept`) and, on a draft, `connSettle` hands it back to the calculation; a typed count and Claude's stamped count never are. Why: practice and older shows must not say Manual for a number nobody typed, and no total may move.
- The connectors Qty cell is text (`20 ft ÷ 10 ft = 2`), never an open box; the box appears only in the row's pencil edit mode. Why: an empty box read as "type this in" (Naomi, Dec 21 2026).
- On a locked version `rowEd` draws the pencil as a link (`lockEd`) that opens `lockAsk` (New version / Reopen as draft); it never edits. Why: a button inside the locked fieldset cannot be pressed, and issued versions stay read only.
- Tests: `src/test/constru.test.ts`.

## Beta feedback Part B: workflow fixes (Dec 17 2026)

- Team-wide Hub settings (timer idle minutes, review cadences and dates, hide sample data) are one live `settings` row, key `eh-hub-cfg`, mirrored in `localStorage` under the same key before the scripts run; the prototype reads `hubCfg()` and writes through `hubCfgSet(patch)`, which `storage.ts` wraps to save first (admins only). It is kept out of the per-data-set settings lists, like `eh-inv-at`. Why: these must be the same for everyone in both data sets, and `TCFG` is per data set.
- `startMode(saved, hideSample)` opens on live while sample data is hidden, and `hideSampleNow` moves an open browser off the sample set except during a tour. Why: the switch is for the team rollout; tours still run on the practice shows until Alex says otherwise.
- The timer never logs past `TLAST + tIdleMs()` (`tClose`), and also closes on `pagehide`. Why: a sleeping or closed computer must log nothing.
- Queue order is `qSorted()` inside whatever `qList` groups by; `S.qsort` and `S.qdir`, due date ascending when unset. The Window header sorts by due date.
- Glossary import: `glConflicts` holds back rows with a new item number and the name of an existing item whose number the file no longer carries; `glResolve` applies the person's pick (update, add, skip). The Hub has no separate inventory import; "update" also renumbers the inventory item in the draft. Why: never a silent duplicate.
- Rate card review is per category (`RC_CATS`, `rcReview()`), counted from the day it was marked reviewed, else from the last publish; `rcNotify()` adds one `rates` notification per category and due date (id `rcrev-<cat>-<date>`), live set and admins only. The old `rc_review_days` setting stays in stored rate cards but is hidden.
- Tests: `src/test/beta-workflow.test.ts`.

## Rule sheets, quote lines, show kit (Dec 22 2026)

- Rule sheets linked from I&D are PDFs in the private `reference` bucket, read by staff only; `installRefs` replaces the prototype's `openRef` and opens a short signed link in a tab made during the click. Why: they hold a vendor's rates, and a tab opened after a wait is blocked.
- A locked version draws its add-line rows with `addLk` (a link that opens `lockAsk`), never hides them. Why: a hidden row read as a missing feature.
- A Flooring or AV quote line's `inc` text becomes that line's proposal rows (`cxIncRows`); the show kit choice lives on the project timeline (`tl.kit`) and `kitNotes` gives the not-guaranteed notes to `buildProposal` and the MCP bridge. Why: one rule for the app, the proposal and Claude.

## ExhibitForce inventory and proposal names (Dec 22 2026)

- One inventory for both data sets (Alex, Dec 22 2026): the live ExhibitForce list in the rate cards the sync writes into (`src/lib/AGENTS.md`). Nothing swaps an inventory when sets are switched, in the browser or on the server; a version prices from the card it was built on (`rcv`), so a practice version's total never moves. With Sample data on, the Inventory page is read only (`invEdit`, `invHrsOk`, and `rcSet` refuses `inventory`). Why: a frozen practice inventory showed 1,579 items beside 4,080 live ones.
- Browser storage holds every rate card version: `packInventories` (and `invDelta`/`invUndelta` in `hub-app.js`, same format) store a version's inventory as the rows that differ from the version before. Keep the two in step. Why: several full copies of 4,300 items exceed the browser's storage limit.
- The Inventory page is `invEditor()`: seven plain columns with fixed widths (`table.invtb`, `table-layout: fixed`), no input in the table, rows added 200 at a time by `invMore()` as the end nears (appended, never redrawn), and everything else in the item pop-up (`invModal`, opened by a row click read only, by the pencil ready to edit). Only install hours (draft rate card, admins) and the proposal name (admins and Naomi) are edited. The status line is `invBar()`; the draft tag and Publish show only while `invHrsDiff()` is above zero. Why: ExhibitForce is the source, and nothing may shift on hover.
- Proposal names live in `proposal_names`, one record per item number (`src`: `hub` typed in the Hub, `glossary` brought in from the glossary workbook), and `propName()` in `hub-app.js` is the one place a name is chosen: the reviewed name, else the ExhibitForce name as it stands, marked not reviewed, in both data sets. A rate card's `glossary` is read only for a version issued before names moved (no `pn` on it); `pnFreeze` keeps each line's name on a version when it is issued, and reopening removes it. Names load into `eh-pnames` before the scripts run; `pnSet` saves one record and an import saves many (`window.EH_ef.saveName`, `saveNames`), from live data only. Import names: `glPlan` (tested) saves a row with no Hub name, leaves the same name alone, and sends a different one to the conflict list. Only admins and Naomi Maggio may save (`is_name_reviewer()`); nobody may delete. Why: an issued proposal must keep its wording, and Naomi is not an admin.
- `eh-ef-sync` holds the last sync's `sync_state` doc for `invBar()` and Data health's "From ExhibitForce"; `eh-cap-at` holds when the capacity pages were last made. `src/legacy/exhibitforce.ts` installs `window.EH_ef` and `window.EH_cap`.
- The monthly "Inventory refresh" reminder, `setInvAt` and the `eh-inv-at` setting are gone; the old settings row is left where it is.
- Data health access is `dhRole()` in `hub-app.js`: `all` for admins, `names` for the name reviewer (Naomi Maggio), else none; `dhMay(g)` decides who may decide a report and `dhNameGap(g)` is a proposal name suggestion (`rc_table = glossary`, `field = name`). The `names` page is the queue alone; every accepted name, an admin's too, goes through `pnSet` to `proposal_names` (live only) and never touches `RCS`. The `data_gaps` read and update policies carry the same rule with `is_name_reviewer()`. Tested in `src/test/data-health-names.test.ts`. Why: Naomi is not an admin and may not save a rate card.

## Visual finish (Dec 22)

- The Hub's glass-panel look is one marked block, `EH-POLISH START` to `EH-POLISH END`, at the end of `public/legacy/hub-3.css`; every selector starts with `html.ehx:not(.authon)` or `:where(.ehx:not(.authon))`, and `render()` in `hub-app.js` sets `ehx`. Why: public pages replace `render()`, so the sign-in screen, capacity page and proposal rooms never get it, and `hub-4.css` phone rules still win.
- That block sets colour, radius, shadow, blur and hover transform only, never a size, spacing or position; tested in `src/test/visual-finish.test.ts`. Why: Alex's rule is that nothing moves.

## Summary dropdown and Chip's labor rules check (Dec 22 2026)

- The workbook Summary (`#sumcard`, `scPlace` in `hub-summary.js`) is a dropdown: right-aligned 8 px under the header's Summary button, or the sticky bar's once that shows, re-placed on scroll and resize; no drag, grip or minimize, and only `open` is kept in `eh-sumcard`. Why: Alex found a panel that lands anywhere messy.
- "Check with Chip" on I&D (`idCheck`, `idCheckCard`, `idApply` in `hub-app.js`) asks `window.EH_rules` (`labor-rules.ts`), which calls `/api/labor-rules`. The answer lives in `S.idchk` only, never on the version; a day changes only through Apply, which is refused when that day changed since the check and opens `lockAsk` on a locked version. Its controls are links (`idAct`), because buttons inside the locked fieldset cannot be pressed. Tested in `src/test/labor-rules.test.ts`.

## Past jobs
- `installPastJobs` exposes the shared V2.5 parser to the legacy import review; outcomes are optional, matched active last editors prefill the estimator with a from-file label. `pastPaint` adds immutable history banners and a reprice modal; frozen cards live on their own versions only. Why: current inventory and operational pages must not inherit historical rates.
- `ownerSaved` skips history and derived projects; the atomic start writes the assignment notification without email. Why: Alex requested no emails for this workflow.
- `compute()` reads a past job's `issuedValues.sections`, `subtotal`, `tax` and `investment` (cents as Excel shows them, `excelCents`) and sets `R.main.floor` to 0; `pastDealView` replaces the Deal step, and an admin re-import goes through `apply_past_plan` with `operation: 'reimport'`, the only path the past-history triggers let through. Why: history shows what was issued, to the cent, gets no Deal check, and a correction must never add a version.
- The import review belongs to its window: `pastTidy()` (run by `pastPaint` on every draw) drops `S.past` once the window is closed, all readable new revisions import, and `pastCan(row)` is the one test for eligible revisions. A row the shared model marks `blocked` (no issued total, or the Hub more than 5% away) is never importable; `makePastRecord` and `reviewPast` refuse it too. Why: an earlier file's rows must never reappear, and a workbook that misread must never become history.

## Public capacity page: openings, reps, no unassigned work (Dec 30 2026)

- One calculation answers "when could estimating take a new show": `capOpenCalc` (the rule on plain numbers), `capOpenings` (built from `capRows`, `qPlan`, `oooDay`, `QFOCUS`) and `capQueue` (is the live queue current) in `hub-app.js`. The page (`capView`, `capOpenGrid`) and the MCP tool `get_openings` both call them; never work an opening out anywhere else. The two numbers are `TCFG.capOpen` (`n`, `run`; Settings > Capacity defaults), read through `capOpenCfg()`, which never writes. Why: Alex's rule that the page and Claude can never disagree, and no hard-coded 3.
- A person's day: out (off all day), open (spare >= `QFOCUS`), part (some spare, or closed only by work still coming from design), booked (no spare). Stripes only ever mean "Partly booked"; Out is a flat fill with the word. Weekend columns stay in the grid, shaded; only the count of days in a row skips them.
- Shows with no estimator are left off the public page everywhere (`capView` filters them, `qGantt` drops the lane when `S.pub`); their planned hours come off the team's spare hours in `capOpenings`. The signed-in queue is untouched.
- With no active assigned show, or nothing in the queue saved in the last 3 working days (`eh-queue-at`, each show's and version's `updated_at`, put in the engine's storage by `openHub` and `openSet`), the page shows no openings, no percent and no "room" wording, and `get_openings` returns `queue_not_current` with no openings. The sample set skips the check.
- The published copy gained `capOpen`, `queueAt`, `repOrder` and each row's `p.pubRep` (name, role, team, photo key only; never an email or phone). `capTake(D)` in `hub-app.js` puts the copy where `capView` reads it; `public.ts` and the tests both call it. `CAPACITY_FORMAT` (`capacity-rules.ts`) makes the first check after a publish remake an older copy; raise it when the copy gains a field.
- The Openings grid and its hover cards (`QT` entries with `o`) carry dates and a state only. Tested in `src/test/capacity-openings.test.ts`.
