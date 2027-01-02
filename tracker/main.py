"""Command line entry point.

  python -m tracker.main collect   read news, tag it, ask Gemini, list what still needs AI
  python -m tracker.main finish    ask the local AI, predict, score, choose alerts, write the app data
  python -m tracker.main run       both steps
  python -m tracker.main send      deliver alerts chosen by the last finish (needs NTFY_TOPIC)
  python -m tracker.main test-alert
"""
import argparse
import os
import sys
import time

from . import alerts, analyst, calendar_events, categories, dips, dominance, emotions, exchanges, feeds, market, ourbit, predictor, prices, publish, pump_radar, scorer, tagger, trade, watcher
from .util import ROOT, config, day, load, save

DATA, CACHE = ROOT / "data", ROOT / ".cache"


def read_days(kind):
    return [r for f in sorted((DATA / kind).glob("*.json")) for r in load(f, [])]


def write_days(kind, rows, field):
    by = {}
    for r in rows:
        by.setdefault(day(r[field]), []).append(r)
    for d, group in by.items():
        path = DATA / kind / f"{d}.json"
        if load(path, None) != group:
            save(path, group)


def load_state():
    state = load(DATA / "state.json", {})
    for key, default in (("analyses", {}), ("alerts", []), ("gemini", {}), ("tried", {})):
        state.setdefault(key, default)
    return state


def recent_items(now):
    """Items from the last 3 days; older files stay on disk but are not needed."""
    out = []
    for n in range(4):
        out += load(DATA / "news" / f"{day(now - n * 86400)}.json", [])
    return sorted(out, key=lambda i: (i["time"], i["id"]))


def stories_of(items):
    out = {}
    for i in items:
        out.setdefault(i["story"], []).append(i)
    return out


def needs_ai(cfg, state, stories, now):
    """Important, fresh, not analysed yet. Strongest and newest first."""
    c, rows = cfg["ai"], []
    for sid, group in stories.items():
        newest = max(i["time"] for i in group)
        strength = max(i["tags"]["strength"] if i["tags"]["effects"] else 0 for i in group)
        watch = any((i["tags"]["assets"] or i["tags"]["event"]) and i["tags"]["relevant"] and not i["tags"]["opinion"] for i in group)
        if sid in state["analyses"] or state["tried"].get(sid, 0) >= 2 or now - newest > c["max_story_age_hours"] * 3600:
            continue
        if strength >= c["min_strength"] or watch:
            rows.append((-strength, -newest, sid))
    return [sid for _, _, sid in sorted(rows)]


def ai_context(cfg, group, price_data, events, stats, now):
    named = {s for i in group for s in [*i["tags"]["assets"], *i["tags"]["effects"]]}
    symbols = [a["symbol"] for a in cfg["assets"] if a["symbol"] in price_data and (a["symbol"] in named or a["symbol"] in ("BTC", "ETH", "SP500", "GOLD", "OIL"))]
    moves = {}
    for s in symbols:
        h = predictor.hourly_stats(price_data[s]["h"], now)
        moves[s] = {"change_6h": f"{h['ret6']:+.1%}", "change_24h": f"{h['ret24']:+.1%}"} if h else {}
    past = {k: {"cases": g["n"], "hit_rate": round(g["rate"], 2), "average_move": f"{g['avg_move']:+.2%}"}
            for k, g in stats.items() if any(k.startswith(f"{i['tags']['event']}|") for i in group)}
    soon = [{"title": e["title"], "country": e["country"], "hours": round((e["time"] - now) / 3600)} for e in calendar_events.upcoming(events, now)][:5]
    return symbols, {"prices": moves, "events_next_24h": soon, "past_results_for_similar_news": past}


def analyse(engine, ids, stories, cfg, state, price_data, events, stats, now, limit):
    done = 0
    for sid in ids[:limit]:
        if engine.off:
            break
        symbols, context = ai_context(cfg, stories[sid], price_data, events, stats, now)
        if not symbols:
            break
        result = engine.ask(stories[sid], context, symbols)
        if result:
            state["analyses"][sid] = {**result, "time": int(now)}
            done += 1
        elif not engine.off:
            state["tried"][sid] = state["tried"].get(sid, 0) + 1
    return done


def collect(cfg, now):
    state, tag = load_state(), tagger.Tagger(cfg)
    known = recent_items(now)
    fetched, status = feeds.fetch_all(cfg["feeds"], now)
    ids = {i["id"] for i in known}
    fresh = [{**i, "tags": tag.tag(i)} for i in fetched if i["id"] not in ids]
    items = tagger.group_stories(known + fresh)
    write_days("news", [i for i in items if day(i["time"]) >= day(now - 3 * 86400)], "time")
    events = calendar_events.refresh(cfg, state, now)
    price_data, errors = prices.fetch_many(cfg["assets"], now)
    stories = stories_of(items)
    waiting = needs_ai(cfg, state, stories, now)
    gem = analyst.Gemini(os.environ.get("GEMINI_API_KEY"), cfg["ai"], state["gemini"], now)
    stats = scorer.groups(read_days("predictions"))
    done = analyse(gem, waiting, stories, cfg, state, price_data, events, stats, now, cfg["ai"]["gemini_per_run"])
    waiting = needs_ai(cfg, state, stories, now)
    save(DATA / "state.json", state)
    save(CACHE / "run.json", {"now": now, "feeds": status, "prices": price_data, "errors": errors, "waiting": waiting}, compact=True)
    print(f"New articles: {len(fresh)}. Gemini analyses: {done}. Waiting for local AI: {len(waiting)}.")
    for s in status:
        if not s["ok"]:
            print(f"Feed problem: {s['source']}: {s['error']}")
    for s, e in errors.items():
        print(f"Price problem: {s}: {e}")
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
            f.write(f"needs_local={'true' if waiting else 'false'}\n")


def finish(cfg, now):
    run = load(CACHE / "run.json", None)
    if not run:
        sys.exit("Run 'collect' first.")
    state, tag = load_state(), tagger.Tagger(cfg)
    price_data = run["prices"]
    items = recent_items(now)
    stories, events = stories_of(items), state["calendar"]["events"]
    preds, radar_log = read_days("predictions"), read_days("radar")
    resolved = scorer.resolve(preds, price_data, cfg, now)
    stats = scorer.groups(preds)

    local = analyst.Local(os.environ.get("LLAMA_SERVER"), os.environ.get("LLAMA_MODEL"), cfg["ai"]["local_time_budget_seconds"])
    try:
        done = analyse(local, run["waiting"], stories, cfg, state, price_data, events, stats, now, cfg["ai"]["local_per_run"])
    finally:
        local.close()

    # Entry prices use the moment of prediction, after any time spent on AI.
    if done:
        now = time.time()
        newer, _ = prices.fetch_many(cfg["assets"], now)
        price_data.update(newer)
    soon = bool(calendar_events.upcoming(events, now))
    new = []
    for sid, group in stories.items():
        age = now - max(i["time"] for i in group)
        # A story waits for local AI for up to 30 minutes, then the rules decide alone.
        waiting = os.environ.get("LLAMA_MODEL") and sid in run["waiting"] and sid not in state["analyses"] and age < 1800
        if age > 12 * 3600 or waiting:
            continue
        made = predictor.build(group, state["analyses"].get(sid), price_data, cfg, tag, stats, soon, now)
        new += predictor.merge(preds, made, now, cfg["predict"]["merge_hours"])

    rows, radar_error, big = pump_radar.scan(cfg, price_data, items, state, now)
    scorer.resolve_radar(radar_log, price_data, cfg, now)
    pump_radar.track(rows, radar_log, now)
    pump_radar.track_big(big, radar_log, now)
    plans = trade.plan(cfg, preds, rows, stats, now)
    trade.track(plans, price_data, rows, cfg, radar_log, now)
    headlines = {sid: g[0]["title"] for sid, g in stories.items()}
    labels = {e["id"]: e["label"] for e in cfg["events"]}
    chosen = alerts.choose(preds, rows, state["alerts"], cfg, stats, headlines, labels, now, plans)

    # Big news has its own alerts, outside the daily limit for signals.
    effects = load(ROOT / "news_events.json", {"kinds": {}, "events": []})
    big_news = calendar_events.big_news(events, now, effects)
    chosen = calendar_events.news_alerts(big_news, state.setdefault("news_alerts", []), effects, now) + chosen

    size = dominance.refresh(state, now)
    emotions.refresh(state, now)
    picks = load(DATA / "picks.json", [])
    try:
        chosen = watcher.alerts(watcher.watch(picks, state, size, time.time())) + chosen
    except Exception as e:  # The monitor must never stop the news and prices.
        print(f"Monitor problem: {type(e).__name__}: {e}")
    book = load(DATA / "dips.json", {})
    try:
        dips.run(book, time.time())
    except Exception as e:
        print(f"Crash buy problem: {type(e).__name__}: {e}")
    gauges = market.refresh(state, now)
    cats = categories.refresh(state, now)
    markets = exchanges.refresh(state, now)
    try:
        ourbit.refresh(time.time())
    except Exception as e:  # Only the Ourbit charts need it.
        print(f"Ourbit problem: {type(e).__name__}: {e}")
    keep = set(stories)
    state["analyses"] = {k: v for k, v in state["analyses"].items() if k in keep}
    state["tried"] = {k: v for k, v in state["tried"].items() if k in keep}
    write_days("predictions", preds, "created")
    write_days("radar", radar_log, "created")
    save(DATA / "picks.json", picks)
    save(DATA / "dips.json", book)
    save(DATA / "state.json", state)
    save(CACHE / "outbox.json", chosen)
    publish.write(cfg, items, stories, preds, rows, radar_error, big, plans, radar_log, price_data, run["errors"], run["feeds"], events, stats, state, cats, markets, size, gauges, now, big_news, watcher.view(picks, state), dips.view(book))
    print(f"Local analyses: {done}. New predictions: {len(new)}. Marked: {resolved}. Radar: {len(rows)}. Alerts chosen: {len(chosen)}.")


def send():
    topic, outbox = os.environ.get("NTFY_TOPIC"), load(CACHE / "outbox.json", [])
    if not topic:
        print(f"NTFY_TOPIC is not set, so {len(outbox)} alerts were not sent.")
        return
    print(f"Sent {alerts.send(outbox, topic, os.environ.get('SITE_URL'))} of {len(outbox)} alerts.")
    save(CACHE / "outbox.json", [])


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("step", choices=["collect", "finish", "run", "send", "test-alert"])
    step = parser.parse_args().step
    sys.stdout.reconfigure(encoding="utf-8")
    cfg, now = config(), time.time()
    if step in ("collect", "run"):
        collect(cfg, now)
    if step in ("finish", "run"):
        finish(cfg, time.time())
    if step == "send":
        send()
    if step == "test-alert":
        topic = os.environ.get("NTFY_TOPIC") or sys.exit("NTFY_TOPIC is not set.")
        demo = {"symbol": "BTC", "direction": 1, "confidence": None, "why": "This is only a test, not a prediction"}
        sys.exit(0 if alerts.send([demo], topic, os.environ.get("SITE_URL")) else 1)


if __name__ == "__main__":
    main()
