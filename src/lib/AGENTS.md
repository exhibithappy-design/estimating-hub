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

- `setTeamStandby` (`team.functions.ts`) is for admins and team leads (`is_team_admin`); `team.server.ts` changes the live team record (guarded on its `updated_at`), the account, and writes one `audit_log` line with tool `Bring in` or `Stand down` under the caller's name. Rules in `team-rules.ts`, tested.
- On standby an account has no `user_roles` row and is banned through the auth admin API (never by editing `auth.users`); brought in, the ban is lifted and the role the record's access names is added. Why: no role means no access and no email, and the ban stops sign-in and ends sessions at their next refresh.
- Stand down is refused while `projects` holds an open show (`active`, `hold`) for that estimator in either data set, and for oneself.
