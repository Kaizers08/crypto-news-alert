"""Do the checks on the Coins page say anything about what a coin does next?

Uses the same rules as site/coins.js. A check is read from candles up to that moment, then compared with the next 14.
Coins move together, so each moment counts once, however many coins it has.
Run: py -m tools.study_coins   (writes coins_stats.json; candles are kept in .cache for the day)"""
import gzip
import json
import sys
import time
import urllib.request
from bisect import bisect_right
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from urllib.parse import quote

from tools.study_dominance import LOOK, STABLE, TREND, sign
from tracker.dominance import refresh
from tracker.util import ROOT, day, load, save

WINDOW, PASS = 120, 2.5
FRAMES = {"15m": (900, "1h", 8000), "1h": (3600, "4h", 8000), "4h": (14400, "1d", 8000), "1d": (86400, "1w", 2000), "1w": (604800, None, 500)}
CHECKS = ["move", "trend", "longer", "pressure", "btc", "break"]


def wave(v):
    """The last 14-candle move, if it is at least half of the usual size: 1, 0 or -1."""
    m = [v[i] / v[i - LOOK] - 1 for i in range(LOOK, len(v))]
    usual = (sum(x * x for x in m) / len(m)) ** 0.5
    return 0 if not usual or abs(m[-1]) < STABLE * usual else sign(m[-1])


def trend(v):
    last = v[-TREND:]
    return sign(v[-1] - sum(last) / len(last))


def pressure(buy, vol):
    """The share of trades started by buyers in the last 14 candles, against what is normal for this coin."""
    b, t, shares = sum(buy[:LOOK]), sum(vol[:LOOK]), []
    for i in range(LOOK, len(vol) + 1):
        shares.append(b / t if t > 0 else 0.5)
        if i < len(vol):
            b += buy[i] - buy[i - LOOK]
            t += vol[i] - vol[i - LOOK]
    mean = sum(shares) / len(shares)
    spread = (sum((s - mean) ** 2 for s in shares) / len(shares)) ** 0.5
    return 0 if spread < 1e-9 or abs(shares[-1] - mean) < STABLE * spread else sign(shares[-1] - mean)


def checks(bars, btc, longer):
    """bars: [(high, low, close, volume, bought)] and btc closes, oldest first. longer: closes of the longer timeframe or None."""
    close = [b[2] for b in bars]
    before = bars[-1 - TREND:-1]
    return [wave(close), trend(close), trend(longer) if longer else 0, pressure([b[4] for b in bars], [b[3] for b in bars]), wave([c / b for c, b in zip(close, btc)]),
            1 if close[-1] > max(b[0] for b in before) else -1 if close[-1] < min(b[1] for b in before) else 0]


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
        out.update((r[0] // 1000, (float(r[2]), float(r[3]), float(r[4]), float(r[7]), float(r[10]))) for r in rows)
        if used > 5000:  # Binance allows 6000 a minute.
            time.sleep(61 - time.time() % 60)
        if len(rows) < 1000:
            break
        last = rows[0][0] - 1
    return sorted(out.items())


def moments(frame, data):
    """[[(checks, next move)] for each moment]"""
    step, up, count = FRAMES[frame]
    now = data[frame]
    ts = [t for t, _ in now["BTC"]][-count:]
    index = {s: {t: i for i, (t, _) in enumerate(rows)} for s, rows in now.items()}
    bars = {s: [b for _, b in rows] for s, rows in now.items()}
    high = {s: ([t for t, _ in rows], [b[2] for _, b in rows]) for s, rows in data[up].items()}
    out = []
    for k in range(WINDOW - 1, len(ts) - LOOK, LOOK):
        first, t, later, group = ts[k - WINDOW + 1], ts[k], ts[k + LOOK], []
        b = index["BTC"][t]
        btc = [x[2] for x in bars["BTC"][b - WINDOW + 1:b + 1]]
        for s in now:
            i = index[s].get(t)
            if s == "BTC" or i is None or i < WINDOW - 1 or index[s].get(first) != i - WINDOW + 1 or index[s].get(later) != i + LOOK:
                continue
            price = bars[s][i][2]
            times, closes = high[s]
            j = bisect_right(times, t)  # Closed longer candles, then the open one at today's price.
            longer = closes[max(0, j - TREND):j - 1] + [price] if j >= TREND else None
            group.append((checks(bars[s][i - WINDOW + 1:i + 1], btc, longer), bars[s][i + LOOK][2] / price - 1))
        if len(group) >= 10:
            out.append(group)
    return out


def score(groups, read):
    """read(checks) gives a side. Average next move of the coins on each side, against all coins of that moment."""
    gaps, right, seen, plain = [], 0, 0, []
    for g in groups:
        market = sum(m for _, m in g) / len(g)
        sides = [(read(c), m) for c, m in g]
        mine = [(s, m) for s, m in sides if s]
        if len(mine) < 3:
            continue
        gaps.append(sum(s * (m - market) for s, m in mine) / len(mine))
        plain.append(sum(s * m for s, m in mine) / len(mine))
        right += sum(s * (m - market) > 0 for s, m in mine)
        seen += len(mine)

    def t(v):
        if len(v) < 10:
            return 0
        mean = sum(v) / len(v)
        sd = (sum((x - mean) ** 2 for x in v) / (len(v) - 1)) ** 0.5
        return mean / (sd / len(v) ** 0.5) if sd else 0
    half = len(gaps) // 2
    return {"moments": len(gaps), "n": seen, "beat": round(right / seen, 3) if seen else None, "gap": round(sum(gaps) / len(gaps), 5) if gaps else None, "t": round(t(gaps), 2),
            "plain": round(sum(plain) / len(plain), 5) if plain else None, "t_plain": round(t(plain), 2), "steady": bool(half) and sum(gaps[:half]) > 0 and sum(gaps[half:]) > 0}


def side(c):
    """2 or -2: at least four of the five checks agree and none disagrees. 1 or -1: two more for one side."""
    up, down = c[:5].count(1), c[:5].count(-1)
    if max(up, down) >= 4 and min(up, down) == 0:
        return 2 if up else -2
    return sign(up - down) if abs(up - down) >= 2 else 0


def kept(frame, end):
    return ROOT / ".cache" / f"coins-{day(end)}-{frame}.json"


def one(job):
    frame, end = job
    groups = moments(frame, {f: load(kept(f, end), None) for f in (frame, FRAMES[frame][1])})
    out = {name: score(groups, lambda c, i=i: c[i]) for i, name in enumerate(CHECKS)}
    out["all"] = score(groups, lambda c: sign(side(c)))
    out["strong"] = score(groups, lambda c: sign(side(c)) if abs(side(c)) == 2 else 0)
    # A coin on the other side of most coins: does it stay weaker (or stronger) than they are?
    against = []
    for g in groups:
        up, down = sum(side(c) > 0 for c, _ in g), sum(side(c) < 0 for c, _ in g)
        crowd = 1 if up >= 0.6 * len(g) else -1 if down >= 0.6 * len(g) else 0
        against.append([([sign(side(c)) if crowd and sign(side(c)) == -crowd else 0], m) for c, m in g])
    out["against"] = score(against, lambda c: c[0])
    return frame, out


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    end = int(time.time()) // 86400 * 86400
    missing = [f for f in FRAMES if not kept(f, end).exists()]
    if missing:  # A timeframe is saved as soon as it is complete, so a stopped run goes on where it was.
        names = ["BTC", *[c for c, _ in refresh({}, time.time())["coins"]]]
        for f in missing:
            with ThreadPoolExecutor(16) as pool:
                save(kept(f, end), dict(zip(names, pool.map(lambda s: candles(s, f, FRAMES[f][2], end), names))), compact=True)
    coins = len(load(kept("1h", end), {})) - 1
    frames = [f for f in FRAMES if FRAMES[f][1]]
    with ProcessPoolExecutor(len(frames)) as pool:
        done = dict(pool.map(one, [(f, end) for f in frames]))
    save(ROOT / "coins_stats.json", {"made": day(time.time()), "look": LOOK, "coins": coins, "pass": PASS, "frames": done})
    for f, r in done.items():
        print(f)
        for name, x in r.items():
            print(f"  {name:>8} moments {x['moments']:>4} n {x['n']:>6} beat {x['beat'] or 0:.1%} gap {x['gap'] or 0:+.2%} t {x['t']:>5} | plain {x['plain'] or 0:+.2%} t {x['t_plain']:>5} {'steady' if x['steady'] else ''}{'  PASS' if x['steady'] and x['t'] >= PASS else ''}")


if __name__ == "__main__":
    main()
