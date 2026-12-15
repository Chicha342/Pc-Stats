"""The icon of the current design: the twisted ring of points of src/components/DayForm.tsx on a dark tile.
Every size is drawn on its own, the smaller the picture, the fewer and the larger the points."""
import numpy as np
from PIL import Image, ImageDraw

# picture size up to: points around the ring, points around its band, width of a point against the gap between two,
# how bright the body under the points is (the smallest pictures are nearly all body)
DETAIL = [(20, 40, 12, 0, 1), (32, 36, 8, 1.15, 0.62), (48, 46, 10, 1.1, 0.4), (64, 54, 12, 1.05, 0.3), (128, 80, 17, 0.95, 0.2), (9999, 104, 22, 0.85, 0.15)]
TURN, LEAN, TIME = 0.5, 1.0, 1.0


def rgb(colour):
    return np.array([int(colour[i : i + 2], 16) for i in (1, 3, 5)], float)


def form(around, across, turn=TURN, lean=LEAN, time=TIME):
    """Places (x, y) with the nearness 0..1 and the depth of the points. Same sums as the vertex shader of DayForm."""
    i, j = [v.ravel() for v in np.meshgrid(np.arange(around), np.arange(across), indexing="ij")]
    a, b = i / around * 2 * np.pi, (j + (i % 2) / 2) / across * 2 * np.pi
    twist = a * 1.5 + time * 0.25
    wave = 0.5 + 0.5 * np.sin(a * 3 + b * 2 + time * 0.6)
    ex, ey = np.cos(b) * (0.31 + 0.06 * wave), np.sin(b) * (0.11 + 0.09 * wave)
    r = 1 + ex * np.cos(twist) - ey * np.sin(twist)
    x, y, z = r * np.cos(a), ex * np.sin(twist) + ey * np.cos(twist), r * np.sin(a)
    x, z = x * np.cos(turn) + z * np.sin(turn), z * np.cos(turn) - x * np.sin(turn)
    y, z = y * np.cos(lean) - z * np.sin(lean), y * np.sin(lean) + z * np.cos(lean)
    depth = 3.6 - z
    near = np.clip((z + 1.5) / 2.9, 0, 1)
    near = near * near * (3 - 2 * near)
    return np.stack([x / depth, -y / depth, near, z], 1)


def tile(size, lo, hi, ground, pose=()):
    """RGBA picture. `lo` and `hi` colour the far and the near points, `ground` the tile."""
    around, across, fat, body = next(d[1:] for d in DETAIL if size <= d[0])
    k = max(2, 1024 // size)
    big = size * k
    lo, hi, ground = rgb(lo), rgb(hi), rgb(ground)

    # the tile: light falls from the upper left, as on the banner
    v, u = np.mgrid[0:big, 0:big] / big
    glow = np.exp(-(((u - 0.2) / 0.6) ** 2 + ((v - 0.05) / 0.5) ** 2))[..., None]
    base = ground * 0.8 + (lo * 0.55 - ground * 0.8) * glow * 0.75
    img = Image.fromarray(np.uint8(np.clip(base, 0, 255))).convert("RGBA")

    p = form(around, across, *pose)
    box = p[:, :2].min(0), p[:, :2].max(0)
    scale = big * (0.84 if size > 48 else 0.9) / max(box[1] - box[0])
    gap = scale * 2.6 / 3.6 / around * 2
    draw = ImageDraw.Draw(img)

    skin = form(400, 60, *pose)
    low, high = np.percentile(skin[:, 2], (2, 98))
    # the body and the points go together, far ones first: a near side hides the far one
    parts = [(*q, big * 0.03, body, 0.45 if size > 48 else 0.6) for q in skin]
    if fat:
        parts += [(*q[:3], q[3] + 0.06, gap * fat, 1, 0.2) for q in p]
    for x, y, near, _, width, strength, floor in sorted(parts, key=lambda q: q[3]):
        x, y = (np.array((x, y)) - (box[0] + box[1]) / 2) * scale + big / 2
        near = min(1, max(0, (near - low) / (high - low)))
        d = width * (0.65 + 0.35 * near) / 2
        alpha = strength * (floor + (1 - floor) * near)
        c = ground * (1 - alpha) + (lo + (hi - lo) * near) * alpha
        draw.ellipse((x - d, y - d, x + d, y + d), fill=tuple(int(n) for n in c))

    mask = Image.new("L", (big, big))
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, big - 1, big - 1), big * 0.23, fill=255)
    rim = Image.new("RGBA", (big, big))
    ImageDraw.Draw(rim).rounded_rectangle((0, 0, big - 1, big - 1), big * 0.23, outline=(255, 255, 255, 46), width=round(big * 0.014))
    img = Image.alpha_composite(img, rim)
    img.putalpha(mask)
    return img.resize((size, size), Image.LANCZOS)
