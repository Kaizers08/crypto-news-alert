"""Early warning: is a coin likely to move 8% or more, up or down, within 24 hours?

tools/train_big_move.py builds big_move_model.json and measures it on months the model has not seen.
The direction is not predicted: in the same test it was close to a coin toss."""
import math
import statistics

from .util import ROOT, load

NEED = 169
SIZE = 0.08


def vector(bars, btc):
    """Model inputs from the last 169 closed hourly bars. Training uses this same function."""
    if len(bars) < NEED or len(btc) < NEED or bars[-1][0] != btc[-1][0]:
        return None
    b, c = bars[-NEED:], [math.log(x[4]) for x in bars[-NEED:]]
    m = [math.log(x[4]) for x in btc[-NEED:]]
    rets, market = [y - x for x, y in zip(c, c[1:])], [y - x for x, y in zip(m, m[1:])]
    volume, week = statistics.fmean(x[5] for x in b), statistics.pstdev(rets)
    if volume <= 0 or week < 0.0005:
        return None
    high, low = max(x[2] for x in b[1:]), min(x[3] for x in b[1:])
    high24, low24 = max(x[2] for x in b[-24:]), min(x[3] for x in b[-24:])
    hour = b[-1][0] // 3600 % 24 * math.pi / 12
    return [
        math.log(statistics.fmean(x[5] for x in b[-3:]) / volume + 0.01), math.log(statistics.fmean(x[5] for x in b[-24:]) / volume + 0.01),
        c[-1] - c[-2], c[-1] - c[-7], c[-1] - c[-25], c[-1] - c[-73], c[-1] - c[0],
        math.log(statistics.pstdev(rets[-24:]) + 1e-5), math.log(week), math.log((high24 / low24 - 1 + 1e-4) / (high / low - 1 + 1e-4)),
        c[-1] - math.log(high), c[-1] - math.log(low), m[-1] - m[-7], m[-1] - m[-25], math.log(statistics.pstdev(market) + 1e-6),
        math.log(volume), math.sin(hour), math.cos(hour)]


def predict(model, x):
    """Boosted trees stored as plain numbers, so the app needs no extra packages."""
    total = model["base"]
    for levels, leaves in model["trees"]:
        node = 0
        for level in levels:
            feature, limit = level[node]
            node = node * 2 + (limit is not None and x[feature] >= limit)
        total += leaves[node]
    return 1 / (1 + math.exp(-total))


def warnings(coins, btc, info, model=None):
    """coins: [(symbol, pair, closed bars, price)]. Returns the strongest warnings with their tested hit rate."""
    model = model or load(ROOT / "big_move_model.json", None)
    out = []
    for sym, pair, bars, price in coins if model else []:
        x = vector(bars, btc)
        if not x:
            continue
        p = predict(model, x)
        band = next((b for b in reversed(model["bands"]) if p >= b["from"]), None)
        if not band:
            continue
        day = [b[4] for b in bars[-25:]]
        ret24 = day[-1] / day[0] - 1
        week = statistics.fmean(b[5] for b in bars[-NEED:])
        out.append({
            "symbol": sym, "name": info.get(sym, {}).get("name"), "rank": info.get(sym, {}).get("rank"), "pair": pair, "price": price, "p": round(p, 3),
            "rate": band["rate"], "n": band["n"], "strong": band is model["bands"][-1], "ret24": round(ret24, 4), "calm": abs(ret24) < 0.04,
            "range24": round(max(b[2] for b in bars[-24:]) / min(b[3] for b in bars[-24:]) - 1, 4),
            "typical": round(statistics.fmean(max(b[2] for b in bars[-24 * (d + 1):len(bars) - 24 * d]) / min(b[3] for b in bars[-24 * (d + 1):len(bars) - 24 * d]) - 1 for d in range(7)), 4),
            "volume": round(statistics.fmean(b[5] for b in bars[-24:]) / week, 2)})
    return sorted(out, key=lambda r: -r["p"])
