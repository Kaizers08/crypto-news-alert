"""Weekly economic calendars from Forex Factory and CryptoCraft, and the big news that moves crypto."""
import re
from datetime import datetime

from .util import MANILA, HttpError, http_json, load, ROOT

# CPI, the jobs report and the Fed decision have official dates and a measured effect (tools/study_news.py).
KINDS = {"cpi": re.compile(r"\bCPI\b"), "jobs": re.compile(r"Non-Farm Employment Change|^Unemployment Rate|Average Hourly Earnings"),
         "fed": re.compile(r"Federal Funds Rate|FOMC (Statement|Press Conference|Economic Projections)")}
BEFORE = 1800  # Staying out starts half an hour before.


def parse(rows, source):
    out = []
    for r in rows if isinstance(rows, list) else []:
        try:
            ts = int(datetime.fromisoformat(r["date"]).timestamp())
            out.append({"time": ts, "title": str(r["title"])[:120], "country": str(r.get("country", ""))[:5],
                        "impact": str(r.get("impact", "")), "forecast": str(r.get("forecast", ""))[:20],
                        "previous": str(r.get("previous", ""))[:20], "sources": [source],
                        "high": [source] if r.get("impact") == "High" else []})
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
                merged[key]["high"] += e["high"]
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


def kind_of(e):
    return next((k for k, r in KINDS.items() if e["country"] == "USD" and r.search(e["title"])), None)


def big_news(events, now, known=None, days=45):
    """What can shake crypto, soonest first: the official dates, corrected by the weekly calendar, and whatever else that calendar rates high."""
    known = known if known is not None else load(ROOT / "news_events.json", {"kinds": {}, "events": []})
    found, rest = {}, {}
    for e in events:
        kind = kind_of(e)
        if kind and kind in known["kinds"]:
            # The parts of one release share a time. The Fed's press conference follows half an hour later.
            key = next((k for k in found if k[0] == kind and abs(k[1] - e["time"]) <= 3 * 3600), (kind, e["time"]))
            found.setdefault(key, []).append(e)
        elif e.get("high") and (e["country"] == "USD" or "CryptoCraft" in e["high"]):
            rest.setdefault((e["time"], e["country"]), []).append(e)
    out = []

    def add(time, kind, parts):
        k = known["kinds"].get(kind)
        main = next((p for p in parts if p["forecast"] or p["previous"]), None)
        row = {"time": time, "kind": kind, "name": k["name"] if k else ", ".join(p["title"] for p in parts[:2]) + f" ({parts[0]['country']})",
               "figures": main and {"title": main["title"], "forecast": main["forecast"], "previous": main["previous"]},
               "crypto": bool(k) or any("CryptoCraft" in p["high"] for p in parts)}
        if k:
            row.update({"from": time - BEFORE, "until": time + k["calm"] * 60})
        out.append(row)

    for (kind, _), parts in found.items():
        # Some months have a second, minor CPI entry. Only a release that one of the calendars rates high counts.
        if any(p["impact"] == "High" for p in parts):
            add(min(p["time"] for p in parts), kind, parts)
    for time, kind in known["events"]:
        if not any(r["kind"] == kind and abs(r["time"] - time) < 10 * 86400 for r in out):
            add(time, kind, [])
    for (time, _), parts in rest.items():
        add(time, None, parts)
    return sorted((r for r in out if r.get("until", r["time"] + 3600) > now and r["time"] < now + days * 86400), key=lambda r: r["time"])


def clock(t):
    return datetime.fromtimestamp(t, MANILA).strftime("%I:%M %p").lstrip("0")


def news_alerts(news, log, known, now):
    """One alert the day before, sent between 8 AM and 10 PM, and one in the last 75 minutes. Only for what is known to move crypto."""
    log[:] = [a for a in log if now - a["time"] < 30 * 86400]
    done, out = {(a["key"], a["stage"]) for a in log}, []
    hour = datetime.fromtimestamp(now, MANILA).hour
    for r in news:
        left, key = r["time"] - now, f"{r['kind'] or r['name']}|{datetime.fromtimestamp(r['time'], MANILA):%Y-%m-%d}"
        stage = "soon" if 0 < left <= 75 * 60 else "day" if 75 * 60 < left <= 86400 and 8 <= hour < 22 else None
        if not r["crypto"] or not stage or (key, stage) in done:
            continue
        k = known["kinds"].get(r["kind"])
        date = datetime.fromtimestamp(r["time"], MANILA)
        day = "today" if date.date() == datetime.fromtimestamp(now, MANILA).date() else "tomorrow"
        lines = [f"BTC usually moves {k['coins']['BTC']['move']:.1%} in the hour after, {k['coins']['BTC']['times']:.1f} times normal. It can go up or down.",
                 f"Better not to open a trade from {clock(r['from'])} to {clock(r['until'])}."] if k else ["Rated high impact for crypto. We have not measured how much it moves."]
        f = r["figures"]
        if f and (f["forecast"] or f["previous"]):
            lines.append(f"{f['title']}: " + ", ".join(f"{n} {f[n]}" for n in ("forecast", "previous") if f[n]))
        out.append({"key": key, "stage": stage, "time": int(now), "at": r["time"], "symbol": r["name"], "news": True,
                    "title": f"{r['name']} {f'in {round(left / 60)} min' if stage == 'soon' else day}, {clock(r['time'])}",
                    "why": "\n".join(lines), "priority": 4 if stage == "soon" and 7 <= hour < 23 else 3})
    log.extend({k: a[k] for k in ("key", "stage", "time", "at", "symbol")} for a in out)
    return out
