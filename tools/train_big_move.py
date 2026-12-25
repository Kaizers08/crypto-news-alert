"""Train and test the big-move warning, then write big_move_model.json.
Usage: python tools/train_big_move.py      (needs numpy; the app itself does not)

Tested walk-forward: each period is predicted by a model trained only on earlier data.
Coins are chosen by today's trading volume, so coins that died are missing."""
import math
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from tracker.big_move import NEED, SIZE, predict, vector
from tracker.prices import binance
from tracker.pump_radar import universe
from tracker.util import ROOT, config, day, save

BANDS = (0.42, 0.56, 0.75)


def history(pair, now):
    bars = {}
    for k in range(8, 0, -1):
        bars.update({b[0]: b for b in binance(pair, "1h", 1000, start=now - k * 3_600_000)})
    return [bars[t] for t in sorted(bars) if t + 3600 <= now]


def train(X, y, rounds=90, rate=0.08, depth=3):
    edges = [np.unique(np.quantile(x, np.linspace(0, 1, 25)[1:-1])) for x in X.T]
    Z = np.stack([np.searchsorted(e, x, side="right") for e, x in zip(edges, X.T)], 1)
    base = math.log(y.mean() / (1 - y.mean()))
    F, trees, rows = np.full(len(y), base), [], np.arange(len(y))
    for _ in range(rounds):
        q = 1 / (1 + np.exp(-F))
        g, h, node, levels = y - q, q * (1 - q), np.zeros(len(y), int), []
        for d in range(depth):
            k = 2 ** d
            gain, feat, cut = np.full(k, 1e-9), np.zeros(k, int), np.full(k, 99)
            for f in range(Z.shape[1]):
                G = np.bincount(node * 25 + Z[:, f], g, k * 25).reshape(k, 25).cumsum(1)
                H = np.bincount(node * 25 + Z[:, f], h, k * 25).reshape(k, 25).cumsum(1)
                gt, ht = G[:, -1:], H[:, -1:]
                s = G ** 2 / (H + 20) + (gt - G) ** 2 / (ht - H + 20) - gt ** 2 / (ht + 20)
                s[(H < 60) | (ht - H < 60)] = -1
                a = s.argmax(1)
                v = s[np.arange(k), a]
                w = v > gain
                gain[w], feat[w], cut[w] = v[w], f, a[w]
            levels.append([[int(f), float(edges[f][c]) if c < len(edges[f]) else None] for f, c in zip(feat, cut)])
            node = node * 2 + (Z[rows, feat[node]] > cut[node])
        leaves = rate * np.bincount(node, g, 2 ** depth) / (np.bincount(node, h, 2 ** depth) + 20)
        trees.append([levels, [round(float(v), 6) for v in leaves]])
        F += leaves[node]
    return {"base": base, "trees": trees}


def main():
    now, rows = time.time(), []
    pairs = universe(config())
    with ThreadPoolExecutor(8) as pool:
        data = dict(zip([p[1] for p in pairs], pool.map(lambda p: history(p[2], now), pairs)))
    btc = data["BTC"]
    at = {b[0]: i for i, b in enumerate(btc)}
    for sym, bars in data.items():
        for i in range(NEED, len(bars) - 24):
            t = bars[i][0]
            if t % 14400 or at.get(t, 0) < NEED:
                continue
            x = vector(bars[i - NEED + 1:i + 1], btc[at[t] - NEED + 1:at[t] + 1])
            if x:
                nxt = bars[i + 1:i + 25]
                rows.append((t, sym, x, max(b[2] for b in nxt) / bars[i][4] - 1 >= SIZE or min(b[3] for b in nxt) / bars[i][4] - 1 <= -SIZE))
    rows.sort(key=lambda r: (r[0], r[1]))
    T, X, y = np.array([r[0] for r in rows]), np.array([r[2] for r in rows]), np.array([r[3] for r in rows], float)
    print(f"{len(rows)} cases, {len(data)} coins, {time.time() - now:.0f}s")
    cuts, tested = np.quantile(T, [.5, .625, .75, .875, 1]), []
    for a, b in zip(cuts, cuts[1:]):
        model = train(X[T < a - 86400], y[T < a - 86400])
        tested += [(*rows[i][:2], predict(model, rows[i][2]), rows[i][3]) for i in np.where((T >= a) & (T < b))[0]]
    usual, bands = float(np.mean([r[3] for r in tested])), []
    for lo, hi in zip(BANDS, (*BANDS[1:], 2)):
        last, hits = {}, []
        for t, sym, p, big in tested:
            if lo <= p < hi and t - last.get(sym, 0) >= 86400:  # One warning per coin per day.
                last[sym] = t
                hits.append(big)
        bands.append({"from": lo, "n": len(hits), "rate": round(float(np.mean(hits)), 3)})
    model = train(X, y)
    out = {"made": day(now), "coins": len(data), "test_days": len({r[0] // 86400 for r in tested}), "usual": round(usual, 3), "bands": bands, **model}
    save(ROOT / "big_move_model.json", out, compact=True)
    print({k: v for k, v in out.items() if k != "trees"}, f"{time.time() - now:.0f}s")


if __name__ == "__main__":
    main()
