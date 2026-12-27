"""What the trained model reads on each candle. The training (tools/train_setups.py) and the monitor (watcher.py) both use this file, so they see the same thing."""
import math
from bisect import bisect_right

from tools import study_setups as z
from tools.study_news import DATES, moments

IDS = [*z.SETUPS, *z.MORE, "hue", "hull", "agree", "pulse"]  # The setups, then a new side of Hue, of Hull, of all five indicators, and of the pulse.
FIRST, NONE = 210, -99.0  # Candles needed before the first case, and the mark of a missing number.


def blind(t):
    """Binance futures refuses the robot on GitHub, so its model learned without these seven numbers."""
    return [0.0] * 7


def inputs(f, B, i, j, way, up, ids):
    """What the model reads: the coin, Bitcoin, and the share of coins above their EMA 36. Only candles up to i."""
    a, b, c, C, high, low = f["atr"][i], B["atr"][j], f["close"], B["close"], f["high"], f["low"]
    return [way, (c[i] - c[i - 1]) / a, (c[i] - low[i]) / ((high[i] - low[i]) or 1), f["rsi"][i], (c[i] - f["s"][i]) / a, (c[i] - f["m"][i]) / a, (c[i] - f["l"][i]) / a, (f["m"][i] - f["m"][i - 10]) / a,
            a / abs(c[i]), a / (sum(f["atr"][i - 100:i]) / 100), len(ids), (c[i] - c[i - 24]) / a, (c[i] - min(low[i - 100:i + 1])) / a, (max(high[i - 100:i + 1]) - c[i]) / a, (f["l"][i] - f["l"][i - 20]) / a,
            (C[j] - B["m"][j]) / b, (C[j] - B["l"][j]) / b, (C[j] - C[j - 6]) / b, B["rsi"][j], b / abs(C[j]), up if way > 0 else 1 - up]


def pulse(c):
    """1 in an uptrend and -1 in a downtrend of the market pulse, with its usual averages."""
    return [1 if a > max(d, e) else -1 if a < min(d, e) else 0 for a, d, e in zip(z.ema(c, 22), z.sma(c, 25), z.sma(c, 35))]


def sides(x, bars):
    """The other tools of the app on each candle, seen from the long side: 1 for, -1 against, 0 neither."""
    g = z.guides(bars)
    five = z.together(g.values())
    return {"hue": g["heuristic"], "hull": g["hull"], "agree": five, "count": [sum(v) for v in zip(*g.values())], "pulse": pulse(x["close"])}


def moved(v, i, n):
    """The change over n candles against the usual size of such a change."""
    usual = (sum((v[k] / v[k - 1] - 1) ** 2 for k in range(i - 49, i + 1)) / 50 * n) ** 0.5
    return (v[i] / v[i - n] - 1) / usual if usual else 0.0


def turned(v, way):
    """The same number seen from the short side. A missing one stays missing."""
    return v if v == NONE else v * way


def more(x, side, bars, r, S, i, j, way, t, end, future):
    """What the rest of the app knows at the same moment: volume, indicators, larger trend, other coins, dominance, futures, and the clock."""
    c, a, B = x["close"], x["atr"][i], S["btcside"]
    usual, spent = sum(b[3] for b in bars[i - 20:i]) / 20 or 1, sum(b[3] for b in bars[i - 11:i + 1]) or 1
    w = S["wide"][t]
    back = bars[i][2] / bars[i - 24][2] - 1
    gain, lead = [r[k] for k in range(i - 49, i + 1)], S["btcgain"][j - 49:j + 1]
    mg, ml = sum(gain) / 50, sum(lead) / 50
    both, vg, vl = sum((p - mg) * (q - ml) for p, q in zip(gain, lead)), sum((p - mg) ** 2 for p in gain), sum((q - ml) ** 2 for q in lead)
    rank = bisect_right(w[2], back) / len(w[2])
    news = S["news"]
    k = bisect_right(news, end)
    own, lead_f = future(end), S["btcfuture"][t]
    return [min(bars[i][3] / usual, 20), way * (bars[i][4] / (bars[i][3] or 1) - 0.5), way * (sum(b[4] for b in bars[i - 11:i + 1]) / spent - 0.5),
            *(way * side[q][i] for q in ("hue", "hull", "count", "pulse")), (c[i] - x["far"][i]) / a, (x["far"][i] - x["far"][i - 40]) / a,
            way * back, rank if way > 0 else 1 - rank, both / math.sqrt(vg * vl) if vg and vl else 0.0, both / vl if vl else 0.0,
            *(way * B[q][j] for q in ("hue", "hull", "count", "pulse")), way * w[1], way * moved(S["share"], j, 14), way * moved(S["share"], j, 50), way * moved(S["alts"], j, 14),
            *(turned(v, way) for v in own[:2]), own[2], own[3], *(turned(v, way) for v in own[4:]), *(turned(v, way) for v in lead_f[:2]), lead_f[2], lead_f[3], turned(lead_f[5], way),
            end % 86400 / 3600, float((end // 86400 + 3) % 7), min((news[k] - end) / 3600, 99.0) if k < len(news) and end > news[0] else NONE, min((end - news[k - 1]) / 3600, 99.0) if k else NONE]


def market(data, step, info, future=blind):
    """The whole market on each candle: made once, and given to every coin."""
    btc, seen = data["BTC"], {}
    for rows in data.values():
        if len(rows) >= 50:
            c = [b[2] for _, b in rows]
            m, p = z.ema(c, 36), pulse(c)
            for k in range(24, len(rows)):
                g = seen.setdefault(rows[k][0], [0, 0, []])
                g[0] += c[k] > m[k]
                g[1] += p[k]
                g[2].append(c[k] / c[k - 24] - 1)
    alts, last = [0.0] * len(btc), {t: k for k, (t, _) in enumerate(btc)}
    for s, supply in info["coins"]:
        rows = data.get(s)
        if not rows:
            continue
        price, first = dict((t, b[2]) for t, b in rows), rows[0][1][2]  # Before a coin was listed its first price is used, so that a listing is not a jump.
        for k, (t, _) in enumerate(btc):
            first = price.get(t, first)
            alts[k] += supply * first
    close = [b[2] for _, b in btc]
    rest = info["stable"] + info["rest"]
    whole = [info["btc"] * p for p in close]
    lines = z.lines([b for _, b in btc])
    return {"at": last, "btclines": lines, "btcside": sides(lines[1], [b for _, b in btc]), "btcgain": [0.0] + [close[k] / close[k - 1] - 1 for k in range(1, len(close))],
            "wide": {t: (up / len(g), p / len(g), sorted(g)) for t, (up, p, g) in seen.items() if len(g) >= 5}, "share": [w / (w + a + rest) for w, a in zip(whole, alts)], "alts": alts,
            "btcfuture": {t: future(t + step) for t in last}, "news": sorted(t for kind in DATES for t in moments(kind))}


def cases(rows, step, S, future=blind, start=FIRST, stop=None):
    """Each new setup of one coin as (candle, side, its names, the inputs). S: from market()."""
    bars, at = [b for _, b in rows], S["at"]
    x, B = z.lines(bars), S["btclines"]
    side = sides(x[1], bars)
    for w in (1, -1):
        x[w]["far"] = z.ema(x[w]["close"], 144)
    r, before = [0.0] + [bars[k][2] / bars[k - 1][2] - 1 for k in range(1, len(bars))], None
    for i in range(max(start, FIRST) - 1, len(bars) if stop is None else stop):
        now = {w: z.setups(x[w], i) for w in (1, -1)}
        have = {w: {*now[w], *(q for q in IDS[-4:] if side[q][i] == w)} for w in now}
        new, before = {w: have[w] - before[w] for w in now} if before else {1: set(), -1: set()}, have
        t = rows[i][0]
        j = at.get(t, 0)
        if i < FIRST or j < FIRST or t not in S["wide"]:
            continue
        for way in (1, -1):
            atr = x[way]["atr"][i]
            if new[way] and atr > 0 and B[1]["atr"][j] > 0:
                yield i, way, new[way], atr, [*inputs(x[way], B[way], i, j, way, S["wide"][t][0], now[way]), *more(x[way], side, bars, r, S, i, j, way, t, t + step, future)]
