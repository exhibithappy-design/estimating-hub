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
