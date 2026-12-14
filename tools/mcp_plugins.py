#!/usr/bin/env python3
"""Reads the Claude plugin files in public/downloads/ and writes what the MCP overview page
shows about them (src/lib/mcp-overview/plugins.json). Run after replacing or adding a plugin
file; the files themselves are served as they are, never rebuilt here."""
import hashlib, json, pathlib, re, zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "public" / "downloads"
OUT = ROOT / "src" / "lib" / "mcp-overview" / "plugins.json"
# Everyone's plugin first, then the rest by name.
ORDER = {"estimating-hub": 0}


def front(text):
    m = re.match(r"---\n(.*?)\n---\n", text, re.S)
    out = {}
    for line in (m.group(1) if m else "").splitlines():
        key, _, value = line.partition(":")
        out[key.strip()] = value.strip()
    return out


def plugin(path):
    raw = path.read_bytes()
    z = zipfile.ZipFile(path)
    meta = json.loads(z.read(".claude-plugin/plugin.json"))
    readme = z.read("README.md").decode()
    version = re.search(r"^Version ([\d.]+), (\d{4}-\d{2}-\d{2})", readme, re.M)
    who = re.search(r"^For: (.+)$", readme, re.M)
    rows = {}
    for line in readme.splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if line.startswith("|") and len(cells) == 3 and cells[0] not in ("Skill", "---"):
            rows[cells[0]] = cells
    skills = []
    for name, (_, what, tools) in rows.items():
        text = z.read(f"skills/{name}/SKILL.md").decode()
        title = re.search(r"^# (.+)$", text, re.M)
        skills.append({
            "name": name,
            "title": title.group(1).strip() if title else name,
            "what": what,
            "tools": [] if tools == "none" else [t.strip() for t in tools.split(",")],
            "asks": re.findall(r'"([^"]+)"', front(text).get("description", ""))[:3],
        })
    on_disk = sorted(n.split("/")[1] for n in z.namelist() if re.fullmatch(r"skills/[^/]+/SKILL\.md", n))
    if on_disk != sorted(rows):
        raise SystemExit(f"{path.name}: README lists {sorted(rows)}, the file holds {on_disk}")
    return {
        "name": meta["name"],
        "version": meta["version"],
        "date": version.group(2) if version else "",
        "description": meta["description"],
        "for": who.group(1).strip() if who else "",
        "file": path.name,
        "bytes": len(raw),
        "sha256": hashlib.sha256(raw).hexdigest(),
        "skills": skills,
    }


plugins = sorted((plugin(p) for p in SRC.glob("*.plugin")), key=lambda p: (ORDER.get(p["name"], 1), p["name"]))
OUT.write_text(json.dumps(plugins, indent=2, ensure_ascii=False) + "\n")
print(f"{len(plugins)} plugins, {sum(len(p['skills']) for p in plugins)} skills -> {OUT.relative_to(ROOT)}")
