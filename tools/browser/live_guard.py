"""Keeps a browser check away from live data.

Rule (Alex, Dec 12 2026): test scripts never touch live data. Every script that drives the app
calls guard_live(page) before goto. Any request that would write to the database or to file
storage is let through only when it names the sample data set; everything else is stopped
before it leaves the browser and listed in `blocked`. Clean up afterwards only the rows whose
ids are in `sent` (what this check itself created).
"""
import json
from urllib.parse import urlparse, parse_qs

READS = {"GET", "HEAD", "OPTIONS"}


def _table(url):
    path = urlparse(url).path
    return path.split("/v1/", 1)[-1]


def _is_sample(request):
    query = parse_qs(urlparse(request.url).query)
    if query.get("dataset") == ["eq.sample"]:
        return True
    try:
        body = json.loads(request.post_data or "null")
    except Exception:
        return False
    rows = body if isinstance(body, list) else [body]
    return bool(rows) and all(isinstance(r, dict) and r.get("dataset") == "sample" for r in rows)


async def guard_live(page, sent=None, blocked=None):
    """Returns (sent, blocked): lists of (method, table, url, body) for writes let through and stopped."""
    sent = [] if sent is None else sent
    blocked = [] if blocked is None else blocked

    async def handle(route):
        request = route.request
        if request.method in READS:
            return await route.fallback()
        entry = (request.method, _table(request.url), request.url, request.post_data or "")
        if _is_sample(request):
            sent.append(entry)
            return await route.fallback()
        blocked.append(entry)
        await route.abort()

    await page.route("**/rest/v1/**", handle)
    await page.route("**/storage/v1/**", handle)
    return sent, blocked
