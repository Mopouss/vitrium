# Vitrium – working rules for Claude (token-lean)

Vitrium = browser guitar amp (`Vitrium.html`, built from `src/`) + Windows app (`app/`, Electron) + low-latency
engine (`live/`). Talk to the user in Slovak, informal "ty".

## Never read big files whole
`src/app.js` (~105 KB), `src/presets.js` (~90 KB), `src/presets_en.js` (~70 KB), `docs/preset-sources.md` (~30 KB)
and the built `Vitrium.html` (~620 KB) are expensive. Instead:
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
- Others in `tests/` (`test_fx`, `test_cab`, `test_tonematch`, `test_live`, `test_app` for Electron).

## Housekeeping
- PowerShell prints UTF-8 files as mojibake; use Read/Grep to see the real Slovak text.
- After adding/moving/renaming files or big refactors: `python -m graphify update .` from the repo root (`GitAmp/`; free, no LLM).
- `graphify-out/` is excluded from git via `.git/info/exclude`.
