"""Draws the icons of the window, the taskbar and the tray (src-tauri/icons/design): the pulse of the
legacy design and the ring of points of the current one in every colour profile; and the icon of the
.exe and the installer (src-tauri/icons), the same ring in blue; and the logo in the window (src/assets/logo). Needs Pillow, numpy and Edge.
Run from the project root: python scripts/art/icons.py"""
import os
import re
import subprocess
import tempfile

from PIL import Image

from ring import tile

EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
OUT = "src-tauri/icons/design/"
LOGO = "src/assets/logo/"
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
    return dict(re.findall(r"--([\w-]+): (#[0-9a-f]{6})", block))


os.makedirs(OUT, exist_ok=True)
os.makedirs(LOGO, exist_ok=True)
old = open("assets/app-icon.svg", encoding="utf8").read()
shot(re.sub(r'width="1024" height="1024" viewBox="[^"]+"', f'width="{BIG}" height="{BIG}" viewBox="64 64 896 896"', old), "legacy")

base = colours(open("src/styles/tokens.css", encoding="utf8").read(), ":root")
accents = open("src/styles/accents.css", encoding="utf8").read()
for name in ("green", "ocean", "amethyst", "garnet", "gold"):
    c = base if name == "green" else {**base, **colours(accents, f'\n[data-accent="{name}"]')}
    look = c["form-lo"], c["form-hi"], c["banner"]
    for size in (32, 64):
        tile(size, *look).save(f"{OUT}{name}-{size}.png", optimize=True)
    # the logo in the window, for screens at 100, 150 and 200%
    for size in (34, 51, 68):
        tile(size, *look).save(f"{LOGO}{name}-{size}.png", optimize=True)
    if name != "ocean":
        continue
    # the .exe has one icon for everybody: the blue one
    files = {"32x32": 32, "64x64": 64, "128x128": 128, "128x128@2x": 256, "icon": 512, "StoreLogo": 50}
    files |= {f"Square{n}x{n}Logo": n for n in (30, 44, 71, 89, 107, 142, 150, 284, 310)}
    for file, size in files.items():
        tile(size, *look).save(f"src-tauri/icons/{file}.png", optimize=True)
    sizes = [tile(n, *look) for n in (256, 64, 48, 40, 32, 24, 20, 16)]
    sizes[0].save("src-tauri/icons/icon.ico", sizes=[i.size for i in sizes], append_images=sizes[1:])
    tile(1024, *look).save("src-tauri/icons/icon.icns")
