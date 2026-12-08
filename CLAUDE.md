# Vitrium – working rules for Claude (token-lean)

Vitrium = browser guitar amp (`Vitrium.html`, built from `src/`) + Windows app (`app/`, Electron) + low-latency
engine (`live/`). Talk to the user in Slovak, informal "ty".

## Never read big files whole
`src/app.js` (~125 KB), `src/presets.js` (~95 KB), `src/presets_en.js` (~77 KB), `docs/preset-sources.md` (~38 KB),
the studio files `src/studio.js` / `studio_dock.js` / `studio_tabs.js` (~65-80 KB each), `live/studio.mjs` (~56 KB)
and the built `Vitrium.html` (~1 MB) are expensive. Instead:
1. `python -m graphify query "<question>"` / `explain "<name>"` (graph in `../graphify-out/`) to find where code is.
2. Grep for the exact name, then Read only that line range (offset/limit).
Do not open `Vitrium.html` or `live/node_modules/` at all; edit `src/` and rebuild.

## Where things are
| What | File |
|---|---|
| Factory/band presets (Slovak name, desc, params) | `src/presets.js` – one `{ cat, name, desc, p }` entry per preset |
| English name/desc of each preset | `src/presets_en.js` – keys are the exact Slovak strings |
| Sources behind each band preset | `docs/preset-sources.md` – one `**Band – Album.**` paragraph each |
| Preset helpers `A()`, `CAB()`, `METAL_CAB()`, `M()`, `OFF` | top of `src/presets.js` |
| Amp models (`AMP_LIST`), defaults, UI | `src/app.js` |
| Other UI translations | `src/i18n.js` |
| DSP | `src/dsp_*.js`, `src/worklet.js`, `src/cabsim.js`, `src/tonematch.js` |
| Studio tab (UI, timeline canvas) | `src/studio.js` – spliced into `app.js` at `//@STUDIO@` (shares its scope) |
| Studio dock: Clip / Track / Library / Mix, piano roll, drum grid | `src/studio_dock.js` (spliced with `studio.js`) |
| Tabs view: editor, playback, TXT/PDF | `src/studio_tabs.js` (spliced with `studio.js`); files + transcription `live/studio_tabs.mjs` |
| English texts of the studio and the tabs | `src/studio_en.js` (spliced into `i18n.js` at `//@STUDIO_EN@`) |
| Studio engine: projects, takes, undo, export (`exportMix(fmt)`: wav / flac / mp3 / mp3-192; FLAC and MP3 on their own thread) | `live/studio.mjs`; audio-thread mixer + metronome `live/studio_mix.mjs`; encoders `live/flac.mjs` (own) and `live/lame_mp3.mjs` (LAME via lamejs, LGPL, unchanged string – never edit it, never read it whole); format choice `ST_FMTS` in `src/studio.js` |
| Studio DSP: track effects, autotune, synths, drums | `live/studio_dsp.mjs`; drum kits, piano, one-shot effects `live/studio_sounds.mjs` |
| NAM captures (.nam): engine (JS + own WebAssembly SIMD), file check, A2 files (`unwrap` takes A2-Full out of the SlimmableContainer), other sample rates (`Resampler`, `AtRate`) | `src/dsp_nam.js` (in the worklet and the page); amp `'nam'` in `AmpProcessor` of `src/worklet.js`; loader + model library (`namLib`, `state.amp.nam`) `buildNam` in `src/app.js`; `/api/nam` in `live/engine.mjs` |
| Scenes A-D of a preset (`state.scenes`, `SCENE_KEYS`, `sceneSnap` / `sceneLoad` / `sceneGo`, saved by `presetParams`); spillover = `p.spill` (`dlCut` / `rvCut` in the FX worklet) | `src/app.js` (grep `scenes`), `src/worklet.js` |
| Pedal order (`state.order`, `ORDER_IDS`, `orderHandle` / `placePedals`; worklet `preOrder` / `postOrder`); dual amp (`state.amp2`, `AS()` = the amp the head edits, `buildDual`; worklet `AmpCore` A + B, polarity table `AMP_PH` / `ampPol` – re-measure if amp DSP changes, `test_amp` checks it) | `src/app.js`, `src/worklet.js` |
| MIDI control: learn (right-click), targets (`MIDI_T`: knobs from `makeKnob(..., mid)`, `sw:` pedal switches, `a:` actions, `v:` expression), Program Change, Settings list | `src/midi.js` (spliced into `app.js` at `//@MIDI@`); volume pedal = `master.pedal` in `src/worklet.js` |
| Practice player (backing track): page UI + dock `PLY`, `plLoad` / `plSend` / `plGraph` (browser node) | `src/player.js` (spliced into `app.js` at `//@PLAYER@`); DSP `PracticePlayer` (WSOLA, ctl slots `PL`) + `PlayerProcessor` in `src/worklet.js`; engine `/api/player*` in `live/engine.mjs`, `setPlayer` / `mixPlayer` in `live/dsp_host.mjs` (mixed after the recorder) |
| Own amp capture: wizard dialog `#capDlg` (`CAP`, `capCheck` / `capRecord` / `capGo`); NAM training (WaveNet, hand-written backprop, WASM SIMD, `Trainer` on Web Workers, capture `signal`, `align`) | `src/capture.js` (spliced into `app.js` at `//@CAPTURE@`); `src/nam_train.js` (page `<script type="text/plain" id="namtrain-src">`, build marker `//@NAMTRAIN@`; workers start from the same text); engine `/api/reamp*` + fake amp loopback (`/api/fake {loop}`) in `live/engine.mjs`, `setReamp` / `reamp` in `live/dsp_host.mjs` |
| VST3 plugin: C++ bridge (`vst/source/vitrium.cpp`, layout `bridge.h`), test host `vst/testhost/`, build `vst\build.cmd` (toolchain in `%USERPROFILE%\Tools`); engine side: shared memory `Local\VitriumBridge1` (`BRIDGE`, `startBridge`), one worker per plugin instance (`plugin_worker.mjs`, warms up before it serves); Settings section `#vstSec` (`vstRefresh` / `vstInstall`), `/api/vst*` | `live/plugin_bridge.mjs` + `live/plugin_worker.mjs` (keep `BRIDGE` = `bridge.h`), `live/engine.mjs`, `src/app.js` |
| How close the circuit amps are to real amps (NAM captures), the fit / preset re-tune tools | `docs/amp-vs-nam.md`, `tools/ampfit/` |
| Bass: amps, cabs, "bass from guitar" | `AMP_LIST` in `src/app.js`, recipes in `src/dsp_amp.js`, cabs in `src/cabsim.js`, `OctaveDivider` in `src/dsp_common.js` |

`presets.js` / `presets_en.js` are not standalone JS: `build.py` splices them into `app.js` at `//@PRESETS@` and
into the EN table of `i18n.js` at `//@PRESETS_EN@`.

## Adding or fixing a band preset
1. Grep `docs/preset-sources.md` for the band. If the facts are there, use them – do not research again.
2. Web-research only what is missing (interviews and rig rundowns over Equipboard-type sites; see the intro of
   `preset-sources.md`). Never guess gear.
3. Add the sources paragraph to `preset-sources.md` right away, even if the preset is not finished.
4. Copy a neighbouring entry of the same `cat` in `presets.js` (grep the category, read ~10 lines) and the
   matching lines in `presets_en.js`. The EN key must equal the Slovak `name` / `desc` exactly.
5. `python build.py`, then the tests below.

## Build and test
- `python build.py` → `Vitrium.html` (fails loudly if a marker is missing).
- `node tests/test_dsp.mjs <screenshot dir>` – browser + presets + DSP; must end with `ERRORS []`.
- Others in `tests/` (`test_fx`, `test_cab`, `test_tonematch`, `test_nam`, `test_midi`, `test_scenes`, `test_chain`, `test_player`, `test_player_page` (Chromium + Electron), `test_nam_train`, `test_reamp`, `test_capture_app` (Electron), `test_bridge`, `test_vst` (needs `vst\build.cmd` first), `test_export`, `test_live`, `test_app` for Electron).
- Studio: `node tests/test_studio.mjs` (engine, mix, sounds, tabs) and `node tests/test_studio_app.mjs` (Electron in English,
  screenshots; it also fails on any Slovak text left in the English studio or tabs).
- New engine file? Add it to `UPDATE_FILES` in `live/updater.mjs` and to the `live` filter in `app/package.json`.

## Housekeeping
- PowerShell prints UTF-8 files as mojibake; use Read/Grep to see the real Slovak text.
- After adding/moving/renaming files or big refactors: `python -m graphify update .` from the repo root (`GitAmp/`; free, no LLM).
- `graphify-out/` is excluded from git via `.git/info/exclude`.
