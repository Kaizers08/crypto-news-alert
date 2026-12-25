"""Replay the radar's price and volume signals on past data. News is not included.
Coins are chosen by today's volume, so coins that died are missing; compare rows with each other, not with zero."""
import statistics
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from tracker.prices import binance
from tracker.pump_radar import NEED, features, rate, universe
from tracker.util import config

STEP = 4  # Hours between checks.


def history(pair, now):
    bars = []
    for k in range(3, 0, -1):
        bars += binance(pair, "1h", 1000, start=now - k * 1000 * 3600)
    return [b for b in sorted({b[0]: b for b in bars}.values()) if b[0] + 3600 <= now]


def main():
    cfg, now = config(), time.time()
    pairs = universe(cfg)
    with ThreadPoolExecutor(8) as pool:
        data = dict(zip([p[1] for p in pairs], pool.map(lambda p: history(p[2], now), pairs)))
    btc, rows = {b[0]: i for i, b in enumerate(data["BTC"])}, []
    for sym, bars in data.items():
        for i in range(NEED, len(bars) - 24):
            t = bars[i][0]
            if t % (STEP * 3600) or t not in btc:  # Same clock times for every coin.
                continue
            f = features(bars[i - NEED + 1:i + 1], data["BTC"][max(0, btc[t] - 10):btc[t] + 1])  # Only bars closed by then.
            if f:
                score, stage = rate(f, "crypto", cfg)
                rows.append((t, sym, score, stage, bars[i + 24][4] / bars[i][4] - 1))
    market = {}
    for t, _, _, _, move in rows:
        market.setdefault(t, []).append(move)
    print(f"{len(data)} coins, {len(rows)} checks, {len(market) * STEP / 24:.0f} days")

    def show(name, keep):
        hit, last = [], {}
        for r in sorted(r for r in rows if keep(r)):  # One case per coin per day, like the live app.
            if r[0] - last.get(r[1], 0) >= 86400:
                last[r[1]] = r[0]
                hit.append(r)
        if hit:
            pump = [statistics.fmean(x >= .05 for x in market[r[0]]) for r in hit]
            print(f"{name:26} cases {len(hit):5}  pumped {statistics.fmean(r[4] >= .05 for r in hit):6.1%}  (other coins, same time {statistics.fmean(pump):6.1%})"
                  f"  fell 5%+ {statistics.fmean(r[4] <= -.05 for r in hit):6.1%}  average {statistics.fmean(r[4] for r in hit):+.2%}  vs market {statistics.fmean(r[4] - statistics.fmean(market[r[0]]) for r in hit):+.2%}")
        else:
            print(f"{name:26} no cases")
    show("all", lambda r: True)
    for low in (50, 60, 75):
        show(f"early, score >= {low}", lambda r: r[3] == "early" and r[2] >= low)
    show("rising, score >= 50", lambda r: r[3] == "rising" and r[2] >= 50)
    show("late", lambda r: r[3] == "late")


main()
