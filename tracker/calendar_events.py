"""Weekly economic calendars from Forex Factory and CryptoCraft."""
from datetime import datetime

from .util import HttpError, http_json


def parse(rows, source):
    out = []
    for r in rows if isinstance(rows, list) else []:
        try:
            ts = int(datetime.fromisoformat(r["date"]).timestamp())
            out.append({"time": ts, "title": str(r["title"])[:120], "country": str(r.get("country", ""))[:5],
                        "impact": str(r.get("impact", "")), "forecast": str(r.get("forecast", ""))[:20],
                        "previous": str(r.get("previous", ""))[:20], "sources": [source]})
        except (KeyError, TypeError, ValueError):
            continue
    return out


def refresh(cfg, state, now, get=http_json):
    """Update state['calendar'] at most once per refresh window. Keeps old data on failure."""
    cal = state.setdefault("calendar", {"fetched": 0, "events": []})
    if now - cal["fetched"] < cfg["calendar_refresh_hours"] * 3600:
        return cal["events"]
    merged, ok = {}, False
    for c in cfg["calendars"]:
        try:
            events = parse(get(c["url"]), c["source"])
        except HttpError:
            continue
        ok = True
        for e in events:
            key = (e["time"], e["title"], e["country"])
            if key in merged:
                merged[key]["sources"].append(c["source"])
                # The two sites rate impact for different markets; keep the stronger one.
                rank = ["Holiday", "Low", "Medium", "High"]
                if e["impact"] in rank and rank.index(e["impact"]) > (rank.index(merged[key]["impact"]) if merged[key]["impact"] in rank else -1):
                    merged[key]["impact"] = e["impact"]
            else:
                merged[key] = e
    cal["fetched"] = int(now)  # Also after a failure, so a blocked site is not hammered.
    if ok:
        cal["events"] = sorted(merged.values(), key=lambda e: e["time"])
    return cal["events"]


def upcoming(events, now, hours=24, impacts=("High",)):
    return [e for e in events if now <= e["time"] <= now + hours * 3600 and e["impact"] in impacts]
