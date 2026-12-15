"""Draws the relief art of the UI (src/assets/relief) in every colour profile and writes
the tokens of the profiles (src/styles/accents.css) from tokens.css. Needs numpy and Pillow.
Run from the project root: python scripts/art/relief.py"""
import os
import re

import numpy as np
from PIL import Image

OUT = "src/assets/relief/"

# The art and the tokens are drawn in green and brass, then turned in OKLCH: lightness stays,
# so contrast stays. main hue, its chroma, hue of the second material, its chroma, own tokens.
ACCENTS = {
    "green": None,
    "ocean": (242, 1.0, 85, 1.0, {}),
    "amethyst": (303, 1.12, 58, 0.95, {}),
    "garnet": (8, 1.25, 85, 1.0, {}),
    "gold": (70, 0.95, 88, 0.5, {
        "light": {"--near": "#a14600", "--over": "#b3261e"},
        "dark": {"--near": "#ff9f5a", "--over": "#ff7b6b"},
    }),
}
GREEN, BRASS = 165, 85

M1 = np.array([[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]])
M2 = np.array([[0.2104542553, 0.7936177850, -0.0040720468], [1.9779984951, -2.4285922050, 0.4505937099], [0.0259040371, 0.7827717662, -0.8086757660]])
M1I, M2I = np.linalg.inv(M1), np.linalg.inv(M2)


def to_lch(rgb):
    c = np.clip(rgb, 0, 255) / 255
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    lab = np.cbrt(lin @ M1.T) @ M2.T
    return lab[..., 0], np.hypot(lab[..., 1], lab[..., 2]), np.degrees(np.arctan2(lab[..., 2], lab[..., 1])) % 360


def linear(L, C, h):
    a = np.radians(h)
    return (np.stack([L, C * np.cos(a), C * np.sin(a)], -1) @ M2I.T) ** 3 @ M1I.T


def to_rgb(L, C, h):
    """Colours outside of sRGB lose chroma, not lightness."""
    L, C, h = np.broadcast_arrays(L, C, h)
    k = np.ones_like(L)
    for _ in range(14):
        lin = linear(L, C * k, h)
        k = np.where((lin.min(-1) < -0.002) | (lin.max(-1) > 1.002), k * 0.93, k)
    lin = np.clip(linear(L, C * k, h), 0, 1)
    return 255 * np.where(lin <= 0.0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - 0.055)


def turn(rgb, accent):
    main, mc, second, sc, _ = accent
    L, C, h = to_lch(rgb)
    a = to_rgb(L, C * mc, main + (np.clip(h, 110, 215) - GREEN) * 0.5)
    b = to_rgb(L, C * sc, second + np.clip(h - BRASS, -20, 20) * 0.6)
    w = np.clip((128 - h) / 22, 0, 1) * (h > 20)
    return a + (b - a) * w[..., None]


def tokens():
    """accents.css: where the art lies, and every colour of tokens.css turned to the profile."""
    src = open("src/styles/tokens.css", encoding="utf8").read()
    keep = ("--over", "--near", "--danger", "--on-danger")

    def turned(block, accent):
        out = []
        for name, value in re.findall(r"(--[\w-]+):\s*([^;]+);", block):
            if name in keep or not re.search(r"#[0-9a-f]{6}|rgba", value):
                continue
            def hexa(m):
                return "#%02x%02x%02x" % tuple(int(round(v)) for v in turn(col(m[0]), accent))
            def rgba(m):
                r = turn(np.array([float(v) for v in m[1].split(",")]), accent)
                return "rgba(%d, %d, %d," % tuple(int(round(v)) for v in r)
            new = re.sub(r"rgba\((\d+, \d+, \d+),", rgba, re.sub(r"#[0-9a-f]{6}", hexa, value))
            if new != value:
                out.append(f"  {name}: {new};")
        return out

    blocks = {k: src[src.index(k + " {"):].split("}", 1)[0] for k in (":root", ".dark", ".wrapped")}
    css = ["/* Colour profiles. Written by scripts/art/relief.py from tokens.css, do not edit by hand. */"]
    for name, accent in ACCENTS.items():
        art = [f'  --art-{f[:-5]}: url("../assets/relief/{name}/{f}");' for f in sorted(os.listdir(OUT + name))]
        me = f'[data-accent="{name}"]'
        if accent is None:
            css += [":root,\n" + me + " {", *art, "}"]
            continue
        own = accent[4]
        css += [me + " {", *art, *turned(blocks[":root"], accent), *[f"  {k}: {v};" for k, v in own.get("light", {}).items()], "}"]
        css += [f".dark{me},\n{me} .dark {{", *turned(blocks[".dark"], accent), *[f"  {k}: {v};" for k, v in own.get("dark", {}).items()], "}"]
        css += [me + " .wrapped {", *turned(blocks[".wrapped"], accent), "}"]
    open("src/styles/accents.css", "w", encoding="utf8", newline="\n").write("\n".join(css) + "\n")


def fft_blur(a, sx, sy=None):
    sy = sx if sy is None else sy
    h, w = a.shape
    p = int(3 * max(sx, sy)) + 1
    b = np.pad(a, p, mode="edge")
    fy = np.fft.fftfreq(b.shape[0])[:, None]
    fx = np.fft.rfftfreq(b.shape[1])[None, :]
    g = np.exp(-2 * np.pi**2 * ((fx * sx) ** 2 + (fy * sy) ** 2))
    return np.fft.irfft2(np.fft.rfft2(b) * g, b.shape)[p : p + h, p : p + w]


def noise(w, h, sx, sy, seed):
    # blurred on a wrapped canvas bigger than needed, so the edges look like the middle
    H2, W2 = h + int(4 * sy), w + int(4 * sx)
    n = np.random.default_rng(seed).standard_normal((H2, W2))
    fy, fx = np.fft.fftfreq(H2)[:, None], np.fft.rfftfreq(W2)[None, :]
    n = np.fft.irfft2(np.fft.rfft2(n) * np.exp(-2 * np.pi**2 * ((fx * sx) ** 2 + (fy * sy) ** 2)), n.shape)[:h, :w]
    return (n - n.mean()) / n.std()


def col(c):
    return np.array([int(c[i : i + 2], 16) for i in (1, 3, 5)], float)


def ramp(v, stops):
    xs = [s[0] for s in stops]
    cs = np.array([col(s[1]) for s in stops])
    return np.stack([np.interp(v, xs, cs[:, i]) for i in range(3)], -1)


def save(name, rgb, size, q=86):
    rgb = np.clip(rgb, 0, 255)
    small = np.asarray(Image.fromarray(rgb.astype("uint8")).resize(size, Image.LANCZOS), float)
    for accent, p in ACCENTS.items():
        os.makedirs(OUT + accent, exist_ok=True)
        img = small if p is None else turn(small, p)
        Image.fromarray(np.clip(img, 0, 255).astype("uint8")).save(f"{OUT}{accent}/{name}.webp", quality=q, method=6)


def lit(z, k, light=(-0.5, -0.65, 0.6)):
    """Diffuse and specular light on a height field."""
    gy, gx = np.gradient(z)
    nx, ny, nz = -gx * k, -gy * k, np.ones_like(z)
    l = np.sqrt(nx**2 + ny**2 + 1)
    L = np.array(light) / np.linalg.norm(light)
    d = (nx * L[0] + ny * L[1] + nz * L[2]) / l
    H = L + np.array([0, 0, 1])
    H /= np.linalg.norm(H)
    s = np.clip((nx * H[0] + ny * H[1] + nz * H[2]) / l, 0, 1)
    return np.clip(d, 0, 1), s


def paper(name, f, levels, colors, size, lip="#ffffff", lip_k=0.5, depth=1.0, grain=2.0, q=86):
    """Sheets of card cut along level lines of f, lying on each other."""
    h, w = f.shape
    img = np.ones((h, w, 3)) * col(colors[0])
    img *= (1 + 0.05 * noise(w, h, 300, 200, 5))[..., None]
    gy, gx = np.gradient(f)
    g = np.hypot(gx, gy) + 1e-6
    for i, t in enumerate(levels):
        m = np.clip((f - t) / g + 0.5, 0, 1)
        sh = np.clip(fft_blur(np.roll(m, (int(10 * depth), int(5 * depth)), (0, 1)), 16 * depth), 0, 1)
        near = np.clip(fft_blur(m, 4 * depth), 0, 1)
        img *= 1 - 0.5 * sh[..., None]
        img *= 1 - 0.28 * near[..., None]
        c = col(colors[i + 1])
        # the sheet is lighter near its lit edge and falls off inwards
        inner = np.clip(fft_blur(m, 60 * depth), 0, 1)
        sheet = c * (1.1 - 0.26 * inner)[..., None]
        d = (f - t) / g
        edge = np.exp(-(((d - 2.6) / 1.5) ** 2)) * np.clip(0.45 + 0.75 * (gx * 0.5 + gy * 0.85) / g, 0.05, 1)
        sheet = sheet + (col(lip) - sheet) * (edge * lip_k)[..., None]
        img = img * (1 - m[..., None]) + sheet * m[..., None]
    img += np.random.default_rng(1).normal(0, grain, (h, w, 1))
    save(name, img, size, q)


W, H = 2400, 720
SIZE = (1600, 480)
x = np.linspace(0, 1, W)[None, :].repeat(H, 0)
y = np.linspace(0, 1, H)[:, None].repeat(W, 1)


def apps():  # cut paper: ink, green, brass
    f = 2.5 * x + 0.9 * y + 0.36 * np.clip(x * 1.7, 0.12, 1) * noise(W, H, 120, 90, 11)
    paper("apps", f, [1.75, 2.1, 2.5, 2.9], ["#0c1714", "#0a3d31", "#0b6a52", "#c9a45c", "#e6cf97"], SIZE, "#fff3cf", 0.6)


def reports():  # strata
    f = 1.9 * x + 1.35 * y + 0.26 * np.clip(x * 1.8, 0.15, 1) * noise(W, H, 240, 45, 23)
    paper("reports", f, [1.45, 1.75, 2.05, 2.35, 2.65], ["#0b1815", "#0b2c25", "#0a4437", "#0b6450", "#178a6c", "#5cc4a2"], SIZE, "#d8fff0", 0.5)


def goals():  # terraces around one point
    cx, cy = 0.79, 0.52
    r = np.hypot((x - cx) * W / H, y - cy)
    f = -r * 2.0 + 0.16 * noise(W, H, 90, 90, 8)
    paper("goals", f, [-1.55, -1.2, -0.9, -0.6, -0.3], ["#0c1714", "#0b2f27", "#0a4b3c", "#0c7058", "#b98f45", "#f0dba6"], SIZE, "#fff3cf", 0.55)


def folds(name, seed, k, warm, leather=False):
    n = noise(W, H, 165, 120, seed)
    wx = noise(W, H, 240, 170, seed + 1)
    z = n + 0.5 * wx
    q = np.sin(z * 3.1) * 0.5 + 0.5
    z = fft_blur(q**1.6, 7) * 95 * k
    if leather:
        z = fft_blur(np.abs(np.sin(z * 0.011 + wx * 1.2)), 20) * 150 * k
        g = noise(W, H, 1.6, 1.6, 4) * 0.28 + noise(W, H, 3.2, 3.2, 9) * 0.3
        z = z + g
    d, s = lit(z, 0.55)
    base = ramp(d, [(0, "#020504"), (0.45, "#0a1512"), (0.75, "#16241f"), (1, "#3c4d47")])
    img = base + (s ** (26 if not leather else 14))[..., None] * col(warm) * (0.5 if not leather else 0.36)
    fade = np.clip((x - 0.22) / 0.45, 0, 1) ** 1.4
    img = img * (0.35 + 0.65 * fade[..., None]) + col("#0b1512") * (0.45 * (1 - fade[..., None]))
    save(name, img, SIZE)


def contour(name, seed, stops, bg):
    """Elevation map seen at an angle."""
    ww, hh = 900, 900
    gx, gy = np.meshgrid(np.linspace(-1, 1, ww), np.linspace(-1, 1, hh))
    r = np.hypot(gx * 0.85, gy)
    ridge = 1 - np.abs(noise(ww, hh, 70, 70, seed)) * 0.75
    rim = np.clip((1 - np.maximum(np.abs(gx), np.abs(gy))) / 0.35, 0, 1)
    z = rim * np.clip(np.exp(-(r**2) * 3.0) * (0.45 + 0.75 * ridge) + 0.14 * noise(ww, hh, 45, 45, seed + 3) * np.exp(-(r**2) * 1.6), 0, None)
    z = fft_blur(z, 3)
    z /= z.max()
    img = np.ones((H, W, 3)) * col(bg)
    cx, cy, sx, sy, sz = W * 0.7, H * 0.63, W * 0.3, H * 0.36, H * 0.58
    d, _ = lit(z * 300, 0.5)
    c = ramp(z, stops) * (0.5 + 0.62 * d)[..., None]
    lv = z * 17
    gyy, gxx = np.gradient(lv)
    line = np.clip(1.25 - np.abs(lv - np.round(lv)) / (np.hypot(gxx, gyy) + 1e-6), 0, 1)
    c = c * (1 - 0.5 * line[..., None])
    a = np.clip((z - 0.03) / 0.16, 0, 1)
    a = np.maximum(a, line * np.clip((z - 0.012) / 0.03, 0, 1) * 0.55)
    c = np.where(((z < 0.1) & (line > 0.2))[..., None], col(stops[1][1]) * 1.0, c)
    # painter's order: back rows first, every row drawn as a thin curtain
    X = (cx + gx * sx).astype(int)
    for j in range(hh):
        ys = cy + gy[j, 0] * sy - z[j] * sz
        for o in range(0, 5):
            yy = np.clip((ys + o).astype(int), 0, H - 1)
            for e in (0, 1):
                xx = np.clip(X[j] + e, 0, W - 1)
                al = a[j][:, None]
                img[yy, xx] = img[yy, xx] * (1 - al) + c[j] * al
    save(name, img, SIZE, 88)


def contours():
    """Level lines under the whole window, from scripts/art/contours.jpg. Only their density is kept,
    as alpha: the page colours them, so one file serves every theme and profile."""
    img = Image.open("scripts/art/contours.jpg").convert("L").resize((2560, 1440), Image.BICUBIC)
    a = np.clip((fft_blur(np.asarray(img, float), 1.0) - 14) / 226, 0, 1)
    # darker midtones: the line gets thinner and firmer, the glow around it stays
    a = a**1.35
    out = np.zeros((*a.shape, 4), "uint8")
    out[..., 3] = np.round(a * 255)
    Image.fromarray(out).save("src/assets/relief/contours.webp", quality=60, alpha_quality=80, method=6)


def button():
    """Green folds for the main buttons. Never lighter than white text allows."""
    w, h = 1400, 280
    z = noise(w, h, 150, 70, 31) + 0.5 * noise(w, h, 220, 90, 32)
    z = fft_blur((np.sin(z * 2.8) * 0.5 + 0.5) ** 1.4, 4)
    d, s = lit(z * 46, 0.6)
    img = ramp(d, [(0, "#00261d"), (0.55, "#005a44"), (0.78, "#006d52"), (1, "#007d5e")])
    save("button", img, (700, 140), 84)


if __name__ == "__main__":
    apps()
    reports()
    goals()
    folds("games", 41, 1.0, "#7fe8c6")
    folds("music", 57, 1.0, "#e8c98a", leather=True)
    contour("sites", 12, [(0, "#0c2a2e"), (0.12, "#12606a"), (0.4, "#1da08a"), (0.65, "#8fd6a0"), (1, "#f4e7ae")], "#0a1a1c")
    contour("calendar", 58, [(0, "#0b2a22"), (0.12, "#0e5a47"), (0.45, "#17926f"), (0.75, "#7bdcb8"), (1, "#e9fff6")], "#0a1714")
    folds("overview", 77, 0.45, "#2f7f68")
    contours()
    button()
    tokens()
