# Vitrium amps against NAM captures of real amps

How close Vitrium's own circuit amps come to real amps, measured against NAM captures. The tools are in
`tools/ampfit/`; the captures are not in the repository.

## Captures used (December 2026)
From the community collection [pelennor2170/NAM_models](https://github.com/pelennor2170/NAM_models) (GNU GPL v3).
They were used only for measuring and are not shipped. All four are amp-only (DI through a load box, no cab):
the Twin still rises at 8 kHz, and none shows a speaker roll-off. None stores its knob settings.

| Capture | Vitrium model |
|---|---|
| Tim R Fender TwinVerb Norm Bright | `usclean` |
| Phillipe P VOXAC15-TopBoost | `chime` |
| Helga B 5150 BlockLetter - NoBoost | `m51` |
| Roman A LT_MESA_MARKIV_1 (Mark IV) | `calimark` (with its 5-band EQ) |

## Method
The knob settings of a capture are unknown, so `fit.mjs` searches our knobs to sound as close as possible:
Input level, Gain, Bass, Middle, Treble, Presence and Master, plus the graphic EQ where the model has one.
What still differs at the best settings is a difference of the circuit, not of the settings.

Measured on both sides:
- the small-signal response (28 tones, 50 Hz – 9 kHz);
- the long-term spectrum of a plucked chord (1/3 octaves);
- the gain-compression curve (220 Hz at −40 … −6 dBFS);
- the harmonics H2 – H6 at −14 dBFS.

Errors are mean absolute dB after removing the overall level.

## Results (best knob settings)
| Model | Spectrum when played | Small signal | Harmonics | Verdict |
|---|---|---|---|---|
| `usclean` vs Twin | 1.6 dB | 1.6 dB | 0.9 dB | close; real Twin (Bright on) has ~3 dB less 0.7–1 kHz |
| `m51` vs 5150 | 2.0 dB | 3.1 dB | 0.4 dB | close; real is darker above 5 kHz on small signals |
| `calimark` vs Mark IV | 2.4 dB | 3.0 dB | 0.3 dB | close; fitted EQ is the classic V (750 Hz −12, 2.2 kHz +12) |
| `chime` vs AC15 TB | 4.1 dB | 6.2 dB | 17 dB | far: too much H2 / deep bass, too little 2–5 kHz |

### Brit Chime: why the circuit was not changed
The real Top Boost treble and bass controls are 1M log pots, per
[voxac30.org.uk](https://www.voxac30.org.uk/vox_ac30_top_boost_circuit.html). Our recipe has a 100k treble pot.
The AC30 has no negative feedback, per [ampbooks](https://www.ampbooks.com/mobile/classic-circuits/vox-ac30/).

A no-feedback amp follows the speaker's impedance. Modelled as a 120 Hz bump, a ~4 kHz peak, a low cut and a
transformer high cut, the 1M treble pot brought the AC15 fit down to 1.4 dB when played.

The catch: all 8 Vox factory presets (tuned by ear) would then have needed Treble at 0 to keep their sound.
This held even with the effect at half strength. One capture with unknown settings cannot tell how much of its
treble came from the knob and how much from the circuit. So the change was not made. More AC15/AC30 captures
with known settings would settle it: re-run `fit.mjs` with `RFIT` / a recipe patch, then `retune.mjs` for the
presets.

## Running
```
node tools/ampfit/probe.mjs <folder with .nam files>          # cab or not, compression, harmonics
node tools/ampfit/fit.mjs <capture.nam> <model> out.json ['{"chain.4.R1":1e6}']   # env HW, DEPTH=1, MAXE, RFIT
node tools/ampfit/preset_ab.mjs <model> '<recipe patch>'       # factory presets: old vs patched recipe
node tools/ampfit/retune.mjs <model> '<recipe patch>' <i> out.json   # knobs that keep preset i's sound
node tools/ampfit/resp.mjs <model> - '{"treble":7}'            # small-signal response at given knobs
```
A changed amp recipe also needs the polarity table `AMP_PH` in `src/worklet.js` re-measured
(`tests/test_amp.mjs` checks it).
