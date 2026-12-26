"""After each row of the Bitcoin dominance cheat sheet, did the altcoins do what it says?

Uses the same rules as site/dominance.js. A row is chosen from closed candles only, then checked on the next 14.
Run: py -m tools.study_dominance   (writes dominance_stats.json; candles are kept in .cache for the day)"""
import gzip
import json
import sys
import time
import urllib.request
from bisect import bisect_right
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote

from tracker.dominance import refresh
from tracker.util import ROOT, day, load, save

LOOK, FAST, STABLE = 14, 1.5, 0.5
ROWS = [(1, 1, -1), (1, -1, -2), (1, 0, 0), (-1, 1, 2), (-1, -1, 0), (-1, 0, 1)]  # BTC.D, BTC, altcoins. 2 means fast.
# name: Binance candle, how many make one, seconds, candles the app looks at, candles to test
FRAMES = {"1m": ("1m", 1, 60, 120, 8000), "3m": ("3m", 1, 180, 120, 8000), "5m": ("5m", 1, 300, 120, 8000), "15m": ("15m", 1, 900, 120, 8000), "30m": ("15m", 2, 1800, 120, 8000), "45m": ("15m", 3, 2700, 120, 8000),
          "1h": ("1h", 1, 3600, 120, 8000), "2h": ("1h", 2, 7200, 120, 8000), "3h": ("1h", 3, 10800, 120, 8000), "4h": ("4h", 1, 14400, 120, 8000), "1d": ("1d", 1, 86400, 120, 4000), "1w": ("1w", 1, 604800, 120, 1000), "1M": ("1M", 1, 2592000, 60, 1000)}
COINS = 30  # The largest ones. They hold nearly all of the altcoin value and keep the test short.
MIN_CASES = 30
TREND = 50
# The longer timeframe that is checked together with each one.
ABOVE = {"1m": "5m", "3m": "15m", "5m": "15m", "15m": "1h", "30m": "2h", "45m": "3h", "1h": "4h", "2h": "1d", "3h": "1d", "4h": "1d", "1d": "1w", "1w": "1M"}


def way(moves):
    """The last move against the usual size of such moves: -2 to 2, where 0 is stable and 2 is fast."""
    usual = (sum(m * m for m in moves) / len(moves)) ** 0.5
    return size(moves[-1], usual), usual


def size(move, usual):
    if not usual or abs(move) < STABLE * usual:
        return 0
    return (1 if move > 0 else -1) * (2 if abs(move) > FAST * usual else 1)


def moves(v):
    return [v[i] / v[i - LOOK] - 1 for i in range(LOOK, len(v))]


def reading(btc, alts, stable):
    """btc and alts are market values, oldest first."""
    share = [b / (b + a + stable) for b, a in zip(btc, alts)]
    d, b, a = way(moves(share)), way(moves(btc)), way(moves(alts))
    row = next((i for i, r in enumerate(ROWS) if (r[0], r[1]) == (sign(d[0]), sign(b[0]))), None)
    return {"d": d[0], "b": b[0], "a": a[0], "row": row, "usual": a[1]}


def sign(x):
    return (x > 0) - (x < 0)


def fits(expected, got):
    """Fast rows need a fast move. The other rows need the direction only."""
    return got == expected if expected in (-2, 0, 2) else sign(got) == expected


def votes(btc, alts, row, moving, above):
    """The five checks of the confluence indicator, 1 for altcoins up, -1 for down, 0 for neither:
    the cheat sheet, the altcoins' own move, the cheat sheet on the longer timeframe, the altcoin trend and the BTC trend."""
    trend = lambda v: sign(v[-1] - sum(v[-TREND:]) / len(v[-TREND:]))
    call = lambda i: 0 if i is None else sign(ROWS[i][2])
    return [call(row), sign(moving), call(above), trend(alts), trend(btc)]


def verdict(v):
    """2 or -2: at least four checks agree and none disagrees. 1 or -1: two more checks for one side. 0: mixed."""
    up, down = v.count(1), v.count(-1)
    if max(up, down) >= 4 and min(up, down) == 0:
        return 2 if up else -2
    return sign(up - down) if abs(up - down) >= 2 else 0


def candles(sym, interval, count, end):
    out, last = {}, end * 1000 - 1
    while len(out) < count:
        url = f"https://data-api.binance.vision/api/v3/klines?symbol={quote(sym)}USDT&interval={interval}&limit=1000&endTime={last}"
        for attempt in range(4):
            try:
                with urllib.request.urlopen(urllib.request.Request(url, headers={"Accept-Encoding": "gzip"}), timeout=30) as r:
                    raw, used = r.read(), int(r.headers.get("x-mbx-used-weight-1m") or 0)
                    rows = json.loads(gzip.decompress(raw) if r.headers.get("Content-Encoding") == "gzip" else raw)
                break
            except OSError:
                if attempt == 3:
                    raise
                time.sleep(5 * (attempt + 1))
        out.update((r[0] // 1000, float(r[4])) for r in rows)
        if used > 5000:  # Binance allows 6000 a minute.
            time.sleep(61 - time.time() % 60)
        if len(rows) < 1000:
            break
        last = rows[0][0] - 1
    return out


def fold(rows, step):
    """Close of each longer candle. Rows are oldest first, so the last one wins."""
    return {t // step * step: p for t, p in sorted(rows.items())}


def cases(frame, series, info):
    interval, times, step, window, count = FRAMES[frame]
    data = {s: fold(r, step) if times > 1 else r for s, r in series[interval].items()}
    ts, units = sorted(data["BTC"])[-count:], dict(info["coins"][:COINS])
    now = {s: data[s][max(data[s])] for s in data}
    btc_now = info["btc"] * now["BTC"]
    alts_now, found = btc_now / info["share"] - btc_now - info["stable"], []
    longer = FRAMES.get(ABOVE.get(frame))
    if longer:
        high = {s: fold(r, longer[2]) if longer[1] > 1 else r for s, r in series[longer[0]].items()}
        high_ts = sorted(high["BTC"])
    for i in range(window - 1, len(ts) - LOOK, LOOK):
        span, later = ts[i - window + 1:i + 1], ts[i + LOOK]
        own = [s for s in units if all(t in data[s] for t in (span[0], span[len(span) // 2], span[-1], later)) and all(t in data[s] for t in span)]
        if len(own) < 3:
            continue
        scale = alts_now / sum(units[s] * now[s] for s in own)
        alts = [scale * sum(units[s] * data[s][t] for s in own) for t in span]
        r = reading([info["btc"] * data["BTC"][t] for t in span], alts, info["stable"])
        after = scale * sum(units[s] * data[s][later] for s in own) / alts[-1] - 1
        above = None
        if longer:  # Closed candles, then the open one at the price of this moment, as the app sees it.
            opened = high_ts[max(0, bisect_right(high_ts, span[-1]) - longer[3]):bisect_right(high_ts, span[-1])]
            mine = [s for s in own if all(t in high[s] for t in opened)]
            if len(opened) == longer[3] and len(mine) >= 3:
                at = lambda s, t: data[s][span[-1]] if t == opened[-1] else high[s][t]
                scale_high = alts[-1] / sum(units[s] * data[s][span[-1]] for s in mine)
                above = reading([info["btc"] * at("BTC", t) for t in opened], [scale_high * sum(units[s] * at(s, t) for s in mine) for t in opened], info["stable"])["row"]
        call = verdict(votes([info["btc"] * data["BTC"][t] for t in span], alts, r["row"], r["a"], above))
        found.append((r["row"], size(after, r["usual"]), after * sign(r["a"]), call, after))
    return found


def score(found):
    half, rows = len(found) // 2, []
    rate = lambda part, want: sum(fits(want, g) for _, g, *_ in part) / len(part) if part else 0
    for i, (_, _, want) in enumerate(ROWS):
        mine = [f for f in found if f[0] == i]
        parts = [(found[:half], [f for f in found[:half] if f[0] == i]), (found[half:], [f for f in found[half:] if f[0] == i])]
        base, won = rate(found, want), rate(mine, want)
        spread = (base * (1 - base) / len(mine)) ** 0.5 if mine and 0 < base < 1 else 0
        rows.append({"n": len(mine), "rate": round(won, 3), "usual": round(base, 3), "z": round((won - base) / spread, 2) if spread else 0,
                     "steady": all(m and rate(m, want) > rate(p, want) for p, m in parts)})
    good = [i for i, r in enumerate(rows) if r["n"] >= MIN_CASES and r["steady"] and r["rate"] > r["usual"]]
    went = [f[2] for f in found if len(f) > 2 and f[2]]  # Did altcoins that were already moving keep going the same way?
    calls = [f for f in found if len(f) > 3]
    share = lambda part, side: round(sum(f[4] * side > 0 for f in part) / len(part), 3) if part else None
    checks = {}
    for name, side, least in (("up", 1, 2), ("down", -1, 2), ("lean_up", 1, 1), ("lean_down", -1, 1)):
        mine = [f for f in calls if f[3] == side * least]
        checks[name] = {"n": len(mine), "rate": share(mine, side), "usual": share(calls, side), "avg": round(sum(f[4] for f in mine) * side / len(mine), 5) if mine else None}
    return {"cases": len(found), "confluence": checks, "goes_on": {"n": len(went), "rate": round(sum(x > 0 for x in went) / len(went), 3) if went else None}, "rows": rows, "strongest": max(good, key=lambda i: rows[i]["rate"] - rows[i]["usual"]) if good else None}


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    end = int(time.time()) // 86400 * 86400
    keep = ROOT / ".cache" / f"dominance-{day(end)}.json"
    saved = load(keep, None)
    if not saved:
        info, need = refresh({}, time.time()), {}
        for interval, times, _, _, count in FRAMES.values():
            need[interval] = max(need.get(interval, 0), times * count)
        jobs = [(s, i) for i in need for s in ["BTC", *[c for c, _ in info["coins"][:COINS]]]]
        with ThreadPoolExecutor(16) as pool:
            got = list(pool.map(lambda j: candles(j[0], j[1], need[j[1]], end), jobs))
        saved = {"info": info, "series": {i: {} for i in need}}
        for (s, i), rows in zip(jobs, got):
            saved["series"][i][s] = rows
        save(keep, saved, compact=True)
    series = {i: {s: {int(t): p for t, p in r.items()} for s, r in v.items()} for i, v in saved["series"].items()}
    out = {"made": day(time.time()), "look": LOOK, "min": MIN_CASES, "coins": COINS, "frames": {f: score(cases(f, series, saved["info"])) for f in FRAMES}}
    save(ROOT / "dominance_stats.json", out)
    for f, r in out["frames"].items():
        print(f"{f:>4} cases {r['cases']:>4} strongest {r['strongest']}  " + "  ".join(f"{x['n']}:{x['rate']:.0%}/{x['usual']:.0%} z{x['z']}{'*' if x['steady'] else ''}" for x in r["rows"]))
        print("      confluence  " + "  ".join(f"{k} {x['n']}: {x['rate'] or 0:.0%} against {x['usual'] or 0:.0%}, {x['avg'] or 0:+.2%}" for k, x in r["confluence"].items()))


if __name__ == "__main__":
    main()
