"""Writes the phone and tablet section at the end of public/legacy/hub-4.css.

Alex, Dec 13 2026: below 821 px no text under 14 px and no tap target under 40 px, and the
desktop stays exactly as it is. The text part is worked out from the stylesheets themselves:
every rule that sets a size under 14 px gets the same selector again at 14 px, inside the
phone and tablet query. Rules listed in KEEP stay small because their text sits inside a
fixed-size drawing (count badges, avatar initials, the Gantt, the calendar, document previews).
The hand-written part (HAND) holds the tap targets and the fixes found in the audit.
Run it again after changing a text size in a legacy stylesheet, then tools/legacy_checksums.py.
"""
import pathlib, re

ROOT = pathlib.Path(__file__).resolve().parent.parent / "public" / "legacy"
START = "/* ===== Phone and tablet: written by tools/phone_css.py, do not edit by hand ===== */"
END = "/* ===== end phone and tablet ===== */"
LIMIT = 820
MIN = 14

# Selectors whose text stays as drawn (see the note above).
KEEP = re.compile(r"\.nb\b|\.icbn\b|\.sumtag\b|\.qg[mdh]\b|\.qgout|\.gmonths|\.gdrow|\.glab|\.qcg|\.qchip|\.qcdow|\.qcb\b|\.calg|\.tlstrip|\.tlmo\b|\.tlhc|\.dscale")

HAND = (pathlib.Path(__file__).resolve().parent / "phone_hand.css").read_text()


def strip_comments(s):
    return re.sub(r"/\*.*?\*/", "", s, flags=re.S)


def blocks(s):
    i, n = 0, len(s)
    while i < n:
        j = s.find("{", i)
        if j < 0:
            break
        depth, k = 1, j + 1
        while k < n and depth:
            depth += {"{": 1, "}": -1}.get(s[k], 0)
            k += 1
        yield s[i:j].strip(), s[j + 1 : k - 1]
        i = k


def rules(css):
    for pre, body in blocks(strip_comments(css)):
        if pre.startswith("@media"):
            for inner, inner_body in blocks(body):
                if not inner.startswith("@"):
                    yield pre, inner, inner_body
        elif not pre.startswith("@"):
            yield None, pre, body


def size(body):
    found = None
    for decl in body.split(";"):
        if ":" not in decl:
            continue
        prop, val = (x.strip() for x in decl.split(":", 1))
        if prop.lower() == "font-size":
            m = re.fullmatch(r"([\d.]+)px(\s*!important)?", val)
            found = (float(m.group(1)), bool(m.group(2))) if m else None
        elif prop.lower() == "font":
            m = re.search(r"(?<![\w.-])([\d.]+)px", val)
            found = (float(m.group(1)), False) if m else found
    return found


def text_rules():
    wide, narrow = [], {}
    for name in ("hub-2.css", "hub-3.css", "hub-4.css"):
        css = (ROOT / name).read_text()
        if name == "hub-4.css" and START in css:
            css = css[: css.index(START)]
        css = re.sub(r"url\(data:[^)]*\)", "url(x)", css)
        for media, selector, body in rules(css):
            found = size(body)
            if not found or found[0] >= MIN:
                continue
            selectors = [s.strip() for s in selector.split(",")]
            selectors = [s for s in selectors if s and not KEEP.search(s)]
            if not selectors:
                continue
            rule = ",".join(selectors) + "{font-size:%dpx%s}" % (MIN, "!important" if found[1] else "")
            width = None
            if media:
                m = re.fullmatch(r"@media\s*\(max-width:\s*(\d+)px\)", media)
                if not m:
                    continue
                width = int(m.group(1))
            if width is None or width >= LIMIT:
                wide.append(rule)
            else:
                narrow.setdefault(width, []).append(rule)
    out = ["@media (max-width:%dpx){" % LIMIT, *dict.fromkeys(wide), "}"]
    for width in sorted(narrow, reverse=True):
        out += ["@media (max-width:%dpx){" % width, *dict.fromkeys(narrow[width]), "}"]
    return "\n".join(out)


def main():
    path = ROOT / "hub-4.css"
    css = path.read_text()
    # Rules written after the section (they must win over it) are kept where they are.
    tail = ""
    if START in css:
        if END in css:
            tail = css[css.index(END) + len(END) :].lstrip("\n")
        css = css[: css.index(START)].rstrip("\n") + "\n"
    elif not css.endswith("\n"):
        css += "\n"
    section = "\n".join([START, text_rules(), HAND.strip("\n"), END]) + "\n"
    path.write_text(css + section + tail)
    print("phone and tablet section:", len(section), "bytes")


main()
