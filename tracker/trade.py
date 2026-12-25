"""LONG, SHORT or WAIT for the next 24 hours.

Being right more than half of the time is not enough: a few big losses can wipe out many small wins.
So LONG or SHORT needs past cases that made money after costs, and nothing pointing the other way."""
from .prices import last_price

COST = {"crypto": 0.002}  # Rough cost of opening and closing. Funding fees are not included.
WORD = {1: "LONG", -1: "SHORT", 0: "WAIT"}


def live_calls(preds, symbol, now):
    return [p for p in preds if p["symbol"] == symbol and not p["result"] and p["due"] > now]


def news_edge(pred, groups, minimum):
    """Average result after costs for this type of news, or None while there are too few finished cases."""
    g = groups.get(pred["group"])
    return g["avg_move"] * pred["direction"] - COST.get(pred["class"], 0.0005) if g and g["n"] >= minimum else None


def decide(calls, row, groups, minimum):
    """calls: running news predictions for one asset. row: its radar row, or None."""
    votes, usable = {p["direction"] for p in calls}, []
    past = row["past"]["trade"] if row and row["past"] and row["direction"] else None
    if past:
        votes.add(row["direction"])
        if past["ok"]:
            usable.append({"direction": row["direction"], "source": "pattern", "n": row["past"]["n"], "won": past["won"], "avg": past["avg"], "against10": past["against10"],
                           "why": f"{row['happened']} {row['why']}"})
    for p in calls:
        edge, g = news_edge(p, groups, minimum), groups.get(p["group"])
        if edge is not None and edge > 0 and g["rate"] > g["baseline"] and p["confirmed"] and p["agreement"] != "conflict":
            usable.append({"direction": p["direction"], "source": "news", "n": g["n"], "won": round(g["rate"], 3), "avg": round(edge, 4), "against10": None,
                           "why": "Confirmed news of a type that has made money in this app's own record."})
    if len(votes) > 1:
        return wait("The signals disagree. Some point up and others point down.")
    if row and row["suspicious"]:
        return wait("This looks like a possible pump-and-dump.")
    if usable:
        best = max(usable, key=lambda u: u["avg"])
        return {"action": WORD[best["direction"]], **best}
    side = next(iter(votes), 0)
    trade = "long" if side > 0 else "short"
    if past:
        if past["avg"] <= 0:
            return wait(f"Similar moves went {'up' if side > 0 else 'down'} more often, but going {trade} every time still lost {-past['avg']:.1%} per trade on average after fees.", side)
        return wait(f"Going {trade} after similar moves did not make money steadily in our past study.", side)
    if calls:
        edges = [e for e in (news_edge(p, groups, minimum) for p in calls) if e is not None]
        if edges:
            return wait("This type of news has not been reliable enough in this app's own record.", side)
        return wait(f"The news leans {'up' if side > 0 else 'down'}, but this type of call is not proven yet. It needs {minimum} finished results first.", side)
    return wait("Nothing we can measure favors going long or short.")


def wait(why, lean=0):
    return {"action": "WAIT", "direction": 0, "lean": lean, "why": why}


def plan(cfg, preds, rows, groups, now):
    """{symbol: decision} for every watched asset and every coin on the radar."""
    by, minimum = {r["symbol"]: r for r in rows}, cfg["predict"]["min_samples_for_percent"]
    names = dict.fromkeys([*(a["symbol"] for a in cfg["assets"]), *by])
    return {s: decide(live_calls(preds, s, now), by.get(s), groups, minimum) for s in names}


def track(plans, prices, rows, cfg, records, now):
    """Log each LONG or SHORT once a day so its real result is shown in the record."""
    pairs, by = {a["symbol"]: a for a in cfg["assets"]}, {r["symbol"]: r for r in rows}
    live = {(r["symbol"], r["direction"]) for r in records if r["kind"] == "trade" and now - r["created"] < 86400}
    for s, d in plans.items():
        price = by[s]["price"] if s in by else last_price(prices[s]["h"], now) if s in prices and not prices[s]["stale"] else None
        if not d["direction"] or not price or (s, d["direction"]) in live:
            continue
        cls = by[s]["class"] if s in by else pairs[s]["class"]
        records.append({"id": f"{int(now)}-{s}-trade", "symbol": s, "class": cls, "pair": by[s]["pair"] if s in by else pairs[s].get("binance"), "kind": "trade", "pattern": d["source"],
                        "direction": d["direction"], "created": int(now), "due": int(now + 86400), "entry": price, "result": None})
