"""Download and parse the news feeds."""
import hashlib
import html
import re
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import urlsplit

from .util import HttpError, http

MAX_AGE = 48 * 3600


def clean(text, limit):
    text = html.unescape(re.sub(r"<[^>]*>", " ", html.unescape(text or "")))
    text = re.sub(r"\s+", " ", text).strip()
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


def parse_date(text):
    text = (text or "").strip()
    try:
        d = parsedate_to_datetime(text)
    except (TypeError, ValueError):
        try:
            d = datetime.fromisoformat(text.replace("Z", "+00:00"))
        except ValueError:
            return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=timezone.utc)
    return d.timestamp()


def parse_feed(raw, feed, now):
    """Items without a usable title, web link or date are dropped, not guessed."""
    out = []
    for node in ET.fromstring(raw).iter("item"):
        title = clean(node.findtext("title"), 220)
        link = (node.findtext("link") or "").strip()
        ts = parse_date(node.findtext("pubDate"))
        parts = urlsplit(link)
        if not title or parts.scheme not in ("http", "https") or ts is None or now - ts > MAX_AGE:
            continue
        key = f"{parts.netloc}{parts.path}".rstrip("/").lower()
        out.append({
            "id": hashlib.sha256(key.encode()).hexdigest()[:12],
            "title": title,
            "summary": clean(node.findtext("description"), 300),
            "link": link,
            "source": feed["source"],
            "official": bool(feed.get("official")),
            "time": int(min(ts, now)),
        })
    return out


def fetch_all(feeds, now, get=http):
    """Return (items, status). One broken feed never stops the others."""
    def one(feed):
        try:
            items = parse_feed(get(feed["url"]), feed, now)
            return items, {"source": feed["source"], "ok": True, "count": len(items)}
        except (HttpError, ET.ParseError) as e:
            return [], {"source": feed["source"], "ok": False, "error": str(e)[:120]}

    with ThreadPoolExecutor(8) as pool:
        results = list(pool.map(one, feeds))
    seen, items = set(), []
    for group, _ in results:
        for item in group:
            if item["id"] not in seen:
                seen.add(item["id"])
                items.append(item)
    return sorted(items, key=lambda i: i["time"]), [s for _, s in results]
