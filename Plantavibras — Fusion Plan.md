# Plantavibras — Fusion Plan

Dec 2, 2026 · @Doc

## Summary

Plantavibras becomes one app with a three-act ritual: **check in** (a short questionnaire plus optional voice and body sensors), **choose a destination**, then **travel** from where you are to where you want to be. The travel is a sound-and-vision journey built on the iso principle: match the person first, then move them slowly.

Three existing pieces fuse into it:

- **The current app** stays the core: binaural engine, safety chain, affect grid, voice baseline, session clock and the Three.js trip.
- **lalluvia's engine** (generative pad plus rain) is rewritten inside our engine as a texture layer, so sessions stop sounding like one steady tone.
- **The collaborator's explorer** becomes the *Learn* screen and sets a design rule: tactile and muscle effects need contact, so vibration goes through the phone's motor, not the headphones.

The question-based check-in replaces touch self-placement as the main input, because several anchored questions are more reliable than one tap and can separate *tense* from *excited*. The grid stays as a quick mode. Every claim we make stays at the level the evidence supports; breathing at about 6 breaths per minute has the strongest evidence of anything here.

## What we have

Four pieces exist today; only the current app is production-shaped, the other three are ideas and data to absorb.

| Piece | What it does | What we keep | What changes |
| --- | --- | --- | --- |
| Plantavibras app (repo) | Binaural/monaural engine, §8 safety chain, affect grid, 3-trial voice capture with YIN and a Z-score baseline, session clock, Three.js trip | Everything: it is the core | Fix the stop-timer leak and `allowBackup`; add a texture bus; re-measure loudness |
| lalluvia.com engine | Lissajous pad (sine voices, random scale walk, slow ADSR), brown-noise rain through an 850 Hz band-pass, MIDI map, sung-phrase triggers | The pad and rain ideas, the scale list, MIDI mapping, phrase triggers | Rewritten in TypeScript on our audio context; no random detune, no `eval`, no autoplay |
| Explorer (collaborator) | Log selector 0.5 Hz–1 MHz; mechanism matrix: Meissner 20–60 Hz, Pacini 100–300 Hz, TVR 80–150 Hz, Golgi 0.5–5 Hz, auditory phase locking < 1 kHz, ultrasound > 20 kHz | The *Learn* screen and the rule that touch and muscle need contact | Its tones play through our master chain; ultrasound stays information only |
| World trip (prototype) | 16 places scored on greenness, air, life, human tempo, terrain, dark sky, wind, quakes and geomagnetism, plus live sun position, mapped to valence/arousal | *Places* as destinations, the same `toneForPoint` mapping | Hand-set "today" values replaced by live weather and the user's own location |

The explorer's key message is the most important constraint for the fusion: sound in the air cannot drive skin or muscle receptors, so any "vibration on the body" promise needs contact.

## Architecture

The app is one pipeline: inputs feed a personal vibration function, which hands a single trip config to the layers, and all sound passes the existing safety chain.

&#91;embedded content: fused architecture · inputs to outputs\]

The personal vibration function is the new heart of the app: it holds the baseline, weighs each input by its confidence, and turns "where you are" and "where you want to go" into one config. Pad and rain feed the same bus as the binaural core, before the band limits, loudness gain and limiter, so session fades and mute cover everything.

## Check-in questionnaire and trip config

A 60–90 second check-in of 8 questions produces a start point, a destination and every trip parameter. It is built on validated foundations, written in our own words, and the touch grid stays as a quick mode.

**Why questions beat a single touch.** One tap is one noisy rating. Several anchored items average out noise, can be repeated before and after each trip, and split arousal into two kinds: *energetic* (awake, lively) and *tense* (nervous, jittery). The UWIST Mood Adjective Checklist found exactly these three factors: energetic arousal, tense arousal and hedonic tone. On a single arousal axis "excited" and "anxious" look the same; they need opposite trips.

**Foundations.** Self-Assessment Manikin (SAM): pictorial 5- or 9-point scales for valence, arousal and dominance, usable without reading. UMACL: the three mood factors above. HAAS (2023, Spanish authors): a brief valence–arousal adjective checklist worth checking for a Spanish version. Licensing of each instrument must be checked before we copy any item wording.

### The 8 questions

1. **Mood** — SAM-style faces, 9 points → hedonic tone `h`.
2. **Energy** — SAM-style arousal figures, 9 points → `aSAM`.
3. **Tension** — "How tense or restless do you feel?" 0–4 → tense arousal `ta`.
4. **Vitality** — "How awake and lively do you feel?" 0–4 → energetic arousal `ea`.
5. **Control** — SAM-style dominance, 5 points → `d`.
6. **Destination** — Calm · Focus · Energy · Sleep · A place · Just explore.
7. **Time** — 5 · 10 · 20 · 40 minutes.
8. **Setting** — Headphones? Can the phone rest on your chest? Sound taste: pure tone · music · rain.

After the trip, a 2-question re-check (questions 1 and 2) closes the loop and is stored with the session.

### Scoring (all values scaled to −1…+1)

```latex
v = h - 0.25\,\max(0,\; ta - ea)
```

```latex
a = 0.5\,a_{SAM} + 0.25\,ta + 0.25\,ea
```

Tension above vitality pulls valence down a little, which places "wired and anxious" in the Tense quadrant instead of Excited. When the voice baseline is ready, the voice point is blended in, weighted by its confidence: start = (1 − w) × questionnaire + w × voice, with w = 0.3 × confidence. These weights are first guesses to tune in a pilot.

### From answers to trip config

| Trip field | Comes from | Rule |
| --- | --- | --- |
| Start point | Questions 1–4 (+ voice) | Scoring above |
| Destination | Question 6 | Calm (+0.5, −0.5) · Focus (+0.3, +0.2) · Energy (+0.6, +0.6) · Sleep (+0.2, −0.85) · Place = that place's point · Explore = a slow wander |
| Duration | Question 7 | Capped by the session clock (60 min hard stop) |
| Iso phases | Fixed | Meet: hold at start for 20% · Glide: 60% · Arrive: hold for 20% |
| Glide pace | Question 5 | Low control → longer meet, gentler curve; high control → the user may scrub |
| Carrier and beat | Path point | Existing `toneForPoint` |
| Pad scale | Valence along the path | Negative: minor or flamenco · neutral: fifths or sus2 · positive: pentatonic major |
| Pad density | Arousal along the path | Note length falls and voice count rises with arousal |
| Rain | Tension `ta` | More tension → more masking noise, lower band |
| Breathing pacer | `ta` high, or Calm/Sleep | Starts at measured or 12/min and slides to 6/min |
| Haptics | Question 8 | Only with phone on chest; pulses on the breath cycle |
| Mode | Question 8 + headphone check | Binaural only after a passed check |

Over weeks, each before/after pair shows which trips actually move this person, and the destination defaults adapt to them.

## Phone sensors for the personal vibration function

The best first additions are breathing from the accelerometer (phone on chest) and heart rate from the camera, because both have published validation and both feed the breathing pacer, the part with the strongest evidence. The table is sorted by how soon we should build each.

| Sensor | What it measures | Feeds | Evidence | Cost to build | Phase |
| --- | --- | --- | --- | --- | --- |
| Microphone (already built) | Pitch, HNR, jitter, pauses | Arousal and valence at low weight; root note for the pad | GeMAPS is the standard voice set; on real voice messages, 3-class accuracy is only about 45–62% | Done | Now |
| Accelerometer, phone on chest | Breathing rate | Arousal; pacer start rate | Correlation 0.7 with a chest belt, mean difference under 1 breath/min | Low: motion API, 20–60 s window | P3 |
| Camera + flash, fingertip | Heart rate, pulse-rate variability | Arousal; HRV coherence during slow breathing | Agrees with ECG at rest in healthy people; worse with irregular or fast rhythms | Medium: camera stream, torch, signal-quality gate | P3 |
| Accelerometer, phone held | Hand tremor, 5–12 Hz peak | Tension (exploratory) | Phones measure tremor reliably, but phone mass changes the spectrum; no stress validation found | Low | P4, research |
| Touch: tap the beat | Spontaneous tempo | Iso start tempo ("mental tempo") | Concept from the iso principle; untested here | Low | P2 |
| Clock + location + light | Time of day, sun, daylight | Circadian context, Places | Endel's core inputs | Low | P4 |
| Weather service | Temperature, wind, cloud | Places' "today" bars | Endel varies sound layers by temperature | Low, needs network | P4 |
| Health Connect / HealthKit | Resting HR, sleep, steps | Baseline, Sleep mode | Endel compares live HR with resting HR | Medium: native plugin, consent | P4 |
| Vibration motor (output) | — | Haptic layer | Android offers amplitude-controlled waveforms and audio-coupled haptics | Medium: native plugin | P3 |

**Personal vibration function.** Each input becomes a small estimate with a confidence: questionnaire (always), voice, breathing, heart rate. The function fuses them into the current point, picks the destination, and returns one trip config. Missing sensors simply drop out; the questionnaire alone is a complete input.

**Platform notes.** Tremor needs at least 25–50 samples per second, so test what the WebView's motion events deliver and use a native plugin if they fall short. Camera PPG needs the torch, which may need native code inside Capacitor. Everything stays on the device, like the voice analysis today.

## Theories and evidence

Slow breathing has the strongest evidence; binaural beats show medium effects on behaviour but no settled mechanism; vibroacoustic and Schumann ideas are weak and should be treated as art, not promises.

| Theory | What it claims | Evidence strength | How we use it |
| --- | --- | --- | --- |
| Slow / resonance-frequency breathing | Breathing near 6/min (0.1 Hz) makes heart rhythm and breath resonate and raises HRV | **Strong**: meta-analysis of 31 studies (n = 1133) found improvements in cardiovascular and emotion measures | Breathing pacer inside every Calm and Sleep trip |
| Binaural beats | Two close tones create a beat that shifts cognition and mood | **Moderate, contested**: meta-analysis of 22 studies, g = 0.45 for memory, attention, anxiety and pain; exposure before a task worked better; a 2023 meta-analysis on memory and attention found g = 0.40 with conflicting results | Keep as the core, describe as "may help", never "will" |
| Brainwave entrainment | The brain's oscillations follow the beat frequency | **Inconclusive**: a 2023 systematic review calls the EEG evidence inconclusive and asks for standardised studies | No band claims ("alpha for calm") in the UI |
| Iso principle | Match the current mood, then shift gradually to the desired one | **Modest but direct**: a 2021 controlled study found results generally in line; widely used in music therapy | The trip's meet, glide, arrive structure |
| Circumplex, SAM, UMACL | Affect has valence and arousal; arousal splits into energetic and tense | **Established** measurement tools | The check-in and the map |
| Voice affect | Arousal and muscle tension change the voice | **Modest**: works in lab speech, but on real voice messages 3-class accuracy is about 45–62% for both valence and arousal | Voice as a secondary input |
| Vibroacoustic therapy | Contact vibration at 30–120 Hz, often 40 Hz, relaxes and reduces pain | **Weak**: scoping reviews show heterogeneous protocols; tactile sensitivity rises from about 40 to 250 Hz | Optional haptic layer with modest wording |
| Mechanotransduction (explorer) | Receptors respond in set bands and only through contact | **Established physiology** | Design rule for haptics and for the Learn screen |
| Schumann resonance | Earth's 7.83 Hz field affects wellbeing | **No supporting evidence found** in this research | Poetic motif in Places only |

One finding is useful for design: the binaural meta-analysis found that masking the beat with white or pink noise is not needed for the effect, so lalluvia-style rain is an aesthetic choice, not a requirement.

## Endel as inspiration

Endel proves that generative, context-aware sound can be a product; Plantavibras should borrow its simplicity and on-device generation, and differ by being explicit, personal and visual.

**How Endel works.** Endel generates soundscapes on the device in real time from the time of day, heart rate, weather, movement and circadian data such as last night's sleep. It compares live heart rate with resting heart rate (from Apple Health or Google Fit) to set the beat, and varies sound layers with outdoor temperature. Modes include Focus, Relax and Sleep, plus colored noise and artist collaborations (Plastikman, Toro y Moi, Miguel). It was Apple's first Apple Watch App of the Year (2020); its founders cite Brian Eno's generative apps as the spark. Its focus claim ("up to 7x") comes from a study it commissioned from Arctop.

| Borrow from Endel | Differ from Endel |
| --- | --- |
| One big play button after setup | The check-in is part of the experience: you see your point and your route |
| Modes named by goal (Calm, Focus, Sleep) | Destinations can also be *places* and your own past best state |
| Live heart rate shaping tempo | Breathing pacer and haptics on the body, not only sound |
| Changes so slow they stay below notice | Iso trip with a visible beginning, middle and arrival |
| On-device generation, works offline | Personal baseline: compared with *you*, not population norms |
| Artist collaborations | A house artist: Alfonsofonso's scales as pad "aromas" |
| — | Honest Learn screen: what sound can and cannot do |

Reviewers' complaints are a useful brief: some find Endel repetitive within a week and short on customisation. Places, house-artist aromas and visible journeys answer both.

## Creative proposals

The strongest idea is to make the iso principle visible and bodily: the trip starts in a landscape that looks and breathes like you now, and ends in the one you chose.

1. **Weather of the self.** Each quadrant has a starting scene: Tense = storm, Excited = city lights, Fatigued = fog, Calm = forest at dawn. The trip travels between scenes, and lalluvia's rain follows the sky.
2. **Breath as the bridge.** The pacer starts at your measured breathing rate and slides to 6/min. Pad notes swell on the inhale and fade on the exhale, so the music breathes with you.
3. **Your voice tunes the journey.** Hum one note at check-in; its pitch class becomes the pad's root and sets the carrier's octave. This is the "personal frequency" in literal form, and it uses the YIN analysis we already have.
4. **Heart as tempo.** With camera heart rate, rain droplets and pad attacks pulse at your heart rate and slow toward your resting rate, the Endel idea made visible.
5. **Phone on the chest.** An optional mode where the motor gives soft pulses on the breath cycle. It is the explorer's lesson applied: contact is the only way vibration reaches the body.
6. **Travel to a place.** Destinations such as "Kyoto bamboo grove" or "Atacama night" use the world-trip data with today's real sun and weather there.
7. **Hum to steer.** lalluvia's sung-phrase trigger, opt-in: hum up to brighten the route, hum down to slow it. Every change still passes the slew limiter.
8. **Your Lissajous signature.** The carrier-to-beat ratio of your baseline drawn as a Lissajous figure, a profile sigil that changes as you do and nods to the library lalluvia runs on.
9. **Learn, then feel.** The explorer becomes a screen where each band has a safe "try it" through the master chain, and an honest note when a band needs contact or ultrasound.
10. **Trip journal.** After each trip, an arrow on the map from before to after. Over weeks: "trips that work for you".
11. **Live mode.** lalluvia's MIDI map and a live-coding console, both behind the slew limiter, for exhibitions and Synchronia performances.

## Roadmap

Five phases, each opened by a gate; the check-in is phase 2 because the sound it configures must be safe first.

&#91;embedded content: roadmap · 5 phases, 4 gates\]

No dates yet: they depend on team size. P0 and P1 are mostly engineering on code that exists; P2 is the main request and the core of the new product.

## Risks, safety and claims

The biggest new risk is the visuals, not the audio: a trip that flashes at the beat rate (1–30 Hz) can reach the range that triggers photosensitive seizures.

- **Flashing.** Keep visual pulses below 3 flashes per second (the WCAG threshold) and avoid large saturated-red flashes, whatever the audio beat is. Add a reduced-motion setting.
- **Medical claims.** Words such as "treats anxiety" can turn the app into a medical device under EU rules. Stay with wellness language ("may help you relax"). Get a regulatory check before launch; this plan is not legal advice.
- **Health data.** Heart rate, breathing and voice features are health data under GDPR. Process on the device, ask for explicit consent per sensor, offer export and delete, and set `allowBackup=false`.
- **Hearing.** Every new layer goes through the existing chain, and loudness is re-measured with the layers mixed in.
- **Haptics.** Long vibration drains the battery and heats the phone; cap it, and stop it with mute.
- **Questionnaire licences.** SAM, UMACL and HAAS have their own terms; write our own items until those are cleared.
- **Sensor errors.** Each sensor carries a confidence and drops out when its signal quality is poor; the questionnaire always works alone.
- **Feature creep.** Endel's strength is one button. Each phase must leave the default path at three taps or fewer.

## Sources

- [Garcia-Argibay et al. 2019, binaural beats meta-analysis](https://pubmed.ncbi.nlm.nih.gov/30073406/)
- [Binaural beats for memory and attention, 2023 meta-analysis](https://pubmed.ncbi.nlm.nih.gov/35842538/)
- [Ingendoh et al. 2023, binaural beats and brain oscillations](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC10198548/)
- [Starcke et al. 2021, iso principle controlled study](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC8656869/)
- [Slow-paced breathing meta-analysis, Mindfulness 2024](https://link.springer.com/article/10.1007/s12671-023-02294-2)
- [HRV biofeedback methods review, 2023](https://link.springer.com/article/10.1007/s10484-023-09582-6)
- [Self-Assessment Manikin, Bradley & Lang 1994](https://pubmed.ncbi.nlm.nih.gov/7962581/)
- [UWIST Mood Adjective Checklist, Matthews et al. 1990](https://scilit.com/publications/bf6fb36c7aec2812d26e6513ecbf8319)
- [HAAS brief affect checklist, 2023](https://produccioncientifica.ucm.es/documentos/64204649e1b5e93884fa9d89?lang=en)
- [Smartphone accelerometer respiration rate](https://pubmed.ncbi.nlm.nih.gov/32773384/)
- [Smartphone PPG resting heart rate scoping review, 2024](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC10937558/)
- [Smartphone heart rate apps validation](https://pubmed.ncbi.nlm.nih.gov/30269602/)
- [Hand tremor spectrum and phone mass](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC9547012/)
- [GeMAPS voice parameter set](https://research.utwente.nl/en/publications/the-geneva-minimalistic-acoustic-parameter-set-gemaps-for-voice-r/)
- [EMOVOME, emotion in real voice messages](https://arxiv.org/html/2403.02167v1)
- [Vibroacoustic therapy in pain, scoping review](https://pubmed.ncbi.nlm.nih.gov/35383053/)
- [Low frequency vibration in dementia, scoping review](https://pmc.ncbi.nlm.nih.gov/articles/PMC9252598/)
- [Android haptics framework](https://source.android.com/docs/core/interaction/haptics/haptics-ux-foundation)
- [Endel support: personal inputs](https://endel.zendesk.com/hc/en-us/sections/360003024740-Endel-Info)
- [Endel on TechCrunch (Sony partnership)](https://techcrunch.com/2022/05/20/endel-sony-partnership/)
- [Endel on the App Store](https://apps.apple.com/ie/app/id1346247457?l=en-gb)
- [Endel science page](https://www.endel.io/science)
- [Apple Newsroom interview with Endel's CEO](https://www.apple.com/newsroom/2021/05/endel-app-creator-on-the-power-of-endless-ambient-music)
- lalluvia.com source (read in the browser) and the repo's `newcode2import/` files
