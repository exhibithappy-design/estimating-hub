"""Render the read-only V25_REPORT_PATH JSON produced by the V2.5 Vitest check.
No workbook, app data, credentials or rate sheets are committed by this tool.
Usage: python3 tools/v25_report.py /tmp/v25-report.json /mnt/documents/10534-reconciliation.md
"""
import json
import sys
from pathlib import Path

def money(value):
    return f"${value:,.2f}"

def clean(value):
    return str(value).replace('|', '\\|').replace('\n', ' ')

reports = json.loads(Path(sys.argv[1]).read_text())
out = ["# Job 10534 — Step 1 reconciliation", "",
       "Read-only analysis of the original and R1 V2.5 workbooks. No project has been imported, no notification or email has been sent, and nothing has been published.", "",
       "## Result", "",
       "R1 matches all nine category totals, subtotal, discounts, tax and total investment to the cent. The original is $4,392.96 higher when the preserved inputs run through the current Hub engine; the difference is explained below, not hidden by an adjustment.", "",
       "Amounts below are after category discounts; the Subtotal already includes those discounts. Discounts are shown separately for reconciliation and must not be subtracted again. Differences are calculated before rounding each displayed amount to cents. Because Excel preserves fractions of cents, adding the rounded category displays can differ from the rounded subtotal by a cent.", "",
       "## Job and revision identity", "",
       "Both files belong to one project, job **10534**. The unmarked file is version 1; R1 is version 2. The V2.5 PO# field is the job number, not a client purchase order.", ""]
for report in reports:
    d = report['details']
    out += [f"### Version {report['version']} — {clean(report['filename'])}", "",
            "| Detail | Found |", "|---|---|",
            f"| Job number | {d['jobNumber']} |", f"| Client | {clean(d['client'])} |",
            f"| Show | {clean(d['show'])} |", f"| Booth | {d['width']} × {d['depth']} ft |",
            f"| City | {clean(d['city'])} |", f"| Venue | {clean(d['venue'])} |",
            f"| Show dates | {clean(d['showDates'])} |",
            f"| Priced date | {d['pricedDate']} — January 2026 |",
            f"| Brand rep | {clean(d['brandRep'])} |",
            f"| Estimator | {clean(d['estimator']) or 'Not explicitly named in workbook fields'} |",
            f"| Excel last editor | {clean(d.get('fileLastEditor', '')) or 'Not available'} (not assumed to be the assigned estimator) |",
            f"| File modified | {clean(d.get('fileModifiedDate',''))} |",
            f"| Separate client PO | {clean(d['clientPO']) or 'None found'} |", "",
            "Milestones:", ""]
    for m in d['milestones']:
        out += [f"- {clean(m['name'])}: {m['date'] or 'not supplied'}. {clean(m['notes'])}"]
    out += ["", "Proposal Expiration is September 17, 2025 in both files. It is stale and is not used as the priced date.", "", "Main-tab notes retained:", ""]
    for note in d['notes']:
        out += [f"- {note['cell']}: {clean(note['text'])}"]
    out += ["", "### Category reconciliation", "",
            "| Category | Workbook | Hub engine | Hub − workbook |", "|---|---:|---:|---:|"]
    for row in report['categories']:
        out += [f"| {row['category']} | {money(row['workbook'])} | {money(row['hub'])} | {money(row['difference'])} |"]
    out += ["", "### Every unmapped or not-fully-representable field/rule", "",
            "All priced item, material, quote, furniture, flooring, transportation, graphics and I&D lines have a mapped price path for these two files. The following are the remaining field/rule gaps:", "",
            "| Sheet | Cell | Field or rule | Reason |", "|---|---|---|---|"]
    for issue in report['unmapped']:
        out += [f"| {clean(issue['sheet'])} | {issue['cell'] or '—'} | {clean(issue['line'])} | {clean(issue['reason'])} |"]
    out += ["", "### Every Hub line/subtotal more than $1 from its workbook total", ""]
    if report['lineDifferences']:
        out += ["| Sheet | Cell | Line | Workbook | Hub | Difference |", "|---|---|---|---:|---:|---:|"]
        for row in report['lineDifferences']:
            out += [f"| {clean(row['sheet'])} | {row['cell']} | {clean(row['name'])} | {money(row['workbook'])} | {money(row['hub'])} | {money(row['difference'])} |"]
    else:
        out += ["None. All mapped quoted-price lines/subtotals agree within $1, and all category totals match to the cent."]
    out += [""]
out += ["## Why the original differs", "",
        "1. **Onsite subtotal — Rental Labor!G14.** The original formula is `SUM(AS7:AS18)`. It leaves out AS4 (ST days, $2,400) and AS5 (OT days, $2,880). The Hub includes both entered day lines, resulting in $8,144.00 rather than $2,864.00: **+$5,280.00**. R1 includes the ST/OT lines in its subtotal, so R1 has no such difference.", "",
        "2. **Rental ODC — Rental Misc!F74.** The extra onsite $5,280 raises the ODC price by 4%, or **+$211.20**. That is a consequence of the first difference, not another imported item.", "",
        "3. **20% rental discount.** ($5,280.00 + $211.20) × 80% = **$4,392.96** extra after discount. Rental is not taxed, so the investment difference remains **$4,392.96**. No balancing line or category-total override was inserted.", "",
        "## Historical ODC cost caveat (both versions)", "",
        "The files use 2% ODC cost at a markup of 2, then subtract $0.01 from retail. The current Hub uses 4% ODC cost at markup 1, then subtracts $0.01 from retail. These produce the same retail when their inputs agree, but different cost/margin. R1 matching the proposal does not mean its historical costs/margins match. Both source rules and source amounts are retained; this remains an import-review item before the saving workflow is built.", "",
        "## Source line overrides and lookup errors", "",
        "The take-off's SH - Items lookup table is not the pricing authority for these files. Rental Item Price references the embedded NewDic table and also contains hand-entered D/F/G/H amounts. Those explicit historical line totals are retained as line-only effective-rate overrides, with all original quantities and cells preserved. No invented inventory rate replaces an error, and no Proposal PDF/category total is fed back into the engine.", "",
        "This matters for radius frames, the door frame and demo cabinets: some hand-entered extended totals do not equal quantity multiplied by the nearby entered price. They are retained as the workbook actually priced them, not silently multiplied again. Source formulas, dimensions, notes and reference cells remain available alongside the mapped fields.", "",
        "## Scope and confirmation gate", "",
        "Only the parser, in-memory frozen-card mapping, reconciliation and tests were added. No import screen, saved project, rate-card record, public page, MCP tool or repricing flow was added. Steps 2–4 are held for Alex's confirmation. The original aggregation difference and historical ODC cost/margin behavior must stay visible rather than being silently corrected."]
Path(sys.argv[2]).parent.mkdir(parents=True, exist_ok=True)
Path(sys.argv[2]).write_text('\n'.join(out)+'\n')
print(sys.argv[2])
