# Shared controls, past-job renders, version menus and 30-day restore
- [x] Shared calendar from Workbook Setup/I&D everywhere dates are selected; Today/Clear, portal panels, dropdown-first Escape, centered windows, monochrome outcome order and stable black buttons.
- [x] Field-specific people lists preserved, including Queue and job-team choices; no native date/select controls in checked signed-in screens. X/Escape checked on new/import/clone/edit/transcript/queue/versions/rates/confirmation windows.
- [x] Start-new and Edit past job windows match approved layout; current-rate new-project construction and source immutability covered by tests.
- [x] Render-only upload/replace/remove path, version menus, conditional deletion warnings, exact-number whole-job confirmation and Recently deleted restore.
- [x] Protected 30-day tombstones hidden from app/MCP/metrics, live-update removal even with unsaved edits, preserved history, rooms offline until republish, daily bounded expiration cleanup.
- [x] Isolated estimator browser: delete/restore an exact copy of 11182 R5 at $113,767.72; live version room warning and restore offline; render survives reload with issued values unchanged. No live record writes or emails.
- [x] Desktop checks at 1280/1440 in light/dark/dual; real Flowhub $109,140.44 and Salto/11182 parser regressions, 131 sample versions unchanged; live MCP issued-value reads checked separately.
- [x] Final release tests: 506 passed; optional MCP read check passed separately. Legacy checksums and build OK.
- [x] Committed and published; estimatinghub.lovable.app and estimating.exhibithappy.com both serve the final release and newer app bundle; unsigned management/cleanup calls are refused.

Verification boundary: destructive and render-save checks used isolated copies, not real live jobs. The new-project live save was not performed; construction, source immutability and required fields were tested. Windows synced-folder uploads still require a real Windows device check.
