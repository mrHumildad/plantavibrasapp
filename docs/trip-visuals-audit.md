# Trip visuals — audit and sound → picture map

_2 December 2026. Covers the experiment's Three.js trip (`experiment/src/trip/tripScene.ts`, tag `experiment-v0.1`), lalluvia.com's visuals (`laJS/planets.js`, `laJS/sketch.js`, `laJS/visual.js`) and the new canvas (`src/trip/tripVisuals.ts`, `src/trip/visualMap.ts`)._

## 1. The experiment's animation (tripScene.ts)

A camera flies down a tunnel along a Catmull-Rom curve from point A to point B on the affect map.

| Element | What it does | Driven by |
|---|---|---|
| Trip line | Curve from A to B, colour cyan → amber | Position only |
| 70 hexagonal rings | Tunnel walls; scale ±13 %, opacity 0.32 ↔ 0.62, additive blending | **Beat**: pulse rate `0.4 + beat/30 × 2.6` Hz |
| 1600 particles (800 on weak phones) | Stream along the tunnel | Speed from arousal; colour cyan → amber |
| 2 beacons | Wireframe icosahedra + core + beam + text label | Core pulses with the beat |
| Floor/roof grids, 900 stars | Static décor; floor scrolls 6 units/s | — |
| Camera | Rides the curve, ping-pongs A ↔ B every 34 s; FOV widens with the beat (`72 + beat × 0.15`) | Beat |

### Findings

| # | Severity | Finding | Fix in the rebuild |
|---|---|---|---|
| 1 | **Safety** | Ring pulse rate reaches 3.0 Hz at a 30 Hz beat, with a 2× additive opacity swing across 70 rings: at the 3 flashes/s limit, full-field. | No visual is driven by the audio beat. New elements are rate-limited to 3/s and fade in over ≥ 400 ms. |
| 2 | **Safety** | Telemetry from the scene set the audio tone directly (`setTone`), bypassing the slew limiter (AS-4). | The trip writes tone through `setAutoTone` only. |
| 3 | **Claims** | Labels showed EEG bands (Delta/Theta/Alpha/Beta/Gamma) for the beat. | No band names anywhere (wellness language rule). |
| 4 | Product | Progress ping-pongs on its own 34 s clock, unrelated to the session or the iso phases. | Trip progress = session clock; meet / glide / arrive. |
| 5 | Identity | Cyan/amber come from the world-trip data colours (they mean Places data), plus a `#05080f` ground, Space Grotesk and Inter. | Quadrant colours from the design system tokens, Kode Mono, `ground`. |
| 6 | Sound link | The picture only knows two numbers (carrier, beat). Nothing reacts to what is actually heard. | Visuals listen to every pad note and to every rain parameter. |
| 7 | Performance | 1600 particles + 70 rings + WebGL every frame; no pause when hidden. | 2D canvas, ≤ 60 planets, ≤ 24 lines, ≤ 300 drops; rain slows when paused. Three.js can come back for Places. |
| 8 | Keep | Reduced-motion factor (0.35), DPR cap, StrictMode-safe dispose, drag-to-look. | Kept: reduced motion and DPR cap. |

## 2. lalluvia's visuals and what they listen to

| lalluvia element | Code | Visual parameters | Sound link in lalluvia |
|---|---|---|---|
| **Planet** (`ponEstrella`) | EaselJS circle at a random angle near the centre, tweened outward to the edge (`Ease.getPowIn(2)`) while scaling up, alpha 0 → 1 in **100 ms** | `radioCircle` 2 (start), `radioCircleFinal` 24 (end), `velSpacial` = `duracion × 200` ms travel, grey `rgb(g/2, g, g/2)` with **random** g | Called from the track envelope: one planet per pad note |
| **Locator line** (`creaDestello`) | Vertical (or horizontal) bar of random grey, fades over `fadeTime` 10 s | `starLocThick`, `horizon`, `vertical`, `fadeTime` | Per note |
| **Rain** (`sketch.js`, p5, 20 fps) | `clear()` then **33 new random lines every frame** | `gotas` 33 (= 50 / reso), `grosor` (= reso² / 12 + 0.4), `tonoGris` (= rain volume × 2.5) | Rain volume and filter resonance |
| MIDI map (`parametros.js`) | CC 71 speed, 74 planet radius, 76 distance, 75 light, 77 line thickness, 73 horizon, 93 fade time | — | Live performance controls |

Safety notes: the 100 ms planet fade-in and the rain redrawn from scratch 20 times a second are both strobe-like. The rebuild keeps the ideas and removes the flicker.

## 3. The new map: every element ← a sound parameter

All of these are implemented in `src/trip/visualMap.ts` (pure, tested) and drawn by `src/trip/tripVisuals.ts`.

### Pad (clouds) → planets and lines

| Visual | Colour | Speed | Shape / size | From sound parameter |
|---|---|---|---|---|
| Planet born | Start quadrant colour (pad A) or destination colour (pad B) | — | — | `NoteEvent.layer` |
| Planet direction | — | — | Pitch-class wheel: the same note always flies the same way | `midi % 12` |
| Planet lightness | Low notes deep, high notes bright (0.35 → 0.85) | — | — | `midi` within the scale range |
| Planet travel time | — | `noteSeconds × 1.5` (4–40 s), ease-in² like lalluvia | — | `pad.noteSeconds` |
| Planet end size | — | — | `0.03 + 0.12 × level / √voices` of the screen; low notes up to 1.4×, soft notes 0.6× | `pad.level`, `pad.voices`, `midi`, velocity |
| Planet fade-in | — | max(0.4 s, 25 % of the note) | — | `noteSeconds` (≥ 400 ms safety floor) |
| Planet opacity | 0.35 + 0.65 × velocity × layer gain | — | — | velocity, cross-fade gain |
| Locator line | `ink` | Fades in 0.6 s, out over `noteSeconds × release` (1–20 s) | x = note height (low left, high right); width 0.5 + velocity | `midi`, `pad.release`, velocity |
| Aura glow | Start colour → destination colour | Follows the cross-fade | Strength from pad brightness | `mix`, `pad.brightnessHz` |
| Event rate | — | ≤ 3 new planets/lines per second | — | Safety, whatever `voices / noteSeconds` is |

### Rain (brown noise, band-pass) → drops

| Visual | Value | From sound parameter | lalluvia origin |
|---|---|---|---|
| Drop count | 15 + 280 × level (≤ 300) | `rain.level` | `gotas` |
| Fall speed | 0.25 + band / 1600 screen heights/s | `rain.bandHz` (higher band = lighter, faster rain) | — (new) |
| Streak length | 2–12 % of the screen height | `rain.q` (narrower band = longer, purer streak) | — (new) |
| Stroke width | 0.4 + q² / 60 px | `rain.q` | `grosor = reso² / 12 + 0.4` |
| Opacity | 0.12 + 0.9 × level | `rain.level` | `tonoGris = volume × 2.5` |
| Slant | flow × 0.35 rad | `rain.flow` (the wind feed) | — (new) |
| Paused | Slows to 25 %, dims | play state | — |

### Mock feeds → sound → picture (the chain to replace with real data)

| Feed (mock) | Sound parameters | Visible as |
|---|---|---|
| Tension (`ta`, or the destination's) | Shorter attack, more rain, lower band, pattern `cloud` | Denser, slower, dimmer rain; scattered planet directions |
| Weather: rain | Rain level ↑, Q ↓ | More, shorter, thicker drops |
| Weather: wind | Detune spread, stereo spread, rain flow | Slanted rain; wobble in Q |
| Daylight | Pad brightness × 0.7–1.15 | Stronger aura glow by day |
| Arousal (point) | Voices 3–9, note 22 → 3 s, octaves, wave, pattern `arp`/`drone` | More, faster planets; wider pitch wheel |
| Valence (point) | Scale (flamenco / pentatonic minor → sus2 / fifth → pentatonic major / major6), brightness | Glow strength; colour via quadrant |

## 4. Open points

1. **Loudness (AS-1/AS-2)**: pad and rain now join the layer bus before the high-pass, so the safety chain covers them. But the programme gain was set for the tone alone. Re-measure integrated loudness with all layers in the offline harness, then tune the pad/rain levels.
2. **AS-9**: pad envelopes are slow swells (seconds), not periodic AM at the beat rate. Confirm with the spec owner that musical envelopes are out of scope for AS-9.
3. **Real feeds**: replace `mockFeeds` with Open-Meteo (rain, wind), the sun position (daylight) and sensors, keeping the `Feeds` shape.
4. **Places**: the Three.js tunnel is a good fit for travel to a *place*; reuse it there with the fixes in §1.
5. **Live mode**: lalluvia's MIDI map can drive `SoundLab` parameters through the slew limiter.
