"""What did each setup on the Tools page do next on past candles, and how often did the price stay inside the expected range?

Uses the same rules as site/tools.js. A setup is read from closed candles only, then compared with the next 14.
Coins move together, so results are grouped into blocks of 14 candles before we decide if they are more than chance.
Run: py -m tools.study_setups   (writes setups_stats.json; candles are kept in .cache for the day)"""
import gzip
import json
import math
import sys
import time
import urllib.request
from bisect import bisect_right
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from urllib.parse import quote

from tools import patterns
from tools.study_dominance import LOOK
from tracker.dominance import refresh
from tracker.util import ROOT, day, load, save

FRAMES = {"15m": (900, 8000), "1h": (3600, 8000), "4h": (14400, 8000), "1d": (86400, 2000)}
FOLD = {"30m": ("15m", 2), "45m": ("15m", 3), "2h": ("1h", 2), "3h": ("1h", 3)}  # Made from smaller candles. 1m, 3m, 5m, 1W and 1M are not tested.
SETUPS = ["bounce", "momentum", "pullback", "reversal", "divergence", "sweep"]
MORE = ["ema13", "ema20", "ema50", "ma200", "supertrend", "breakout", "fvg", *patterns.IDS]
GUIDES = ["heuristic", "hull", "both", "all", "hull200", "both200", "all200"]  # The Indicators view: a new side of one, of the two together, and of all five. 200: with the longer Hull.
START, FEE, PASS = 200, 0.002, 3.0  # Many setups are tested at once, so a result needs to be clearer than usual.


def ema(v, n):
    out, k = [v[0]], 2 / (n + 1)
    for x in v[1:]:
        out.append(out[-1] + k * (x - out[-1]))
    return out


def sma(v, n):
    out, total = [], 0.0
    for i, x in enumerate(v):
        total += x - (v[i - n] if i >= n else 0)
        out.append(total / min(i + 1, n))
    return out


def rsi(v, n=14):
    out, up, down = [50.0], 0.0, 0.0
    for i in range(1, len(v)):
        d, k = v[i] - v[i - 1], 1 / min(i, n)
        up += k * (max(d, 0) - up)
        down += k * (max(-d, 0) - down)
        out.append(100 * up / (up + down) if up + down else 50.0)
    return out


def supertrend(high, low, close, n=10, k=3):
    """The Supertrend line while it is below the price, otherwise nan."""
    out, atr, floor, roof, up = [], 0.0, 0.0, 0.0, True
    for i, c in enumerate(close):
        true = max(high[i], close[i - 1]) - min(low[i], close[i - 1]) if i else high[i] - low[i]
        atr += (true - atr) / min(i + 1, n)
        mid = (high[i] + low[i]) / 2
        a, b = mid - k * atr, mid + k * atr
        floor = a if not i or a > floor or close[i - 1] < floor else floor
        roof = b if not i or b < roof or close[i - 1] > roof else roof
        up = c >= floor if up else c > roof
        out.append(floor if up else math.nan)
    return out


def lines(bars):
    """bars: [(high, low, close, ...)] oldest first. The same, turned upside down, gives the short side."""
    high, low, close = ([b[k] for b in bars] for k in range(3))
    true = [high[0] - low[0]] + [max(high[i], close[i - 1]) - min(low[i], close[i - 1]) for i in range(1, len(bars))]
    x = {"high": high, "low": low, "close": close, "s": ema(close, 13), "e20": ema(close, 20), "e50": ema(close, 50), "st": supertrend(high, low, close), "m": ema(close, 36), "l": sma(close, 200), "rsi": rsi(close), "atr": sma(true, 14)}
    flip = {k: [-a for a in x[k]] for k in ("close", "s", "m", "l", "e20", "e50")}
    marks = patterns.sides(high, low, close, x["atr"])
    x["marks"] = marks[1]
    flip["st"] = supertrend([-a for a in low], [-a for a in high], flip["close"])
    return {1: x, -1: {**flip, "high": [-a for a in low], "low": [-a for a in high], "rsi": [100 - a for a in x["rsi"]], "atr": x["atr"], "marks": marks[-1]}}


def swing(low, i):
    return low[i] < low[i - 1] and low[i] < low[i - 2] and low[i] < low[i + 1] and low[i] < low[i + 2]


def bounces(x, line, i):
    """The price dipped below a rising line it was above for most of the last 10 candles, and closed higher, back above it."""
    c = x["close"]
    return x["low"][i] < line[i] < c[i] and c[i] > c[i - 1] and line[i] > line[i - 10] and sum(c[j] > line[j] for j in range(i - 10, i)) >= 8


def in_gap(x, i):
    """Candle i dipped into a gap between candles (Fair Value Gap) that was not yet filled."""
    floor = math.inf  # The lowest price between the gap and candle i.
    for k in range(i - 1, i - 51, -1):
        bottom, top = x["high"][k - 2], x["low"][k]
        if top - bottom >= x["atr"][k] / 4 and floor > bottom and x["low"][i] < top and x["close"][i] > bottom:
            return True
        floor = min(floor, x["low"][k])
    return False


def breaks(x, i):
    """The first close above the latest swing high, at least 5 candles old, with the price above its averages."""
    c, high = x["close"], x["high"]
    if not (c[i] > x["e20"][i] > x["e50"][i] and c[i] > x["l"][i]):
        return False
    roof = max(c[i - 4:i])
    for j in range(i - 5, i - 51, -1):
        if high[j] >= roof and high[j] > max(high[j - 2], high[j - 1], high[j + 1], high[j + 2]):
            return c[i] >= high[j] + x["atr"][i] / 10
        roof = max(roof, c[j])
    return False


def setups(x, i):
    """The setups that candle i shows, for the long side of x."""
    c, s, m, long, low, r, out = x["close"], x["s"], x["m"], x["l"], x["low"], x["rsi"], []
    above = sum(c[j] > m[j] for j in range(i - 10, i))
    if low[i] < m[i] < c[i] and c[i] > c[i - 1] and s[i] > m[i] > long[i] and m[i] > m[i - 10] and above >= 8:
        out.append("bounce")
    if c[i] > s[i] > m[i] and c[i] > long[i] and r[i] >= 60 and c[i] >= max(x["high"][i - 20:i]) - x["atr"][i] / 2:
        out.append("momentum")
    if s[i] > c[i] > m[i] > long[i]:
        out.append("pullback")
    if long[i] > c[i] > m[i] and c[i] > s[i] and r[i] >= 50 and above <= 3:
        out.append("reversal")
    p = i - 2
    if swing(low, p):
        q = next((j for j in range(p - 5, p - 41, -1) if swing(low, j)), None)
        if q is not None and low[p] < low[q] and r[p] > r[q]:
            out.append("divergence")
    floor = low[i - 1]
    for j in range(i - 2, i - 51, -1):  # The latest swing low that no candle has gone below since.
        if low[j] < floor and j <= i - 3 and swing(low, j):
            if low[i] < low[j] < c[i]:
                out.append("sweep")
                if in_gap(x, i):
                    out.append("fvg")
            break
        floor = min(floor, low[j])
    e20, e50, st = x["e20"], x["e50"], x["st"]
    if s[i] > m[i] > long[i] and bounces(x, s, i):
        out.append("ema13")
    if e20[i] > e50[i] > long[i] and bounces(x, e20, i):
        out.append("ema20")
    if e20[i] > e50[i] > long[i] and bounces(x, e50, i):
        out.append("ema50")
    if bounces(x, long, i):
        out.append("ma200")
    if all(st[j] == st[j] for j in range(i - 10, i + 1)) and low[i] <= st[i] + x["atr"][i] / 4 and c[i] > c[i - 1]:
        out.append("supertrend")
    if breaks(x, i):
        out.append("breakout")
    return out + patterns.found(x["marks"], i)


def wma(v, n):
    """Weighted average where the newest value counts n times. nan until there are n values."""
    out, total, heavy, count = [], 0.0, 0.0, 0
    for i, x in enumerate(v):
        if x != x:
            out.append(math.nan)
            continue
        count += 1
        heavy += min(count, n) * x - (total if count > n else 0)
        total += x - (v[i - n] if count > n else 0)
        out.append(heavy / (n * (n + 1) / 2) if count >= n else math.nan)
    return out


def hull(v, n=55):
    """Hull Suite by InSilico with its usual settings: Hma, close, 55."""
    return wma([2 * a - b for a, b in zip(wma(v, n // 2), wma(v, n))], int(math.sqrt(n) + 0.5))


def rising(h):
    return [0 if i < 2 or h[i - 2] != h[i - 2] else 1 if h[i] > h[i - 2] else -1 for i in range(len(h))]


def guides(bars):
    """What each indicator says on every candle: 1 up, -1 down, 0 neither. The same as guideSides in site/tools.js."""
    high, low, close = ([b[k] for b in bars] for k in range(3))
    top, bottom, h = ema(high, 34), ema(low, 39), hull(close)
    side = lambda line: [1 if c > m else -1 for c, m in zip(close, line)]
    return {
        "heuristic": [1 if c > max(a, b) else -1 if c < min(a, b) else 0 for c, a, b in zip(close, top, bottom)],
        "hull": rising(h),
        "ema36": side(ema(close, 36)), "ema13": side(ema(close, 13)), "ma200": side(sma(close, 200))}


def together(sides):
    """1 or -1 where all of them say the same, otherwise 0."""
    return [a[0] if len(set(a)) == 1 else 0 for a in zip(*sides)]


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


def kept(frame, end):
    return ROOT / ".cache" / f"coins-{day(end)}-{frame}.json"


def fold(rows, step, many):
    """Joins candles into larger ones. Larger candles with a missing part are left out."""
    out = {}
    for t, b in rows:
        out.setdefault(t // (step * many) * step * many, []).append(b)
    return [(t, (max(b[0] for b in g), min(b[1] for b in g), g[-1][2])) for t, g in out.items() if len(g) == many]


def judge(blocks):
    """blocks: {block: [cases, sum of leads]}. Average lead, and how many standard errors it is from zero."""
    n = sum(b[0] for b in blocks.values())
    if n < 100 or len(blocks) < 20:
        return None, 0, False
    mean = sum(b[1] for b in blocks.values()) / n
    error = math.sqrt(sum((b[1] - mean * b[0]) ** 2 for b in blocks.values())) / n
    order = sorted(blocks)
    half = len(order) // 2
    return mean, mean / error if error else 0, all(sum(blocks[k][1] for k in part) > 0 for part in (order[:half], order[half:]))


def result(mine, step):
    """mine: [(time, move the right way, the same against the average coin)]"""
    plain, lead = {}, {}
    for t, a, b in mine:
        for box, v in ((plain, a - FEE), (lead, b)):
            cell = box.setdefault(t // (LOOK * step), [0, 0.0])
            cell[0] += 1
            cell[1] += v
    (avg, t1, ok1), (gap, t2, ok2) = judge(plain), judge(lead)
    return {"n": len(mine), "won": round(sum(a > FEE for _, a, _ in mine) / len(mine), 3) if mine else None, "avg": avg and round(avg, 5), "t": round(t1, 2), "gap": gap and round(gap, 5), "t_gap": round(t2, 2),
            "proven": bool(ok1 and t1 >= PASS), "better": bool(ok2 and t2 >= PASS)}


def one(job):
    frame, end = job
    source, many = FOLD.get(frame, (frame, 1))
    step, count = FRAMES[source]
    data = load(kept(source, end), None)
    if many > 1:
        data = {s: fold(rows, step, many) for s, rows in data.items()}
        step *= many
    after, found, turns = {}, [], []
    for s, rows in data.items():
        rows = rows[-count:]
        bars = [b for _, b in rows]
        if len(bars) < START + LOOK + 1:
            continue
        both, g = lines(bars), guides(bars)
        says = {"heuristic": g["heuristic"], "hull": g["hull"], "both": together([g["heuristic"], g["hull"]]), "all": together(g.values())}
        g["hull"] = rising(hull([b[2] for b in bars], 200))
        says.update({"hull200": g["hull"], "both200": together([g["heuristic"], g["hull"]]), "all200": together(g.values())})
        for i in range(START, len(bars) - LOOK):
            if rows[i + LOOK][0] - rows[i][0] != LOOK * step:
                continue  # Trading was paused.
            t, move = rows[i][0], bars[i + LOOK][2] / bars[i][2] - 1
            total = after.setdefault(t, [0, 0.0])
            total[0] += 1
            total[1] += move
            for way in (1, -1):
                found.extend((name, way, t, move) for name in setups(both[way], i))
            turns.extend((name, v[i], t, move) for name, v in says.items() if v[i] and v[i] != v[i - 1] and (i > START + 20 or not name.endswith("200")))  # Only the candle where it starts.
    out = [{}, {}, {}]
    for part, names, cases in ((out[0], SETUPS, found), (out[1], GUIDES, turns), (out[2], MORE, found)):
        for name in names:
            for way in (1, -1):
                mine = [(t, way * move, way * (move - after[t][1] / after[t][0])) for n, w, t, move in cases if n == name and w == way and after[t][0] >= 10]
                part.setdefault(name, {})[way] = result(mine, step)
    return frame, out


def aligned(end):
    """Coins above (or below) the EMA 36 on 1h, 4h and 1D at once: what did they do in the next 14 candles of 4h?"""
    data, rows = {f: load(kept(f, end), {}) for f in ("1h", "4h", "1d")}, []
    for s, four in data["4h"].items():
        sides = {}
        for f, step in (("1h", 3600), ("4h", 14400), ("1d", 86400)):
            sides[f] = ([t + step for t, _ in data[f][s]], ema([b[2] for _, b in data[f][s]], 36))
        for i in range(100, len(four) - LOOK):
            now, price, way = four[i][0] + 14400, four[i][1][2], 0
            for ends, line in sides.values():
                j = bisect_right(ends, now) - 1
                if j < 72:
                    break
                way += 1 if price > line[j] else -1
            else:
                rows.append((four[i][0], way, four[i + LOOK][1][2] / price - 1))
    market = {}
    for t, _, m in rows:
        cell = market.setdefault(t, [0, 0.0])
        cell[0] += 1
        cell[1] += m
    out = {}
    for way in (1, -1):
        mine = [(t, way * m, way * (m - market[t][1] / market[t][0])) for t, w, m in rows if w == 3 * way and market[t][0] >= 10]
        out[way] = result(mine, 14400)
    return out


def spread(end):
    """The expected 24-hour range of a coin from its last 7 days, against what came next. Also: does a calm or wild week say anything?"""
    inside = twice = n = 0
    groups = {"calm": [0, 0.0], "normal": [0, 0.0], "wild": [0, 0.0]}
    for s, rows in load(kept("4h", end), {}).items():
        c = [b[2] for _, b in rows]
        r = [0.0] + [math.log(c[i] / c[i - 1]) for i in range(1, len(c))]
        for i in range(300, len(c) - 6, 6):
            week, usual = (math.sqrt(sum(x * x for x in r[i - k + 1:i + 1]) / k * 6) for k in (42, 298))
            if not week:
                continue
            move = abs(math.log(c[i + 6] / c[i]))
            n, inside, twice = n + 1, inside + (move <= week), twice + (move <= 2 * week)
            g = groups["calm" if week < 0.7 * usual else "wild" if week > 1.3 * usual else "normal"]
            g[0] += 1
            g[1] += move / usual
    return {"n": n, "inside": round(inside / n, 3), "twice": round(twice / n, 3), "groups": {k: {"n": a, "size": round(b / a, 3)} for k, (a, b) in groups.items()}}


def index(end):
    """Deribit's volatility index against the next day of the price."""
    out = {}
    for coin in ("BTC", "ETH"):
        url = f"https://www.deribit.com/api/v2/public/get_volatility_index_data?currency={coin}&start_timestamp={(end - 1000 * 86400) * 1000}&end_timestamp={end * 1000}&resolution=1D"
        with urllib.request.urlopen(url, timeout=30) as r:
            vol = {t // 86400000 * 86400: x[3] for t, *x in json.load(r)["result"]["data"]}
        price = {t: b[2] for t, b in load(kept("1d", end), {})[coin]}
        moves = [(abs(math.log(price[t + 86400] / price[t])), v / 100 / math.sqrt(365)) for t, v in vol.items() if t in price and t + 86400 in price]
        out[coin] = {"n": len(moves), "inside": round(sum(m <= e for m, e in moves) / len(moves), 3), "twice": round(sum(m <= 2 * e for m, e in moves) / len(moves), 3)}
    return out


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    end = int(time.time()) // 86400 * 86400
    missing = [f for f in FRAMES if not kept(f, end).exists()]
    if missing:  # A timeframe is saved as soon as it is complete, so a stopped run goes on where it was.
        names = ["BTC", *[c for c, _ in refresh({}, time.time())["coins"]]]
        for f in missing:
            with ThreadPoolExecutor(16) as pool:
                save(kept(f, end), dict(zip(names, pool.map(lambda s: candles(s, f, FRAMES[f][1], end), names))), compact=True)
    with ProcessPoolExecutor(6) as pool:
        ranges, same, frames = pool.submit(spread, end), pool.submit(aligned, end), pool.map(one, [(f, end) for f in ("15m", "30m", "45m", "1h", "2h", "3h", "4h", "1d")])
        frames = dict(frames)
        out = {"made": day(time.time()), "look": LOOK, "fee": FEE, "coins": len(load(kept("1d", end), {})), "frames": {f: a for f, (a, _, _) in frames.items()}, "indicators": {f: b for f, (_, b, _) in frames.items()}, "more": {f: c for f, (_, _, c) in frames.items()}, "aligned": same.result(), "range": ranges.result(), "index": index(end)}
    save(ROOT / "setups_stats.json", out)
    for f, r in out["frames"].items():
        print(f)
        for name, sides in {**r, **out["more"][f], **out["indicators"][f]}.items():
            for way, x in sides.items():
                print(f"  {name:>10} {'long ' if way == 1 else 'short'} n {x['n']:>6} won {x['won'] or 0:.1%} after fees {x['avg'] or 0:+.2%} t {x['t']:>6} | vs coins {x['gap'] or 0:+.2%} t {x['t_gap']:>6}{'  PROVEN' if x['proven'] else ''}{'  BETTER' if x['better'] else ''}")
    print(out["aligned"])
    print(out["range"], out["index"])


if __name__ == "__main__":
    main()
