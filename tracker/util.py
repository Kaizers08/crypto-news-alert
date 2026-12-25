"""Shared helpers: HTTP, JSON files and time. Standard library only."""
import json
import os
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANILA = timezone(timedelta(hours=8))  # The Philippines has no daylight saving time.
USER_AGENT = "Mozilla/5.0 (compatible; crypto-news-tracker/1.0)"
MAX_BYTES = 12_000_000


class HttpError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def http(url, data=None, headers=None, timeout=20, retries=1):
    """Return the response body. Never puts the URL's query or any header in an error."""
    host = url.split("/")[2] if "://" in url else url
    body = json.dumps(data).encode() if data is not None else None
    head = {"User-Agent": USER_AGENT, **(headers or {})}
    if body is not None:
        head.setdefault("Content-Type", "application/json")
    for attempt in range(retries + 1):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, body, head), timeout=timeout) as r:
                raw = r.read(MAX_BYTES + 1)
            if len(raw) > MAX_BYTES:
                raise HttpError(0, f"{host}: response too large")
            return raw
        except urllib.error.HTTPError as e:
            if e.code < 500 or attempt == retries:
                raise HttpError(e.code, f"{host}: HTTP {e.code}") from None
        except (OSError, ValueError) as e:
            if attempt == retries:
                raise HttpError(0, f"{host}: {type(e).__name__}") from None
        time.sleep(1 + attempt)


def http_json(url, **kw):
    try:
        return json.loads(http(url, **kw))
    except ValueError:
        raise HttpError(0, "invalid JSON") from None


def load(path, default):
    try:
        return json.loads(Path(path).read_text("utf-8"))
    except FileNotFoundError:
        return default


def save(path, value, compact=False):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    if compact:
        text = json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    else:
        text = json.dumps(value, ensure_ascii=False, indent=1)
    tmp.write_text(text + "\n", "utf-8", newline="\n")
    os.replace(tmp, path)


def day(ts):
    """Calendar day in Manila."""
    return datetime.fromtimestamp(ts, MANILA).strftime("%Y-%m-%d")


def config():
    return load(ROOT / "config.json", None)
