# Plantavibras — Development State

_Last updated: 3 December 2026 (breathing pacer)._

The app is being rebuilt from scratch at the repo root. The first prototype is
preserved as the git tag `experiment-v0.1` and, on the owner's disk only, in the
git-ignored `experiment/` folder (its own `DEVELOPMENT.md` is the history).
Requirements live in [`firstrawprompt`](./firstrawprompt); § and AS-n
references point into it.

Roadmap: **P0 foundation** → P1 sound fusion → P2 check-in → P3 body sensors →
P4 world. MVP = P0 + sound core + minimal check-in + trip.

---

## 1. Snapshot

| Area | State |
| --- | --- |
| Platform | Vite web app. Android shell not generated yet (`npm run android:init`). No iOS. |
| Check-in | 8 questions, one per screen (mood 1–9, energy 1–9, tension 0–4, vitality 0–4, control 1–5, destination, time 1/5/10/20/40, setting). Scored in `src/checkin/scoring.ts` (Fusion plan formulas) → start point, quadrant, destination point. Summary screen shows the route on the valence/arousal map and every variable. Answers stay in memory only. |
| Trip | `src/trip/tripPlan.ts`: meet 20 % / glide 60 % / arrive 20 % over the chosen minutes; low control `d` → meet up to 30 % and a gentler (smootherstep) curve. `useSoundCore` polls every 250 ms and writes `toneForPoint(route point)` through `setAutoTone` (slew-limited, AS-4), playing or paused. Screen shows the phase chip, the route map with a live dot, the beat, and a note when the tone trails the route. On session end: "You have arrived" → 2-question re-check (mood, energy) → before/after map and deltas. Answers in memory only. |
| Breath | `src/breath/pacer.ts` (pure, tested): the pacer rides the trip, holding 12/min in the meet, slowing along the route's eased glide to 6/min, and holding through arrival. Inhale 40 % / exhale 60 %. The phase is the closed-form integral of the rate, so it never jumps. Short trips slow at most 2 breaths/min per minute of glide (a 1-min trip ends at 10.8/min). On by default when tension is 3–4 of 4 or the destination is Calm or Sleep (Fusion plan); the "Breathe" chip toggles it on any trip. `BreathGuide`: a teal disc that fills on the inhale and empties on the exhale, "Breathe in / out", and the live rate, clock-driven, with no flashes. It replaces the beat readout while shown (the beat moves to the small line). **Pad swell is opt-in** ("Let the sound breathe too", AS-9, < 2 Hz): a gain node after the pads (rain untouched), unity at full lungs and −1.5 dB at empty, never above unity (AS-1 safe), with depth easing in and out at 0.5 dB/s (§8.6). **Tap to mark**: before play, "Match my breath" lets the person tap at each in-breath; 4 steady taps (median interval, any interval > 40 % off → "uneven", a 15 s pause starts over, outside 3–40/min → "does not look like breathing") set the start rate, clamped to 6–16/min, and the plan is rebuilt from it. Locked once the session starts (no phase jump). Nothing stored. The pacer leads only: it does not follow the person's breathing during the trip (that needs the P3 chest sensor). No haptics yet (phone-on-chest, P3). |
| Scapes | `src/scape/`: lalluvia's engine rebuilt as data. A scape = pad (voices, scale, pattern cloud/walk/arp/drone, root, octaves, note s, ADSR, wave, brightness, detune, spread, level) + rain (level, band Hz, Q, flow). `scapeFromPoint(point, feeds)` builds A from the check-in and B from the destination; feeds (rain, wind, daylight, tension) are mocked until the person shares their location (see Place). Seeded RNG, no random detune, no eval. |
| Layers | `src/audio/layers/`: pad (scheduled oscillators, per-layer timer) and rain (seeded looped brown noise, band-pass, wandering Q) on the engine's layer bus, before the master high-pass. `scapePlayer` cross-fades pad A → B (equal power) and glides the rain along the trip's eased glide. Speaker mode lifts the pad an octave. | Rain checked against lalluvia.com's `laJS/sketch.js` (3 Dec, offline renders at 48 kHz): with its settings (brown, 850 Hz, Q 4, 0.75) our rain matches in spectrum (centroid 814 vs 816 Hz, octave bands within 1 dB) and, since the noise now uses p5's fixed ×3.5 gain instead of peak normalisation, in level (−30.2 dB both). Deliberate differences: decorrelated stereo (lalluvia is mono), an 8 s seamless loop (lalluvia's 2 s loop repeats and steps at its seam), and Q wander with wind (lalluvia defines `fluye()` but never calls it). **Rain makeup gain** (3 Dec): band-passed brown noise sat ~25 dB under the beat tone and was inaudible even at the lab maximum (lalluvia had no tone underneath). A makeup gain ∝ √(band·Q) now puts lalluvia's settings at −9 dB before the master and keeps `level` independent of band and Q. Offline renders (pre-master, rms): speaker tone −3 dB, binaural tone −9 dB, rain at lab max −6 dB, the app's tense start −12 dB, Calm destination −19 dB. Pad + rain loudness (AS-1) must be re-measured.
| Place | `src/place/`: on the summary screen a card asks, only on a tap, to shape the sound with the weather where you are (§6.1 progressive consent). Approximate location via `@capacitor/geolocation@8` (coarse permission, no high accuracy), rounded to 0.1° (~10 km) at once and kept in memory only. Weather from MET Norway Locationforecast 2.0 (compact): wind, next-hour rain, cloud, temperature → `Feeds` (wind 0–50 km/h → 0–1, rain saturating, daylight from our own sun-elevation maths). Responses cached in memory until `Expires`. Denied / no fix → mock weather; no network → mock rain and wind with real daylight. The card credits "Data from MET Norway". Destination scape B uses the same weather (destinations are moods, not places, for now). |
| Visuals | `src/trip/visualMap.ts` (pure, tested) + `tripVisuals.ts` (2D canvas): planets per pad note, locator lines, continuous rain, aura glow. ≤ 3 new elements/s, ≥ 400 ms fade-in, nothing driven by the audio beat. Audit and full mapping: `docs/trip-visuals-audit.md`. |
| Sound lab | Summary screen: mock data sliders + every A/B parameter. Trip screen: "Lab" drawer for live edits. |
| UI | First launch: wordmark + §8.2 safety screen (once). Then check-in → summary → trip → re-check. The trip screen: headphone step → one play button, beat readout, session time left, mute / level / end. |
| Identity | Design system tokens unchanged in `src/styles/tokens.css`; Kode Mono bundled; official logos in `public/`. Night default. |
| Audio | New engine (`src/audio/engine.ts`): per-chain worklet + fade into a persistent master bus (20 Hz HP → 16 kHz LP → −20 LUFS programme gain → limiter → user gain → mute). Binaural only after a same-session headphone pass, −6 dB; otherwise monaural AM (≥ 2 Hz, AS-9). Follows the trip route from the check-in start tone toward the destination tone. Speaker beat plays the carrier one octave up. |
| Session | 20-minute default, 20 s end fade, 60-minute hard stop, wired through `useSoundCore`. Pausing does not stop the session clock. |
| Tests | Vitest: `slew`, `loudness`, `sessionClock` (ported), `theme`, `tone`, `headphoneTest`, `chainRegistry` (includes the stop → start → stop regression), `firstListen`, `checkin/scoring`, `checkin/recheck`, `trip/tripPlan`, `scape/scape` (scales, patterns, seeding, mapping, blend), `trip/visualMap`, `place` (rounding, sun elevation, MET parsing and Expires, feed mapping), `breath/pacer` (recommendation, rate curve, closed-form phase against a numeric integral, no jumps, 4:6 ratio, swell depth cap and slew, tap rate: minimum taps, clamping, missed/extra tap, implausible rates, reset after a pause). The engine and hook need Web Audio and have no automated test yet. |
| Device runs | Web dev build in the desktop browser (2 Dec): check-in → summary → speaker beat measured at −25 dBFS, 400 Hz; a full 1-minute trip ran meet → glide → arrive → re-check; with pad + rain the speaker output peaked at −23 dBFS and all layers stopped cleanly at arrival. 3 Dec: live MET Norway request from the browser (CORS works without custom headers); the location card's denied path (browser pane blocks geolocation) and, with a stubbed Barcelona position, the ready path (card reading, sliders moved to real wind/rain/daylight). 3 Dec: breathing guide in the browser (1-min Calm trip, speaker): 2 s in / 3 s out at 12/min in the meet, then the rate fell through the glide (10.9/min at 0:13 left), no console errors. Tap to mark in the browser: uneven taps flagged; 4 taps 3.5 s apart → "about 17.1 a minute; the guide starts at 16", and the guide then ran at 16.0/min. The pad swell is wired but **not yet heard**: listen for it on a device. **No phone run yet**: the native permission prompt, CapacitorHttp with our User-Agent, and coarse-only location on Android are untested; binaural untested (no headphones). |

## 2. Decisions

- Stack kept from the experiment (2 Dec 2026): Vite 8, React 19, TS 7,
  Three.js, Web Audio + AudioWorklet, Capacitor 8, Vitest, oxlint.
- MVP targets Android + web.
- `capacitor.config.json` (not TS): the Capacitor CLI cannot parse TS configs
  under TS 7.
- Fonts are bundled, not loaded from Google Fonts: offline on Android, no
  third-party request.
- Theme preference is the only thing in `localStorage` (key `pv.theme`); it is
  not health data. The OS colour scheme is ignored: Night is the brand default.
- `scripts/android-manifest.mjs` runs after every `cap add`/`cap sync` and
  forces `allowBackup="false"` and `fullBackupContent="false"`.
- Headphone check (AS-8): two rounds, a 660 Hz tone in a random ear, the
  person taps Left / Right / "I can't tell". Both must be right. Replaces the
  experiment's spoken left/right clips, which could not detect a wrong answer.
  Result lives only in the engine instance (never stored).
- Master bus is persistent per AudioContext; chains and test tones join its
  input, so mute and level apply to everything and survive stop/start.
- `localStorage` holds only `pv.theme` and `pv.firstListen` (acknowledgement
  version + comfort level). Neither is health data.
- Weather provider (3 Dec 2026): **MET Norway** Locationforecast, not
  Open-Meteo, because Open-Meteo's free tier is non-commercial only. MET is
  NLOD 2.0 / CC BY 4.0, commercial use allowed. Terms: credit "Data from MET
  Norway", identifying User-Agent (`Plantavibras/<version> plantavibras.com`,
  set via CapacitorHttp on native; browsers identify by Origin and must send
  no custom headers), ≤ 4 coordinate decimals, cache until `Expires`,
  < 20 req/s **summed over all installs**. Direct calls are tolerated at low
  volume only: **a caching proxy is required before a public launch** (it
  also keeps users' IPs from MET; the same server can hold the eBird key).
- Location is coarse only: the manifest script adds `ACCESS_COARSE_LOCATION`
  and `INTERNET`, removes `ACCESS_FINE_LOCATION`, and marks the location
  hardware optional. Position rounded to 0.1° immediately; never stored.
- Not ported on purpose: `baseline.ts` and `persistence.ts` (voice baseline,
  P3), `voiceAnalysis.ts`, mic code, `engine.ts` (to be rewritten in P1),
  `tripScene.ts` (trip step), `tone.ts` (check-in step).

## 3. Lessons from the experiment (do not repeat)

- One shared `stopTimer` in `engine.ts`: stop → start → stop within ~320 ms
  left a worklet running silently. The new engine gives each chain its own timer.
- `allowBackup="true"` in the manifest. Now enforced off by script.
- Vite template README, Vite favicon and placeholder leaf logo. Replaced.
- `DEVELOPMENT.md` said no device run while a debug APK existed. Keep §1
  honest.
- Microphone in the Android WebView needs `MODIFY_AUDIO_SETTINGS` beside
  `RECORD_AUDIO` (experiment's last commit). Add both in P3.

## 4. Safety invariants (from the spec; P1 must implement)

Chain: worklet → fade → 20 Hz HP → 16 kHz LP → programme gain (−20 LUFS) →
limiter → user gain → mute → destination. Binaural only after a same-session
headphone check (AS-8), −6 dB. No autoplay (AS-11); fade ≤ 300 ms and suspend
when hidden (AS-7); mute within 100 ms (AS-5); 60-minute hard stop (AS-10);
automatic writes through the slew limiter (AS-4); visuals ≤ 3 flashes/s;
wellness language only.

## 5. Next

1. Owner: `npm test && npm run lint && npm run build`, then `npm run dev`:
   safety screen → headphone check (with and without headphones) → play,
   mute, level, end, background the tab (must fade and stay paused).
2. `npm run android:init`, debug APK, same checks on a phone; record results
   in §1.
3. Offline render tests for AS-1…AS-3, AS-6 (OfflineAudioContext harness).
4. Known limit: §8.6 slew (4 cents/s carrier, 0.05 Hz/s beat) means trips
   under ~10 min do not reach the destination tone. Decide: keep (safety
   first), or plan routes in tone space so the glide fits the limit.
5. Re-measure loudness (AS-1/AS-2) with pad + rain in the offline harness;
   tune layer levels.
6. Phone run of the location card: permission prompt, deny, location
   services off, airplane mode. Then a MET caching proxy before launch.
   Next feeds: Kp (NOAA), quakes (USGS), air quality; check each licence for
   commercial use first.
7. Breathing pacer: listen to the swell (headphones and speaker) and tune
   depth (≤ 1.5 dB) and whether it should follow pad A only. Try tap to
   mark on a phone (tap target, timing). Later: measure and follow the
   breath live (P3 chest accelerometer) and haptic pulses on the
   breath when the phone rests on the chest.
8. Next: i18n (ca/es/en) before the style session.
