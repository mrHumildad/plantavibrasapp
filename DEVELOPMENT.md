# Plantavibras — Development State

_Last updated: 2 December 2026 (lalluvia scapes + trip visuals)._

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
| Scapes | `src/scape/`: lalluvia's engine rebuilt as data. A scape = pad (voices, scale, pattern cloud/walk/arp/drone, root, octaves, note s, ADSR, wave, brightness, detune, spread, level) + rain (level, band Hz, Q, flow). `scapeFromPoint(point, feeds)` builds A from the check-in and B from the destination; feeds (rain, wind, daylight, tension) are **mocked**. Seeded RNG, no random detune, no eval. |
| Layers | `src/audio/layers/`: pad (scheduled oscillators, per-layer timer) and rain (seeded looped brown noise, band-pass, wandering Q) on the engine's layer bus, before the master high-pass. `scapePlayer` cross-fades pad A → B (equal power) and glides the rain along the trip's eased glide. Speaker mode lifts the pad an octave. |
| Visuals | `src/trip/visualMap.ts` (pure, tested) + `tripVisuals.ts` (2D canvas): planets per pad note, locator lines, continuous rain, aura glow. ≤ 3 new elements/s, ≥ 400 ms fade-in, nothing driven by the audio beat. Audit and full mapping: `docs/trip-visuals-audit.md`. |
| Sound lab | Summary screen: mock data sliders + every A/B parameter. Trip screen: "Lab" drawer for live edits. |
| UI | First launch: wordmark + §8.2 safety screen (once). Then check-in → summary → trip → re-check. The trip screen: headphone step → one play button, beat readout, session time left, mute / level / end. |
| Identity | Design system tokens unchanged in `src/styles/tokens.css`; Kode Mono bundled; official logos in `public/`. Night default. |
| Audio | New engine (`src/audio/engine.ts`): per-chain worklet + fade into a persistent master bus (20 Hz HP → 16 kHz LP → −20 LUFS programme gain → limiter → user gain → mute). Binaural only after a same-session headphone pass, −6 dB; otherwise monaural AM (≥ 2 Hz, AS-9). Follows the trip route from the check-in start tone toward the destination tone. Speaker beat plays the carrier one octave up. |
| Session | 20-minute default, 20 s end fade, 60-minute hard stop, wired through `useSoundCore`. Pausing does not stop the session clock. |
| Tests | Vitest: `slew`, `loudness`, `sessionClock` (ported), `theme`, `tone`, `headphoneTest`, `chainRegistry` (includes the stop → start → stop regression), `firstListen`, `checkin/scoring`, `checkin/recheck`, `trip/tripPlan`, `scape/scape` (scales, patterns, seeding, mapping, blend), `trip/visualMap`. The engine and hook need Web Audio and have no automated test yet. |
| Device runs | Web dev build in the desktop browser (2 Dec): check-in → summary → speaker beat measured at −25 dBFS, 400 Hz; a full 1-minute trip ran meet → glide → arrive → re-check; with pad + rain the speaker output peaked at −23 dBFS and all layers stopped cleanly at arrival. **No phone run yet**; binaural untested (no headphones). |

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
6. Replace mock feeds with real data (Open-Meteo, sun, sensors).
7. Next layers: breathing pacer (6/min, strongest evidence), i18n (ca/es/en).
