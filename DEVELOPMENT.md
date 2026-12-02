# Plantavibras — Development State

_Last updated: 30 November 2026._

This document describes the **prototype currently in this repository**. The full
product architecture and requirements live in [`firstrawprompt`](./firstrawprompt)
and are not restated here; references such as §8.3 or AS-8 point into that spec.

---

## 1. Snapshot

| Area | Current state |
| --- | --- |
| Platform | Capacitor 8.6.3 Android shell; Vite web app for development; no iOS project (needs macOS/Xcode) |
| UI | Affect grid with tone previews, three-trial voice capture, session bar, tone panel, first-run hearing screen, full-screen Three.js trip |
| Audio | Web Audio + one AudioWorklet; §8 master chain (fades, 20 Hz high-pass, 16 kHz low-pass, programme loudness gain, limiter, user gain, mute); telemetry slew limiter |
| Sessions | 20-minute default, 20-second end fade, 40-minute soft prompt, 60-minute hard stop, no auto-resume |
| Safety gate | First-run hearing screen; headphone channel test required before binaural (AS-8); binaural trimmed 6 dB |
| Microphone | Three 4-second `MediaRecorder` trials, countdown and input meter, analysis in a module worker, constraint read-back, no upload or persistence of audio |
| Baseline | §3.2 Z-score engine: five baseline-only sessions, rolling window of ten, σ floor, fingerprint-scoped |
| Persistence | Local-only: sessions, baseline, hearing acknowledgement and level |
| Tests | Vitest: 47 tests across 7 files (DSP, slew, session clock, baseline, persistence, YIN, mic settings) |
| Build | `npm run build` = `tsc -b && vite build`; Android assets updated with `npx cap sync android` |

Working features: place a point on Russell's circumplex (pointer or keyboard),
see the carrier/beat it implies before applying it, record a sustained vowel
three times and get a personal-baseline estimate, see the gap between the two,
derive carrier/beat from either point, run the headphone check, play binaural or
monaural beats with a levelled and limited output, mute in one action, run a
timed session that fades and stops itself, and take a timed trip between the two
tones in a full-screen visual journey.

---

## 2. How it works

### 2.1 Stack and startup

- Vite 8 + React 19 + TypeScript 7.
- Three.js 0.187 for the trip scene; loaded lazily with the view.
- Capacitor is configured by `capacitor.config.json` (`appId:
  com.plantavibras.app`, `appName: Plantavibras`, `webDir: dist`).
- `index.html` mounts `src/main.tsx`, which renders `src/App.tsx`.
- No audio exists at page load. The `AudioContext` is created inside user-gesture
  handlers (start, headphone test), which is required on mobile browsers.
- App state is local React state plus three localStorage records (§2.11). There
  is no router, store, or backend.

### 2.2 End-to-end data flow

```
 Circumplex graph (SVG) ──┐
 pointer / arrows         │ picked point
                          ├──► toneForPoint ─► carrier 80–500 Hz, beat 1–30 Hz
 Mic capture (3 trials) ──┘ voice point          │
   └─ worker → YIN → Z-score vs baseline         │
                                                 ▼
                                   headphone gate (AS-8)
                                   passed → binaural · else monaural
                                                 │
                                                 ▼
   worklet → fade → 20 Hz HPF → 16 kHz LPF → programme gain
           → limiter → user gain → mute → destination
                                                 │
                                    session clock (§8.2) fades and stops
```

### 2.3 Affect grid

`src/CircumplexGraph.tsx` is a controlled SVG component.

- Valence −1…+1 horizontally, arousal −1…+1 vertically; quadrants Tense,
  Excited, Fatigued, Calm.
- Pointer down captures the pointer and updates the pick on every move;
  `touch-action: none` disables scrolling. Arrow keys move by 0.05, Shift+arrow
  by 0.2, Home recenters. The SVG is focusable with a descriptive `aria-label`.
- Picked point: filled dot, ring, crosshair. Voice point: dashed hollow ring.
  The summary reports both quadrants and `Self–voice distance` — the raw
  Euclidean distance in the plane (maximum ≈ 2.83). There is still no
  normalisation and no mismatch threshold.
- Each apply button now previews what it would set
  (`Use your pick · 214 Hz / 8.5 Hz`), so the derived tone is visible before it
  is applied. This is the "preview before applying" item from the previous
  audit.

### 2.4 Tone selection

`toneForPoint()` in `src/tone.ts` is shared by the controls and the trip scene:

```text
carrierHz = round(80  + ((valence + 1) / 2) * (500 - 80))
beatHz    = round((1 + ((arousal + 1) / 2) * (30 - 1)) * 2) / 2
```

User writes go through `setCarrierHz` / `setBeatHz` and glide with
`setTargetAtTime` (50 ms). Slider writes clear the tone-source badge, because the
value is no longer derived from a point. The tone panel shows which source last
set the tone: *your pick*, *the voice estimate*, or *the trip*.

**Trips.** `Pick → voice` and `Voice → pick` start playback if needed (the
headphone gate still applies) and open a full-screen Three.js journey
(`src/TripView.tsx`, `src/trip/tripScene.ts`). The scene emits telemetry about
ten times a second and the audio follows the visual progress rather than a
pre-scheduled ramp. Pause/Play, a progress scrubber, Reverse, drag-to-look,
Close/Escape, and a 5–300 s leg duration. Closing the view stops the tone. The
overlay is lazy-loaded, and the trip now carries its own Mute button.

### 2.5 Audio engine and master chain

`src/audio/engine.ts` exposes `createAudioEngine()`, wrapped for React by
`src/audio/useAudioEngine.ts`. One `AudioContext` per engine, created lazily in
a gesture, and one `AudioWorkletNode` at a time.

Signal path (the §8 order, with the one change noted below):

```text
worklet → fade envelope → 20 Hz high-pass → 16 kHz low-pass
        → programme gain (AS-1) → limiter → user gain → mute → destination
```

- **Programme gain** is derived from the −20 LUFS target rather than tuned by
  ear: `programmeGainFor(-20)` (a unity-peak sine becomes −20 LUFS with the same
  signal in both channels). `loudness.test.ts` measures it.
- **Binaural trim**: the fade envelope tops out at 0.5 for binaural, so a
  binaural session is 6 dB below programme (§8.3).
- **Band limiting**: 20 Hz high-pass (Q 0.707) and a 16 kHz low-pass (AS-3).
- **Limiter**: `DynamicsCompressorNode`, threshold −1 dB, knee 0, ratio 20,
  attack 5 ms, release 100 ms. It is a safety backstop. Web Audio has no
  lookahead true-peak limiter, so −1 dBTP is **not** guaranteed by the node
  alone; `truePeakDb()` in `src/audio/dsp/loudness.ts` is the measurement that
  would catch a violation.
- **User gain**: −36…0 dB, default −12 dB (§8.2). Before the hearing screen is
  completed the UI caps the slider 6 dB below maximum. Changes ramp at the §8.6
  bus-gain limit of 6 dB per 250 ms.
- **Mute**: a dedicated `GainNode` after the user gain, ramped in 20 ms (AS-5,
  inside 100 ms), independent of the mix fades, reachable in one action from the
  tone panel and the trip.
- **Fades**: 20 ms fade-in; **300 ms** fade-out on stop (§8.6), not the 20 ms
  linear fade the prototype used to have. The session end fade is 20 s.
- **Interruption** (`suspend()`): fades out over 300 ms, then suspends the
  context. It never resumes itself; a start button press is required (§8.7,
  AS-7, AS-11).
- **Telemetry slew** (`setTelemetryTone`): carrier 4 cents/s, beat 0.05 Hz/s,
  clamped writes reported and logged once a second (AS-4). Nothing calls it yet
  because Schumann telemetry does not exist, but the enforcement point is in
  place and unit-tested.

`public/audio/binaural-processor.js` runs on the audio thread: a 2048-entry
sine table with linear interpolation; binaural = two phase accumulators at
carrier ∓ beat/2; monaural = one centred carrier with AM at the beat rate, index
0.086 (≈1.5 dB peak-to-trough, the §8.5 default cap). It is plain JavaScript in
`public/`, fetched verbatim by `addModule()` and not type-checked.

### 2.6 Session clock

`src/session/sessionClock.ts` is pure and clock-injected.

- Selectable length: 5, 20, 30, 40, 60 minutes; default 20. The hard stop caps
  the effective end at 60 minutes whatever is selected.
- The last 20 seconds are the end fade; `fadeGain` goes 1 → 0 linearly and the
  engine is told to stop over the remaining time.
- A soft prompt appears from 40 minutes.
- `endNow()` moves the end to 20 seconds from the present, so "End session" also
  fades.
- `restart()` starts a fresh session. Nothing restarts on its own; a finished
  session blocks start until a new one begins.

`useAudioEngine` polls the clock twice a second and acts only on state
transitions, so a backgrounded tab cannot skip the fade. The timer keeps
running while audio is paused; the spec measures session length, not playback
time, and that is recorded as a known ambiguity.

### 2.7 Headphone gate (AS-8 / §8.3)

- Spoken "left" and "right" clips (`public/audio/left.wav`, `right.wav`)
  through `StereoPannerNode`s at pan −1/+1, 350 ms apart (≈1.8 s).
- The user confirms what they heard. `setHeadphonesVerified()` is the only way
  to unlock binaural, and the flag is engine memory only: a reload or dispose
  requires a new check. Session scope matches AS-8.
- Pass → binaural; fail or "Use monaural instead" → monaural, labelled as a
  weaker, non-equivalent stimulus. Re-testing stops playback first.
- The web platform cannot reliably detect speaker/HDMI output, so the decision
  rests on the user's answer.

### 2.8 Microphone and capture

`src/audio/useMicrophone.ts`:

1. One `getUserMedia` per capture with `channelCount: 1, echoCancellation:
   false, noiseSuppression: false, autoGainControl: false`.
2. Reads `track.getSettings()` back and reports what was actually applied.
   `describeProcessing()` names any processing the browser forced on;
   `fingerprintFor()` turns the settings into a baseline key (sample-rate bucket,
   channel count, processing flags).
3. Three trials of 4 seconds (§2.2 asks for three to five), each preceded by a
   3-2-1 countdown with a live input-level meter (AnalyserNode RMS), separated
   by 700 ms. Cancel stops between trials.
4. Each blob is decoded with a temporary `AudioContext` and analyzed in a module
   worker (`src/audio/voiceWorker.ts`), with an inline fallback if the platform
   refuses a worker. The recording is never written to disk or uploaded.
5. Tracks stop and the meter context closes in a `finally`, so a failure cannot
   leave the microphone open.

`src/audio/voiceAnalysis.ts` is a pure pipeline: decimate to ~8 kHz, 40 ms
frames with 20 ms hops, YIN-style pitch (first dip below 0.15, descent to a
local minimum, parabolic refinement), voicing gates (RMS, correlation ≥ 0.35,
F0 70–400 Hz), then median F0, HNR, voiced ratio, level, and frame-to-frame
pitch/amplitude variation.

`aggregateTrials()` takes the median of every feature across the usable trials
and recomputes coordinates from the median features. Two usable trials are the
minimum; one good take and two failures is not a median.

### 2.9 Mapping and the Z-score baseline

`mapFeaturesToCoordinates()` remains the fixed-range heuristic (used as the
fallback, in the dev simulator, and as the stored coordinate before a baseline
exists):

```text
pitchNorm = clamp((medianF0 - 140) / 100)
levelNorm = clamp((levelDb + 35) / 25)
instability = mean(clamp01(pitchVariation / 0.08), clamp01(amplitudeVariation / 0.35))
hnrNorm = clamp((hnrDb - 5) / 15)
arousal = clamp(0.5*pitchNorm + 0.3*levelNorm + 0.2*instability)
valence = clamp(0.7*hnrNorm - 0.3*instability)
```

`src/audio/baseline.ts` implements §3.2:

- The **first five sessions are baseline-only**: raw features are stored, no
  coordinate is produced, and the UI says so. The voice marker stays absent.
- Later sessions convert each feature to a bounded deviation with
  `σ ← max(σ, 0.05, 5%|μ|)`, so a stable metric cannot divide by zero.
- Weights are renormalised over the channels that actually produced a value:
  arousal = touch Y (0.4), pitch (0.2), tremor (0.3), pause ratio (0.1);
  valence = touch X (0.6), jitter (−0.2, more jitter is worse), HNR (0.2).
  Only pitch, jitter, HNR and the optional touch point exist today.
- The touch coordinate enters unnormalised, as the spec requires.
- The baseline is a rolling window of the last ten **accepted** sessions, keyed
  to the microphone fingerprint. A changed fingerprint starts a fresh baseline.
- Sessions where the browser forced processing on, or where confidence < 0.5,
  are stored but kept out of the baseline.
- The computation is deterministic: same stored input, same coordinates.

`confidence` combines voiced ratio, HNR, and level. Silence, too few voiced
frames, or confidence below 0.2 returns `usable: false`.

### 2.10 Dev-only simulated recorder

`src/audio/devFakeVoice.ts` returns a random usable analysis. `MicPanel` shows a
**"Simulate voice (dev)"** button only when `import.meta.env.DEV` is true. It
sets the voice marker but deliberately bypasses the baseline and persistence, so
a simulation can never move a person's μ. Production builds strip the label.

### 2.11 Persistence and privacy

`src/audio/persistence.ts`, localStorage only, three versioned keys:

| Key | Contents |
| --- | --- |
| `plantavibras.sessions.v1` | up to 200 session records (features, coordinates, confidence, degraded flag, fingerprint) |
| `plantavibras.baseline.v1` | fingerprint plus the rolling feature window |
| `plantavibras.safety.v1` | hearing acknowledgement, chosen level, timestamp |

Reads are defensive: corrupt JSON, a missing store, or a quota failure falls
back to a clean state and the session continues. Audio is never stored. There is
no export, no sync, and no clear-data control in the UI yet.

### 2.12 Android shell

- `android/` was generated by Capacitor; `android/app/src/main/assets/public`
  is a copy of `dist` produced by `npx cap sync android` (the assets directory is
  not tracked, so a stale copy is invisible in `git status`).
- `AndroidManifest.xml` has `INTERNET`, `RECORD_AUDIO` and
  `MODIFY_AUDIO_SETTINGS` (Capacitor's WebChromeClient denies capture without
  it). Runtime microphone permission depends on the WebView bridge and is
  untested.
- `capacitor.config.json` is used instead of `capacitor.config.ts`: Capacitor
  8.6.3's parser fails with TypeScript 7.0.2.
- iOS was not added: `npx cap add ios` and the pod install need macOS/Xcode.

### 2.13 File map

| Path | Role |
| --- | --- |
| `src/App.tsx` | Screen composition, hearing gate, session bar, baseline writes, trip launch |
| `src/HearingScreen.tsx` | First-run hearing-safety screen and comfort level |
| `src/CircumplexGraph.tsx` | Two-marker affect grid, distance, tone previews |
| `src/MicPanel.tsx` | Three-trial capture UI, countdown, level meter, processing warning |
| `src/TripView.tsx` | Full-screen trip overlay: pause, scrub, reverse, mute, close |
| `src/trip/tripScene.ts` | Three.js tunnel scene and ~10 Hz tone telemetry |
| `src/tone.ts` | Shared affect-to-carrier/beat mapping |
| `src/audio/engine.ts` | Context, master chain, gain, mute, gate, channel test, slew |
| `src/audio/useAudioEngine.ts` | React wrapper: gate state machine, session clock, interruption |
| `src/audio/dsp/loudness.ts` | LUFS, true peak, biquad design (AS-1/2/3 measurement) |
| `src/audio/dsp/slew.ts` | §8.6 rate limits and the telemetry limiter |
| `src/session/sessionClock.ts` | Session length, fade, soft prompt, hard stop |
| `src/audio/baseline.ts` | §3.2 Z-score engine and invariants |
| `src/audio/persistence.ts` | localStorage records |
| `src/audio/voiceAnalysis.ts` | YIN/feature pipeline, trial aggregation, fallback mapping |
| `src/audio/voiceWorker.ts` | Module worker wrapper around the analyzer |
| `src/audio/useMicrophone.ts` | Permission, three trials, meter, worker, settings read-back |
| `src/audio/micSettings.ts` | Constraint reporting and sensing fingerprint |
| `public/audio/binaural-processor.js` | Audio-thread synthesis (untyped JS) |
| `public/audio/left.wav`, `right.wav` | Spoken channel-test confirmations |
| `firstrawprompt` | Full product spec (read-only source document) |

---

## 3. Decisions taken

| Decision | Choice | Why |
| --- | --- | --- |
| §8.6 scope | Telemetry, Z-score and live-coding writes are rate-limited; user gestures are not | A slider under 4 cents/s would need ~13 minutes per sweep. Gestures are deliberate and bounded by fades; the limiter still guards scripted writes (AS-4) |
| Loudness vs limiter order | Loudness gain before the limiter, limiter last | A gain after a limiter voids the −1 dBTP ceiling (AS-2) |
| Trips and slew | Trips are declared trajectories: continuous ramps through the glide, not clamped by the telemetry limiter | A 30 s leg would otherwise be 26× the carrier limit and the feature would be unimplementable. The click-risk rules (fades, gain slew) still apply |
| Binaural loudness | Programme −20 LUFS; binaural −26 LUFS | §8.3 requires binaural 6 dB below programme, while AS-1 measures −20 LUFS. Both cannot hold at once; the explicit safety trim wins and the tension is recorded |
| Background audio | Foreground only; hidden fades out and suspends | §8.7/AS-7 require a fade and no auto-resume on hidden. A native foreground service would contradict that, so no service is added |
| Voice coordinates | No voice marker until the baseline is ready | §3.2 says the first five sessions produce no number; the UI shows progress instead |
| Degraded takes | Stored, excluded from the baseline | A processed or low-confidence take must not move μ (§3.2) |
| Dev simulator | Shown in dev, never touches state or baseline | Keeps the graph testable without hardware |
| Schumann telemetry | Not started | As worded in the earlier audit it would put a 7.83 Hz *carrier* in the graph, which §5.1 forbids and the 20 Hz high-pass would remove. It needs a ratio-based carrier design first |

---

## 4. Development goals

### Completed

| Goal | Notes |
| --- | --- |
| Capacitor + React + TypeScript scaffold | Android platform added; blank demo replaced |
| Web Audio engine | Lazy context, start/stop, worklet loading, disposal |
| Master chain | Fades, 20 Hz HPF, 16 kHz LPF, programme loudness, limiter, user gain, mute |
| Session limits | 20-min default, 20-s fade, 40-min prompt, 60-min hard stop, no auto-resume |
| Hearing screen | First-run acknowledgement plus comfort level; 6 dB cap until done |
| Headphone gate | Spoken left/right test, session-scoped flag, engine-enforced |
| Affect grid | Pointer/touch/keyboard, quadrant labels, accessible readout, tone previews |
| Dual affect points | Manual pick and voice estimate, distinct markers, Euclidean gap |
| Tone trips | Full-screen journey, 5–300 s legs, audio follows the scene, own mute |
| Voice capture | Three 4-s trials, countdown, level meter, constraints read back |
| Voice analysis | YIN pitch, HNR, voicing, variation, confidence, worker off the main thread |
| Trial aggregation | Median features across usable trials, minimum two |
| Baseline | Z-score engine with the five-session rule, σ floor, fingerprint, rolling window |
| Persistence | Sessions, baseline, safety state, all local |
| Dev simulator | Random voice result, visible only in dev builds |
| Tests | Vitest: 47 tests, 7 files |

### Next, in priority order

1. **Device validation (P0, blocked on hardware).** Run the Gradle build and the
   Android checklist in §6. Nothing audio-related has run on a device.
2. **True-peak limiter check (P0).** Compare the compressor's output with
   `truePeakDb()` on a rendered buffer in a browser harness; if the node cannot
   hold −1 dBTP, move to an AudioWorklet limiter.
3. **Browser render harness (P1).** The DSP helpers are tested, but no browser
   test renders the real graph offline (AS-1/AS-2 on the actual chain).
4. **Baseline UI (P1).** Offer a clear-my-baseline control and a session list
   (§10.6 requires the clear path).
5. **iOS (P2, blocked on macOS/Xcode).** Platform, `NSMicrophoneUsageDescription`,
   AS-12 silent-switch `audioSession`, MediaRecorder formats under WKWebView.
6. **E2E (P2).** Playwright can assert the gate and session state machine; it
   cannot hear the output, so device tests remain the real gate.
7. **Product scope not started:** Schumann telemetry, accelerometer tremor,
   Z-score scheduling, live-coding API, exhibition rig, onboarding goals.

---

## 5. Known issues and limitations

### Verification gaps

- No browser or Android device was available: audio playback, stereo imaging,
  the spoken test, MediaRecorder, permission prompts, the level meter, and the
  worker path have never run here. Builds, type checks and synthetic unit tests
  are the only evidence.
- The Android Gradle build has not been run; assets were synced but not built.
- No E2E or browser-render tests; no CI.

### Audio and spec gaps

- The limiter is a `DynamicsCompressorNode`, not a lookahead true-peak limiter.
- Programme loudness is a fixed gain derived from a 1 kHz reference; no
  per-render loudness measurement runs in the app.
- AS-1 (−20 LUFS) and the §8.3 binaural −6 dB trim cannot both hold; binaural
  runs at −26 LUFS by design.
- The trip is visual-led: telemetry at ~10 Hz with a 50 ms glide, not
  sample-accurate.
- Binaural −6 dB is a fixed linear gain, not a measured calibration.
- The worklet is untyped plain JS; `addModule()` needs a secure context, which
  Capacitor normally provides but was not verified.
- Nothing calls the telemetry limiter yet because there is no telemetry source.
- Mute has no keyboard shortcut and is not in a global toolbar; it is one tap
  from the tone panel and the trip, but not from the hearing screen (no audio
  exists there).

### Microphone and baseline

- The browser may force echo cancellation / noise suppression / AGC. That is
  now detected and reported, and the take is excluded from the baseline, but the
  acoustic features are still computed from processed audio and the claim is not
  corrected per-feature.
- Jitter/shimmer remain frame-level variation proxies, not cycle-level
  measurements.
- Trial capture uses a 4-second fixed window and no early abort if the level is
  silent; the user sees an unusable trial only after three takes.
- The baseline compares against the previous window (the current session is
  added afterwards), which is a reasonable reading of §3.2 but not spelled out
  there.
- The session timer keeps counting while audio is paused.

### UI and state

- No modal flow or cancel for the headphone check once it is running.
- `role="application"` on the graph can change screen-reader behavior; keyboard
  semantics have not been tested with assistive technology.
- No error boundary; a render error blanks the screen.
- The trip scene's bundle is ~563 kB and GPU load on low-end devices is
  unmeasured.

### Tooling

- Capacitor CLI 8.6.3 cannot parse TypeScript configs under TypeScript 7, hence
  the JSON config.
- Android assets are a copied snapshot of `dist`; forgetting `npm run build`
  before `npx cap sync android` ships stale web code.
- `oxlint` reports four `set-state-in-effect` warnings (taking the session and
  interruption actions); they are warnings, not errors.

---

## 6. Verification and commands

```bash
npm install          # install dependencies
npm run dev          # Vite dev server, dev-only simulator visible
npm test             # Vitest: DSP, slew, clock, baseline, persistence, YIN
npm run build        # tsc -b && vite build
npm run lint         # oxlint
npx cap sync android # copy dist + config into the Android project
npx cap open android # open Android Studio for a device/emulator build
```

Last checks (30 Nov 2026): `npm test` 47/47 passing; `npm run build` and
`npm run lint` clean (4 warnings, 0 errors). Unit tests cover: −20 LUFS at the
programme gain, true-peak detection of an inter-sample over, 10 Hz rejection by
the 20 Hz design, carrier/beat/gain slew limits, every session-clock boundary,
the five-session rule, σ floor, jitter sign, weight renormalisation, fingerprint
reset, rolling window, deterministic replay, persistence round-trips and corrupt
records, YIN at 180 Hz/44.1 kHz and 220 Hz/48 kHz, silence rejection, median
aggregation, and constraint fingerprinting.

Manual device checklist (not yet performed):

1. Launch on Android, complete the hearing screen, grant microphone permission.
2. Record three trials; confirm countdown, level meter, trial dots, and median.
3. Confirm one voice marker appears only after the fifth accepted session.
4. Run the headphone check on speakers: it must refuse binaural.
5. Run it with headphones: binaural starts and left/right are distinguishable.
6. Apply both tones while playing, then mute: audio must stop within 100 ms.
7. Set a 5-minute session and confirm the 20-second fade and hard stop.
8. Background the app: audio fades and does not resume until start is pressed.
9. Reload: points and headphone verification clear; baseline and level survive.

---

## 7. Constraint references

| Reference | Constraint | Current prototype |
| --- | --- | --- |
| §8.3 / AS-8 | Binaural only after same-session channel test | Implemented in engine, user-confirmed |
| §8.3 | Binaural 6 dB below programme | Implemented as envelope trim 0.5 |
| §8.2 | Default gain, range, mute within 100 ms | −12 dB default, −36…0 range, 20 ms mute ramp |
| §8.2 | Session length and hard stop | 20-min default, 20-s fade, 40-min prompt, 60-min cap |
| AS-1 | −20 LUFS ±2 | Programme gain derived from −20 LUFS and unit-tested; binaural −26 LUFS by §8.3 |
| AS-2 | True peak ≤ −1 dBTP | Limiter configured; measurement helper exists; not verified on a render |
| AS-3 | No energy <20 Hz or >16 kHz | 20 Hz and 16 kHz filters in the chain |
| AS-4 | §8.6 slew on every parameter write | Carrier/beat telemetry limiter and gain slew implemented and tested |
| AS-5 | Mute within 100 ms from any state | Dedicated mute stage, 20 ms ramp |
| AS-6 | No discontinuity above 0.25 FS | Not implemented as a rendered check |
| AS-7 | Fade on hidden ≤300 ms, no auto-resume | Fade + suspend on `visibilitychange`, start required |
| AS-9 | AM depth ≤1.5 dB; <2 Hz off unless opted in | Monaural depth ≈1.5 dB fixed; no <2 Hz opt-in exists |
| AS-10 | Hard stop ≤60 min with fade | Session clock caps and fades; unit-tested |
| AS-11 | No autoplay on load, focus, resume | No autoplay path; not E2E tested |
| AS-12 | iOS silent-switch playback | Not implemented (no iOS target) |
| §2.2 | Three vowel trials, median features | Three 4-s trials, median aggregation |
| §3.2 | Longitudinal Z-score baseline | Implemented with five-session rule, σ floor, fingerprint, renormalisation |
| §8.4 | Sub-bass conditional on verified output | No sub-bass path exists; the 20 Hz high-pass is unconditional |
| §8.5 | <2 Hz modulation opt-in, steady mode | Not implemented |
| §8.7 | Interruption handling | Fade + suspend, no auto-resume |
