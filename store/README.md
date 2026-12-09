# Google Play store assets

Both images are generated from the real `public/logo-mark.svg` master and the
bundled Kode Mono font. No AI artwork.

| File | Size | Format |
| --- | --- | --- |
| `play-icon-512.png` | 512 × 512 | RGBA PNG, alpha 255 everywhere (32-bit, no transparent pixels), 173 KB |
| `play-feature-1024x500.png` | 1024 × 500 | RGB PNG, no alpha, 199 KB |

Upload the first as the **app icon** and the second as the **feature graphic**
in the Play Console. The feature graphic's tagline is the listing's short
description.

## Screenshots

Captured from the real app at a 360 × 640 CSS viewport with a 3× device scale,
so each is **1080 × 1920**, in English.

| File | Suggested caption |
| --- | --- |
| `01-home.png` | Adaptive sound, breath and light. |
| `02-checkin.png` | Start with a short check-in. |
| `03-summary.png` | See where you are and where you are going. |
| `04-my-forest.png` | Every session plants something. |
| `05-lab.png` | Your private history, on your device. |
| `06-garden.png` | A plant grows with the sound. |

The first five are the strongest; `06-garden.png` is the minimal trip view and
can be dropped if you prefer five. Play accepts 2–8 phone screenshots.

Regenerate after a UI change (requires `npm run build` and Python Playwright):

```bash
python3 scripts/capture-store-screenshots.py
```

## Regenerate the icon and feature graphic

After a brand change:

```bash
python3 scripts/store-assets.py
```

Both Python scripts find the Playwright Chromium automatically, or use
`CHROME=/path/to/chrome`.
