# Plantavibras

An adaptive sound app from [Plantavibras](https://plantavibras.com), a group of
researchers in vibrational frequencies ("Transformem la energia"). A short
check-in places you on a map of feeling; a trip of sound, breath and light then
carries you from there towards where you want to be.

Wellness use only: it may help you relax or focus. It is not a medical device
and makes no therapeutic claims.

## Stack

Vite 8 · React 19 · TypeScript 7 · Three.js · Web Audio (AudioWorklet) ·
Capacitor 8 (Android) · Vitest · oxlint. Kode Mono is bundled via Fontsource.

## Getting started

```bash
npm install
npm run dev          # web, http://localhost:5173
npm test             # Vitest: pure modules in Node
npm run lint
npm run build        # tsc -b && vite build
```

Android (needs the Android SDK and JDK 21):

```bash
npm run android:init # once: creates android/ and locks the manifest rules
npm run android:apk  # build, sync, debug APK in android/app/build/outputs/apk
```

Always build before syncing; `android:sync` and `android:apk` do it for you.

## Layout

```
src/
  audio/dsp/       slew limiter, loudness (LUFS, true peak) — tested
  audio/testing/   test signals
  session/         session clock (20 min default, 60 min hard stop) — tested
  theme/           Night (default) / Day theme — tested
  components/      Aura, Wordmark (design-system components, pv- prefix)
  styles/          tokens.css (from the design system, unchanged), base.css
scripts/           android-manifest.mjs (allowBackup=false)
firstrawprompt     full product spec (§ and AS-n references)
newcode2import/    prototypes still to absorb (Learn screen, world trip)
```

`experiment/` holds the first prototype on disk only (git-ignored); in git it is
the tag `experiment-v0.1`.

See [DEVELOPMENT.md](./DEVELOPMENT.md) for the current state and decisions.
