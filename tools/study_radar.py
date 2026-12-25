"""Measure what coins did in the 24 hours after each radar pattern, and write radar_stats.json.
Usage: python tools/study_radar.py
Coins are chosen by today's trading volume, so coins that died are missing. That flatters "UP after a crash" the most."""
import statistics
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from tracker.prices import binance
from tracker.pump_radar import NEED, features, pattern, universe
from tracker.util import ROOT, config, day, save

PAGES, STEP = 8, 4  # 8 x 1000 hours of history, checked every 4 hours.


def history(pair, now):
    bars = {}
    for k in range(PAGES, 0, -1):
        bars.update({b[0]: b for b in binance(pair, "1h", 1000, start=now - k * 1000 * 3600)})
    return [bars[t] for t in sorted(bars) if t + 3600 <= now]


def direction(cases):
    """A call needs a lean of 6 points, the same side in both halves, and many separate days."""
    up = [m > 0 for _, m in cases]
    half = len(up) // 2
    a, b, c = statistics.fmean(up), statistics.fmean(up[:half]), statistics.fmean(up[half:])
    if len(up) < 150 or len({t // 86400 for t, _ in cases}) < 60:
        return 0
    if a >= .56 and min(b, c) >= .52:
        return 1
    return -1 if a <= .44 and max(b, c) <= .48 else 0


def main():
    cfg, now = config(), time.time()
    pairs = universe(cfg)
    with ThreadPoolExecutor(8) as pool:
        data = dict(zip([p[1] for p in pairs], pool.map(lambda p: history(p[2], now), pairs)))
    btc, last, found, times = {b[0]: i for i, b in enumerate(data["BTC"])}, {}, {}, []
    for sym, bars in data.items():
        for i in range(NEED, len(bars) - 24):
            t = bars[i][0]
            if t % (STEP * 3600) or t not in btc:
                continue
            f = features(bars[i - NEED + 1:i + 1], data["BTC"][max(0, btc[t] - 10):btc[t] + 1])  # Only bars closed by then.
            if not f:
                continue
            key = pattern(f)
            if t - last.get((sym, key), 0) >= 86400:  # One case per coin, pattern and day.
                last[sym, key] = t
                times.append(t)
                found.setdefault(key, []).append((t, bars[i + 24][4] / bars[i][4] - 1))
    out = {"made": day(now), "coins": len(data), "days": round((max(times) - min(times)) / 86400), "patterns": {}}
    for key, cases in found.items():
        cases.sort()
        moves = [m for _, m in cases]
        out["patterns"][key] = {"n": len(moves), "up": round(statistics.fmean(m > 0 for m in moves), 3), "down": round(statistics.fmean(m < 0 for m in moves), 3),
                                "big_up": round(statistics.fmean(m >= .05 for m in moves), 3), "big_down": round(statistics.fmean(m <= -.05 for m in moves), 3),
                                "direction": direction(cases)}
        print(key, out["patterns"][key])
    save(ROOT / "radar_stats.json", out)


if __name__ == "__main__":
    main()
