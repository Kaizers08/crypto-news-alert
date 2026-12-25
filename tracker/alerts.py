"""Choose which signals reach the phone and send them through ntfy."""
from .predictor import ARROW
from .scorer import confidence, muted
from .util import day, http

EMOJI = {1: "⬆", -1: "⬇"}


def shorten(text, limit=100):
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


def why(pred, labels, headline):
    """Built from facts we measured, never from free AI text."""
    first = labels.get(pred["event"]) or f"“{shorten(headline, 60)}”"
    parts = [first, "official source" if set(pred["sources"]) & {"Federal Reserve", "SEC"} else f"{len(pred['sources'])} sources"]
    return shorten("; ".join(parts))


def choose(preds, radar_rows, log, cfg, groups, headlines, labels, now):
    """Return new alerts, crypto first and then forex, and record them in the log before anything is sent."""
    c, minimum = cfg["predict"], cfg["predict"]["min_samples_for_percent"]
    log[:] = [a for a in log if now - a["time"] < 7 * 86400]
    today = sum(day(a["time"]) == day(now) for a in log)
    recent = {(a["symbol"], a["direction"]) for a in log if now - a["time"] < c["alert_repeat_hours"] * 3600}
    stories = {a["story"] for a in log if a.get("story")}
    found = []
    for p in sorted(preds, key=lambda p: (p["rank"], -p["score"])):
        g = groups.get(p["group"])
        if (p["result"] or p.get("alerted") or not p["confirmed"] or p["agreement"] == "conflict" or p["score"] < c["alert_score"]
                or now - p["news_time"] > c["alert_max_age_hours"] * 3600 or p["story"] in stories or muted(g, minimum)):
            continue
        stories.add(p["story"])  # One alert per story, for the asset it is mainly about.
        found.append({"symbol": p["symbol"], "direction": p["direction"], "story": p["story"], "score": p["score"], "pred": p["id"],
                      "confidence": confidence(g, minimum), "why": why(p, labels, headlines.get(p["story"], ""))})
    if cfg["radar"]["alerts_enabled"]:
        for r in radar_rows:
            if r["stage"] == "early" and r["score"] >= cfg["radar"]["alert_score"] and not r["suspicious"] and r["reasons"]:
                found.append({"symbol": r["symbol"], "direction": 1, "story": None, "score": r["score"] / 100, "pred": None,
                              "confidence": None, "why": shorten("; ".join(r["reasons"]))})
    classes = {a["symbol"]: a["class"] for a in cfg["assets"]}
    order = c["alert_class_order"]
    for a in found:
        a["class"] = classes.get(a["symbol"], "crypto")
    others = sum(day(a["time"]) == day(now) and a.get("class") in order[2:] for a in log)
    out = []
    for a in sorted(found, key=lambda a: (order.index(a["class"]), -a["score"])):
        if today + len(out) >= c["alert_daily_cap"]:
            break
        if (a["symbol"], a["direction"]) in recent:
            continue
        if a["class"] in order[2:]:  # Crypto and forex come first; the rest get a small share.
            if others >= c["alert_cap_other_classes"]:
                continue
            others += 1
        recent.add((a["symbol"], a["direction"]))
        out.append({**a, "time": int(now)})
    sent = {a["pred"] for a in out}
    for p in preds:
        if p["id"] in sent:
            p["alerted"] = int(now)
    log.extend(out)
    return out


def message(alert, topic, site_url):
    label = f"{alert['confidence']}%" if alert["confidence"] is not None else "Still testing"
    body = {"topic": topic, "title": f"{alert['symbol']} {EMOJI[alert['direction']]} {ARROW[alert['direction']]} · {label}",
            "message": f"Why: {alert['why']}", "priority": 4}
    if site_url:
        body["click"] = f"{site_url.rstrip('/')}/#/asset/{alert['symbol']}"
    return body


def send(alerts, topic, site_url, post=http):
    """Returns how many were delivered. Errors never include the topic."""
    ok = 0
    for a in alerts:
        try:
            post("https://ntfy.sh/", data=message(a, topic, site_url))
            ok += 1
        except Exception as e:  # One failed alert must not block the rest.
            print(f"Alert not delivered for {a['symbol']}: {type(e).__name__}")
    return ok
