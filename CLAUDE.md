# Plantavibras app: working together

Two people work on this app, each with their own Claude:

- **The developer** owns the code: screens, engine, data, tests, the Android shell.
- **The sound expert** owns how it sounds and looks: which answer moves which
  sound or visual, by how much, and the presets.

Keep their two worlds apart so each can read and edit their part without the
other's. The rest of the project context (identity, safety, stack) is in
`DEVELOPMENT.md` and the `plantavibras` skill.

## Where things live

| What | File | Who edits |
| --- | --- | --- |
| Tuner answer → sound/visual moves | `src/wiring/tuners.ts` | sound expert |
| The knobs a tuner can move, with ranges | `src/wiring/knobs.ts` | read by both; developer adds knobs |
| Sound → trip animation (every speed, size, brightness) | `src/wiring/picture.ts` | sound expert |
| The picture values and their safe ranges | `src/wiring/visuals.ts` | read by both; developer adds values |
| Landscape presets (sound, colours, stars, the Garden's plant shape), sleep sounds, destination breath | `src/scape/personalize.ts` (top tables) | sound expert |
| Applying the table, the engine, screens, storage | `src/wiring/apply.ts`, `src/audio/`, `src/screens/`, … | developer |
| Tuner questions and wording | `src/checkin/questions.ts`, `src/i18n/*.ts` | developer |

## Rules for Claude

- **Sound and visual values go in tables, not in logic.** When the sound expert
  asks for "more X when Y", add or change a line in `src/wiring/tuners.ts`.
  If the knob they need does not exist, add it to `knobs.ts` and wire it in
  `apply.ts` (and the visual code if it is a `look.*` knob), and say so.
- **Animation follows the sound.** Every speed, size and brightness in the trip
  views comes from `src/wiring/picture.ts` (lines like
  `{ from: 'pad.noteSeconds', set: [[3, 0.15], [20, 0.04]] }`). Do not put a
  new fixed number in `tripVisuals.ts`, `tunnelScene.ts` or `gardenScene.ts`: add a picture value
  to `visuals.ts` (with a safe range), a line to `picture.ts`, and read it from
  `VisualParams`. Anything driven by a changing speed must accumulate its
  phase, so it never jumps. Picture values slide, so round anything that must
  be a whole number (drop counts).
- Keep `tuners.ts` readable by a non-programmer: one comment line per move
  saying what it does in sound words, numbers as `[answer, value]` points, no
  helper functions, no imports beyond the type. Mark guesses with ✱.
- Never make loudness, the limiter, the beat limits or the binaural gate a
  knob. Visuals never exceed 3 new elements a second (`look.maxEventsPerSecond`
  is clamped).
- After any edit: `npm test` (it runs `checkWiring` and `checkPicture`, which
  explain table mistakes in plain words), `npm run lint`, `npm run build`. Then try it in the
  dev app: the summary screen's Sound lab shows every A/B value.
- Tests must not pin the table's current numbers: they check that the table is
  applied and stays in range, so the sound expert can change values freely.
- Explain changes to the sound expert in sound terms (voices, brightness,
  release, rain band), not code terms. Ask before changing what a tuner means.
- Record behaviour changes in `DEVELOPMENT.md` §1.
- The project has no formatter config: do not run Prettier on files (it would
  restyle them). House style: no semicolons, single quotes, 2 spaces, wide lines.
