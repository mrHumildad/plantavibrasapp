# Plantavibras — Development State

_Last updated: 29 November 2026._

This document describes the **prototype currently in this repository**. The full
product architecture and requirements live in [`firstrawprompt`](./firstrawprompt)
and are not restated here; references such as §8.3 or AS-8 point into that spec.

---

## 1. Snapshot

| Area | Current state |
| --- | --- |
| Platform | Capacitor 8.6.3 Android shell; Vite web app for development; no iOS project |
| UI | Two React 19 screens: affect grid, voice snapshot and tone panel, plus a full-screen Three.js trip overlay |
| Audio | Web Audio + one AudioWorklet; wavetable binaural stereo and monaural AM; lazy `AudioContext` on gesture; trip telemetry drives carrier/beat |
| Microphone | 3-second `MediaRecorder` take, on-device analysis, no upload or persistence |
| Safety gate | Headphone channel test required before binaural (AS-8); binaural level trimmed 6 dB |
| Master chain | Not implemented: no high-pass, limiter, loudness target, session limits, or mute |
| Tests | No committed automated suite; verification has been ad hoc and synthetic |
| Build | `npm run build` runs `tsc -b && vite build`; Android assets updated with `npx cap sync android` |

Working features: pick a point on Russell's circumplex, place it with pointer or
keyboard, record a sustained vowel and get a second, independent coordinate from
analysis, see the distance between them, derive carrier/beat values from either
point, run the headphone check, play a binaural or monaural beat, and take a
timed trip from one tone to the other in a full-screen visual journey.

---

## 2. How it works

### 2.1 Stack and startup

- Vite 8 + React 19 + TypeScript 7.
- Three.js 0.187 for the full-screen trip scene; loaded lazily with the view.
- Capacitor is configured by `capacitor.config.json` (`appId:
  com.plantavibras.app`, `appName: Plantavibras`, `webDir: dist`).
- `index.html` mounts `src/main.tsx`, which renders `src/App.tsx`.
- No audio exists at page load. The `AudioContext` is created inside user-gesture
  handlers (start, headphone test), which is required on mobile browsers.
- The app state is local React state. There is no router, store, persistence, or
  backend.

### 2.2 End-to-end data flow

```
        ┌──────────────────────────────┐
        │  Circumplex graph (SVG)      │
        │  pick: pointer / arrows      │──┐
        └──────────────────────────────┘  │
                                          │  two coordinates
        ┌──────────────────────────────┐  │  + Euclidean distance
        │  Mic capture → analysis      │──┘
        │  (3 s, on device)            │
        └──────────────────────────────┘
                    │
                    │ "Use your pick" / "Use voice"
                    ▼
        valence → carrier 80–500 Hz
        arousal → beat    1–30 Hz
                    │
                    ▼
        ┌──────────────────────────────┐
        │  Headphone gate              │
        │  passed → binaural, else mono│
        └──────────────┬───────────────┘
                       ▼
        AudioWorkletNode → GainNode → destination
```

### 2.3 Affect grid

`src/CircumplexGraph.tsx` is a controlled SVG component.

- Horizontal axis is valence, −1 (unpleasant) to +1 (pleasant). Vertical axis is
  arousal, −1 (low) to +1 (high). Quadrants are Tense, Excited, Fatigued, Calm.
- Pointer down captures the pointer and updates the **picked** point on every
  move; touch scrolling is disabled with `touch-action: none`.
- Arrow keys move the pick by 0.05, Shift+arrow by 0.2, Home recenters. The SVG
  is focusable and has a descriptive `aria-label`.
- The graph stores no state itself. `App` owns `pickedPoint` and `voicePoint`.
- Picked point: filled dot, solid ring, crosshair. Voice point: dashed hollow
  ring. The text summary reports both quadrants/values and, when both exist,
  `Self–voice distance`, the raw Euclidean distance in the [−1, 1] plane
  (maximum ≈ 2.83). There is no normalization or threshold.

### 2.4 Tone selection

`toneForPoint()` in `src/App.tsx` maps a coordinate to the existing controls:

```text
carrierHz = round(80  + ((valence + 1) / 2) * (500 - 80))
beatHz    = round((1 + ((arousal + 1) / 2) * (30 - 1)) * 2) / 2
```

Either button writes through the engine's setters. If audio is already running,
the worklet AudioParams glide with `setTargetAtTime` (50 ms time constant);
otherwise the values are stored for the next start. The buttons are disabled
until the corresponding point exists. There is no persistent indication of
which source was last applied beyond the slider values themselves.

**Trips.** Below the tone controls, `Pick → voice` and `Voice → pick` start
playback if needed (the headphone gate still applies, and an unanswered gate
shows an error) and open a full-screen Three.js journey. `src/TripView.tsx`
portals the overlay over the app; `src/trip/tripScene.ts` draws a tunnel along a
curve between the two affect points, with endpoint beacons, travelling hexagonal
rings, streaming particles, and a floor/ceiling grid. The scene emits telemetry
roughly ten times a second, and `TripView` forwards the interpolated carrier and
beat through `setTone()`, so the audio follows the visual progress rather than a
pre-scheduled ramp.

The view has Pause/Play (pausing stops the tone), a progress scrubber, Reverse,
drag-to-look, and Close/Escape. Reduced motion damps the camera and particle
motion but the journey still advances. The duration slider (5–300 s, default
30 s) sets one leg of the back-and-forth route; the scene reverses at each end.
Closing the view stops the tone. The overlay is lazy-loaded so Three.js is not
in the initial bundle.

### 2.5 Audio engine

`src/audio/engine.ts` exposes a class-free `createAudioEngine()` object, wrapped
for React by `src/audio/useAudioEngine.ts`.

- One `AudioContext` per engine, created lazily in `getContext()`.
- One `AudioWorkletNode` at a time. The processor module is loaded once with
  `audioWorklet.addModule()` and cached until the engine is disposed.
- Signal: worklet → gain envelope → destination. 20 ms linear fade-in/fade-out.
  Binaural gain is 0.1 × 0.5 = 0.05; monaural gain is 0.1. These are absolute
  gains, not calibrated SPL/LUFS.
- `start(mode)` refuses `binaural` unless the in-memory headphone flag is set.
- `stop()` fades out, then posts `stop` to the processor; the processor returns
  `false` from `process()` and reports `stopped`, after which nodes disconnect.
- `dispose()` stops test sources, tears down the worklet, resets verification,
  and closes the context.
- `processorOptions.mode` chooses the synthesis mode at node creation; there is
  no live mode switch. The UI stops and restarts to change modes.

`public/audio/binaural-processor.js` runs on the audio thread:

- 2048-entry single-cycle sine table with linear interpolation; no per-sample
  `Math.sin` in the render loop.
- Binaural: two phase accumulators at `carrier − beat/2` (left) and
  `carrier + beat/2` (right).
- Monaural: one centred carrier whose amplitude is modulated by the beat rate.
  Modulation index is 0.086, approximately 1.5 dB peak-to-trough (the §8.5
  default cap).
- The file is plain JavaScript in `public/`, loaded by URL. It is deliberately
  not processed by Vite, so AudioWorklet can fetch it verbatim; TypeScript does
  not type-check it.

### 2.6 Headphone gate (AS-8 / §8.3)

- `src/audio/engine.ts` plays spoken "left" and "right" clips
  (`public/audio/left.wav`, `right.wav`) through `StereoPannerNode`s at pan −1
  and +1, with a 350 ms gap (≈1.8 s total).
- Clips were generated locally with ffmpeg's `flite` voice (`slt`) and are
  44.1 kHz mono WAV files.
- The user must confirm what they heard. `setHeadphonesVerified()` is the only
  way to unlock binaural playback, and the flag is held in engine memory only:
  a reload or dispose requires a new check. The spec requires the test in the
  same session (AS-8).
- Pass → binaural. Fail or "Use monaural instead" → monaural, which is labelled
  as a weaker, non-equivalent stimulus. Re-testing stops playback first and can
  move the session either way.
- The web platform cannot reliably detect speaker/HDMI output, so the decision
  relies entirely on the user's answer.

### 2.7 Microphone and analysis

`src/audio/useMicrophone.ts`:

1. Requests `getUserMedia({ audio: { channelCount: 1, echoCancellation: false,
   noiseSuppression: false, autoGainControl: false } })`.
2. Records exactly 3 seconds with `MediaRecorder` (tries WebM/Opus, WebM, MP4).
3. Decodes the blob with a temporary `AudioContext` and passes the mono samples
   to the analyzer. The temporary context is closed immediately.
4. Stops all tracks, reports denied/missing/busy/insecure-context errors, and
   never writes the recording to disk or uploads it.

Before capture, `App` calls the engine's `stop()` so the tone cannot leak into
the recording.

`src/audio/voiceAnalysis.ts` is a pure function,
`analyzeVoice(samples, sampleRate) → VoiceAnalysis`:

1. Box-filter and decimate to roughly 8 kHz.
2. Split into 40 ms frames with 20 ms hops.
3. Estimate pitch per frame with a YIN-style cumulative-mean-normalized
   difference: first dip below 0.15, descent to a local minimum, parabolic
   interpolation. (Plain autocorrelation was tried first and produced octave
   errors; the synthetic test caught 180 Hz reading as 90 Hz.)
4. Gate frames as voiced by RMS relative to the loudest frame, normalized
   autocorrelation ≥ 0.35, and F0 inside 70–400 Hz.
5. Features: median F0, HNR from the correlation at the selected lag, voiced
   ratio, mean level in dBFS, and frame-to-frame pitch/amplitude variation
   (proxies, not true cycle-level jitter/shimmer).
6. Mapping (fixed reference ranges, no baseline):

```text
pitchNorm = clamp((medianF0 - 140) / 100)
levelNorm = clamp((levelDb + 35) / 25)
instability = mean(clamp01(pitchVariation / 0.08),
                   clamp01(amplitudeVariation / 0.35))
hnrNorm = clamp((hnrDb - 5) / 15)

arousal = clamp(0.5*pitchNorm + 0.3*levelNorm + 0.2*instability)
valence = clamp(0.7*hnrNorm - 0.3*instability)
```

`confidence` combines voiced ratio, HNR, and level. Silence, too few voiced
frames, or confidence below 0.2 returns `usable: false`, and `App` clears the
voice point. The UI calls the output an acoustic estimate, not a diagnosis.

### 2.8 Dev-only simulated recorder

`src/audio/devFakeVoice.ts` exports `randomVoiceAnalysis()`, which returns a
usable analysis with uniformly random valence/arousal in [−1, 1] and plausible
pitch/confidence values. `src/MicPanel.tsx` renders a dashed **"Simulate voice
(dev)"** button only when `import.meta.env.DEV` is true. It updates the same UI
and graph paths as a real reading. Production builds strip it: the built bundle
has zero occurrences of the label.

### 2.9 Android shell

- `android/` was generated by Capacitor; `android/app/src/main/assets/public`
  is a copy of `dist` produced by `npx cap sync android`.
- `AndroidManifest.xml` has `INTERNET` and `RECORD_AUDIO`. Runtime microphone
  permission handling depends on Capacitor's WebView bridge and is untested.
- `capacitor.config.json` is used instead of `capacitor.config.ts`: Capacitor
  8.6.3's config parser fails with TypeScript 7.0.2 because the compiler API it
  imports no longer exists.
- iOS was not added (requires macOS/Xcode).

### 2.10 File map

| Path | Role |
| --- | --- |
| `src/App.tsx` | Screen composition, owned affect points, tone controls, trip launch |
| `src/CircumplexGraph.tsx` | Two-marker SVG affect grid, distance, tone buttons |
| `src/MicPanel.tsx` | Capture UI, result display, dev simulator button |
| `src/TripView.tsx` | Full-screen trip overlay: pause, scrub, reverse, close |
| `src/trip/tripScene.ts` | Three.js tunnel scene and ~10 Hz tone telemetry |
| `src/TripView.css` | Trip overlay layout and styling |
| `src/tone.ts` | Shared affect-to-carrier/beat mapping |
| `src/audio/engine.ts` | Audio context, worklet lifecycle, gate, channel-test playback |
| `src/audio/useAudioEngine.ts` | React wrapper, headphone-check state machine |
| `src/audio/binaural-processor.js` (in `public/audio/`) | Audio-thread synthesis |
| `src/audio/voiceAnalysis.ts` | Pure YIN/feature/mapping pipeline |
| `src/audio/useMicrophone.ts` | Permission, recording, decoding |
| `src/audio/devFakeVoice.ts` | Random analysis for dev |
| `public/audio/left.wav`, `right.wav` | Spoken channel-test confirmations |
| `src/App.css`, `src/index.css` | Layout and controls |
| `android/app/src/main/AndroidManifest.xml` | Android permissions |
| `firstrawprompt` | Full product spec (read-only source document) |

---

## 3. Development goals

### Completed

| Goal | Notes |
| --- | --- |
| Capacitor + React + TypeScript scaffold | Android platform added; blank demo replaced |
| Web Audio engine | Lazy context, start/stop, fades, worklet loading, disposal |
| Binaural synthesis | Stereo wavetable voices, adjustable carrier and beat |
| Monaural fallback | Centred carrier with AM beat; explicit weaker-stimulus label |
| Headphone gate | Spoken left/right test, session-scoped flag, engine-enforced |
| Affect grid | Pointer/touch/keyboard, quadrant labels, accessible readout |
| Dual affect points | Manual pick and voice estimate, distinct markers, Euclidean gap |
| Tone selection from either point | Both buttons apply values; playing audio glides |
| Tone trips | Full-screen Three.js journey, direction buttons, 5–300 s legs, audio follows the scene |
| Voice capture | 3 s recording, constraints requested, privacy-preserving |
| Voice analysis | YIN pitch, HNR, voicing, variation, confidence, coordinate mapping |
| Android permission + sync | `RECORD_AUDIO` present; web assets synced |
| Dev simulator | Random voice result, visible only in dev builds |

### Next, in priority order

1. **Device validation (P0).** Run the Android Gradle build, install on a phone,
   and verify microphone permission, MediaRecorder support, stereo panning,
   headphone gate behavior, and audible output. None of this has been exercised
   on hardware.
2. **Master chain (P0).** Add the §8 master path: 20 Hz high-pass, lookahead
   limiter at −1 dBTP, loudness target, and a mute that applies within 100 ms
   (AS-5). Current output is a raw gain, so these are hard spec gaps.
3. **Session limits (P0).** 20-minute default length, 20-second end fade, soft
   prompt at 40 minutes, hard stop at 60 minutes, no auto-resume (AS-7, AS-10,
   AS-11). Also add the listening-level step and first-run hearing screen.
4. **Analysis quality (P1).** Three trials with median aggregation (§2.2),
   verify whether the browser actually honored echo cancellation/noise
   suppression/AGC, implement true cycle-level jitter/shimmer or drop the
   claim, and move analysis off the main thread.
5. **Calibration and baselines (P1).** Replace fixed mapping ranges with the
   §3.2 longitudinal Z-score model, or make the fixed ranges explicit as a
   temporary heuristic. Without a baseline, valence is weakly grounded.
6. **UI feedback (P1).** Countdown and input level during recording, preview of
   the derived carrier/beat before applying, and an indicator of which point's
   tone is currently active.
7. **Band schedule and slews (P2).** Realise the Delta–Gamma schedule as slow
   trajectories and enforce §8.6 slew limits for every parameter write.
8. **Background audio (P2).** WebView audio stops when backgrounded; a native
   foreground service or audio plugin is required for real sessions.
9. **iOS (P2).** Add the platform, `NSMicrophoneUsageDescription`, and validate
   MediaRecorder formats on WKWebView.
10. **Persistence and test harness (P2/P3).** Session/affect records, plus
    committed unit tests for analysis/mapping and E2E for the gate.

### Product scope not started

The spec's wider system is absent: onboarding goals and circadian phase,
Schumann telemetry, accelerometer tremor analysis, Z-score engine, adaptive
session scheduling, live-coding API, and the exhibition rig. This prototype is
only the affect + voice + binaural slice.

---

## 4. Open decisions

| Area | Current choice | Decision needed |
| --- | --- | --- |
| Affect → tone mapping | Linear valence→carrier (80–500 Hz), arousal→beat (1–30 Hz) | Direction and ranges; spec keeps carriers 100 Hz–1 kHz and ties them to Schumann ratios. Should this mapping become band-based or spec-tuned? |
| Distance meaning | Raw Euclidean distance, no threshold | Normalize to 0–100%, define a "mismatch" threshold, and decide whether the gap affects the session at all |
| Voice calibration | Fixed reference ranges, no baseline | Add per-user Z-scores (§3.2) or keep fixed ranges; how to communicate uncertainty |
| Valence from voice | HNR and instability only | Is that defensible, or should valence depend on pitch contour / self-report instead? |
| Jitter/shimmer | Frame-to-frame variation proxies | Implement cycle-level measures under clean-signal conditions, or rename/remove the claims |
| Headphone test | Once per session, user-confirmed | Re-test before every binaural start, or keep session scope? Allow verified users to opt into monaural? |
| Confirmation clips | Generated `flite` voice | Keep synthetic speech or record a human voice; the current clips are intelligible but robotic |
| Persistence | None | Whether to store affect points, captures, sessions; retention and privacy rules |
| Background audio | None | Native audio service vs plugin vs accept foreground-only sessions |
| Worklet delivery | Plain JS in `public/` | Accept untyped JS, or add a build step/plugin for TypeScript worklets |
| Test strategy | Ad hoc scripts only | Vitest for pure DSP/mapping, Playwright for UI, device tests for audio/mic |

---

## 5. Known issues and limitations

### Verification gaps

- No browser or Android device was available during development, so audio
  playback, stereo imaging, the spoken test, MediaRecorder, and microphone
  permission have never run here. Builds and synthetic DSP tests are the only
  evidence.
- The Android Gradle build has not been run; no emulator or device install was
  performed.
- There are no committed automated tests. The DSP checks were temporary Node
  scripts against synthetic signals (180 Hz at 44.1 kHz, 220 Hz at 48 kHz,
  silence, 500 random dev analyses).

### Audio and spec gaps

- No master high-pass, limiter, loudness normalization, or output envelope
  (−20 LUFS / −1 dBTP from §8 is not implemented).
- No session timer, end fade, 40/60-minute limits, or mute control (AS-5,
  AS-7, AS-10).
- Parameter writes from sliders and tone buttons are not constrained to the
  §8.6 slew limits; only a 50 ms smoothing glide exists.
- The trip is visual-led: scene telemetry updates carrier/beat about ten times a
  second with the engine's 50 ms glide, so it is not sample-accurate. Three.js
  bundle size and GPU load on low-end devices are unmeasured.
- Binaural −6 dB is a fixed linear gain (0.5), not a measured calibration.
- Carriers and beats are not tied to Schumann telemetry, and the binaural pair
  is not held to the spec's 100 Hz–1 kHz carrier window.
- The worklet is plain JS and untyped; `audioWorklet.addModule()` requires a
  secure context, which Capacitor normally provides but which was not verified.
- The processor always returns `true` until stopped, and there is no explicit
  voice-count/CPU budget testing on low-end devices.

### Microphone and analysis

- Recording is a single 3-second take, not the spec's three trials with medians.
- The analysis runs synchronously on the main thread after decoding; a 3-second
  buffer can cause a visible pause on slower phones.
- The browser may ignore the requested `echoCancellation`, `noiseSuppression`,
  and `autoGainControl: false`; the app does not verify `getSettings()` or
  downgrade its claims when processing is active.
- Jitter/shimmer are approximated by frame-level variation, not cycle-level
  measurements.
- Coordinates come from fixed heuristic ranges, not a validated model or a
  personal baseline; they should be treated as a stimulus/visualization, not a
  measurement of emotion.
- MediaRecorder codec support varies by WebView/platform; the MP4 fallback has
  not been tested, and iOS is not configured.
- The recording UI starts immediately on press without a countdown or level
  meter, so a take can easily be unusable.

### UI and state

- No persistence: reloading clears the headphone verification, affect points,
  and tone values.
- Re-testing headphones stops playback, but there is no modal flow or cancel
  option once the check is running.
- There is no indicator of which point last set the tone values.
- The graph uses `role="application"`, which can change screen-reader behavior;
  keyboard semantics have not been tested with assistive technology.
- The dev simulator is only available under `npm run dev`; it is intentionally
  absent from production bundles.
- No error boundary; a render error blanks the screen.

### Tooling

- Capacitor CLI 8.6.3 cannot parse TypeScript configs under TypeScript 7, hence
  the JSON config; this should be revisited when Capacitor supports it.
- Android assets are a copied snapshot of `dist`. Forgetting `npm run build`
  before `npx cap sync android` ships stale web code.
- No CI, formatting check, or test runner is configured. `oxlint` is the only
  static check.

---

## 6. Verification and commands

```bash
npm install          # install dependencies
npm run dev          # Vite dev server, dev-only simulator visible
npm run build        # tsc -b && vite build
npm run lint         # oxlint
npx cap sync android # copy dist + config into the Android project
npx cap open android # open Android Studio for a device/emulator build
```

Manual device checklist (not yet performed):

1. Launch on Android, grant microphone permission, record a 3-second "aah".
2. Confirm the dashed voice marker appears and changes distance/readout.
3. Run the headphone check on speakers: it must refuse binaural.
4. Run it with headphones: binaural must start, and left/right tones must be
   distinguishable.
5. Apply both tones while playing and confirm the glide without clicks.
6. Background the app and check whether audio stops; record the result.

Last checks (29 Nov 2026): `npm run build`, `npm run lint`, and
`npx cap sync android` pass; synthetic analysis detects 180.0 Hz / 220.1 Hz and
rejects silence; the production bundle contains no dev-simulator label.

---

## 7. Constraint references

| Reference | Constraint | Current prototype |
| --- | --- | --- |
| §8.3 / AS-8 | Binaural only after same-session channel test | Implemented in engine, user-confirmed |
| §8.3 | Binaural 6 dB below programme | Implemented as 0.5 gain |
| §8.5 | AM depth ≤ 1.5 dB, <2 Hz gated | Monaural uses ≈1.5 dB; no <2 Hz opt-in yet |
| §8.2 | Session length and hard stop | Not implemented |
| §8.6 | Parameter slew limits | Not implemented (50 ms glide only) |
| AS-5 | Mute within 100 ms | Not implemented |
| AS-10 | 60-minute hard stop | Not implemented |
| AS-11 | No autoplay/resume | No autoplay path exists; not E2E tested |
| §2.2 | Three vowel trials, median features | One 3-second take |
| §3.2 | Longitudinal Z-score baseline | Fixed reference ranges |
