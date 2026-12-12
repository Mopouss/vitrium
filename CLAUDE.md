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
| Other UI translations | `src/i18n.js` (Slovak → English `EN`); cs / de / es / pl / pt translate the English: `src/lang/<code>.tsv` (`fnv` hash of the English text → text, spliced at `//@LANGS@` by `build.py`), tool `tools/i18n.mjs` (export / import / check); tight one-row header `fitTop` in `src/app.js` + `.top.tight` |
| DSP | `src/dsp_*.js`, `src/worklet.js`, `src/cabsim.js`, `src/tonematch.js` |
| Studio tab (UI, timeline canvas) | `src/studio.js` – spliced into `app.js` at `//@STUDIO@` (shares its scope) |
| Studio dock: Clip / Track / Library / Mix, piano roll, drum grid | `src/studio_dock.js` (spliced with `studio.js`) |
| Tabs view: editor, playback, TXT/PDF | `src/studio_tabs.js` (spliced with `studio.js`); files + transcription `live/studio_tabs.mjs` |
| English texts of the studio and the tabs | `src/studio_en.js` (spliced into `i18n.js` at `//@STUDIO_EN@`) |
| Studio engine: projects, takes, undo, export (`exportMix(fmt)`: wav / flac / mp3 / mp3-192; FLAC and MP3 on their own thread) | `live/studio.mjs`; audio-thread mixer + metronome `live/studio_mix.mjs`; encoders `live/flac.mjs` (own) and `live/lame_mp3.mjs` (LAME via lamejs, LGPL, unchanged string – never edit it, never read it whole); format choice `ST_FMTS` in `src/studio.js` |
| Re-amp: DI ring next to the take ring (`sh.di`, written in `StudioMix.process`), `<take> (DI).wav` + `proj.di[file] = { di, tone }`; live = track flag `reamp` → a `toAmp` + `di` track desc in `buildSong` (fed by `pre()`); bake `bake()` / op `reamp`; offline chain `live/studio_reamp.mjs` (engine `chainState`); UI `dkReampSec`, `stReamp` | `live/studio.mjs`, `live/studio_mix.mjs`, `src/studio_dock.js`, `src/studio.js` |
| Backing band: `Band` (chord parser `parseChord` / `parse`, `suggest`, `make` → tracks + clips), styles `BAND_STYLES` (drum library entries, kit, keys sound, swing, progressions), rhythms `BAND_BASS` / `BAND_KEYS`; panel `dkBandPanel` (Library → band); engine op `band` (one undo step) | `src/studio_band.js` (spliced with the studio files), `live/studio.mjs` |
| Studio DSP: track effects, autotune, synths, drums | `live/studio_dsp.mjs`; drum kits, piano, one-shot effects `live/studio_sounds.mjs` |
| NAM captures (.nam): engine (JS + own WebAssembly SIMD), file check, A2 files (`unwrap` takes A2-Full out of the SlimmableContainer), other sample rates (`Resampler`, `AtRate`) | `src/dsp_nam.js` (in the worklet and the page); amp `'nam'` in `AmpProcessor` of `src/worklet.js`; loader + model library (`namLib`, `state.amp.nam`) `buildNam` in `src/app.js`; `/api/nam` in `live/engine.mjs` |
| Scenes A-D of a preset (`state.scenes`, `SCENE_KEYS`, `sceneSnap` / `sceneLoad` / `sceneGo`, saved by `presetParams`); spillover = `p.spill` (`dlCut` / `rvCut` in the FX worklet) | `src/app.js` (grep `scenes`), `src/worklet.js` |
| Pedal order (`state.order`, `ORDER_IDS`, `orderHandle` / `placePedals`; worklet `preOrder` / `postOrder`); dual amp (`state.amp2`, `AS()` = the amp the head edits, `buildDual`; worklet `AmpCore` A + B, polarity table `AMP_PH` / `ampPol` – re-measure if amp DSP changes, `test_amp` checks it) | `src/app.js`, `src/worklet.js` |
| MIDI control: learn (right-click), targets (`MIDI_T`: knobs from `makeKnob(..., mid)`, `sw:` pedal switches, `a:` actions, `v:` expression), Program Change, Settings list | `src/midi.js` (spliced into `app.js` at `//@MIDI@`); volume pedal = `master.pedal` in `src/worklet.js` |
| Setlists + stage view: songs keep presets by name (`slRef` / `slVal`), scene, delay tempo (`SL.hold` keeps it across scenes in `sceneGo`), notes; editor `#slDlg`, stage `#gigView`, MIDI `a:slnext` / `a:slprev`; localStorage `gitamp.setlists.v1` | `src/setlist.js` (spliced into `app.js` at `//@SETLIST@`) |
| Preset browser (`#brDlg`, groups `PRESET_GROUPS`), favourites / recent (localStorage `gitamp.presetFav.v1` / `gitamp.presetRecent.v1`, by name; `presetRenamed` also fixes setlists), undo / redo (`HIST`: `histTouch` from `changed(true)`, `brLoaded` from `applyPresetParams`), A/B compare with the saved preset (`CMP`) | `src/browse.js` (spliced into `app.js` at `//@BROWSE@`) |
| Practice player (backing track): page UI + dock `PLY`, `plLoad` / `plSend` / `plGraph` (browser node) | `src/player.js` (spliced into `app.js` at `//@PLAYER@`); DSP `PracticePlayer` (WSOLA, ctl slots `PL`) + `PlayerProcessor` in `src/worklet.js`; engine `/api/player*` in `live/engine.mjs`, `setPlayer` / `mixPlayer` in `live/dsp_host.mjs` (mixed after the recorder) |
| Chords in the practice player: `chordAnalyze` (tuning, chroma, Viterbi over 24 chords + N.C., key by profile + tonic chord), runs on a worker made from its own source text (`chordsOf`); UI `plChordsRun` / `plChordShow`, button `#plChords`, names on the waveform in `plDraw` | `src/chords.js` (spliced before `player.js` at `//@PLAYER@`), `src/player.js` |
| Harmonizer (pitch pedal mode `harmony`, knobs `interval` + `key` 0-23): `PitchTrack` (decimated YIN), `harmonySemis` / `harmSteps` in the worklet code; page labels `keyName` / `harmName`. Whammy (mode `whammy`, foot position `pos` 0-10 × `interval` ±24, glide `wR` / `wRT`; MIDI expression `v:whammy` = `midiWhammy`); the pitch pedal hides knobs that do nothing in a mode (`.p-pitch .knob.dim`) and keeps a 3-knob width | `src/dsp_common.js`, `src/worklet.js` (`pitchRun`), `src/app.js` (PRE) |
| Tuner modes: needle (`yin` / `tunerShow` in app.js), strobe + all strings at once (`polyTune`, `TUNINGS`, `TUN`, localStorage `gitamp.tuner.v1`); engine keeps 32768 input samples, `/api/tuner?n=32768` | `src/tuner.js` (spliced into `app.js` at `//@TUNER@`), `live/dsp_host.mjs`, `live/engine.mjs` |
| Own amp capture: wizard dialog `#capDlg` (`CAP`, `capCheck` / `capRecord` / `capGo`); NAM training (WaveNet, hand-written backprop, WASM SIMD, `Trainer` on Web Workers, capture `signal`, `align`) | `src/capture.js` (spliced into `app.js` at `//@CAPTURE@`); `src/nam_train.js` (page `<script type="text/plain" id="namtrain-src">`, build marker `//@NAMTRAIN@`; workers start from the same text); engine `/api/reamp*` + fake amp loopback (`/api/fake {loop}`) in `live/engine.mjs`, `setReamp` / `reamp` in `live/dsp_host.mjs` |
| VST3 plugin: C++ bridge (`vst/source/vitrium.cpp`, layout `bridge.h`), test host `vst/testhost/`, build `vst\build.cmd` (toolchain in `%USERPROFILE%\Tools`); engine side: shared memory `Local\VitriumBridge1` (`BRIDGE`, `startBridge`), one worker per plugin instance (`plugin_worker.mjs`, warms up before it serves); Settings section `#vstSec` (`vstRefresh` / `vstInstall`), `/api/vst*` | `live/plugin_bridge.mjs` + `live/plugin_worker.mjs` (keep `BRIDGE` = `bridge.h`), `live/engine.mjs`, `src/app.js` |
| How close the circuit amps are to real amps (NAM captures), the fit / preset re-tune tools | `docs/amp-vs-nam.md`, `tools/ampfit/` |
| Pedal looks: rendered enclosure / knobs / footswitch (Blender `tools/gear3d/gear.py` → `post.py` → `src/img/gear/*.webp`, each becomes CSS var `--gear-<name>` in `build.py`; 9-slice numbers in `.pedal::before` come from `post.py`); genre styles (death / metal / modern / rock / bloom: paint, finish, knob, own SVG art) chosen from the factory preset's `cat` or the amp | `src/pedalart.js` (spliced into `app.js` at `//@PEDALART@`), `.pedal` rules in `src/style.css` |
| Signal chain strip above the pedals (`#flow`, sticky; click = jump + glow `fl-flash`, dot = on / off, drag or Alt + ← / → = order via `movePedal`; `flowRender` / `flowSoon` from `changed()`) | `src/chain.js` (spliced into `app.js` at `//@CHAIN@`), `.flow` rules after `.flowlabel` in `src/style.css`; test `tests/test_flow.mjs` |
| Amp head look: tolex frame + corner caps + piping (Blender `amphead()` in `gear.py` → `post_amp.py`: `amp_<trim>.webp`, `ampmask`, tiles `tolex_*`, `grille_*`, `brushed`); per-amp tolex / grille / panel / trim / knob `AMPL` + `ampCss` (style tag `#ampLook`) | `src/pedalart.js`, scoped `.amp` rules after `.namname` in `src/style.css` |
| Cab panel look: the speaker render (`speaker()` in `gear.py`, `--gear-speaker`, cone r = 122 of a 400-unit square) in `drawSpk` and on every speaker of `drawCab`; the cab wears the amp head's tolex + grille (`cabLook` reads `--tolex` / `--tgrain` / `--grille` of `.amp`, SVG patterns `#cabTolex` / `#cabGrille`, class `.cabview.real`); dark / gothic keep the flat drawing | `src/app.js` (`drawCab`, `drawSpk`, `gearUrl`), `.cabview.real` rules in `src/style.css` |
| Helper side panel (`?` in the header `#helpBtn`, F1; `#helpPanel` = chat-like column on the right, no backdrop, folds into a tab `.hp-tab` (class `min`) when Settings open or the shown place lies under it; `helpAsk` adds the question bubble + answer cards): topics `HELP` (Slovak `t` / steps + keywords `k` (Slovak, no diacritics) and `ke` (English); each step may carry an action: `v` view, `s` element to light up, `set` element in Settings, `player` / `tuner` open first, `dock` studio dock tab); matching `helpFind` = word index with prefix / one-typo similarity and a rare-word weight, offline, no model; `helpDo` goes there and adds `.help-spot`. New feature = add or extend a topic (and its English line in `src/helper_en.js` + the 5 tsv files) | `src/helper.js` (spliced into `app.js` at `//@HELPER@`), `src/helper_en.js` (spliced into `i18n.js` at `//@HELPER_EN@`), `.hp-side` rules after `.namdlg` in `src/style.css`; test `tests/test_helper.mjs` |
| Tone in words (in the helper panel: "teplejšie", "menej basov", "znie to plechovo", "more gain"): `toneParse` (nouns need a direction word, adjectives carry one, complaints are fixed; "trochu" / "oveľa", "ešte trochu" repeats) → `tonePlan` (steps per property `TW_PROPS`, ranges `TW_RANGE`, pedals switched on `TW_ON`) → card `helpTone` with Použiť / Vrátiť späť (`toneApply`, one `changed(true)`); Slovak / Czech / English words only | `src/tonewords.js` (spliced into `app.js` at `//@TONEWORDS@`), `helpAsk` in `src/helper.js`; test `tests/test_tonewords.mjs` (also checks the helper's how-to sentences never change the sound) |
| Freeze pedal (post pedal 6, `POST_IDS` code 5, `p-frz`): spectral hold = class `Freeze` in `src/worklet.js` (ring of the last second; on switch-on the stretch after the pick attack is analysed in 128-sample steps `analyse()`, then a phase vocoder only turns each bin's phasor, `frame()`; R = L turned 90 degrees; warm-up in the constructor); knobs mix / attack / release; fixed width, shares the rack's line | `src/worklet.js`, POST in `src/app.js`, look in every `STYLES` set of `src/pedalart.js`; test `tests/test_freeze.mjs` |
| Studio compressor (FET style, after the reverb, before the looper): rack unit `#rack` on its own line in `#rowPost` (`buildRack`, needle `rackMeter` from `meterLoop`, `mtr.sgr`); state `scomp` (in `PRESET_KEYS` + `SCENE_KEYS`); DSP block `sc*` in `FxProcessor` (fixed threshold, Input gain given back + 90 % of the average reduction over ~0.8 s), meter field `sgr` (also merged in `live/engine.mjs`) | `src/rack.js` (spliced into `app.js` at `//@RACK@`), `src/worklet.js`, `.rack` rules before `.master` in `src/style.css`; test `tests/test_scomp.mjs` |
| Guitar synth = pitch pedal modes `synth` / `synthbass` (knobs `filter`, `sweep`, shown only in those modes): class `GuitarSynth` in `src/dsp_common.js` – square-up comparator on a low-pass steered by `PitchTrack` (no latency, no wrong notes), flip-flop octave below, polyBLEP steps (one sample late), string envelope, resonant SVF low-pass opened per pick; output level `out` per mode = dry level | `src/dsp_common.js`, `pitchRun` in `src/worklet.js`, PRE in `src/app.js`; test `tests/test_synth.mjs` |
| Swell = gate pedal mode `swell` (pedal title "Gate / swell", modes gate / swell, knob `swell` 30-4000 ms; Doznie / Nábeh show by mode, `.p-gate .knob.dim` hidden, 2-knob width): in `AmpProcessor` a pick attack (peak level up 40 % within ~4 ms, `swE` / `swHist`) restarts `swPh`; gain `swG` (curve ph², down in 0.8 ms) multiplies the gate gain, so it acts after the amp | `src/worklet.js`, PRE in `src/app.js`; test `tests/test_swell.mjs` |
| Acoustic simulator = drive pedal mode `acoustic` (`DRIVE_MODES` 8: a fixed filter chain `aq`, Drive = Body, Tone = top; no clipping) | `src/worklet.js`, PRE in `src/app.js`; test `tests/test_acoustic.mjs` |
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
- Others in `tests/` (`test_fx`, `test_cab`, `test_tonematch`, `test_nam`, `test_midi`, `test_scenes`, `test_setlist` (Chromium + Electron), `test_browse` (Chromium + Electron), `test_chain`, `test_player`, `test_player_page` (Chromium + Electron), `test_chords` (Chromium + Electron), `test_harmony` (DSP + Chromium), `test_tuner` (Electron), `test_lang` (Chromium + Electron: all languages, layout), `test_nam_train`, `test_reamp`, `test_capture_app` (Electron), `test_bridge`, `test_vst` (needs `vst\build.cmd` first), `test_export`, `test_studio_reamp`, `test_band` (Electron), `test_flow`, `test_acoustic`, `test_scomp`, `test_freeze`, `test_swell`, `test_synth`, `test_helper` (matching + Electron), `test_tonewords` (words + Electron), `test_live`, `test_app` for Electron).
- Studio: `node tests/test_studio.mjs` (engine, mix, sounds, tabs) and `node tests/test_studio_app.mjs` (Electron in English,
  screenshots; it also fails on any Slovak text left in the English studio or tabs).
- New engine file? Add it to `UPDATE_FILES` in `live/updater.mjs` and to the `live` filter in `app/package.json`.

## Housekeeping
- PowerShell prints UTF-8 files as mojibake; use Read/Grep to see the real Slovak text.
- After adding/moving/renaming files or big refactors: `python -m graphify update .` from the repo root (`GitAmp/`; free, no LLM).
- `graphify-out/` is excluded from git via `.git/info/exclude`.
