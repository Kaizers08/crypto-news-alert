"""The market monitor. When a candle closes, it reads every coin, lets the trained model judge each new setup, and keeps only the best one, or none.

Every pick is saved with its entry, stop and target before the outcome is known, and marked later. A timeframe sends alerts only if it passed both tests in tools/train_setups.py."""
import math
import time
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote

from . import reader
from .prices import BINANCE
from .util import ROOT, HttpError, http_json, load

STEP = {"15m": 900, "30m": 1800, "45m": 2700, "1h": 3600, "2h": 7200, "3h": 10800, "4h": 14400, "1d": 86400}
FROM = {"45m": ("15m", 3), "3h": ("1h", 3)}  # Binance has no candles of this size, so they are put together.
REACH, AHEAD, FEE = 2.0, 24, 0.002  # Stop in ATR, and candles at most. A model may have its own target and time.
MODEL = ROOT / "monitor_model.json"
NAMES = {"bounce": ["EMA 36 bounce"], "momentum": ["Momentum"], "pullback": ["Pullback"], "reversal": ["Reversal"], "divergence": ["RSI divergence"], "sweep": ["Sweep"], "ema13": ["EMA 13 bounce"], "ema20": ["EMA 20 bounce"], "ema50": ["EMA 50 bounce"], "ma200": ["MA 200 bounce"],
         "supertrend": ["Supertrend bounce"], "breakout": ["Breakout", "Breakdown"], "fvg": ["Sweep in FVG"], "double": ["Double bottom", "Double top"], "shoulders": ["Inverse head and shoulders", "Head and shoulders"], "flag": ["Bull flag", "Bear flag"], "pennant": ["Bull pennant", "Bear pennant"],
         "triangle": ["Ascending triangle", "Descending triangle"], "coil": ["Symmetrical triangle"], "wedge": ["Falling wedge", "Rising wedge"], "box": ["Range break"], "channel": ["Channel bounce"], "tbreak": ["Trendline break"], "tline": ["Trendline bounce"], "level": ["Support bounce", "Resistance rejection"], "retest": ["Break and retest"],
         "hue": ["Hue turned"], "hull": ["Hull turned"], "agree": ["All 5 indicators agree"], "pulse": ["Pulse trend began"]}


def chance(model, v):
    total = model["base"]
    for levels, leaves in model["trees"]:
        a = 0
        for level in levels:
            f, c = level[a]
            a = a * 2 + (1 if c < 99 and v[f] > model["edges"][f][c] else 0)
        total += leaves[a]
    return 1 / (1 + math.exp(-total))


def candles(coin, frame, now, get, start=None):
    """Closed candles only, as (time, (high, low, close, traded, bought))."""
    base, many = FROM.get(frame, (frame, 1))
    url = f"{BINANCE}/klines?symbol={quote(coin)}USDT&interval={base}&limit=1000" + (f"&startTime={int(start) * 1000}" if start else "")
    size, step, out = STEP[base], STEP[frame], {}
    for k in get(url):
        t = k[0] // 1000
        if t + size <= now:
            out.setdefault(t // step * step, []).append((float(k[2]), float(k[3]), float(k[4]), float(k[7]), float(k[10])))
    return [(t, (max(b[0] for b in g), min(b[1] for b in g), g[-1][2], sum(b[3] for b in g), sum(b[4] for b in g))) for t, g in sorted(out.items()) if len(g) == many]


def many(coins, frame, now, get):
    def one(s):
        try:
            return s, candles(s, frame, now, get)
        except (HttpError, ValueError, IndexError, TypeError):
            return s, []
    with ThreadPoolExecutor(8) as pool:
        return {s: rows for s, rows in pool.map(one, coins) if rows}


def scan(frame, model, data, info, busy):
    """(the best pick or None, how many new setups there were) on the last closed candle."""
    step, last, found = STEP[frame], data["BTC"][-1][0], []
    S = reader.market(data, step, info)
    for s, rows in data.items():
        if rows[-1][0] != last or len(rows) < 300:
            continue
        for i, way, names, atr, v in reader.cases(rows, step, S, start=len(rows) - 1):
            if i == len(rows) - 1:
                found.append((chance(model, [*v, *(1.0 if k in names else 0.0 for k in reader.IDS)]), s, way, sorted(names, key=reader.IDS.index), atr, rows[-1][1][2], v))
    good = [f for f in found if f[0] >= model["cut"][1] and f[1] not in busy]
    if not good:
        return None, len(found)
    p, s, way, names, atr, close, v = max(good, key=lambda f: f[0])
    up = S["wide"][last][0]
    return {"s": s, "frame": frame, "way": way, "setups": names, "chance": round(p, 4), "atr": atr, "close": close,
            "facts": {"above": round(up, 3), "btc": 1 if v[16] * way > 0 else -1, "rank": round(v[31] if way > 0 else 1 - v[31], 3), "volume": round(v[21], 2)}}, len(found)


def mark(p, rows, now):
    """Fills in the result once the target or the stop was touched, or the time is over. When one candle touched both, the stop counts."""
    for t, (high, low, close, *_) in rows:
        if t < p["at"] or t >= p["due"]:
            continue
        bad, good = (low <= p["stop"], high >= p["target"]) if p["way"] > 0 else (high >= p["stop"], low <= p["target"])
        if bad or good:
            return close_at(p, p["stop"] if bad else p["target"], "stop" if bad else "target", t)
    before = [b[2] for t, b in rows if t < p["due"]]
    return close_at(p, before[-1], "time", p["due"]) if now >= p["due"] + 3600 and before else False


def close_at(p, price, how, t):
    p["result"] = {"how": how, "exit": price, "made": round(p["way"] * (price / p["entry"] - 1) - FEE, 5), "time": int(t)}
    return True


def watch(picks, state, info, now, get=http_json, model=None):
    """Once per closed candle and timeframe. Returns the new picks; picks and state are changed in place."""
    model, new = model or load(MODEL, None), []
    seen = state.setdefault("monitor", {"seen": {}, "looks": {}})
    if not model or not info:
        return new
    for p in [p for p in picks if not p["result"]]:
        size = "15m" if STEP[p["frame"]] <= 14400 else "1h"
        try:  # Only candles that began after the pick, so an earlier touch cannot count.
            mark(p, candles(p["s"], size, now, get, math.ceil(p["at"] / STEP[size]) * STEP[size]), now)
        except (HttpError, ValueError, IndexError, TypeError):
            pass  # Tried again on the next run.
    for frame, m in model["frames"].items():
        step = STEP[frame]
        last = int(now) // step * step
        if seen["seen"].get(frame, 0) >= last or now - last > max(step / 4, 1800):
            continue  # Already done, or too late for a fair entry.
        data = many(["BTC", *[s for s, _ in info["coins"]]], frame, now, get)
        if len(data.get("BTC", [])) < 300 or data["BTC"][-1][0] != last - step or len(data) < 0.8 * (len(info["coins"]) + 1):
            continue
        best, count = scan(frame, m, data, info, {p["s"] for p in picks if not p["result"]})
        seen["seen"][frame] = last
        seen["looks"][frame] = {"at": last, "coins": len(data), "setups": count, "pick": best["s"] if best else None}
        if best:
            atr = best.pop("atr")
            room, gain = REACH * atr, m.get("target", REACH) * atr
            try:  # The price now, since you cannot buy at a candle that already closed.
                entry, way = float(get(f"{BINANCE}/ticker/price?symbol={quote(best['s'])}USDT")["price"]), best["way"]
            except (HttpError, ValueError, KeyError, TypeError):
                continue
            if abs(entry - best.pop("close")) > room / 2:
                seen["looks"][frame]["pick"] = None  # It already ran away.
                continue
            new.append({"id": f"{last}-{frame}-{best['s']}", **best, "at": int(now), "due": last + m.get("ahead", AHEAD) * step, "entry": entry, "stop": entry - way * room, "target": entry + way * gain, "proven": bool(m["proven"]), "result": None})
            picks.append(new[-1])
    return new


def record(picks):
    """The score of the finished picks, for each timeframe."""
    out = {}
    for p in picks:
        if p["result"]:
            g = out.setdefault(p["frame"], {"n": 0, "won": 0, "made": 0.0})
            g["n"] += 1
            g["won"] += p["result"]["made"] > 0
            g["made"] = round(g["made"] + p["result"]["made"], 5)
    return out


def alerts(new):
    """Phone alerts, only for timeframes that passed both tests."""
    out = []
    for p in new:
        if p["proven"]:
            word = "LONG" if p["way"] > 0 else "SHORT"
            out.append({"news": True, "symbol": p["s"], "title": f"{p['s']} {word} on {p['frame']}", "priority": 4,
                        "why": f"{', '.join(NAMES[k][p['way'] < 0 and len(NAMES[k]) > 1] for k in p['setups'])}. Entry {p['entry']:.6g}, stop {p['stop']:.6g}, target {p['target']:.6g}. It can still lose."})
    return out


def view(picks, state, model=None, now=None):
    model, now = model or load(MODEL, None), now or time.time()
    if not model:
        return None
    return {"frames": {f: {"proven": m["proven"], "test": m["test"], "target": m.get("target", REACH), **state.get("monitor", {}).get("looks", {}).get(f, {})} for f, m in model["frames"].items()},
            "open": [p for p in picks if not p["result"]], "done": sorted((p for p in picks if p["result"]), key=lambda p: -p["result"]["time"])[:30], "record": record(picks), "made": model["made"]}
