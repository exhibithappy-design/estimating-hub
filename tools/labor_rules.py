"""Builds labor-rules.json, the text Chip reads for the I&D "Check with Chip" button.

Sources (the same two files the I&D step links): the Union holidays 2026 PDF and the Nth Degree
2027 workbook (all six tabs). Run it whenever either file is replaced, then upload the result to
the private `reference` bucket as `labor-rules.json`:

    python3 tools/labor_rules.py <holidays.pdf> <workbook.xlsx> <out.json>

Nothing here is retyped: the PDF grid is read by position (an X belongs to the holiday whose
heading sits above it), the workbook cell by cell.
"""
import json, re, sys
import openpyxl, pypdf

pdf_path, xlsx_path, out_path = sys.argv[1:4]
clean = lambda v: re.sub(r"[ \t]*\n[ \t]*", " / ", str(v).strip()) if v is not None else ""


def pdf_grid(path, workbook):
    reader, items = pypdf.PdfReader(path), []
    for page_no, page in enumerate(reader.pages):
        def visit(text, cm, tm, fd, fs, page_no=page_no):
            if text.strip():
                items.append((page_no, round(tm[4], 1), round(tm[5], 1), text.strip(), abs(tm[1]) > 1))
        page.extract_text(visitor_text=visit)
    heads = [(x, t) for p, x, y, t, rot in items if p == 0 and rot and y == 489.0]
    assert len(heads) == 27, len(heads)
    rows = {}
    for p, x, y, t, rot in items:
        if p == 0 and not rot and y < 485:
            # a city whose name wraps sits a fraction above its own row
            near = next((k for k in rows if abs(k - y) < 1), y)
            rows.setdefault(near, []).append((x, t))
    cities, notes = [], []
    for y in sorted(rows, reverse=True):
        cells = sorted(rows[y])
        first = cells[0]
        packed = re.match(r"^(.*?)((?: +[Xx]\*?)+) +ST\b(.*)$", first[1]) if first[0] < 60 else None
        if packed and not first[1].startswith("*"):
            # four rows come out of the PDF as one run of text, their columns lost: the count
            # is kept here and the holidays are taken from the workbook's copy of the same row
            cities.append({"city": packed.group(1).strip(), "holidays": None, "count": len(packed.group(2).split()), "rest": "ST" + packed.group(3)})
            continue
        if first[0] > 60 or not any(t.upper() == "X" or t in ("ST", "OT") for _, t in cells[1:]):
            notes.append(" ".join(t for _, t in cells))
            continue
        marks = []
        for x, t in cells[1:]:
            if t.upper().startswith("X") and x < 470:
                name = min(heads, key=lambda h: abs(h[0] - (x + 7)))
                assert abs(name[0] - (x + 7)) < 4, (first, x)
                marks.append(name[1] + ("**" if "*" in t else ""))
        rest = [t for x, t in cells[1:] if x >= 470]
        cities.append({"city": first[1], "holidays": marks, "rest": " ".join(rest)})
    notes += [t for p, x, y, t, rot in items if p > 0]
    fix = {"News Years Eve": "New Year's Eve", "News Years Day": "New Year's Day"}
    for c in cities:
        if c["holidays"] is None:
            twin = next(w for w in workbook["cities"] if w["city"].split("*")[0].strip() == c["city"].split("*")[0].strip())
            assert len(twin["holidays"]) == c.pop("count"), c["city"]
            c["holidays"], c["read"] = twin["holidays"], "columns unreadable in the PDF; same count as the workbook's Union Holidays tab, whose list is used"
        c["holidays"] = [fix.get(h, h) for h in c["holidays"]]
    return {"cities": cities, "notes": [n for n in notes if len(n) > 12]}


def sheet(ws):
    return [[clean(c) for c in row] for row in ws.iter_rows(values_only=True) if any(c is not None for c in row)]


def table(rows, head_at):
    head, out = rows[head_at], []
    for row in rows[head_at + 1:]:
        cells = {head[i] or f"col{i}": v for i, v in enumerate(row) if v}
        if cells:
            out.append(cells)
    return out


wb = openpyxl.load_workbook(xlsx_path, data_only=True)
uh = sheet(wb["Union Holidays"])
head = uh[3]
grid = {"cities": [], "notes": []}
for row in uh[4:]:
    marks = [head[i] + ("**" if "*" in row[i] else "") for i in range(1, 27) if row[i].startswith("●")]
    rest = " ".join(f"{head[i]}: {row[i]}" if i >= 30 else row[i] for i in range(27, 34) if row[i])
    if marks or rest:
        grid["cities"].append({"city": row[0], "holidays": marks, "rest": rest})
    else:
        grid["notes"].append(row[0])

dom, intl, tax = sheet(wb["Domestic Selling Conditions"]), sheet(wb["Int'l Selling Conditions"]), sheet(wb["Sales Tax"])
dom_head = next(i for i, r in enumerate(dom) if r[0] == "City / Market")
# the domestic heading is two rows: the second names the ST / OT / DT columns
dom[dom_head] = [a or b for a, b in zip(dom[dom_head], dom[dom_head + 1])] if not dom[dom_head + 1][0] else dom[dom_head]
intl_head = next(i for i, r in enumerate(intl) if r[0].startswith("City"))
tax_head = next(i for i, r in enumerate(tax) if r[0] == "Group")
out = {
    "sources": {"h26": "Union holidays 2026", "nth": "Nth Degree selling conditions 2027"},
    "holidays2026": pdf_grid(pdf_path, grid),
    "holidays2027": grid,
    "canadian2027": sheet(wb["Canadian Holidays"])[2:],
    "rates2027": sheet(wb["Labor Rates 2027"]),
    "domestic": {"intro": [r[0] for r in dom[:dom_head]], "rows": table(dom, dom_head)},
    "international": {"intro": [r[0] for r in intl[:intl_head]], "rows": table(intl, intl_head)},
    "tax": {"intro": [r[0] for r in tax[:tax_head]], "rows": table(tax, tax_head)},
}
json.dump(out, open(out_path, "w"), ensure_ascii=False, separators=(",", ":"))
print(len(json.dumps(out)), "bytes;", len(out["holidays2026"]["cities"]), "cities in the PDF,", len(grid["cities"]), "in the workbook")
