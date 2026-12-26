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


def choose(preds, radar_rows, log, cfg, groups, headlines, labels, now, plans=None):
    """Return new alerts, crypto first and then forex, and record them in the log before anything is sent."""
    c, minimum = cfg["predict"], cfg["predict"]["min_samples_for_percent"]
    log[:] = [a for a in log if now - a["time"] < 7 * 86400]
    today = sum(day(a["time"]) == day(now) for a in log)
    recent = {(a["symbol"], a.get("action", a["direction"])) for a in log if now - a["time"] < c["alert_repeat_hours"] * 3600}
    stories = {a["story"] for a in log if a.get("story")}
    found = [{"symbol": s, "direction": d["direction"], "action": d["action"], "story": None, "score": 1, "pred": None, "confidence": round(d["won"] * 100), "why": shorten(d["why"])}
             for s, d in (plans or {}).items() if d["direction"]]
    for p in sorted(preds, key=lambda p: (p["rank"], -p["score"])):
        g = groups.get(p["group"])
        if (p["result"] or p.get("alerted") or not p["confirmed"] or p["agreement"] == "conflict" or p["score"] < c["alert_score"]
                or now - p["news_time"] > c["alert_max_age_hours"] * 3600 or p["story"] in stories or muted(g, minimum)):
            continue
        if (plans or {}).get(p["symbol"], {}).get("direction"):
            continue  # The LONG or SHORT alert already covers it.
        stories.add(p["story"])  # One alert per story, for the asset it is mainly about.
        found.append({"symbol": p["symbol"], "direction": p["direction"], "story": p["story"], "score": p["score"], "pred": p["id"],
                      "confidence": confidence(g, minimum), "why": why(p, labels, headlines.get(p["story"], ""))})
    if cfg["radar"]["alerts_enabled"]:
        for r in radar_rows:
            if r["direction"] and not r["suspicious"]:
                found.append({"symbol": r["symbol"], "direction": r["direction"], "story": None, "score": r["score"] / 100, "pred": None,
                              "confidence": None, "why": shorten(r["happened"])})
    classes = {a["symbol"]: a["class"] for a in cfg["assets"]}
    order = c["alert_class_order"]
    for a in found:
        a["class"] = classes.get(a["symbol"], "crypto")
    others = sum(day(a["time"]) == day(now) and a.get("class") in order[2:] for a in log)
    out = []
    for a in sorted(found, key=lambda a: (order.index(a["class"]), -a["score"])):
        if today + len(out) >= c["alert_daily_cap"]:
            break
        key = (a["symbol"], a.get("action", a["direction"]))
        if key in recent:
            continue
        if a["class"] in order[2:]:  # Crypto and forex come first; the rest get a small share.
            if others >= c["alert_cap_other_classes"]:
                continue
            others += 1
        recent.add(key)
        out.append({**a, "time": int(now)})
    sent = {a["pred"] for a in out}
    for p in preds:
        if p["id"] in sent:
            p["alerted"] = int(now)
    log.extend(out)
    return out


def message(alert, topic, site_url):
    if alert.get("news"):
        return {"topic": topic, "title": alert["title"], "message": alert["why"], "priority": alert["priority"], **({"click": f"{site_url.rstrip('/')}/"} if site_url else {})}
    if alert.get("action"):
        label = f"{alert['confidence']}% of past cases won"
    else:
        label = f"{alert['confidence']}%" if alert["confidence"] is not None else "Still testing"
    body = {"topic": topic, "title": f"{alert['symbol']} {EMOJI[alert['direction']]} {alert.get('action') or ARROW[alert['direction']]} · {label}",
            "message": f"Why: {alert['why']}" + ("" if alert.get("action") else "\nLong or short: WAIT, this is news only"), "priority": 4}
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
