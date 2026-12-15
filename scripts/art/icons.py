"""Draws the icons of the window, the taskbar and the tray (src-tauri/icons/design): the pulse of the
legacy design and the sheets of the current one in every colour profile. Needs Pillow and Edge.
Run from the project root: python scripts/art/icons.py"""
import os
import re
import subprocess
import tempfile

from PIL import Image

EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
OUT = "src-tauri/icons/design/"
BIG = 512


def shot(svg, name):
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        page, png = os.path.join(tmp, "a.html"), os.path.join(tmp, "a.png")
        open(page, "w", encoding="utf8").write(f"<body style='margin:0;background:none'>{svg}")
        subprocess.run([EDGE, "--headless=new", "--disable-gpu", "--hide-scrollbars", f"--user-data-dir={tmp}\\p", "--default-background-color=00000000",
                        f"--window-size={BIG},{BIG + 200}", f"--screenshot={png}", "file:///" + page.replace("\\", "/")], check=True, capture_output=True)
        img = Image.open(png).convert("RGBA").crop((0, 0, BIG, BIG))
    for size in (32, 64):
        img.resize((size, size), Image.LANCZOS).save(f"{OUT}{name}-{size}.png", optimize=True)


def colours(css, selector):
    block = css[css.index(selector + " {"):].split("}", 1)[0]
    return dict(re.findall(r"--logo-(\d): (#[0-9a-f]{6})", block))


os.makedirs(OUT, exist_ok=True)
old = open("assets/app-icon.svg", encoding="utf8").read()
shot(re.sub(r'width="1024" height="1024" viewBox="[^"]+"', f'width="{BIG}" height="{BIG}" viewBox="64 64 896 896"', old), "legacy")

# the same drawing as in src/components/Logo.tsx
jsx = open("src/components/Logo.tsx", encoding="utf8").read()
svg = jsx[jsx.index("<svg"):jsx.index("</svg>") + 6]
svg = svg.replace("aria-hidden ", "").replace(' className="shrink-0"', "").replace("{size}", f'"{BIG}"')
svg = re.sub(r"\{`url\(#(\w)\$\{id\}\)`\}", r'"url(#\1)"', svg)
svg = re.sub(r"\{`(\w)\$\{id\}`\}", r'"\1"', svg)
svg = re.sub(r"=\{([-\d.]+)\}", r'="\1"', svg)
for a, b in {"clipPath=": "clip-path=", "strokeWidth": "stroke-width", "strokeOpacity": "stroke-opacity", "floodColor": "flood-color", "floodOpacity": "flood-opacity"}.items():
    svg = svg.replace(a, b)
assert "{" not in svg, svg
base = colours(open("src/styles/tokens.css", encoding="utf8").read(), ":root")
accents = open("src/styles/accents.css", encoding="utf8").read()
for name in ("green", "ocean", "amethyst", "garnet", "gold"):
    c = base if name == "green" else {**base, **colours(accents, f'\n[data-accent="{name}"]')}
    shot(re.sub(r"var\(--logo-(\d)\)", lambda m: c[m[1]], svg), name)
