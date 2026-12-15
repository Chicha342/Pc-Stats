"""Builds the 3D figures of the banners (src/assets/forms/*.bin) as clouds of points lying on a surface.
Every figure is a signed distance function; rays of a regular grid from six sides find its surface, so
the points stand in even rows. Run from the project root: python scripts/art/forms.py

A point is 12 bytes: x, y, z and the second material as int16 (1 = 8192), the normal as int8, one spare byte."""
import os
import sys

import numpy as np

OUT = "src/assets/forms/"
STEP = 0.022  # distance between the points; the figures are about 2 units high


def v(*a):
    return np.array(a, float)


def length(p):
    return np.sqrt((p * p).sum(-1))


def box(p, half, r=0.0):
    q = np.abs(p) - (v(*half) - r)
    return length(np.maximum(q, 0)) + np.minimum(q.max(-1), 0) - r


def cylinder(p, axis, radius, half, r=0.0):
    side = [i for i in range(3) if i != axis]
    d = np.stack([length(p[..., side]) - radius + r, np.abs(p[..., axis]) - half + r], -1)
    return length(np.maximum(d, 0)) + np.minimum(d.max(-1), 0) - r


def torus(p, axis, R, r):
    side = [i for i in range(3) if i != axis]
    return np.hypot(length(p[..., side]) - R, p[..., axis]) - r


def capsule(p, a, b, r):
    a, b = v(*a), v(*b)
    t = np.clip(((p - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)
    return length(p - a - t[..., None] * (b - a)) - r


def smooth(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def union(*a):
    return np.minimum.reduce(a)


def turn(p, axis, angle):
    c, s = np.cos(angle), np.sin(angle)
    i, j = [k for k in range(3) if k != axis]
    q = p.copy()
    q[..., i], q[..., j] = c * p[..., i] + s * p[..., j], -s * p[..., i] + c * p[..., j]
    return q


# ---------- the figures: each returns (main material, second material) ----------
NOTHING = 9.0


def apps(p):  # tiles of a start screen, one of them picked
    main, gold = [], None
    lift = [0.0, 0.16, 0.05, 0.1, 0.42, 0.0, 0.22, 0.03, 0.13]
    for i in range(9):
        c = v((i % 3 - 1) * 0.72, (1 - i // 3) * 0.72, lift[i])
        d = box(p - c, (0.31, 0.31, 0.12), 0.1)
        if i == 4:
            gold = d
        else:
            main.append(d)
    return union(*main), gold


def games(p):  # gamepad
    flat = p * v(1, 1, 1.35)
    body = box(p, (0.86, 0.44, 0.19), 0.18)
    for s in (-1, 1):
        body = smooth(body, capsule(flat, (s * 0.76, 0.04, 0), (s * 1.04, -0.66, -0.04), 0.29), 0.3)
        body = smooth(body, box(p - v(s * 0.7, 0.42, -0.06), (0.24, 0.09, 0.1), 0.07), 0.06)
    sticks = [f for s in (-1, 1) for f in (cylinder(p - v(s * 0.34, -0.12, 0.26), 2, 0.1, 0.12), cylinder(p - v(s * 0.34, -0.12, 0.39), 2, 0.19, 0.05, 0.04))]
    cross = union(box(p - v(-0.76, 0.13, 0.25), (0.2, 0.068, 0.07), 0.03), box(p - v(-0.76, 0.13, 0.25), (0.068, 0.2, 0.07), 0.03))
    buttons = union(*[cylinder(p - v(0.76 + x, 0.13 + y, 0.25), 2, 0.078, 0.08, 0.035) for x, y in ((0.15, 0), (-0.15, 0), (0, 0.15), (0, -0.15))])
    return union(body, *sticks, cross), buttons


def music(p):  # over-ear headphones
    q = np.abs(p) * v(1, 0, 1) + p * v(0, 1, 0)  # the two halves are alike, so are front and back
    x, y, z = q[..., 0], q[..., 1], q[..., 2]

    def plate(a, b, half_a, half_b, r):
        d = np.stack([np.abs(a) - half_a + r, np.abs(b) - half_b + r], -1)
        return length(np.maximum(d, 0)) + np.minimum(d.max(-1), 0) - r

    # the arc over the head: wide on the top, narrow where it meets the sliders
    up = y + 0.12
    off = np.hypot(x, up / 1.08) - 0.86
    angle = np.arctan2(x, up / 1.08)  # 0 on the top
    wide = 0.1 + 0.11 * np.clip(np.cos(angle), 0, 1)
    band = np.maximum(plate(off, z, 0.05, wide, 0.045), 0.2 - y) * 0.9
    # soft lining, stitched into rolls
    roll = 0.055 + 0.012 * np.abs(np.cos(angle * 7.5))
    lining = np.maximum(plate(off + 0.07, z, roll, wide - 0.02, 0.05), np.abs(angle) - 0.84) * 0.75
    slider = np.maximum(plate(off, z, 0.03, 0.07, 0.02), np.abs(y - 0.14) - 0.12)

    # a cup in its own axes: x looks outwards
    c = turn(q - v(0.86, -0.4, 0), 2, -0.09) * v(1, 1 / 1.16, 1)
    cx, r = c[..., 0], np.hypot(c[..., 1], c[..., 2])
    # a fork holds the cup on two pivots
    fork = np.maximum(plate(r - 0.5, cx - 0.06, 0.04, 0.055, 0.035), -0.03 - c[..., 1])
    pivot = cylinder(c - v(0.06, 0, 0.5), 2, 0.075, 0.07, 0.03)
    neck = capsule(q, (0.875, 0.03, 0), (0.905, 0.13, 0), 0.05)
    cushion = plate(r - 0.32, cx + 0.13, 0.14, 0.13, 0.12)
    inside = cylinder(c - v(-0.07, 0, 0), 0, 0.24, 0.05)
    shell = cylinder(c - v(0.06, 0, 0), 0, 0.45, 0.1, 0.07)
    dish = cylinder(c - v(0.2, 0, 0), 0, 0.32, 0.085, 0.04)  # the outer face is sunk
    shell = np.maximum(shell, -dish)
    cap = cylinder(c - v(0.11, 0, 0), 0, 0.19, 0.06, 0.04)
    ring = np.hypot(r - 0.315, cx - 0.15) - 0.045
    return union(band, lining, fork, neck, cushion, inside, shell, cap), union(slider, pivot, ring)


def reports(p):  # columns that grow
    main = [box(p - v(0, -0.93, 0), (1.22, 0.06, 0.42), 0.05)]
    for i, h in enumerate((0.42, 0.78, 0.6, 1.12)):
        main.append(box(p - v(-0.92 + i * 0.46, -0.85 + h / 2, 0), (0.17, h / 2, 0.2), 0.06))
    return union(*main), box(p - v(0.92, 0.0, 0), (0.17, 0.86, 0.2), 0.06)


def calendar(p):  # a sheet on a spring, days and the day of today
    main = [box(p - v(0, -0.08, 0), (1.08, 0.88, 0.1), 0.09), box(p - v(0, 0.56, 0.06), (1.08, 0.24, 0.12), 0.09)]
    gold = []
    for x in np.linspace(-0.84, 0.84, 8):
        gold.append(torus(p - v(x, 0.8, 0.0), 0, 0.13, 0.026))
    for r in range(4):
        for c in range(6):
            d = box(p - v((c - 2.5) * 0.325, 0.12 - r * 0.28, 0.13), (0.115, 0.095, 0.06 if (r, c) != (2, 3) else 0.16), 0.04)
            (gold if (r, c) == (2, 3) else main).append(d)
    return union(*main), union(*gold)


def goals(p):  # target and the arrow in it
    main = [cylinder(p - v(0, 0, -0.1), 2, 0.98, 0.05, 0.03)]
    for R in (0.9, 0.62, 0.34):
        main.append(torus(p * v(1, 1, 0.8) - v(0, 0, -0.02), 2, R, 0.085))
    q = turn(turn(p, 1, -0.62), 0, 0.38)
    arrow = [cylinder(p, 2, 0.13, 0.1, 0.05), cylinder(q - v(0, 0, 0.75), 2, 0.034, 0.75)]
    for a in (0, 1, 2):
        w = turn(q, 2, a * np.pi * 2 / 3)
        arrow.append(box(w - v(0, 0.1, 1.32 - 0.0), (0.014, 0.12, 0.2), 0.012))
    return union(*main), union(*arrow)


def history(p):  # clock that goes back
    main = [torus(p, 2, 0.78, 0.085), cylinder(p - v(0, 0, -0.08), 2, 0.74, 0.03)]
    for a in range(12):
        w = turn(p, 2, a * np.pi / 6)
        main.append(box(w - v(0, 0.58, 0), (0.028, 0.07 if a % 3 else 0.11, 0.04), 0.02))
    hands = [capsule(p, (0, 0, 0.06), (0, 0.44, 0.06), 0.045), capsule(p, (0, 0, 0.06), (-0.3, -0.16, 0.06), 0.045)]
    # arc around the dial, open at the top left, its head looks back
    angle = np.arctan2(p[..., 1], p[..., 0])
    arc = np.where((angle > 2.1) | (angle < -2.6), NOTHING, torus(p, 2, 1.06, 0.05))
    tip = v(1.06 * np.cos(2.1), 1.06 * np.sin(2.1), 0)
    head = [capsule(p, tip + v(-0.08, -0.05, 0), tip + v(0.2, 0.12, 0), 0.055), capsule(p, tip + v(-0.08, -0.05, 0), tip + v(0.1, -0.24, 0), 0.055)]
    return union(*main), union(arc, *hands, *head)


def scan(f, size=(1.5, 1.3, 1.6)):
    both = lambda q: np.minimum(*f(q))
    out = []
    for axis in range(3):
        i, j = [k for k in range(3) if k != axis]
        a = np.arange(-size[i], size[i], STEP)
        b = np.arange(-size[j], size[j], STEP)
        A, B = np.meshgrid(a, b)
        A = A + (np.arange(len(b)) % 2)[:, None] * STEP / 2  # every second row is shifted
        for side in (-1, 1):
            p = np.zeros((A.size, 3))
            p[:, i], p[:, j], p[:, axis] = A.ravel(), B.ravel(), side * size[axis]
            for _ in range(140):
                d = both(p)
                go = np.abs(p[:, axis]) <= size[axis] + 1e-6
                p[:, axis] -= side * np.where(go, np.clip(d, -0.02, 0.5) * 0.7, 0)
            p = p[(np.abs(both(p)) < 0.002) & (np.abs(p[:, axis]) < size[axis])]
            n = np.stack([both(p + e) - both(p - e) for e in np.eye(3) * 0.002], -1)
            n /= length(n)[:, None] + 1e-9
            # each side keeps what looks at it, so the rows of two sides do not mix
            keep = n[:, axis] * side >= np.abs(n).max(-1) - 1e-6
            p, n = p[keep], n[keep]
            main, gold = f(p)
            out.append(np.column_stack([p, gold < main, n]))
    return np.concatenate(out)


def globe():
    """Meridians and parallels, places on them, the ways between and a ring around."""
    R, out = 0.92, []
    line = lambda n, gold, p: out.append(np.column_stack([p * 1.0, np.full(n, gold), p / length(p)[:, None]]))
    ball = lambda lat, lon, r=R: np.stack([r * np.cos(lat) * np.cos(lon), r * np.sin(lat), r * np.cos(lat) * np.sin(lon)], -1)
    for k in range(24):  # meridians
        lat = np.arange(-1.45, 1.45, 0.021)
        line(len(lat), 0, ball(lat, np.full_like(lat, k * np.pi / 12)))
    for lat in np.linspace(-1.31, 1.31, 11):
        n = int(2 * np.pi * np.cos(lat) / 0.021)
        line(n, 0, ball(np.full(n, lat), np.arange(n) / n * 2 * np.pi))
    # a thin skin between the lines gives the body
    n = 5200
    k = np.arange(n) + 0.5
    line(n, 0, ball(np.arcsin(1 - 2 * k / n), k * np.pi * (1 + 5**0.5), R * 0.985))
    rng = np.random.default_rng(5)
    places = [(0.75, 0.3), (0.35, 1.35), (-0.25, 0.75), (0.6, 2.2), (-0.5, 1.9), (0.1, 2.9), (0.9, 4.0), (-0.1, 4.6), (0.4, 5.4), (-0.6, 5.9)]
    for lat, lon in places:
        d = rng.normal(size=(170, 3))
        d /= length(d)[:, None]
        c = ball(np.array(lat), np.array(lon))
        out.append(np.column_stack([c + d * 0.055, np.ones(170), d]))
    for a, b in ((0, 1), (1, 2), (1, 3), (3, 4), (3, 5), (6, 7), (7, 8), (8, 0), (8, 9), (5, 6)):
        s, e = (ball(np.array(x), np.array(y), 1) for x, y in (places[a], places[b]))
        w = np.arccos(np.clip(s @ e, -1, 1))
        t = np.linspace(0, 1, int(w / 0.014))[:, None]
        arc = (np.sin((1 - t) * w) * s + np.sin(t * w) * e) / np.sin(w)
        line(len(t), 1, arc * (R + 0.3 * w * t * (1 - t)))
    return np.concatenate(out)


def save(name, pts):
    # in a random order any first part of the file is the whole figure, only thinner
    pts = pts[np.random.default_rng(1).permutation(len(pts))]
    rec = np.zeros(len(pts), [("p", "<i2", 4), ("n", "i1", 4)])
    rec["p"] = np.round(pts[:, :4] * 8192)
    rec["n"][:, :3] = np.round(pts[:, 4:] * 127)
    os.makedirs(OUT, exist_ok=True)
    rec.tofile(f"{OUT}{name}.bin")
    print(name, len(pts), f"{rec.nbytes // 1024} KB")


if __name__ == "__main__":
    # names after the command: only these figures
    for f in (apps, games, music, reports, calendar, goals, history):
        if len(sys.argv) < 2 or f.__name__ in sys.argv:
            save(f.__name__, scan(f))
    if len(sys.argv) < 2 or "sites" in sys.argv:
        save("sites", globe())
