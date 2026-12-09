#!/usr/bin/env python3
"""Generate the Google Play store assets from public/logo-mark.svg.

Writes:
  store/play-icon-512.png          512 x 512, opaque (alpha 255), no transparent pixels
  store/play-feature-1024x500.png  1024 x 500, opaque RGB

The mark is the real master drawing, and the wordmark uses the bundled Kode
Mono files, so these match the app rather than an approximation.

  python3 scripts/store-assets.py
"""

import base64
import glob
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
MARK = ROOT / "public/logo-mark.svg"
STORE = ROOT / "store"
FONT_400 = ROOT / "node_modules/@fontsource/kode-mono/files/kode-mono-latin-400-normal.woff2"
FONT_700 = ROOT / "node_modules/@fontsource/kode-mono/files/kode-mono-latin-700-normal.woff2"
GROUND = (3, 34, 1, 255)  # --ground (Night) #032201


def find_chrome() -> str:
    if os.environ.get("CHROME"):
        return os.environ["CHROME"]
    hits = sorted(glob.glob(os.path.expanduser(
        "~/.cache/ms-playwright/chromium_headless_shell-*/chrome-linux/headless_shell"
    )))
    if not hits:
        sys.exit("No headless Chromium found: set CHROME=/path/to/chrome")
    return hits[-1]


def font_face(weight: int, path: Path) -> str:
    data = base64.b64encode(path.read_bytes()).decode("ascii")
    return (
        "@font-face{font-family:'Kode Mono';font-style:normal;font-weight:%d;"
        "font-display:block;src:url(data:font/woff2;base64,%s) format('woff2')}"
    ) % (weight, data)


def screenshot(html: str, width: int, height: int, out: Path, keep_alpha: bool) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        page = Path(tmp) / "asset.html"
        shot = Path(tmp) / "asset.png"
        page.write_text(html)
        subprocess.run(
            [
                find_chrome(),
                "--no-sandbox",
                "--hide-scrollbars",
                "--force-device-scale-factor=1",
                f"--window-size={width},{height}",
                f"--screenshot={shot}",
                page.as_uri(),
            ],
            check=True,
            capture_output=True,
        )
        img = Image.open(shot).convert("RGBA")
        canvas = Image.new("RGBA", (width, height), GROUND)
        canvas.alpha_composite(img, (0, 0))
        if keep_alpha:
            # 32-bit PNG with an opaque alpha channel: no transparent pixels.
            canvas.save(out)
        else:
            canvas.convert("RGB").save(out)


def main() -> None:
    STORE.mkdir(exist_ok=True)
    svg = MARK.read_text()
    fonts = font_face(400, FONT_400) + font_face(700, FONT_700)

    icon = """<!doctype html>
<html><head><meta charset="utf-8"><style>
__FONTS__
*{box-sizing:border-box}
html,body{margin:0;width:512px;height:512px;overflow:hidden;background:#032201}
body{display:grid;place-items:center;position:relative}
.bg{position:absolute;inset:0;background:
  radial-gradient(circle at 50% 42%,rgb(184 254 30 / .16),transparent 58%),
  radial-gradient(circle at 50% 115%,rgb(80 128 142 / .16),transparent 58%),
  #032201}
.vignette{position:absolute;inset:0;background:radial-gradient(circle at 50% 50%,transparent 55%,rgb(0 0 0 / .30) 100%)}
.mark{position:relative;width:340px;filter:drop-shadow(0 0 26px rgb(184 254 30 / .18))}
.mark svg{display:block;width:100%;height:auto}
</style></head><body>
<div class="bg"></div><div class="vignette"></div>
<div class="mark">__SVG__</div>
</body></html>"""
    icon = icon.replace("__FONTS__", fonts).replace("__SVG__", svg)

    feature = """<!doctype html>
<html><head><meta charset="utf-8"><style>
__FONTS__
*{box-sizing:border-box}
html,body{margin:0;width:1024px;height:500px;overflow:hidden;background:#032201}
body{display:flex;align-items:center;justify-content:center;position:relative}
.bg{position:absolute;inset:0;background:
  radial-gradient(ellipse 70% 90% at 26% 50%,rgb(184 254 30 / .16),transparent 60%),
  radial-gradient(ellipse 60% 80% at 82% 115%,rgb(80 128 142 / .18),transparent 62%),
  #032201}
.vignette{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 45%,transparent 56%,rgb(0 0 0 / .28) 100%)}
.lockup{position:relative;display:flex;align-items:center;gap:40px;padding:0 64px}
.mark{width:176px;flex:none;filter:drop-shadow(0 0 30px rgb(184 254 30 / .16))}
.mark svg{display:block;width:100%;height:auto}
.text{display:flex;flex-direction:column}
.wordmark{font:700 64px/1 'Kode Mono',monospace;text-transform:uppercase;letter-spacing:0;color:#B8FE1E;text-shadow:5px 5px 0 #000;white-space:nowrap}
.rule{width:56px;height:3px;background:#B8FE1E;margin:14px 0 12px}
.tagline{font:400 16px/1.45 'Kode Mono',monospace;text-transform:uppercase;letter-spacing:.12em;color:#F0F4ED;white-space:nowrap}
</style></head><body>
<div class="bg"></div><div class="vignette"></div>
<main class="lockup">
  <div class="mark">__SVG__</div>
  <div class="text">
    <div class="wordmark">Plantavibras</div>
    <div class="rule"></div>
    <div class="tagline">Sound, breath and light,<br>shaped by your check-in.</div>
  </div>
</main>
</body></html>"""
    feature = feature.replace("__FONTS__", fonts).replace("__SVG__", svg)

    screenshot(icon, 512, 512, STORE / "play-icon-512.png", keep_alpha=True)
    screenshot(feature, 1024, 500, STORE / "play-feature-1024x500.png", keep_alpha=False)
    print("Store assets written to", STORE)


if __name__ == "__main__":
    main()
