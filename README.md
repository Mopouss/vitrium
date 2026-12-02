<p align="center"><img src="docs/logo.png" width="180" alt="Vitrium"></p>

# Vitrium

**Free, open-source guitar amp & effects with a liquid glass look – a Windows app and a single HTML page.**

Vitrium computes tube amps from their circuits (12AX7/12AT7/12AY7 stages, tone stacks, EL34/6L6/EL84/6V6/KT88/6550
power amps), mics a speaker cabinet with microphones you drag across the speaker, and has the pedals, effects and
looper you need to play without any other tool. The interface is in English and Slovak.

![Vitrium](docs/screenshot.png)

## Download and install (Windows 10 / 11)
1. Download **`Vitrium-Setup.exe`** from the [Releases](../../releases) page.
2. Run it. Windows may say *“Windows protected your PC”* because the app is not code-signed yet:
   click **More info → Run anyway**.
3. Follow the installer (licence, folder, install). It installs for your user only – no admin rights – and puts a
   **Vitrium** shortcut on the desktop and in the Start menu. Tick *Run Vitrium* at the end.
4. In Vitrium, the **Settings** panel opens on the first start: pick your **Input** (where the guitar is plugged in)
   and **Output** (your headphones), click **Power on**, then **Set input**.

**Updates:** *Settings → About → Check for updates* (Vitrium only goes online when you click it). Most updates install
right there with **Install update** – no new installer, your settings and presets stay – and are used after a
restart. A release that changes the app itself says so and links the new installer, which also updates in place.

Uninstall it any time from *Settings → Apps* in Windows. Vitrium is free and stays free; there is an optional
**Support Vitrium** button for anyone who wants to help.

*Browser version:* `Vitrium.html` also runs in Chrome or Edge on any system, but on Windows browsers add 60 ms or
more of latency – use the app there.

## Features
- **15 amps computed from components**, from clean to high gain: Jazz Clean (solid-state), US Clean, Tweed,
  Brit Chime, Brit Crunch, Boutique OD, Citrus, Brit 800, Brit Hot Rod, Super Lead, Cali Mark (with 5-band EQ),
  Cali Recto, Modern, Modern 51, German HG; switchable power tubes (EL34 / 6L6 / EL84 / 6V6 / KT88 / 6550).
  The background glow takes the colours of the selected amp.
- **Cabinet simulator:** 4 cabinets, 6 speaker types, 4 microphones; drag the mic across the speaker, distance, tilt,
  front/back, a second mic, a room mic, phase alignment, frequency response graph, low/high cut – or load your own IR (.wav).
- **Before the amp:** noise gate, compressor, wah (pedal / auto-wah / auto filter), pitch (octave down, octave up,
  both octaves, fifth, custom shift, detune), drive with 8 types (boost, overdrive, transparent OD, distortion, metal,
  fuzz, sustain fuzz, octave fuzz).
- **After the amp:** 7-band EQ, doubler, modulation with 10 types (chorus, flanger, phaser, tremolo, vibrato, vibe,
  rotary speaker, auto-pan, ring mod, killswitch stutter), delay with 5 types (digital, ping-pong, analog, tape, reverse) and tap tempo,
  reverb with 5 types (room, hall, plate, spring, shimmer).
- **Looper:** up to 60 s in stereo – record, play, overdub more layers, stop, clear.
- **138 presets** in groups – thrash, heavy and power metal, black/death/doom, DSBM, modern and nu metal, rock and blues,
  grunge and indie, clean and ambient, leads – plus an *Empty* preset with everything off. Band styles are
  approximations checked against interviews and rig rundowns; each says what is documented and what is estimated.
  The sources for every band preset are listed in [docs/preset-sources.md](docs/preset-sources.md).
- **Your own presets:** save as many as you like under your own names, rename, delete, export and import.
- **Record** what you play to WAV (Music\Vitrium), tuner, safety limiter.
- **Input noise reduction:** three bands (Linkwitz-Riley crossovers) each turned down only while they sit at their own
  noise floor, before the drive – hiss goes down between and under the notes (Settings → Guitar, 0 = off).
- **Automatic input:** the calibration is remembered per sound card, every preset's noise gate is lifted above your
  noise, Vitrium follows noise changes and clipping by itself and sets the Windows microphone level back when another
  program (Discord, Teams…) changes it. Without a calibration it sets the input from your playing.
- **Tone match:** load a song you own, play the same part for 10 seconds, and Vitrium sets the 7-band EQ so your
  sound matches the recording (EQ panel or Settings → Guitar). The file never leaves your computer.
- **Low latency on Windows without extra drivers:** *Vitrium Direct* talks to Windows' sound system in exclusive mode
  with 3 ms blocks (about 10 ms in total, nothing to install or configure). ASIO (e.g. ASIO4ALL) and WASAPI are still there.
- **Set input** measures the noise and your hardest strum, then sets the input level and the noise gate; if the sound card
  clips, it turns the Windows microphone level down.
- **No surprises:** while you play, the PC does not go to sleep;
  if the sound card disappears (sleep, unplugged USB) Vitrium opens it again by itself, and plugged-in devices show up
  in the lists without a restart.
- **English / Slovak:** English by default, switch to Slovak in **Settings**.

## Latency (Windows, USB PCM2902 sound card)
| How you play | Latency |
|---|---|
| Browser (Edge) | 62 ms or more (reported by the browser) |
| Vitrium.exe + Vitrium Direct (exclusive, 3 ms blocks) | about 10 ms (measured FIFO + both blocks) |
| Vitrium.exe + WASAPI | about 40 ms (estimate) |
| Vitrium.exe + ASIO4ALL, buffer 128 | about 11 ms (reported by the driver) |
| Vitrium.exe + ASIO4ALL, buffer 256 | about 19 ms (reported by the driver) |

### Setting up ASIO4ALL
1. Install the free [ASIO4ALL](https://asio4all.org) driver and start Vitrium.
2. Pick Driver **ASIO**, buffer **128** (256 if it crackles) and click **Power on**.
3. Click the green ASIO4ALL icon next to the clock → the wrench (advanced view) → enable only the input your guitar is
   plugged into and the output with your headphones. Then click **Power off** and **Power on** again.

If Vitrium says that ASIO4ALL delivers pure silence, the guitar input is switched off in step 3.
With WASAPI a built-in Realtek input works in 10 ms blocks, so it cannot go below about 30 ms – use ASIO for less.

Guitar and headphones on the same sound card are the most stable; two different cards through ASIO4ALL can click now and then.

## How it works
- `src/` – the app: UI in `app.js` (texts written in Slovak, English in `i18n.js`), DSP in `dsp_*.js` + `worklet.js`
  (an AudioWorklet), cabinet/microphone simulator in `cabsim.js`, look in `style.css`.
  `python build.py` assembles everything into the single file `Vitrium.html`.
- `live/` – the sound engine for Windows. It runs exactly the same DSP code (extracted from `Vitrium.html`) in Node.js
  and talks to the sound card through [audify](https://github.com/almoghamdani/audify) (RtAudio: ASIO / WASAPI).
  A zero-latency partitioned convolver replaces the browser's ConvolverNode. The page talks to the engine over HTTP and
  server-sent events on 127.0.0.1 only.
- `app/` – the Electron app (`Vitrium.exe`): starts the engine and shows the page in its own window.

## Build from source
Requirements: Python 3 and Node.js 18+ (Windows for the .exe).
```
python build.py                          # -> Vitrium.html
cd app && npm install && npm run dist    # -> app/dist/Vitrium-Setup.exe (npm run dist:portable: a single exe)
```
Without Electron, `Vitrium Live.cmd` starts the engine with Node.js and opens the page in your browser.

### Releasing an update players can install without the installer
The page (`Vitrium.html`) and the engine (`live/*.mjs`) can be updated from inside the app. Bump `app/package.json`'s
version, then:
```
python build.py
node make_update.mjs [--min-shell 1.0.0]   # -> dist-update/vitrium-update.json, .sig, -info.json
```
Attach the three files (and `Vitrium-Setup.exe`) to a GitHub release tagged `v<version>`. The package is signed with
an ed25519 key: `node make_update.mjs keygen` made it once; the private key lives outside the repository
(`~/.vitrium/update-signing-key.pem` – back it up, never commit it), the public key is `app/update-key.pem` inside the
app. The app checks the signature and every file's hash before and after saving and falls back to the installed files
if anything is off. Raise `--min-shell` when a release also changes `app/main.mjs` or the native libraries – older apps
are then sent to the installer.

## Tests
```
node tests/test_amp.mjs                  # tube stages, tone stack, gain
node tests/test_cab.mjs                  # speaker and microphone physics
node tests/test_fx.mjs                   # every effect type and the looper
node tests/test_live.mjs                 # convolver = direct convolution, same sound for every buffer size, speed
node tests/test_tonematch.mjs            # tone match finds a known EQ again
node tests/test_noise.mjs                # noise reduction: less hiss, same notes
node tests/test_dsp.mjs out              # the whole chain in Chromium (needs Playwright)
node tests/test_live_page.mjs out        # page + engine with a test sound card, both languages
node tests/test_app.mjs out              # the desktop app
node tests/test_update.mjs               # in-app updates: signature, install, restart, fall back (local stand-in for GitHub)
```

## Notes
Brand and band names only describe a style; Vitrium is not affiliated with them and does not copy their products.
The amps and the cabinet are computed models with typical component values, not captures of real units.

## License
[MIT](LICENSE) © 2026 Mopouss. A Slovak guide is in [CITAJ.md](CITAJ.md).
