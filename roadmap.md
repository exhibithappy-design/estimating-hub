# Dec 30: issued totals, past job page, edit pop-up, flat submenu, render placeholder
- [x] Past job totals are the issued values everywhere (past jobs only); Hub recalculation apart in the Import check and in get_summary, get_project, list_past_jobs; no silent fallback (notice on the job, the version, the Import check and Archive).
- [x] 11182's $268.23 was two misread cells (AV!C25 ticked at $0, Flooring!A15 typed 0); reader fixed, R5 re-imported into the same version by Alex's sign-in: $113,767.72, recalculation matches to the cent. 10534 untouched: Import check on the original shows +$4,392.96.
- [x] Past job page and Edit past job pop-up per mockups; estimator list floats above pop-ups; process strip read-only and never stored on a past job.
- [x] Flat black submenu items; neutral render placeholder everywhere; Archived left out of win rate.
- [x] 496 tests with the real workbooks; browser as Alex at 1280 and 1440 in dual, light, dark with every save blocked.
- [x] Published and confirmed on both app addresses (Dec 30): HTTP 200, app script and stylesheet match this release byte for byte. No emails.
- [ ] Not built: saving a render onto a past job (locked versions reject every change today). Not checked: phone width for the new page.

# Past jobs speed, finish, details and Archive — Dec 30
- [x] Optional outcomes, protected atomic details/history, immutable prices, API/MCP parity; isolated real SQL tests passed.
- [x] Grouped fast import, automatic editor match, duplicate/conflict handling and finish/retry; real Flowhub/10534/11370 reads checked, finish/edit saves simulated with every live write blocked.
- [x] Single/bulk touched-field editing, future-show skips, metrics and Clients consistency; isolated SQL verified old-date history and forged direct-update rejection.
- [x] Projects Active/Archive navigation, sample read-only filters, responsive layout: Archive 930/1090px at 1280/1440, import 1154px, light/dark, no horizontal scroll. No project moved out of Active; live remains 0 active/2 archived, sample 18 active/on-hold and 50 closed.
- [x] Final checks: 486 tests pass, one optional authenticated MCP check skipped; build OK. Published and confirmed both app addresses return 200 and byte-identical script/style files (Dec 30 00:49 UTC). Live 10534 unchanged: v1 $258,745.08 / $250,004.37; v2 $281,110.17 / $271,802.97; sample 131 versions retained. No imports or emails.
- [ ] Full 11182 R1–R5 file check: those files are not attached; current stored 11182 has one version. No real jobs were imported or edited by verification.

# Immediate file capture and import row polish — Dec 29

- [x] Capture bytes at pick/drop, retry read errors twice, upload bytes with original filename/type, release on remove/import/close.
- [x] Full outcome placeholder, calendar, avatar estimator and last-editor suggestion, accurate toolbar count.
- [x] 476 tests pass, one optional authenticated MCP check skipped. Flowhub Ready $109,140.44 by picker/drop; unchanged MCP shared-parser parity. Both live 10534 full records unchanged by fingerprint. Read-only browser at 1280/1440 light/dark: 1154px including padding, 211px text columns, 154px outcome, all controls 36px; no sideways scroll. No imports or emails.
- [x] Published and confirmed on both app addresses: HTTP 200; app script and stylesheet match the checked release byte for byte.
- [ ] Windows synced SharePoint picker and File Explorer drag/drop: requires Alex’s Windows machine; Linux Chromium checks cannot confirm the Windows cloud-file source.

# Flowhub source notes and schedule dates — Dec 29

- [x] Reconcile the contradictory explanation against source cells; all Flowhub proposal sections match, $109,140.44 investment.
- [x] Read text schedule dates, retain time/notes and handle January rollover.
- [x] Separate non-pricing notes from review warnings; Flowhub Ready with three expandable source notes. Browser light/dark at 1280: $109,140.44, unticked, no outcome, 1154px table fits.
- [x] 467 tests pass (one optional authenticated MCP test skipped); all 131 sample versions unchanged, both live 10534 totals verified $258,745.08 / $281,110.17. No imports, writes or emails.
- [x] Published and confirmed on both app addresses: HTTP 200; hub-app.js matches the checked release byte for byte (78f8b1b0829ebbb1). Signed-in checks used Alex’s preview session; no imports or emails.

# Import past jobs redesign — Dec 29

- [x] Approved window layout, flexible text columns and styled controls
- [x] Incremental reading, add more files and file-access error guidance; clean close paths
- [x] Browser at 1280/1440 light/dark: table 1154px in 1154px available, fixed columns 36/96/148/122/138/160px including padding, text columns 227px each; no sideways scroll. 464 tests pass; 131 sample totals unchanged; both live 10534 totals unchanged. Flowhub remains Needs review due to its existing source warnings, not relabeled Ready.
- [x] Published and confirmed Dec 29 22:45 UTC: both addresses return HTTP 200 and byte-identical app script/stylesheet. No imports or emails.

# Dec 29: three past-job fixes

- [x] Deal step on past jobs: read-only, discounts as issued, “Past job, priced [Month YYYY]. No Deal check.”; no lowest-price or manager flag in the app, get_summary, get_flags or Chip.
- [x] Signed date never taken from Date Created: “Priced [date]”, optional Signed date column in the review table, otherwise “Signed date not recorded”.
- [x] Proposal sections, subtotal, tax and total as the Proposal PDF tab issued them; both 10534 versions re-imported in place by Alex’s sign-in (still two versions, same stored originals, audit log lines).
- [x] Published Dec 29; estimating.exhibithappy.com and estimatinghub.lovable.app both serve this version (app file matches the repository). No emails sent.

# Dec 29: approved past-job workflow

- [x] Issued values and historical ODC preserved; browser/MCP shared-parser real-file tests pass.
- [x] Import review, required outcomes, optional estimator, immutable history, private originals and client links.
- [x] Reprice preview, linked live draft creation, Compare, admin frozen cards and history isolation.
- [x] Four MCP tools, guarded previews, catalog and extracted 33-tool manifest; all four dry-run handlers checked as Liz.
- [x] Both 10534 versions imported Signed; original formula flag visible; R1 now $278,199.03 on current card.
- [x] Test project created, checked, removed by id; shared client kept. Browser checks as Alex and Liz; original files byte-verified; sample parity and tests pass.
- [x] Final checks: 449 tests passed plus the separately enabled authenticated MCP test; build OK; basic security scan reports no findings.
- [x] Publishing requested after the completed checks and commit; deployment completion is not yet confirmed.

# Dec 22: Inventory spacing and hours display

- [x] Widen and pad categories, compact hours and pencil columns, neutral outlined pencil hover.
- [x] Round hours upward to three decimals for display only; keep stored and editable precision unchanged.
- [x] All 416 tests pass; browser checked focus clearance, compact columns and outlined pencils at 1280, 1384 and 1800 px in light and dark with writes blocked. Rounded table/details and full-precision editing checked; build OK.
- [ ] Main-link check waits on publishing; Naomi’s own session was not checked.

# Dec 22: Inventory pop-up editing

- [x] Wider 700 px pop-up, multiline proposal name, direct Edit action, and reserved photo area for future Stream connection.
- [x] Pencils remain visible for admins and Naomi; sample mode explains the live-data requirement without allowing edits.
- [x] Browser checked admin, Naomi display role, and another estimator with all data writes blocked; 411 tests pass and build OK.
- [ ] Publishing and Naomi’s own session remain unchecked; future Stream photo connection is not part of this change.

# Dec 22: Naomi’s remaining workbook controls

- [x] Keep Tax on Main and shared step links usable through the form lock; keep the eye usable without changing prices.
- [x] Flooring reset explains the lock instead of silently failing; drafts retain the original reset behavior.
- [x] More actions follows scrolling instead of dismissing immediately, and stays within the screen.
- [x] 352 tests pass; browser checked draft, issued and signed practice versions with saving blocked: Main links, eye on Flooring/AV/GC, locked tax messages, actions menu through scrolling/focus, Versions selection and Escape. Build OK.
- [x] Naomi’s original More actions failure could not be reproduced here; the unconditional scroll-dismiss behavior was removed and the changed menu behavior checked.
- [x] Main’s Fast Lane compare link works on issued and signed versions; the Compare step and its Against picker stay usable there.
- [ ] Published-site and Naomi-session checks wait on publishing and her session.

# Dec 22: Deal discounts and Proposal navigation

- [x] Label the Deal card Discounts and explain category discounts; allow its Proposal arrow through the workbook form lock without unlocking prices.
- [x] Browser checked draft, issued and signed practice versions and Space activation with saving blocked; locked prices stay locked. All 344 tests pass.
- [ ] Published-site check waits on publishing; Naomi’s session is not checked.

# Dec 21: full GC template on practice workbooks

- [x] Display all GC template sections on locked practice versions without changing saved lines, quantities, rates or totals; live versions remain unchanged.
- [x] Browser checked all sections on draft, issued and signed practice versions with saving blocked; locked inputs stay disabled and GC totals stay $1,395. All 342 tests pass; build OK.
- [ ] Published-site check waits on publishing; Naomi’s session is not checked.

# Dec 21: Steelhead active flag highlighting

- [x] Use the Flags drawer’s active item flags for the existing pink row highlight, without changing pricing or editing permissions.
- [x] 332 tests pass, including overbooking and resolved/reviewed flags; browser checked missing hours, missing inventory, stock shortage, zero price and cleared flags on practice data in light and dark, with all data saving blocked.
- [ ] Published-site check waits on publishing; Naomi’s own workbook was not checked.

# Dec 21: Freight rules on locked workbooks

- [x] Shared rate-reference links open outside the form lock; Freight rules opens on draft, issued and signed workbooks while prices remain locked.
- [x] Browser checked as Alex on practice data with all data saving blocked, including keyboard Space.
- [ ] Published-site check waits on publishing this fix; Naomi’s own session was not checked.

# Dec 17: beta feedback (three phases, one per go-ahead)

- [x] Phase 1, pricing: Constru connectors follow the length (1 per 10 ft, rounded up; spacing and rounding in Rate cards > General settings), a typed quantity is kept and marked Manual; Sides lit drop-down on the Constru line, default 1, lighting length = length x sides lit.
- [x] Checked: 306 tests; as Alex on a practice draft with saving blocked (typed quantity kept and total unchanged, cleared line follows the length, 25 ft gives 3, sides lit, phone width, rate card settings).
- [ ] Not checked: dark theme, a brand-new first version made in the app, connectors written by Claude.
- [x] Phase 2, workflow fixes (items 3 to 10): I&D weekdays with weekends marked; queue Group by and Sort by with sortable headers; timer idle limit (15 min, in Settings > Hub settings), never past the last activity, time by step on hover; a note shows on its flag at once; tour wording on publishing; glossary import conflicts (update, add, skip); review cadence per category with a notification a week before; "Hide sample data for everyone" (off).
- [x] Checked: 321 tests; as Alex on practice data with saving blocked: queue sorting and grouping, I&D, timer start, stop and hover card, note on a flag, Hub settings, import conflict with Skip, the Sample data switch hidden and back.
- [ ] Not checked: saving a Hub setting for real (it changes a live setting), the idle pause after a real 15 minutes, a review notification arriving, the import's Update and Add choices in the browser (covered by tests), dark theme and phone width for the new parts.
- [x] Alex confirmed Dec 17: tours keep using the practice shows while sample data is hidden.
- [ ] Waiting on Alex: where he saw a note not appear (the counts already updated at once; the flag list did not show notes at all, now it does).
- [ ] Claude's tools still answer for the practice shows when asked, even with sample data hidden.
- [ ] Phase 3, HubSpot read only and win rate (items 11 to 17): waits on Alex's go-ahead; HubSpot is not connected yet.

# Dec 17: queue sync through Claude, capacity defaults, out of office on the public page

- [x] Two new tools: add or update queue shows (up to 50, preview first, never overwrites a person's field, never a duplicate, conflicts returned), and close shows as delivered or cancelled. Undo by batch. No delete.
- [x] Queue: source label, planned hours per show with "default hours", link prompt when the same show is made in the app. Settings > Capacity defaults (admin), all values at 0 with a banner.
- [x] list_queue: source, start date, default-hours flag, closed shows, source filter.
- [x] Public capacity page: Out badge with dates, shaded out days, "N of M estimators available" line.
- [x] Checked: 296 tests; in the app as Alex with Sample data on and saving blocked; both tools end to end on practice data as Alex (preview, save, audit line, close, undo), the one test row removed afterwards.
- [ ] Waiting on Alex: set the nine default hours; answer what "available" means and who may close a priced show; publish.
- [ ] Not checked: the tools called from Claude itself, an estimator (not an admin) saving a show for someone else on live data, any save on live data (by rule).

# Dec 15: public capacity page clean-up (Alex's 11 notes)

- [x] Wider count tiles, no hours anywhere on the public page, logo in the page, no top bar, no Updated line, small Sample data mark, list without inner scroll and grouped by status or estimator, calendar without Next two weeks, Gantt names inside their column, styled hover card, page follows the Hub while open.
- [x] Practice shows: P2E moved to 3 days before due (16 open shows). Waits on Alex's answer whether the due dates should move instead.
- [x] Checked signed out at 1280 and 390, the live page, and the Hub Gantt as Alex with Sample data on. 257 tests pass.
- [ ] Not checked: dark theme, and a real change in the Hub reaching an open page end to end (checked with a stand-in newer copy).

# Dec 13: Standby status, Adam Forbes, Settings header

- [x] Standby status with Bring in / Stand down (server changes the record, the account and the audit log together); Adam added on standby with his photo and account, no email.
- [x] Checked as Alex: on standby he is in Team members only (live and sample); brought in he is in the queue, Gantt, calendar and capacity load; Stand down refused with a sample show assigned, then done; sign-in refused on standby and accepted while in. 236 tests pass.
- [x] Settings header button stays top right on all three Cross-department tabs at 1440, 1280 and 820, light and dark.
- [ ] Not checked: the access menu's "Put on standby" on another person (it would change a real person's account), a team lead using the buttons (nobody has that role), Adam signing in through the sign-in screen itself.

# Dec 13: BambooHR time off sync and tour colours

- [x] Hourly sync (`bamboohr-time-off-sync`) and admin "Sync now" with "Last synced"; approved requests of the Hub team only, dates only; synced entries locked in the app and by the database.
- [x] First real sync run as Alex: 7 added; second and third runs changed nothing (7 rows, 7 audit lines). 207 tests pass.
- [x] Tour progress line and Next button are Steelhead pink.
- [ ] Not checked: the live Gantt and calendar (the live queue has no shows yet, so those views draw nothing; checked in the sample view in memory), a real BambooHR outage, Liz's view of the window.

# Dec 13: device push and Sample data navigation

- [x] Page, settings tab and workbook step kept when Sample data switches; missing detail notice returns to the same step after switching back. Browser checked light/dark, all business-data writes blocked.
- [x] Own-device enrollment, test/remove controls and separate preferences; staff-only RLS verified. Preview and phone card checked; real enrollment waits on the published app and an opted-in device.
- [x] Five live events queue encrypted push separately from email; duplicate prevention, expired device removal and retry/preference checks covered by in-memory tests. Hourly protected retry schedule (24 checks/day), plus retries during events.
- [x] 188 tests pass: encryption, rules, worker clicks, duplicate prevention and bounded retries. Unauthenticated retry returns 401. Real permission/enrollment, OS banners and phone background delivery remain unverified until publish and device opt-in.
- [ ] Publish sized icons and push release only when requested; no email tests or live business-data writes.

# Dec 13: appropriately sized Chip icons

- [x] Resize the supplied drawing proportionally: 64 px favicon, 180 px Apple, 192/512 px desktop/mobile PWA, and safe-circle maskable copies; actual square dimensions declared.
- [x] Six preview icon URLs match the sized files; Chrome reports zero installability errors with the updated manifest/icons loaded on the estimating host. 170 tests pass. No push notification implementation.
- [ ] Publish sized icons (waits on Alex requesting publish); the installed-device toolbar itself was not checked.

# Dec 13: exact supplied Chip icons

- [x] Replace favicon and all installed icon files byte for byte; version links to avoid the old cached drawing.
- [x] Preview and published icon URLs return the exact 56,305-byte upload (SHA-256 ef4e7535…); live manifest and links verified, 170 tests pass.

# Live data safety (built and checked; waits on Alex)

- [x] Cause checked from the database: the setup never reached Cloud; "Tess" and "Sample Rep" are leftovers of the Step 8 test show.
- [x] No sync deletes a row a browser merely lacks; deletes are person-only, in the app and in the database policies.
- [x] Start-up defaults are never saved on their own; saves are per row, guarded on the copy that was loaded.
- [x] `dataset` on contacts, team, settings; team keyed (dataset, id); T&C and directory settings now saved, one row per template.
- [x] Failed or timed-out load blocks the page and all saves until a reload.
- [x] Audit log filled by triggers on contacts, team, settings, projects, workbooks.
- [x] Checks on sample data only: per-row saves and deletes, older-browser case, shows and versions, failed load; Alex, Melissa, Liz visits with every table identical before and after.
- [ ] Alex reloads the page, loads his setup file, and says so; then confirm from the audit log that it arrived (waits on Alex).
- [ ] Alex decides whether to remove the two leftover test contacts and the "Step 7 Check Co." test client from live (waits on Alex).
- [x] Published Dec 12, so the published site has the fix.
- [ ] Not checked: a load that times out (only a load that fails), and any save on live data (by rule).

# Step 8 (done)

- [x] Parity tests: Flooring, AV, I&D Chicago ($31,550.66 / $41,015.86) and GC math all pass against the unchanged engine.

# Step 8b: MCP read tools (built; handoff on hold until the data safety fix is done)

- [x] Server engine, OAuth sign-in, thirteen read tools, checked as Alex, Melissa and Liz.
- [ ] Publish, then add https://estimating.exhibithappy.com/mcp to Claude and connect once for real (waits on Alex).
- [ ] Not built yet, by design: write tools, imports, BambooHR sync (later steps of the MCP design doc).

# Authentication email templates

- [x] Verified `notify.exhibithappy.com` is active; generated all six managed templates and branded them for Estimating Hub.
- [x] Verified all six previews, rejected unauthorized preview and unsigned webhook requests, checked phone/desktop password-email layouts, passed all 92 tests and confirmed all legacy checksums.
- [x] All six emails carry the prototype's own logo lockup (hosted copy, same bytes) and Poppins.
- [x] Sender stays noreply@notify.exhibithappy.com (Alex found no switch for it; accepted).
- [x] Published; custom auth emails are enabled.

# Sign-in release

- [x] Legacy files match `checksums.json`; `window.EH_changePassword()` opens a change-password form (checked as Alex: wrong current password refused, change works, old password stops working).
- [x] Bypass login only on preview addresses, with the bar "Not signed in. Nothing you change here saves."; gone from the live domains and the published address (checked on both).
- [x] Test passwords replaced with random ones on all six accounts; current password now required to change a password.
- [x] "Forgot password?" (the prototype's own link beside the Password label) sends a link to https://estimating.exhibithappy.com/reset-password.
- [x] Published (live sites checked: no Bypass login); one set-password email sent, to alexl@exhibithappy.com only (delivery log shows that one message). Nobody else is emailed until Alex says so.
- [ ] Alex sets a password from the email and signs in on estimating.exhibithappy.com, changes one contact's email and reloads; then confirm from the audit log and put it back (waits on Alex; the email link itself was not opened here).
- [ ] Set-password emails for the other five accounts (waits on Alex saying so).

# Dec 12 evening: clean-up, Step 8b check, Monday items

- [x] Sessions: only Alex's own session is left; all test connections from the MCP checks are removed.
- [x] Test client "Step 7 Check Co." removed from live by its id, with an audit log line (158).
- [x] Step 8b checked with an MCP test client as Alex, Melissa and Liz, live and sample: 13 read-only tools, no errors; queue and capacity carry no money; Liz gets only her own time and time-off reason. Handoff for the Claude admin given to Alex.
- [ ] Step 8b, for Alex to know (the sign-in service decides these, not the app): loopback callbacks match the exact port only; "plain" PKCE is also accepted; an old refresh token is refused with HTTP 400 but not the words invalid_grant. Connect once from Claude for real (waits on Alex's Claude admin).
- [x] Set-password and invite links scanner-proof, with a 6-digit code in the same email. Checked with a stand-in sign-in service; no email sent.
- [ ] Not checked with a real emailed link (a script may not make one, and no email may be sent): Alex uses "Forgot password?" on his own account once after publish.
- [x] Inventory master: all 1,579 items of the prototype are in the one rate card both live and sample use. Glossary: the prototype's own is empty, so nothing to load; an import saves with the draft rate card (waits on Alex's glossary workbook).
- [x] Feedback: Send feedback tries to save one row as the sender, and the inbox lists it for an admin; the save itself was stopped by Alex's choice.
- [ ] Alex sends one feedback note himself to see it arrive.
- [ ] Set-password emails for the other five accounts wait on Alex's word.

# Dec 12 night: five screen and account changes

- [x] Separate stylesheet after the legacy CSS (`public/hub-overrides.css`); legacy files match `checksums.json`.
- [x] Inventory master headings left-aligned (Inventory and Master rate card); cells unchanged. Checked light and dark.
- [x] Header bar: breadcrumbs and Sample data switch on one centre (the breadcrumbs sat 5px high from an old 10px margin; padding now 9px above and below). Measured on Dashboard, Queue, Inventory, Settings, Rate cards, light and dark.
- [x] Account menu: no "View as" label or list; Admin tag, Settings, Sign out stay; Dashboard picker stays.
- [x] Starting password set on Melissa, Naomi, Liz, Sofia, Julieanne; no email sent (delivery log empty).
- [x] "Set your own password" on first sign-in; checked as Liz: shown, skipped, not shown at the second sign-in. Then put back for Liz and Melissa so they see it themselves; test sessions ended.
- [ ] Not checked: pressing Save on that screen with a real account (it would have changed Liz's password); the rule and the refusal of a short password are checked.

# Dec 13: legacy update, one people list, Chip, notifications, feedback

- [x] Legacy files match `checksums.json`; duplicate look rules removed from the override stylesheet.
- [x] Cross-department people are one live list in both data settings. Checked as Melissa and Liz: the same 21 with photos, Sample data on and off; "Sample Rep" on a sample show stays plain text; an admin's edit with Sample data on goes to live; an estimator's sends nothing.
- [x] Team (estimator) photos are one live set in both data settings; an admin's change with Sample data on goes to the live team row (Alex's answer, Dec 13).
- [x] Chip AI on Lovable AI: tool loop in the browser, signed-in only, 60 questions an hour, `chip_usage` log; "Claude" wording changed to Chip. Checked as Liz (three questions) and as Alex (one draft rate raised, then undone).
- [ ] Not checked: reaching the 60-an-hour limit for real, and sending an image to Chip.
- [x] Notification center end to end on the sample set (Alex and Melissa); feedback and rate card notifications to admins only.
- [x] Feedback center end to end with one real note as Liz, removed by id with audit log lines.
- [ ] Still in the prototype's wording, left as is: the feedback thank-you says "In V3 it also lands in his email"; no email is sent.

# Dec 12 evening: email look and five app emails

- [x] All eleven emails on one minimal template (no pink line, small logo, white card on light grey, one primary button, grey footer). Rendered in a light view and a simulated dark view.
- [x] Five app emails built: show assigned, needs approval, room published, client confirmed, room expires in 3 days (daily at 7:07 am Pacific). Switches for each in Settings > Notifications, saved to the person's account.
- [x] Alex's answer: app emails reach only alexl@exhibithappy.com until he says so (`EMAIL_ONLY_TO`).
- [x] Published; one test of each app email sent to alexl@exhibithappy.com (delivery log: five sent, all to Alex).
- [ ] Not checked with real data: live has no shows, and a check may not write live data. The triggers are covered by tests with made-up rows.
- [ ] Open the emails to the team (waits on Alex's word).
- [x] Alex unset the primary domain; checked Dec 12: a room address opens on proposal.exhibithappy.com, every other path there goes to estimating.exhibithappy.com, the app and sign-in answer on estimating.exhibithappy.com.

# Step 9: MCP write tools and new read tools (Dec 12)

- [x] Seven write tools (import_pre_estimator, upsert_lines, set_job_details, set_booth_sections, import_fast_lane, save_meeting_notes, undo_batch) and five read tools (check_availability, match_items, trace_price, compare_to_ballpark, diff_versions). No accept tool: accepting is in the app (Alex).
- [x] In the app: "Filled by Claude" with Accept on each marked line, "Accept all on this step" in the step's header, a count in the sidebar, and no issuing while any remain. Checked as Alex on a sample draft, light and dark.
- [x] import_pre_estimator built on the real export of job 10809 (Alex's upload).
- [x] Checked with an MCP test client on sample data: Liz previews on her own draft, is refused a real run on sample, on a show that is not hers and on an issued version; Alex previews, runs for real, one step accepted in the app, batch undone, version back exactly as before. Each new read tool run as both. Test sign-ins and connections removed.
- [ ] Not checked: an estimator's real run on live data (live has no shows; Alex chose preview only for Liz, the rule is covered by tests and the database's policies), and attaching a real PDF with import_fast_lane.
- [ ] For Alex and Blake to decide: vinyl and lit end caps, stock SEG, vinyl and #FF graphics go to a default row to confirm.
- [ ] Publish, then reconnect the connector in Claude so it lists the 25 tools.

# Dec 13: import fixes (item 6 of Alex's six-item note)

- [x] Lines the rate card can't price are "Needs a price": labelled, counted in the sidebar, block issuing, not cleared by accepting. 10809: six lines.
- [x] Up to three suggested rate card rows per line, picked only by a person; a pick prices the line from the rate card, still marked until accepted.
- [x] Double time is its own I&D day, "Double time: needs a rate", hours from the export, no price, blocks issuing. 10809: one line, 32 hours.
- [x] Checked on screen as Alex on a sample draft with every save stopped, light and dark; 151 tests.
- [ ] Furniture and Puck Lights get no suggestion: the rate card has no furniture prices and no light row on Rental Misc (for Alex to decide whether to add rows).
- [ ] Double-time rate on the rate card (waits on Alex and Melissa).
- [x] Pick points and 3D logo objects are flagged too (Alex, Dec 13).
- [x] Items 1 to 5 of the note: done Dec 13 (see below).
- [ ] Publish, so the connector and the live app have the fixes.

# Dec 13: six-item note, pick points and logos, Ask Chip

- [x] Pick points with no rate and 3D logo objects with no letter count are "Needs a price" (10809: 9 lines, 1 double-time). Published.
- [x] Built and checked on screen: notification pop-up above the bell, feedback screenshots, tours on sample data, first sign-in tour card, Ask Chip bar, Emails switch per person, email footer line.
- [x] Alex's answer (Dec 13): unsubscribe link and header off where the email service allows it: "Needs your approval" and "Client confirmed options". The other three are notices and reminders, which the service sends only with its link.
- [x] Alex (Dec 13): the other three emails keep the unsubscribe link.
- [x] The check's feedback note, its notification and its four images removed by id; Liz's first sign-in marks put back.
- [x] "Claude's read" is now "Chip's read" (Timeline, Estimates vs actuals); the New project hint, Fast Lane text and "Filled by Claude" stay, by Alex's word.
- [x] Items 1 to 5 and Ask Chip published Dec 13.

# Dec 13: tab icon, link preview, logo check

- [x] Tab icon is Chip; home title "Estimating Hub - Exhibit Happy"; description and 1200 x 630 share image set.
- [x] Imported logo object: $0 while empty, $400 other material cost back with a letter count; priced the same as a hand-added line (test).
- [x] Published Dec 13 and confirmed on estimating.exhibithappy.com (title, share image, tab icon, the live app file matches checksums.json).

# Dec 13: supplied app share card

- [x] Supplied JPEG copied unchanged to public/; app-only OG/Twitter image URL updated, title/description/favicon preserved.
- [x] Logo subtotal difference traced: automatic Deal discounts recalculate across categories after letter count changes.
- [x] Old card asset deleted; published and confirmed live HTTP 200, image/jpeg, exact supplied SHA-256 and both image tags.

# Dec 13: install, phone and tablet, load speed, motion

- [x] Installable on estimating.exhibithappy.com only (manifest, Chip icons, worker by vite-plugin-pwa); proposal domain has no manifest and no worker (checked live).
- [x] Pictures out of hub-app.js (2.86 MB to 1.42 MB); sign-in slides load first photo first, none on phones. Logos stay inline.
- [x] Phone and tablet section in hub-4.css (tools/phone_css.py + tools/phone_hand.css): 14 px text, 40 px targets, Gantt, calendar and tables scroll in their own box. Desktop compared pixel by pixel at 1440, light and dark: same apart from the running timer.
- [x] Motion in CSS, under 250 ms, off for reduced motion and during a tour.
- [x] As Liz on sample: 60-step tour, edit, lock, no writes; all 131 sample totals unchanged; 163 tests. As Alex on sample: one save, reload, put back.
- [x] Published; load numbers in tools/browser/load-*.json.
- [ ] Not checked: the "New version available" toast on a real second publish, Chrome's install button and Lighthouse by hand, a real iPhone.
- [ ] Left small on purpose: Gantt and calendar labels, drag grips, timeline dots, the scaled proposal document preview.

# Dec 13 (evening): note labels, New Build boxes, Bypass removal, capacity link

- [x] Note labels show only the line's own name (dropdown's picked option, text box value or placeholder, 80 characters at most); checked on 15 steps, saved notes untouched.
- [x] The three New Build boxes: white box, outlined fields like the material table, light and dark.
- [x] Bypass login removed everywhere, with the prototype password and the "nothing saves" bar; signed out, every app address shows only the sign-in screen (preview code and live site).
- [x] Capacity link is /capacity/<code>; old #capacity- links are sent on; new codes are 24 random characters; the live link was remade once (audit log, Alex) and the old one shows "This link is not available".
- [x] Share box: 36 px buttons, 18 px icons, tooltips, confirm before a new link; switches keep their shape on phones.
- [ ] Live data has no shows yet, so the public page was checked for prices and the names switch with sample shows fed to it, not with live ones.
- [x] "New version available": the site pins a browser to the version it loaded for a day, so the notice never fired on a real publish. Fixed (compares the worker file with and without the pin); checked on the live site with a browser held on the previous version. People with the app open before this fix see it from the next publish on.

# Dec 13 (night): Chip panel, saved conversations, Sample data lead-in

- [x] Outline around Chip gone (the open panel had picked up the message box's border); panel sits above the Chip icon, which closes it. Light, dark, 390 px.
- [x] Sample data on and off fades the page out, runs a line under the header and draws the other set in; stays on the page.
- [x] Chip history: private per person in Lovable Cloud, History inside the panel (search, groups, rename, delete), open conversation follows reloads and devices.
- [x] Checked as Liz (two conversations, reload, reopen and follow-up, rename, delete, second browser at 390 px) and as Alex (cannot see or read Liz's, in the app or straight from the database). Test conversations removed by id.
- [ ] Not checked: History with a conversation that holds a rate card change (needs an admin to let Chip change the draft rate card).
- [x] Published Dec 13; the live app file matches the repository.

## Capacity page refreshed by the server (Dec 13)
- [x] Check with a temporary live show "Capacity test, ignore" (unassigned, no real client): due date change shows on the public page with a new "Updated" time; delete by id; gone from page and queue; both in the audit log
- [x] Every-minute schedule created after publishing; hourly sync refreshes the page

## Capacity names on by default (Dec 13, late)
- [x] Names on for the current link (same code), logged under Alex; default on for every new link; helper text for both states; test added
- [x] Checked signed out with a temporary live show (removed by id with its client); new link made by the check: /capacity/sdgync6d1axbk6cw4aqb9z27, old one shows "This link is not available"
- [x] Published; the live app file matches

## Data health and data gaps (Alex's note, Dec 13)
- [x] Data Health page (admins): six counts from the published rate card, lists behind each, hits on jobs in 90 days, trend per publish, editable owners, Excel export
- [x] "Report data gap" on flags (no install hours, not in inventory, $0 item, no or stale freight quote), Data gaps queue (accept into the draft only, reject with note, duplicate), admin notification, audit log
- [x] MCP: get_data_health, suggest_data_fixes (reports from Claude into the queue only); 27 tools
- [x] Checked on sample: reported as Liz, accepted as Alex, value in the draft only (published card unchanged), counts match a separate count; draft put back and test reports removed by id; no emails
- [ ] Not checked: the Excel file opened in Excel, a reject and a duplicate in the browser, the report button on a freight or $0 flag, the tools from Claude itself (run here as Alex without Claude)

## MCP overview page (Dec 14)
- [x] Public page /mcp-overview: set-up steps with the connector address, both plugins to download with their skills, ground rules, all 27 tools in plain words; light, dark and phone
- [x] Test keeps the page's tool list equal to the server's and the plugin details equal to the files
- [x] Checked signed out: both downloads identical to Alex's files, no sign-in or data requests
- [ ] Waiting on Alex: publish; the exact clicks for installing a plugin in Claude (the page says only "add it to Claude")

## Adam as admin, standby switch, last active, Claude & MCP in Settings (Dec 14)
- [x] Starting password corrected on the five accounts that had not chosen their own; Naomi's and Alex's left alone
- [x] Adam: Admin access, signs in on standby or not (checked: sign-in reaches "Set your own password"); standby is a switch and no longer touches accounts
- [x] Team members: last active or "Not signed in yet" under each status, admins and team leads only
- [x] Settings > Claude & MCP for everyone: address, plugin downloads, all tools, link to the full page
- [ ] Waiting on Alex: publish (the live app still has the old Bring in button, which would block Adam's sign-in if pressed)
- [ ] Not checked: the pages as an estimator; the Team members table at phone size

## Settings stays in place (Dec 14)
- [x] Keep shared heading and navigation stationary; independently scroll tab details and navigation on shorter screens.
- [x] Checked all 14 tabs at 1142 × 974, 1280 × 1800 and 390 × 844, including long-to-short scrolling; no business-data writes.

## Assignment dialog spacing (Dec 14)
- [x] Widen only the assignment dialog to 960 px; give booked hours and time-off notes the full tile width.
- [x] Checked five and six estimators at 1144, 1280, 820 and 390 px, light and dark; full-width details, no overflow, close works, no data writes; 245 tests pass.

- [x] Capacity link is one permanent address, /capacity, with no code; old code links and #capacity- links are sent on; Make a new link removed; switches on live data only (Dec 15 2026)

## Sample capacity page and the Unassigned mark (Dec 15)
- [x] Share box: "Data to show", Live shows or Sample data; Sample data gives /capacity/sample, the page drawn from the practice shows and marked "Sample data"; the live page and its link are untouched
- [x] The "?" on Unassigned sits in the middle of its circle in the Gantt, in the app and on the public pages
- [x] Checked signed out at 1280 and 390 (no prices, no sign-in, no writes) and as Alex (box on live and with Sample data on, no saves); 252 tests pass
- [ ] Waiting on Alex: publish (the sample address and its refresh only exist on the published site after that)

## Open proposals, expiry, rush warning and proposal fonts (Dec 15)
- [x] Proposal documents (room and PDF) draw in Natom Pro and Poppins again; no line can fall back to a serif
- [x] Dashboard: "Open proposals" section and count, expiry countdown, expired state with "Price it again", rush warning, "Open room" in one click, "Email <rep>" draft
- [x] Checked as Alex with Sample data on, every write stopped: list, room, fonts, expiring soon, expired, rush warning, phone width, dark; 271 tests pass
- [ ] Waiting on Alex: which date Chau means for rush fees (graphics due date in use), and whether the BDM is the Brand rep (in use)
- [ ] Not checked: a real published client link on proposal.exhibithappy.com (live has no shows), the downloaded PDF itself, the email draft opening in a mail app
- [ ] Expiry reminder emails still reach only Alex until he says otherwise
- [ ] Waiting on Alex: publish

## Connectors shown as a calculation, pencil on locked versions (Dec 21)
- [x] Constru Connectors Qty reads "20 ft ÷ 10 ft = 2" with Calculated, no open box; the pencil sets a manual count, Reset returns to the calculation
- [x] Older versions: a kept count equal to the calculation reads as calculated; a different one stays, marked Manual
- [x] Locked (issued) version: the pencil shows on every line and opens "New version / Reopen as draft"; nothing on a locked version can be edited
- [x] Checked as Alex and with the Estimator role on practice data, every write stopped; 338 tests pass
- [ ] Not checked: Naomi's own session; practice shows whose stored count differs from the calculation still say Manual until Reset
- [ ] Waiting on Alex: publish

## Naomi's five notes (Dec 22)
- [x] AV and Flooring: "Add vendor quote or custom item" with what the quote includes, listed on the proposal and returned to Claude
- [x] I&D: links to Union holidays 2026 and Nth Degree selling conditions 2024, staff only
- [x] Graphics, Random Item and every other step: the add-line row shows on a locked version and opens New version / Reopen as draft
- [x] Timeline: show kit boxes; not-guaranteed notes on the proposal (transportation only with a box ticked and 60+ days out)
- [x] Checked as Alex on a practice show with saving stopped; 365 tests pass
- [ ] Not checked: Naomi's own session, the downloaded proposal PDF, the proposal room's price list (the notes print on the proposal document)
- [x] Amy supplied the comprehensive Nth Degree 2027 workbook; replaced the 2024 I&D link with its staff-only download, preserving all six tabs and the separate 2026 holidays link
- [ ] Waiting on Alex: publish

## ExhibitForce sync, proposal names, capacity refresh (Dec 22)
- [x] Weekly ExhibitForce inventory sync (Mondays 5 AM Pacific) with admin Sync now; first real sync run: 4,216 item numbers, 1,492 matched, 2,724 new, 87 no longer in ExhibitForce; rate card 2026.12.2 published for 227 cost or retail changes
- [x] Inventory page on ExhibitForce categories; client-owned hidden by default; old monthly reminder removed; Data health "From ExhibitForce"
- [x] Proposal names fall back to the ExhibitForce name with "Not reviewed"; admins and Naomi edit and export; Proposal step warning; get_flags
- [x] Capacity page: hourly at :23, rebuilt after a live change, admin Refresh now
- [x] Checked as Alex in the preview and signed out; 395 tests pass
- [ ] Not checked: Naomi's and Liz's own sign-ins (checked by role in Alex's session; the database rules decide), the Monday job itself (first run Dec 28), the glossary-import conflict screen for a Hub-reviewed name in the browser
- [x] Naomi gets Data health for proposal name suggestions only and can accept or reject them (Alex, Dec 22); checked by role in Alex's session with saving mocked, not as Naomi herself
- [ ] One test name stays on live: "#testitemfordamages" reads "Test item (damages)" (names cannot be deleted)

## Inventory page fix (Dec 22, later)
- [x] One status line; seven fixed columns; item pop-up; rows 200 at a time; Proposal glossary section removed
- [x] One live inventory in both data sets; Inventory read-only with Sample data on
- [x] 465 glossary names moved into the Hub's proposal names; Import names and Export names; Data health checks renamed
- [x] Checked as Alex in the preview (same database as the published site): all 131 practice totals identical, issued proposals' names identical, export then import changes nothing; 409 tests pass
- [ ] For Alex to decide: 7 practice drafts now show reviewed names where they showed raw ExhibitForce names (their rate card 2026.11 had no glossary)
- [ ] Not checked: on the published site itself, and as Liz or Naomi signed in themselves (checked by role in Alex's session)

## Visual finish and AI labor rules check (Dec 22, evening)
- [x] Phase 1: floating glass sidebar, layered panels, soft lighting on the signed-in Hub in dual, light and dark; nothing moved at 1440, 1280 and 390; all 131 practice totals identical; sign-in, capacity and reset pages untouched
- [ ] Left out because they moved things: 15 px body text, 13 px captions, medium headings with a stroke, tabular figures everywhere, 4 px segment padding, 8 px progress bars, larger icon buttons
- [ ] Found, not changed: Inventory scrolls sideways on a phone (it did before this change)
- [ ] Phase 2: AI check of the Union holidays and Nth Degree sheets on I&D, waits on Alex's go-ahead
- [ ] Waiting on Alex: publish

## Import past jobs: clean start, blocked rows, newer V2.5 layout (Dec 29, late)
- [x] 11370 was a reader fault: Transportation markup read from Total Cost RT on the newer layout ($3,157,600 of the $3,442,685.37) and the total read from the wrong row; now reads $348,882.38 to the cent in every section
- [x] Reader finds columns by heading and rows by label; both 10534 files read byte-for-byte as before
- [x] Import window starts clean, rows unticked, unreadable rows blocked with the reason
- [x] get_summary: list_price_before_discounts and discount; checked on both live 10534 versions
- [ ] Waiting on Alex: attach 11334 Flowhub @ MJBizcon Pricing Tool R3.xlsx to confirm $109,140.44 (its test is ready and runs when the file is there)
- [ ] Not checked: 11370 imported for real (nothing was imported), the window as Liz or Naomi, the published site's signed-in pages
- [x] Published and confirmed: estimating.exhibithappy.com and estimatinghub.lovable.app both serve the new app file (Dec 29, 22:02 UTC)
