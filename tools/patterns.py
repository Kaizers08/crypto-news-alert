"""Trendline patterns, and support and resistance. The same rules as site/patterns.js.

A swing high is higher than the 3 candles on each side. It is used only after those 3 candles have closed, and before the candle we look at,
so nothing is read from later candles. The numbers here were set before the first test, and are not tuned to its result.
Everything is written for the long side. The same candles upside down give the short side."""
import math
from bisect import bisect_right

IDS = ["double", "shoulders", "flag", "pennant", "triangle", "coil", "wedge", "box", "channel", "tbreak", "tline", "level", "retest"]
FAR, FRESH = 120, 60  # A line starts at most 120 candles back, and was touched in the last 60.


class Tops:
    """The swing highs of one side, and the lines that can be drawn over them."""

    def __init__(self, high, low, close, atr):
        self.high, self.low, self.close, self.atr = high, low, close, atr
        self.at = [p for p in range(3, len(high) - 3) if high[p] > max(high[p - 3:p]) and high[p] >= max(high[p + 1:p + 4])]
        self.ends, self.sets, self.last = {}, {}, (-1, None)

    def end(self, p, q):
        """The first candle that closed clearly above the line through swing highs p and q."""
        if (p, q) not in self.ends:
            slope, room, j, n = (self.high[q] - self.high[p]) / (q - p), self.atr[q] / 4, p + 1, min(len(self.close), p + FAR + 2)
            while j < n and self.close[j] <= self.high[p] + slope * (j - p) + room:
                j += 1
            self.ends[p, q] = j if j < n else math.inf
        return self.ends[p, q]

    def lines(self, k):
        """All unbroken lines over the first k swing highs, best first: most touches, then longest."""
        if k not in self.sets:
            last, out = self.at[k - 1], []
            near = [p for p in self.at[max(0, k - 40):k] if p >= last - FAR]
            for a, p in enumerate(near):
                for q in near[a + 1:]:
                    if q - p < 10 or self.end(p, q) <= last + 3:
                        continue
                    slope, room, count, touch = (self.high[q] - self.high[p]) / (q - p), self.atr[q] / 4, 0, q
                    for r in near[a:]:
                        if abs(self.high[r] - (self.high[p] + slope * (r - p))) <= room:
                            count, touch = count + 1, max(touch, r)
                    out.append((count, touch - p, p, q, slope, touch))
            out.sort(key=lambda o: (-o[0], -o[1], o[2], o[3]))
            self.sets[k] = out
        return self.sets[k]

    def line(self, i):
        """The best line over the price just before candle i: (start, its price, slope, touches, last touch)."""
        if self.last[0] != i:
            k, best = bisect_right(self.at, i - 4), None
            for count, _, p, q, slope, touch in self.lines(k) if k > 1 else ():
                if p >= i - FAR and touch >= i - FRESH and self.end(p, q) >= i:
                    best = (p, self.high[p], slope, count, touch)
                    break
            self.last = (i, best)
        return self.last[1]


class Side:
    """One side of the candles. up: lines over the highs. down: lines under the lows, kept upside down."""

    def __init__(self, up, down, both, way):
        self.up, self.down, self.both, self.way = up, down, both, way
        self.high, self.low, self.close, self.atr = up.high, up.low, up.close, up.atr
        self.doubles, self.heads = {}, {}


class Levels:
    """Prices where the market turned at least twice, from the last 200 candles."""

    def __init__(self, up, down):
        self.up, self.down, self.last = up, down, (-1, None)

    def at(self, i):
        """[(bottom, top, touches, first touch)], lowest first."""
        if self.last[0] != i:
            points = []
            for side, sign in ((self.up, 1), (self.down, -1)):
                for p in side.at[bisect_right(side.at, i - 201):bisect_right(side.at, i - 4)]:
                    points.append((sign * side.high[p], p))
            points.sort()
            out, group, room = [], [], self.up.atr[i - 1] / 2
            for point in [*points, (math.inf, 0)]:
                if group and point[0] - group[0][0] > room:
                    times = [t for _, t in group]
                    if len(group) > 1 and max(times) - min(times) >= 10:
                        out.append((group[0][0], group[-1][0], len(group), min(times)))
                    group = []
                group.append(point)
            self.last = (i, out)
        return self.last[1]


def sides(high, low, close, atr):
    minus = lambda v: [-a for a in v]
    up, down = Tops(high, low, close, atr), Tops(minus(low), minus(high), minus(close), atr)
    both = Levels(up, down)
    return {1: Side(up, down, both, 1), -1: Side(down, up, both, -1)}


def crossed(s, i, line, room):
    """Candle i closed higher, and is the first to close above the line."""
    p, v, m = line[:3]
    return s.close[i] > s.close[i - 1] and s.close[i] > v + m * (i - p) + room and s.close[i - 1] <= v + m * (i - 1 - p) + room


def bounced(s, i, line, room):
    """Candle i came down to a line under the price and closed higher, above it."""
    p, v, m = line[:3]
    now = v + m * (i - p)
    return s.low[i] <= now + room and s.close[i] > now and s.close[i] > s.close[i - 1] > v + m * (i - 1 - p)


def drawn(line, i):
    p, v, m = line[:3]
    return p, v, i, v + m * (i - p)


def pair(s, i):
    """The shape between the best line above and the best line below, and which one it is."""
    u, d = s.up.line(i), s.down.line(i)
    if not u or not d:
        return None
    d = (d[0], -d[1], -d[2], d[3], d[4])
    start = max(u[0], d[0])
    if i - 1 - start < 15:
        return None
    us, ds, ue, de = (o[1] + o[2] * (j - o[0]) for j in (start, i - 1) for o in (u, d))
    wide, now = us - ds, ue - de
    if wide < 2 * s.atr[i - 1] or now <= wide / 10:
        return None
    top, low = (ue - us) / wide, (de - ds) / wide
    if now < 0.7 * wide:
        if abs(low) <= 0.15:
            return None  # A descending triangle, which belongs to the short side.
        kind = "triangle" if abs(top) <= 0.15 and low > 0 else "wedge" if top < 0 and low < 0 else "coil" if top < 0 < low else None
    elif now <= 1.4 * wide:
        kind = "box" if abs(top) <= 0.25 and abs(low) <= 0.25 else "channel" if top * low > 0 else None
    else:
        kind = None
    return kind and (kind, u, d)


def flag(s, i):
    """A strong rise (the pole), then a short rest of 5 to 20 candles. (kind, upper line, lower line, pole)"""
    high, low, t = s.high, s.low, i - 21
    for j in range(i - 20, i - 5):
        if high[j] > high[t]:
            t = j
    b = t - 10
    for j in range(t - 9, t + 1):
        if low[j] < low[b]:
            b = j
    pole = high[t] - low[b]
    if pole < 4 * s.atr[t] or max(high[i - 31:i]) > high[t] or min(low[t + 1:i]) < high[t] - pole / 2:
        return None
    n = i - 1 - t
    mid, square = (n - 1) / 2, n * (n * n - 1) / 12
    ma = mb = 0.0
    for k in range(n):
        ma += (k - mid) * high[t + 1 + k]
        mb += (k - mid) * low[t + 1 + k]
    ma, mb = ma / square, mb / square
    if ma > 0:
        return None
    a = max(high[t + 1 + k] - ma * k for k in range(n))
    c = min(low[t + 1 + k] - mb * k for k in range(n))
    first, last = a - c, a + ma * (n - 1) - (c + mb * (n - 1))
    kind = "pennant" if last < 0.7 * first and mb > 0 else "flag" if mb <= 0 and 0.6 * first <= last <= 1.5 * first else None
    return kind and (kind, (t + 1, a, ma), (t + 1, c, mb), (b, low[b], t, high[t]))


def finish(s, r, neck, floor):
    """The first candle after r that closed above the neckline, and the first that went below the lowest low."""
    p, v, m = neck
    room, broke, dead = s.atr[r] / 10, math.inf, math.inf
    for j in range(r + 1, min(len(s.close), r + 42)):
        if s.low[j] < floor:
            dead = j
            break
        if s.close[j] > v + m * (j - p) + room:
            broke = j
            break
    return broke, dead


def highest(v, a, b):
    """The first highest value from a to b, both included."""
    for j in range(a + 1, b + 1):
        if v[j] > v[a]:
            a = j
    return a


def double(s, r):
    """Two lows at about the same price, r being the second. (neckline, points, breakout, end)"""
    if r not in s.doubles:
        lows, low, high, found = s.down.at, s.low, s.high, None
        for k in range(bisect_right(lows, r - 10) - 1, -1, -1):
            left = lows[k]
            if left < r - 80:
                break
            floor = min(low[left], low[r])
            if abs(low[left] - low[r]) > s.atr[r] / 2 or min(low[left:r + 1]) < floor:
                continue
            n = highest(high, left, r)
            if high[n] - floor >= 3 * s.atr[r] and max(high[max(0, left - 30):left + 1]) >= high[n]:
                neck = (n, high[n], 0.0)
                found = (neck, (left, n, r), *finish(s, r, neck, floor))
                break
        s.doubles[r] = found
    return s.doubles[r]


def shoulders(s, r):
    """An upside-down head and shoulders, r being the right shoulder."""
    if r not in s.heads:
        s.heads[r] = None
        lows, low, high, atr = s.down.at, s.low, s.high, s.atr[r]

        def lowest(end):
            best = None
            for p in lows[bisect_right(lows, end - 61):bisect_right(lows, end - 5)]:
                if best is None or low[p] < low[best]:
                    best = p
            return best
        head = lowest(r)
        left = None if head is None else lowest(head)
        if left is not None and low[head] < min(low[left], low[r]) - atr and min(low[left:r + 1]) >= low[head] and 0.4 <= (r - head) / (head - left) <= 2.5:
            a, b = highest(high, left, head), highest(high, head, r)
            if b > a:
                neck = (a, high[a], (high[b] - high[a]) / (b - a))
                tall = neck[1] + neck[2] * (head - a) - low[head]
                if tall >= 3 * atr and abs(low[left] - low[r]) <= 0.35 * tall and max(high[max(0, left - 30):left + 1]) >= neck[1] + neck[2] * (left - a):
                    s.heads[r] = (neck, (left, a, head, b, r), *finish(s, r, neck, low[head]))
    return s.heads[r]


def shapes(s, i):
    """Every pattern around candle i: (id, whether candle i is the signal, its lines, the price that matters)."""
    out, room = [], s.atr[i - 1] / 10
    k = bisect_right(s.down.at, i - 4)
    for name, make in (("double", double), ("shoulders", shoulders)):
        for r in reversed(s.down.at[max(0, k - 3):k]):
            f = make(s, r) if i - r <= 40 else None
            if f and i <= f[2] and i < f[3]:
                neck, points = f[0], f[1]
                path = [(points[0], s.low[points[0]])] + [(p, s.high[p] if n % 2 == 0 else s.low[p]) for n, p in enumerate(points[1:])]
                out.append((name, i == f[2] and s.close[i] > s.close[i - 1], [(*a, *b) for a, b in zip(path, path[1:])] + [(points[1], neck[1], i, neck[1] + neck[2] * (i - neck[0]))], neck[1] + neck[2] * (i - neck[0])))
                break
    f = flag(s, i)
    if f:
        out.append((f[0], crossed(s, i, f[1], room), [drawn(f[1], i), drawn(f[2], i), f[3]], f[1][1] + f[1][2] * (i - f[1][0])))
    f = pair(s, i)
    if f:
        kind, u, d = f
        hit = bounced(s, i, d, s.atr[i - 1] / 4) if kind == "channel" else crossed(s, i, u, room)
        out.append((kind, hit, [drawn(u, i), drawn(d, i)], drawn(d if kind == "channel" else u, i)[3]))
    u, d = s.up.line(i), s.down.line(i)
    if u and u[3] >= 3 and u[2] * (u[4] - u[0]) <= -s.atr[i - 1]:
        out.append(("tbreak", crossed(s, i, u, room), [drawn(u, i)], drawn(u, i)[3]))
    if d and d[3] >= 3 and -d[2] * (d[4] - d[0]) >= s.atr[i - 1]:
        d = (d[0], -d[1], -d[2])
        out.append(("tline", bounced(s, i, d, s.atr[i - 1] / 4), [drawn(d, i)], drawn(d, i)[3]))
    return out


def turns(s, i):
    """Whether candle i held a support, or came back to a broken resistance and held it."""
    c, low, out = s.close, s.low, set()
    if c[i] <= c[i - 1]:
        return out
    atr = s.atr[i - 1]
    for bottom, top, _, _ in s.both.at(i):
        if s.way < 0:
            bottom, top = -top, -bottom
        if not (low[i] <= top + atr / 10 and c[i] > top and c[i - 1] >= bottom):
            continue
        j = i - 3
        while j > i - 21 and not c[j - 1] <= top < c[j]:
            j -= 1
        if j > i - 21 and min(c[j:i]) >= bottom and max(c[j:i]) >= top + atr / 2 and sum(a <= top for a in c[j - 10:j]) >= 8:
            out.add("retest")
        elif sum(a > top for a in c[i - 10:i]) >= 8:
            out.add("level")
    return out


def found(s, i):
    """The names of the signals that candle i gives, for the side s. All of them need a close above the last one."""
    if s.close[i] <= s.close[i - 1]:
        return []
    hits = {name for name, hit, _, _ in shapes(s, i) if hit} | turns(s, i)
    return [name for name in IDS if name in hits]
