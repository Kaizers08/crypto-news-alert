"""Turn a tagged story into tracked predictions."""
import math
import statistics

from .prices import closed, last_price
from .tagger import confirmation

ARROW = {1: "UP", -1: "DOWN", 0: "NEUTRAL"}


def hourly_stats(bars, now):
    """Recent movement measured only from finished hours."""
    done = closed(bars, now)[-24 * 14:]
    if len(done) < 48:
        return None
    closes = [b[4] for b in done]
    rets = [math.log(b / a) for a, b in zip(closes, closes[1:])]
    sigma = statistics.pstdev(rets) or 1e-9
    recent = closes[-24 * 7:]
    return {
        "sigma": sigma,
        "ret6": closes[-1] / closes[-7] - 1,
        "ret24": closes[-1] / closes[-25] - 1,
        "trend": 1 if closes[-1] > statistics.fmean(recent) * 1.005 else -1 if closes[-1] < statistics.fmean(recent) * 0.995 else 0,
        "z6": math.log(closes[-1] / closes[-7]) / (sigma * math.sqrt(6)),
    }


def group_key(event, cls, direction):
    return f"{event or 'ai'}|{cls}|{ARROW[direction]}"


def combine(rule, ai):
    """(direction, agreement). A disagreement keeps the rule call but can never alert."""
    if ai is None:
        return rule, "none"
    if rule == ai:
        return rule, "agree"
    if rule == 0:
        return ai, "ai_only"
    return rule, "conflict"


def score(strength, sources, official, stats, direction, agreement, group, event_soon):
    """0..1 strength of the signal. This is NOT a probability; see scorer.confidence."""
    s = strength
    s += 0.08 if official else 0.06 * min(max(len(sources) - 1, 0), 2)
    s += {"agree": 0.08, "conflict": -0.3, "ai_only": -0.05}.get(agreement, 0)
    notes = []
    if stats:
        if stats["trend"] == -direction:
            s -= 0.07
            notes.append("Goes against the 7-day trend")
        if stats["z6"] * direction > 2:
            s -= 0.15
            notes.append("The price had already moved a lot before this call")
    if event_soon:
        s -= 0.05
        notes.append("A major economic event is due within 24 hours")
    n = group["n"] if group else 0
    if n >= 10:  # Real results gradually replace the starting rules.
        weight = n / (n + 50)
        s = s * (1 - weight) + min(1, max(0, 0.5 + (group["rate"] - 0.5) * 2)) * weight
    return round(min(1, max(0, s)), 3), notes


def build(story_items, analysis, prices, cfg, tagger, groups, event_soon, now):
    """New prediction records for one story. Assets with missing or old prices get none."""
    lead = max(story_items, key=lambda i: (i["tags"]["strength"] * bool(i["tags"]["effects"]), -i["time"]))
    tags = lead["tags"]
    conf = confirmation(story_items)
    ai = {a["symbol"]: a["direction"] for a in analysis["affected"]} if analysis else {}
    symbols = list(dict.fromkeys([*tags["effects"], *[s for s, d in ai.items() if d]]))
    out = []
    for rank, sym in enumerate(symbols):
        p = prices.get(sym)
        if not p or p["stale"]:
            continue
        entry = last_price(p["h"], now)
        rule = tags["effects"].get(sym, 0)
        direction, agreement = combine(rule, ai.get(sym, 0) if analysis else None)
        if not entry or not direction:
            continue
        cls = tagger.classes[sym]
        event = tags["event"] if rule else None
        key = group_key(event, cls, direction)
        value, notes = score(tags["strength"] if rule else 0.6, conf["sources"], any(i["official"] for i in story_items),
                             hourly_stats(p["h"], now), direction, agreement, groups.get(key), event_soon)
        calls = {"rules": rule}
        if analysis:
            calls[analysis["engine"]] = ai.get(sym, 0)
        out.append({
            "id": f"{lead['story']}-{sym}", "story": lead["story"], "symbol": sym, "class": cls, "rank": rank,
            "event": event, "direction": direction, "calls": calls, "agreement": agreement, "score": value, "group": key,
            "notes": notes, "people": sorted({n for i in story_items for n in i["tags"]["people"]}),
            "confirmed": conf["confirmed"], "sources": conf["sources"], "created": int(now), "news_time": lead["time"],
            "due": int(now + cfg["predict"]["horizon_hours"] * 3600), "entry": entry, "result": None,
        })
    return out


def merge(existing, new, now, merge_hours):
    """Attach a repeat of a live call to the first one, so one event is not counted many times."""
    added = []
    for p in new:
        twin = next((e for e in existing if e["symbol"] == p["symbol"] and (
            e["id"] == p["id"] or p["story"] in e.get("also", []) or (e["group"] == p["group"] and now - e["created"] < merge_hours * 3600))), None)
        if not twin:
            existing.append(p)
            added.append(p)
            continue
        if twin["result"]:
            continue
        # Direction, entry price and calls stay frozen: a prediction is never rewritten.
        if twin["story"] == p["story"]:
            twin["sources"] = sorted(set(twin["sources"]) | set(p["sources"]))
            twin["confirmed"] = twin["confirmed"] or p["confirmed"]
            if twin["direction"] == p["direction"] and not twin.get("alerted"):
                twin["score"] = max(twin["score"], p["score"])
        elif p["story"] not in twin.setdefault("also", []):
            twin["also"].append(p["story"])
    return added
