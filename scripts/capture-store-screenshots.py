#!/usr/bin/env python3
"""Capture the Play Store screenshots from the real app.

Serves the built `dist/` locally, drives the app in English at one of three
viewport presets, and writes six screenshots:

  store/screenshots/            phone: 360 x 640 CSS, 3x = 1080 x 1920
  store/screenshots-7-inch/     7":    600 x 960 CSS, 2x = 1200 x 1920
  store/screenshots-10-inch/    10":   800 x 1280 CSS, 2x = 1600 x 2560

Each set has: 01-home, 02-checkin, 03-summary, 04-my-forest, 05-lab, 06-garden.

Run `npm run build` first. Needs Python Playwright and the Playwright Chromium:

  python3 scripts/capture-store-screenshots.py
  DEVICE=7 python3 scripts/capture-store-screenshots.py
  DEVICE=10 python3 scripts/capture-store-screenshots.py
"""

import functools
import glob
import http.server
import os
import socketserver
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
DEVICES = {
    "phone": (360, 640, 3, ROOT / "store/screenshots"),
    "7": (600, 960, 2, ROOT / "store/screenshots-7-inch"),
    "10": (800, 1280, 2, ROOT / "store/screenshots-10-inch"),
}


def find_chrome() -> str:
    if os.environ.get("CHROME"):
        return os.environ["CHROME"]
    hits = sorted(glob.glob(os.path.expanduser(
        "~/.cache/ms-playwright/chromium-*/chrome-linux/chrome"
    )))
    if not hits:
        sys.exit("No Playwright Chromium found: set CHROME=/path/to/chrome")
    return hits[-1]


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def serve() -> tuple[socketserver.ThreadingTCPServer, int]:
    handler = functools.partial(QuietHandler, directory=str(DIST))
    httpd = socketserver.ThreadingTCPServer(("127.0.0.1", 0), handler)
    httpd.allow_reuse_address = True
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, httpd.server_address[1]


def set_range(page, value: int) -> None:
    """Set the one stepped slider on screen with real key presses."""
    slider = page.locator(".tune-slider-input")
    slider.focus()
    page.keyboard.press("Home")
    for _ in range(value):
        page.keyboard.press("ArrowRight")
    page.wait_for_timeout(250)
    shown = page.locator(".tune-slider-readout").inner_text().strip()
    if shown != str(value):
        page.evaluate(
            """(v) => {
                const el = document.querySelector('.tune-slider-input');
                const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
                set.call(el, String(v));
                el.dispatchEvent(new Event('input', { bubbles: true }));
            }""",
            value,
        )
        page.wait_for_timeout(250)
        shown = page.locator(".tune-slider-readout").inner_text().strip()
    assert shown == str(value), f"slider showed {shown}, wanted {value}"


def skip_question(page, next_heading: str) -> None:
    page.get_by_role("button", name="Skip", exact=True).click()
    page.get_by_role("heading", name=next_heading).wait_for()


def main() -> None:
    if not (DIST / "index.html").exists():
        sys.exit("dist/index.html is missing: run `npm run build` first")
    device = os.environ.get("DEVICE", "phone")
    if device not in DEVICES:
        sys.exit(f"Unknown DEVICE={device}; use phone, 7 or 10")
    width, height, scale, out = DEVICES[device]
    out.mkdir(parents=True, exist_ok=True)
    httpd, port = serve()
    print(f"Serving {DIST} on 127.0.0.1:{port}")

    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path=find_chrome(),
            headless=True,
            args=[
                "--no-sandbox",
                "--use-angle=swiftshader",
                "--enable-unsafe-swiftshader",
                "--ignore-gpu-blocklist",
                "--autoplay-policy=no-user-gesture-required",
            ],
        )
        page = browser.new_page(viewport={"width": width, "height": height}, device_scale_factor=scale)
        page.set_default_timeout(30_000)
        failures: list[str] = []
        page.on("pageerror", lambda e: failures.append(f"pageerror: {e}"))
        page.on(
            "console",
            lambda m: failures.append(f"console {m.type}: {m.text}")
            if m.type == "error"
            else None,
        )

        page.add_init_script(
            """
            localStorage.clear();
            localStorage.setItem('pv.lang', 'en');
            localStorage.setItem('pv.theme', 'night');
            localStorage.setItem('pv.firstListen', JSON.stringify({ version: 2, gainDb: -12 }));
            localStorage.setItem('pv.tripVisual', 'garden');
            """
        )
        page.goto(f"http://127.0.0.1:{port}/", wait_until="load")
        page.wait_for_timeout(4200)
        page.screenshot(path=str(out / "01-home.png"))
        print("01-home")

        page.get_by_role("button", name="Tune").click()
        page.get_by_role("heading", name="Hours slept last night?").wait_for()
        page.wait_for_timeout(1400)
        set_range(page, 7)
        page.screenshot(path=str(out / "02-checkin.png"))
        print("02-checkin")

        page.get_by_role("button", name="Next", exact=True).click()
        page.get_by_role("heading", name="How many open loops in your head?").wait_for()
        set_range(page, 3)
        page.get_by_role("button", name="Next", exact=True).click()
        page.get_by_role("heading", name="How many hours a day do you spend looking at a screen?").wait_for()
        set_range(page, 4)
        page.get_by_role("button", name="Next", exact=True).click()
        page.get_by_role("heading", name="How many spiritual or religious activities do you do in a year?").wait_for()
        skip_question(page, "How many dreams can you remember in a week?")
        skip_question(page, "Are you vaccinated against covid? How many times?")
        skip_question(page, "How many orgasms do you usually have a week?")
        skip_question(page, "What is your priority need?")
        page.get_by_role("radio", name="Reduce stress").click()

        page.locator(".summary-title").wait_for()
        page.wait_for_timeout(3000)
        page.screenshot(path=str(out / "03-summary.png"))
        print("03-summary")

        # A one-minute trip lets the plant reach full size in under a minute.
        less = page.locator(".summary-length button").first
        less.click()
        page.wait_for_timeout(350)
        less.click()
        page.wait_for_timeout(350)
        assert page.locator(".summary-length-value").inner_text().strip() == "1 min"
        page.get_by_role("button", name="Continue", exact=True).click()

        page.get_by_role("button", name="Play").wait_for()
        page.locator("canvas").first.wait_for(state="visible")
        page.wait_for_timeout(2000)
        page.get_by_role("button", name="Play").click()
        page.wait_for_timeout(900)
        if page.locator(".listen-intro-skip").count():
            page.locator(".listen-intro-skip").click()
        # Named 06 so the five stronger screens come first in the listing.
        page.wait_for_timeout(50_000)
        page.screenshot(path=str(out / "06-garden.png"))
        print("06-garden")

        # Leave the trip and use the built-in Mock 50 for Lab and My forest.
        page.locator(".listen-logo").click()
        page.wait_for_timeout(900)
        page.get_by_role("button", name="Home", exact=True).click()
        page.get_by_role("button", name="Tune").wait_for()

        page.get_by_role("button", name="Lab").click()
        page.locator(".history").wait_for()
        page.locator(".mock-toggle").click()
        page.wait_for_timeout(2000)
        page.add_style_tag(content=".mock-toggle{display:none!important}")
        page.wait_for_timeout(3500)
        page.screenshot(path=str(out / "05-lab.png"))
        print("05-lab")

        page.get_by_role("button", name="Home", exact=True).click()
        page.get_by_role("button", name="Tune").wait_for()
        page.get_by_role("button", name="My forest").click()
        page.locator(".forest-title").wait_for()
        page.wait_for_timeout(10_000)
        page.screenshot(path=str(out / "04-my-forest.png"))
        print("04-my-forest")

        if failures:
            print("Browser messages:")
            for line in failures[:20]:
                print(" ", line)
        browser.close()

    httpd.shutdown()
    print("Screenshots written to", out)


if __name__ == "__main__":
    main()
