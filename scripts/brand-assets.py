#!/usr/bin/env python3
"""Regenerate the bitmap brand assets from public/logo-mark.svg.

Writes:
  android/app/src/main/res/mipmap-*/ic_launcher.png             legacy square icon (forest tile)
  android/app/src/main/res/mipmap-*/ic_launcher_round.png       legacy round icon
  android/app/src/main/res/mipmap-*/ic_launcher_foreground.png  adaptive icon foreground (lime mark)
  android/app/src/main/res/mipmap-*/ic_launcher_monochrome.png  Android 13+ themed icon (white mark)
  android/app/src/main/res/drawable*/splash.png                 pre-Android-12 splash (forest + mark)
  public/apple-touch-icon.png                                   180 px home-screen icon

Needs Pillow and a headless Chromium (the SVG is rasterised by a real browser so the
gradient and round caps match the app). Set CHROME to its path, otherwise the
Playwright cache is searched.

  python3 scripts/brand-assets.py
"""

import glob
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / "android/app/src/main/res"
MARK = ROOT / "public/logo-mark.svg"
GROUND = (3, 34, 1, 255)  # --ground (Night) #032201

DENSITIES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}

# Share of the canvas width taken by the mark's ink.
FOREGROUND_MARK = 0.56  # adaptive 108 dp canvas: the mark's circle stays inside the 66 dp safe zone
LEGACY_MARK = 0.66
APPLE_MARK = 0.66
SPLASH_MARK = 0.30  # of the splash's shorter side


def find_chrome() -> str:
    if os.environ.get("CHROME"):
        return os.environ["CHROME"]
    hits = sorted(glob.glob(os.path.expanduser("~/.cache/ms-playwright/chromium_headless_shell-*/chrome-linux/headless_shell")))
    if not hits:
        sys.exit("No headless Chromium found: set CHROME=/path/to/chrome")
    return hits[-1]


def rasterise(svg: str, width: int) -> Image.Image:
    """Render SVG markup at `width` px on a transparent background."""
    # viewBox is "x y w h"; keep its aspect.
    vb = svg.split('viewBox="', 1)[1].split('"', 1)[0].split()
    height = round(width * float(vb[3]) / float(vb[2]))
    with tempfile.TemporaryDirectory() as tmp:
        page = Path(tmp) / "mark.html"
        shot = Path(tmp) / "mark.png"
        page.write_text(
            "<!doctype html><style>html,body{margin:0;background:transparent}"
            f"svg{{display:block;width:{width}px;height:{height}px}}</style>{svg}"
        )
        subprocess.run(
            [find_chrome(), "--no-sandbox", "--hide-scrollbars", "--default-background-color=00000000",
             f"--window-size={width},{height}", f"--screenshot={shot}", page.as_uri()],
            check=True, capture_output=True,
        )
        return Image.open(shot).convert("RGBA")


def place(mark: Image.Image, size: tuple[int, int], share: float, base: Image.Image | None = None) -> Image.Image:
    w, h = size
    canvas = base.copy() if base else Image.new("RGBA", size, (0, 0, 0, 0))
    mw = round(min(w, h) * share)
    mh = round(mw * mark.height / mark.width)
    m = mark.resize((mw, mh), Image.LANCZOS)
    canvas.alpha_composite(m, ((w - mw) // 2, (h - mh) // 2))
    return canvas


def tile(px: int, shape: str) -> Image.Image:
    """Forest tile with a smooth edge (drawn 4x and scaled down)."""
    big = px * 4
    mask = Image.new("L", (big, big), 0)
    d = ImageDraw.Draw(mask)
    inset = round(big * 0.04)
    box = [inset, inset, big - inset - 1, big - inset - 1]
    if shape == "round":
        d.ellipse(box, fill=255)
    else:
        d.rounded_rectangle(box, radius=round(big * 0.2), fill=255)
    out = Image.new("RGBA", (px, px), (0, 0, 0, 0))
    out.paste(Image.new("RGBA", (px, px), GROUND), (0, 0), mask.resize((px, px), Image.LANCZOS))
    return out


def main() -> None:
    svg = MARK.read_text()
    lime = rasterise(svg, 2048)
    white = rasterise(svg.replace('stroke="url(#pv-lime)"', 'stroke="#FFFFFF"'), 2048)

    for name, scale in DENSITIES.items():
        d = RES / f"mipmap-{name}"
        fg = round(108 * scale)
        place(lime, (fg, fg), FOREGROUND_MARK).save(d / "ic_launcher_foreground.png")
        place(white, (fg, fg), FOREGROUND_MARK).save(d / "ic_launcher_monochrome.png")
        legacy = round(48 * scale)
        place(lime, (legacy, legacy), LEGACY_MARK, tile(legacy, "square")).save(d / "ic_launcher.png")
        place(lime, (legacy, legacy), LEGACY_MARK, tile(legacy, "round")).save(d / "ic_launcher_round.png")

    for splash in sorted(RES.glob("drawable*/splash.png")):
        size = Image.open(splash).size
        place(lime, size, SPLASH_MARK, Image.new("RGBA", size, GROUND)).convert("RGB").save(splash)

    place(lime, (180, 180), APPLE_MARK, Image.new("RGBA", (180, 180), GROUND)).convert("RGB").save(ROOT / "public/apple-touch-icon.png")
    print("Brand assets written.")


if __name__ == "__main__":
    main()
