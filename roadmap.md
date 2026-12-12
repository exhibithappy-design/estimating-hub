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
- [ ] Publish, so the published site gets the fix (until then it cannot save contacts, team or settings, or delete anything).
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
- [ ] Sender shown as @exhibithappy.com instead of @notify.exhibithappy.com: waits on Alex switching that option on in the email domain setup.
- [ ] Publish and confirm custom auth email activation (no messages sent during setup).
- [ ] Earlier sign-in request remains separate: change-password form, preview-only bypass with notice, forgot-password link, staff test-password invalidation, Alex-only set-password email and persistence check.
