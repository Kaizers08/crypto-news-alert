"""Draw the app icons (a rising line with an arrow) without any image library."""
import math
import struct
import zlib
from pathlib import Path

POINTS = [(.24, .66), (.42, .50), (.55, .60), (.76, .34)]
SEGMENTS = [*zip(POINTS, POINTS[1:]), ((.76, .34), (.62, .34)), ((.76, .34), (.76, .48))]


def distance(x, y, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    t = max(0, min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)))
    return math.hypot(x - a[0] - t * dx, y - a[1] - t * dy)


def draw(size):
    rows = bytearray()
    for j in range(size):
        rows.append(0)
        for i in range(size):
            d = min(distance((i + .5) / size, (j + .5) / size, a, b) for a, b in SEGMENTS)
            k = max(0, min(1, (.035 - d) * size + .5))
            rows += bytes(round(p + (q - p) * k) for p, q in zip((11, 11, 11), (83, 197, 86)))

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(bytes(rows), 9)) + chunk(b"IEND", b"")


out = Path(__file__).resolve().parent.parent / "site" / "icons"
out.mkdir(parents=True, exist_ok=True)
for s in (180, 192, 512):
    (out / f"icon-{s}.png").write_bytes(draw(s))
