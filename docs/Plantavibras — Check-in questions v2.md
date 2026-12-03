# Plantavibras — Check-in questions v2

Dec 3, 2026 · @Doc

This set replaces the 8 check-in questions in `src/checkin/questions.ts`. It keeps the tone of the old Google Form "Breve test vibracional": questions that count real things in your life, scales with big steps, and a slightly playful voice. Every question changes concrete sound and visual settings.

## How it plugs into the code

Each question does two things:

1. **It fills one of the five existing factors** (h, aSAM, ta, ea, d). `scoring.ts` stays as it is, so `startPoint()`, the tone mapping in `tone.ts` (carrier 80–500 Hz, beat 1–30 Hz) and the trip phases in `tripPlan.ts` keep working.
2. **It writes direct overrides** into scape A (where you are), scape B (where you go), the trip plan or the visuals. A new step, `personalize(scape, answers, 'A' | 'B')`, runs after `scapeFromPoint` and before `validateScape`.

Most visual changes come for free, because `visualFromScape` already turns pad and rain settings into planets, rain and glow.

## The 8 core questions

| # | Question (EN / ES) | Answers | Factor | Sound | Visuals |
| --- | --- | --- | --- | --- | --- |
| 1 | **What's the weather inside you?** / *¿Qué tiempo hace dentro de ti?* | clear · breezy · overcast · fog · drizzle · storm · starry night | **h**, and **aSAM** if no pulse is given | Sets scape A's weather inputs (rain, wind, daylight) in place of `mockFeeds`. These drive rain level, Q and flow, pad detune, stereo spread and brightness | Rain amount, slant and glow in A |
| 2 | **Where is it tight? (tap all)** / *¿Dónde aprieta?* | jaw · shoulders · chest · belly · head · nowhere | **ta** = number tapped, 0–4 | A: shorter attack, higher rain band. Chest or belly suggests "phone on chest" | Thinner, faster rain in A |
| 3 | **Hours slept last night?** / *¿Cuántas horas has dormido?* | 0 … 10+ | **ea** (≤4→0, 5→1, 6→2, 7→3, 8+→4) | Under 6 h preselects Sleep or Calm | — |
| 4 | **How many open loops in your head?** / *¿Cuántas cosas pendientes tienes en la cabeza?* | 0 · 1 · 3 · 7 · 15+ | **d** (15+→1 … 0→5) | A pad voices = 2 / 3 / 5 / 8 / 12; B's voice count comes from the destination, so the clutter thins out. Low d already gives a longer meet phase and a gentler curve | Fewer planets as the trip goes on |
| 5 | **Where are you going?** / *¿Adónde vas?* | Shore (Calm) · Workshop (Focus) · Summit (Energy) · Cave (Sleep) · Square (**Connect**, new) | B point | Destination tension, B tone | Destination aura |
| 6 | **What does it look like there?** / *¿Cómo es ese lugar?* | forest · sea · mountain · desert · night sky · city at dawn | — | Scape B presets (table below). Later each one links to a real Place, whose live weather replaces the preset | B colours from the brand gradient |
| 7 | **How long?** / *¿Cuánto tiempo?* | 1 · 5 · 10 · 20 · 40 min | — | Same as now | — |
| 8 | **How are you listening, and how noisy is it?** / *¿Cómo escuchas y cuánto ruido hay?* | headphones / speaker / phone on chest + silent · murmur · street · loud | — | Same as now (headphone check before binaural). Noise raises the minimum rain level by +0 / +0.08 / +0.15 / +0.25 to mask it. It never touches gain or the limiter | Same as now |

The Connect destination needs a point on the map, roughly valence +0.6, arousal +0.3 (to tune).

## Optional body counts

In the spirit of the old form. Each can be skipped.

- **"Hand on your chest: count heartbeats for 10 s"** / *Cuenta tus latidos 10 segundos*. Count × 6 gives beats per minute; aSAM = (bpm − 66) / 24, clamped to −1…+1. This replaces the weather's energy estimate and sets the start beat, voices and pattern through the existing mapping.
- **"Count your breaths for 30 s"** / *Cuenta tus respiraciones 30 segundos*. A note length = one breath (60 / breaths a minute, 3–20 s). B note length = 60 / target rate: Sleep 5, Calm 6, Focus 6, Energy 9 a minute. Planet travel time already follows note length, so the visuals slow down with the breath. The breathing pacer starts at the person's own rate and glides to the target.
- **"Coffees, teas or mate so far?"** / *¿Cafés, tés o mate hoy?* 0 · 1 · 2 · 3 · 4+. Each adds +0.1 to aSAM (up to +0.3). Three or more with Sleep or Calm adds 10% to the meet phase and uses the gentle curve.

## Inner weather → scape A

h and a are scaled −1…+1; rain, wind and daylight are 0–1.

| Weather | h | a | rain | wind | daylight | Extra |
| --- | --- | --- | --- | --- | --- | --- |
| clear | +0.8 | +0.2 | 0 | 0.1 | 1 |  |
| breezy | +0.4 | +0.5 | 0 | 0.8 | 0.8 |  |
| overcast | −0.1 | −0.3 | 0.15 | 0.2 | 0.5 |  |
| fog | −0.4 | −0.6 | 0.1 | 0 | 0.3 | detune 1¢, brightness ×0.7 |
| drizzle | −0.4 | −0.2 | 0.55 | 0.3 | 0.4 |  |
| storm | −0.7 | +0.8 | 0.9 | 0.9 | 0.3 |  |
| starry night | +0.3 | −0.7 | 0 | 0.05 | 0 |  |

## Landscape → scape B

All scales sit in the positive-valence band, matching the current `scaleFor` rule.

| Landscape | Rain level / band Hz / Q / flow | Pad | Palette |
| --- | --- | --- | --- |
| forest | 0.35 / 1800 / 3 / 0.3 | pentatonic major, root 48 | lime → olive |
| sea | 0.45 / 450 / 1.2 / 0.8 | major6, spread 0.95 | teal → lavender |
| mountain | 0 (wind 0.7) | fourths, 3 octaves, root 43 | graphite → mist |
| desert | 0 (wind 0.4, daylight 1) | hexatonic | gold → crimson |
| night sky | 0, daylight 0, brightness ≤ 1200 Hz | fifth, drone | forest, still points instead of rain |
| city at dawn | 0.2 / 1000 / 2 / 0.4 | sus2 | graphite → lime |

## Profile questions (asked once)

- **Spiritual practices a year** (0 · 1 · 4 · 12 · 52 · 365), kept from the old form. Frequent practitioners get a 30% arrive phase, at most one new planet a second, and no text prompts. Newcomers get guidance.
- **"What would you fall asleep to?"** (silence · rain · sea · fan · a melody) replaces the current sound-taste choice with a mix for the whole trip:
  - silence: pad level 0.35, rain halved
  - rain: rain ×1.3
  - sea: rain band 450 Hz, flow 0.8
  - fan: flow 0, Q 0.6, steady
  - melody: pad level 0.75, walking pattern
- **Screen hours a day.** 6 or more caps the glow at 0.5 and suggests an eyes-closed trip.
- **"How many plants live with you?"** This becomes the visuals' random seed, so each person gets their own trip pattern. It's a pure seed, with no claim attached.

## Re-check after the trip

Ask **inner weather** and **where is it tight** again, then show the before and after, for example "storm → clear, 3 knots → 1".

## What we dropped from the old form

- **Covid vaccine doses**: health data with no use in the app, and polarising.
- **Orgasms a week**: sex-life data (a special category under GDPR) with no use in the app.
- **Email (required)**: the app needs no account; email can come later as an opt-in.
- **The bundled consent** about "experts" and "your personalised frequency": replaced by consent per sensor and per use, in wellness language.

## Safety

- Every override goes through `validateScape`, so each value is clamped to its range. Changes during a trip still go through the slew limiter.
- Nothing touches gain, the limiter, the beat limits or the binaural gate.
- A volume swell that follows the breath (6 a minute is 0.1 Hz) is modulation below 2 Hz, which AS-9 keeps off unless the person opts in. Without that opt-in, the pacer stays visual only.
- Heartbeat and breath counts are health data: kept on the phone only.

## Next steps

- Write the new `questions.ts` and a `personalize.ts`, with Vitest tests.
- Tune the preset numbers in a pilot.
- Translate every question into Catalan and Spanish.
