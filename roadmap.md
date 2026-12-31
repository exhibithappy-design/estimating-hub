# Approved visual corrections
- [x] List controls to restore and compact controls to leave alone before editing.
- [x] Restore pre-release trigger styling; scope larger controls to Archive, Active filters and Start new project. Remove Active Ask Chip bar.
- [x] Approved Archive grid, dates, actions, outcome track and Start-new spacing/tag presentation. No pricing or data changes.
- [x] Check 1280/1440 light/dark, dropdowns and 11182 issued total without live writes.
- [x] Full tests: 506 passed, 2 optional MCP tests skipped. Checksums match, build OK.
- [x] Committed and published; both estimatinghub.lovable.app and estimating.exhibithappy.com serve the exact corrected script and stylesheet.

# iPhone loading and past job header (Dec 30)
- [x] Confirmed the cause: the state is 3,390,655 characters and the old browser copy is refused at a 2.5M limit.
- [x] Signed in, state goes to the app in memory; no browser copy on load or save; old copy removed; small caches never block loading.
- [x] Separate messages and codes for timeout, failed request and mismatch.
- [x] Past job header: Delete, Edit details, Start new project in the card's top-right corner; phone layout.
- [x] Browser checks with a 2.5M limit: load, save, reload, Sample data on and off, 40 extra past versions, 11182 and Salto R1 totals, header at 1280, 1440 and phone.
- [ ] Skipped, Alex to decide: loading each past version's own rate card only when needed (more than a small change).
- [x] Full tests (510 passed, 2 optional skipped), committed and published; both app addresses serve the new script and stylesheet.

# Approved mobile and Archive layout corrections
- [x] Hide Archive process cards after current workbook show end date; keep active unchanged.
- [x] Shared Outcome toggle and stable 44px Signed date area.
- [x] Floating internal mobile header and safe-area-aware sticky offsets; public pages unchanged.
- [x] Layout-only phone cards, filters, stats, button groups and modals; no Queue prices.
- [x] Check 360/390/430 and desktop 1280, outcomes/dates, issued totals; document workbook limits.
- [x] Full tests: 514 passed, 3 skipped (two optional MCP checks and missing 11182 XLSX fixture); build OK, no emails/live writes.
- [x] Committed and published; estimatinghub.lovable.app and estimating.exhibithappy.com serve the exact final script and stylesheet (802c403).

# Phone menu footer and saved collapsed sidebar
- [x] CSS-only open-menu footer: two rows, equal appearance segments, aligned counts and user card, safe-area bottom clearance.
- [x] Verify 360/390/430/900px in four themes, both saved sidebar states, scrolling and unchanged desktop/closed header; 32 open-menu checks and six pre-change comparisons passed.
- [x] Legacy checksums match; 505 tests passed, 12 skipped; build OK. Committed ce79de2 and requested publishing to estimatinghub.lovable.app (deployment confirmation pending).

Workbook phone limitations inspected, not rebuilt: Main (980px), Steelhead Items (880px), Flooring/AV/freight (940px), I&D schedule (1177px), GC (820px) retain wide tables inside their scrolling containers and compact keyboard-oriented fields. Only top-sticky offsets changed on these steps. No requested home screen needed more than layout changes. Browser proofs are in /tmp/browser/mobile-layout: all target screens at 360/390/430, header in four themes at 390/900 before/after scroll and menu layering, 44px Signed date/four-outcome height parity, future/running/finished show process visibility, $113,767.72 and $281,110.17 unchanged, 1280px desktop geometry identical to previous release outside approved Archive/Edit changes.

# Public capacity page update (Dec 30)
- [x] Gantt, List, Calendar order; opens on Gantt at 2 weeks with Openings on; Openings / Projects switch.
- [x] No unassigned work anywhere on the public page; tiles count the jobs shown; signed-in queue unchanged.
- [x] Rep on every job (list column, Projects bars, hover cards, Group by Rep); published copy carries name, role, team and photo only.
- [x] Openings grid, next-opening sentence (always 8 weeks), settings for the two numbers, stale-queue message, "in the office" wording.
- [x] get_openings MCP tool on the same calculation; manifest regenerated.
- [x] New tests in src/test/capacity-openings.test.ts; full suite 539 passed, 12 skipped.
- [x] Planned hours removed from the copy the page downloads (Dec 30, third pass).


# Openings and Projects as one Gantt (Dec 30, second pass)
- [x] One Gantt drawing for both public views and the signed-in queue: solid bars on true dates, no "Pricing days", names left off when they do not fit.
- [x] New openings rule (no job running and no time off; one estimator off per unassigned job), no hours in it; page and get_openings share it.
- [x] Company holidays in Settings > Capacity defaults; New Year's Day 2027 once; due dates, turnaround and planned hours untouched.
- [x] First-day-only sentence with Show, no percentage card, out-of-date message under the title, "By estimator" from the Gantt's days.
- [x] Openings page holds no client, show, rep or pricing type anywhere in its HTML; bars not clickable.
- [x] Tests from section 7 of the spec, including the five-estimator example (Tue Jan 12); browser checks of both views and the signed-in queue.
- [ ] Not published, as asked. The published copy is remade on the first check after publishing (CAPACITY_FORMAT 3).
- [x] The copy the page downloads no longer holds planned hours (see below).

# Calendar on the Gantt's dates, no planned hours in the published copy (Dec 30, third pass)
- [x] Calendar blocks on qSpan in the queue and on the public page; late by the Gantt's rule; holidays shaded like weekends.
- [x] Signed-in daily hours counted from each job's own plan dates; identical before and after (compared across six months on two dates).
- [x] Both calendar notes reworded.
- [x] Planned hours and qPlan data removed from the published copy; CAPACITY_FORMAT 4.
- [x] Tests: same days on Calendar and Gantt, hours unchanged, no planned hours in the copy.
- [ ] Not published, as asked. The saved copy is remade on the first check after publishing.

# Approved past-job import rebuild
- [x] Real 10899/10942 parser fixes and zero-variance acceptance; no live pricing changes.
- [x] Shared browser/server/MCP acceptance, detail correction, rates-review protection and audited clearance.
- [x] Approved dialog: empty, reading, bulk mixed/ready/details, single ready/missing/refused, imported; neutral controls and undo.
- [x] Real-workbook and regression tests: 585 passed, 3 skipped; build OK. All states in light/dark at 1280/1440 and phone; isolated Import, month/year, outcome, missing details and Undo exercised, zero live writes. Stored 11182 and 11200 issued totals unchanged; original XLSX files unavailable for those two.
- [x] Ready to commit only; do not publish.

# Approved importer punchlist (Dec 31)
- [x] Derived-only sign count/area carry and review flag, standard markups, unchanged deal preview.
- [x] Outcome menus, inline Optional, text-based source-note display and GC heading detection.
- [x] Full suite: 591 passed, 3 skipped; build OK. Requested screenshots checked at 1440/1280/390 in light/dark, editable signs and both flags exercised, zero writes. Commit normally; do not publish.

# Approved Archive rebuild (Dec 31)
- [x] Capture baseline client totals, win rates, Comparables and issued totals; inventory all past-summary consumers.
- [x] Stored summaries, paging, browser/MCP lazy details and save protections; 2,000-version opening/search benchmark.
- [x] Canonical filing, incremental name decisions, safe client trigger/sync, admin combine/undo and database tests.
- [x] Approved Archive Clients/All jobs, unfolding, filters, preserved actions, import/name filing states.
- [x] Derived-only Needs a price, source names/copy/show date/booth integrity.
- [x] Full section F suite: 599 passed, 3 skipped; numeric parity, all six screen sizes/themes, isolated database checks and 2,000-version benchmark passed. Commit only; no publish.

## Dec 31: Archive and Import fixes, missing summaries, capacity Gantt
- [x] Missing or unreadable summaries never block; rebuilt by id through a staff-only path; "Summary unavailable" otherwise.
- [x] Check names: Same opens Combine for admins; estimators' Same waits for an admin (migration 0044, additive).
- [x] Phone and all-size Archive/Import fixes; working-day badge, rep without role, estimator column.
- [ ] Not published, as asked.

# Queue grouped list restyle (Dec 31)
- [x] Queue-only markup and container-width styles; preserve all interactions and hours placeholders.
- [x] Check 1440 light / 390 dark; existing suite once: 607 passed, 14 skipped. No new or changed tests; commit without publishing.

# Public capacity availability-judgment removal (Dec 31)
- [x] Remove estimator meter and labels, forecast, team row, open boxes and legends; rename Schedule, keep work bars and all other content.
- [x] Public page checked at 1440 and 390 with all refreshes/writes blocked; Schedule and Projects checked. Existing removal-specific tests updated. Full suite once: 606 passed, 1 obsolete expectation failed, 14 skipped; corrected expectation and reran its file: 10 passed. Build OK; commit only, no publish.

# Five past-job fixes (Dec 31)
- [x] Future Signed allowed across importer/editor/server/connector; preserve informational note.
- [x] Remote import race, Show Not set reset, template/size/show correction, past-only standby pickers.
- [x] Current database editor and guard updated additively; single-job project fields/history, deletion guards preserved.
- [x] Isolated database function check including deleted job; existing suite once; commit without publishing. No browser checks.
- Checks: isolated current-function check passed once, including deleted job/version and immutable issued values. Full suite once: 610 passed, 2 obsolete fixture failures, 14 skipped; explicit filing-year answers corrected those fixtures, their file passed 9/9. Final five-fix regression file passed 5/5. Browser/screenshots skipped as requested.
