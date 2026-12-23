# Device push

- Push uses a separate `/device-push/` messaging scope with no fetch handler, keeping the app-shell worker untouched. Why: one worker must not replace the other.
- Device functions require staff auth and user-scoped RLS; subscription endpoints are allowlisted push services. Why: own-device management must not become an arbitrary network sender.
- Push signing is derived from the managed `PUSH_SIGNING_SEED` through Web Crypto and a Worker-compatible P-256 library; never expose private keys or endpoints in logs. Why: subscriptions and signing keys are private.
- The five existing live email events queue push independently of email holds; push choices default off, delivery keys are unique per device/event, retries are claimed atomically and recheck roles/preferences. Why: alerts must not duplicate or reach an opted-out person.
- Push payloads contain show/client and an allowlisted app target, never prices or internal reasons. Why: lock screens are not authenticated app screens.

- The hourly `device-push-retry` managed schedule calls the signed public retry handler; events also retry due records. Why: closed apps need retries without browser timers, bounded to five attempts and one-day expiry.

# BambooHR sync

- `bamboo.server.ts` reads the employee directory and approved requests through the BambooHR connection's gateway, then applies `planSync` (`bamboo-rules.ts`, tested). Everything is read before anything is written; any failed read changes nothing, marks `sync_state` failed and tells admins once per run of failures. Why: a broken answer must never read as "everything was cancelled".
- Only the request id, dates and amount of Hub team members (matched by work email) are kept; never the time-off type, notes or other employees. Why: sick leave is health information.
- Removal applies only to synced rows that touch the asked-for window (7 days back, 120 ahead). Each add, change and removal is written to `audit_log` with tool `BambooHR sync`. Status lives in `sync_state`, not `settings`. Why: an hourly status write must not fill the audit log.
- Runs from the managed hourly schedule `bamboohr-time-off-sync` (`/api/public/jobs/bamboo-sync`) and the admin-only `syncBambooNow`.

# Standby (Bring in / Stand down)

- `setTeamStandby` (`team.functions.ts`) is for admins and team leads (`is_team_admin`); `team.server.ts` changes the live team record (guarded on its `updated_at`) and writes one `audit_log` line with tool `Bring in` or `Stand down` under the caller's name. Rules in `team-rules.ts`, tested.
- It never touches the account, role or sign-in (Alex, Dec 14 2026). Why: standby is about estimating only; the standby person signs in as an admin either way.
- Stand down is refused while `projects` holds an open show (`active`, `hold`) for that estimator in either data set.

# ExhibitForce inventory sync

- `exhibitforce.server.ts` downloads the export from `EXHIBITFORCE_INVENTORY_URL`, reads it with SheetJS and applies `exhibitforce-rules.ts` (tested). Everything is read and checked before anything is written; a failed check (download, token, file, headings, over 10% fewer items) changes nothing, marks `sync_state` key `exhibitforce` failed and tells admins once. Why: a bad download must never wipe inventory.
- The link carries a token: read it from the environment inside the handler, never log it, the response, or a fetch error's own message. Why: the repository is public.
- Non-price fields and new items are written into the latest published rate card in place and into the draft; a cost or retail change on an existing item inserts a new published version instead (`meta.ef`, note listing each change) and leaves the published card alone. ExhibitForce's price wins, a $0 included (Alex, Dec 22 2026). Why: issued versions keep their rate card.
- Never written by the sync: `hrs`, anything else the Hub added to an item, `proposal_names`. Items missing from the export are kept with `gone: true`, never removed. Why: older versions price from them.
- One `audit_log` row per sync with tool `ExhibitForce sync`; the last good file is kept as `exhibitforce/last-good.xls` (private bucket, server only).
- Runs from the managed schedule `exhibitforce-inventory-sync` (`0 12-14 * * 1` UTC, `/api/public/jobs/exhibitforce-sync`): `efDue` acts only at 5:00 AM Pacific and once an hour later after a failure. Also the admin-only `syncInventoryNow`.

# Capacity page refresh

- `capacity-page-refresh` runs hourly at :23. Between runs `capacityCheck` (no sign-in, returns no Hub data) rebuilds only when the database's stale stamp is newer than the last rebuild: the app asks 20 seconds after its last live save, the public page asks when it opens and about once a minute while showing. `refreshCapacityNow` is the admin's Refresh now. Why: no every-minute job, and a change still shows within a minute with no app tab open.

# Chip's labor rules check

- `/api/labor-rules` is staff only, counts as one of the person's 60 Chip questions an hour and logs to `chip_usage` (kind `labor-rules`) without the schedule or the answer. One model call per check, read to its end.
- The sheets' text is `labor-rules.json` in the private `reference` bucket, written by `tools/labor_rules.py` from the Union holidays 2026 PDF and the Nth Degree 2027 workbook; run the tool and upload again whenever either file is replaced. Never commit the file or paste sheet text into code. Why: they hold a vendor's rates and the repository is public.
- Holiday dates and weekdays are worked out in code (`labor-rules-prompt.ts`) and handed to the model; `cleanReview` (`labor-rules.ts`) drops any suggested change that names a day off the schedule or a number the I&D table cannot hold. Why: the model must never be trusted with date arithmetic or with what gets applied.
