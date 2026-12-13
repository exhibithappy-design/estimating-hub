"""Rewrites public/legacy/checksums.json from the files as they are now.

Run after every edit to a file in public/legacy/ (Alex, Dec 13 2026): the record lists each
file's size and the first 16 characters of its SHA-256, in the order it already has.
"""
import hashlib, json, pathlib

root = pathlib.Path(__file__).resolve().parent.parent / "public" / "legacy"
record = json.loads((root / "checksums.json").read_text())
for entry in record:
    data = (root / entry["file"]).read_bytes()
    entry["bytes"] = len(data)
    entry["sha256_16"] = hashlib.sha256(data).hexdigest()[:16]
(root / "checksums.json").write_text(json.dumps(record, indent=1))
for entry in record:
    print(entry["file"], entry["bytes"], entry["sha256_16"])
