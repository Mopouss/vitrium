# Vitrium

**Free, open-source guitar amp & effects with a liquid glass look – a Windows app and a single HTML page.**

Vitrium computes tube amps from their circuits (12AX7 stages, tone stacks, EL34/6L6/KT88 power amps), mics a
speaker cabinet with microphones you drag across the speaker, and adds the pedals you need. The interface is in
English and Slovak.

![Vitrium](docs/screenshot.png)

## Download
- **Windows app:** download `Vitrium.exe` from the [Releases](../../releases) page and run it – nothing to install.
  The first start takes about 8 seconds (the app unpacks itself). Windows may say *“Windows protected your PC”*
  because the app is not code-signed: click **More info → Run anyway**.
- **Browser:** open `Vitrium.html` in Chrome or Edge. It works on any system, but on Windows browsers add
  60 ms or more of latency – use the app there.

## Features
- **6 amps computed from components:** US Clean, Brit Crunch, Brit 800, Cali Mark (with 5-band EQ), Cali Recto,
  Modern; switchable power tubes (EL34 / 6L6 / KT88). The background glow takes the colours of the selected amp.
- **Cabinet simulator:** 4 cabinets, 4 speaker types, 4 microphones; drag the mic across the speaker, distance, tilt,
  front/back, a second mic, a room mic, phase alignment, frequency response graph, low/high cut – or load your own IR (.wav).
- **Pedals:** noise gate, compressor, drive (boost / overdrive / distortion / fuzz), 7-band EQ, doubler,
  chorus / flanger / phaser / tremolo, delay with tap tempo, reverb.
- **Band style presets** – approximations based on public information, each with a note on what is documented and
  what is estimated.
- Tuner, your own presets with export/import, safety limiter.
- **Low latency on Windows:** ASIO (e.g. the free ASIO4ALL) or WASAPI.
- **English / Slovak:** follows the system language, switch with **SK | EN** at the top.

## Latency (Windows, USB PCM2902 sound card)
| How you play | Latency |
|---|---|
| Browser (Edge) | 62 ms or more (reported by the browser) |
| Vitrium.exe + WASAPI | about 40 ms (estimate) |
| Vitrium.exe + ASIO4ALL, buffer 128 | about 11 ms (reported by the driver) |
| Vitrium.exe + ASIO4ALL, buffer 256 | about 19 ms (reported by the driver) |

### Setting up ASIO4ALL
1. Install the free [ASIO4ALL](https://asio4all.org) driver and start Vitrium.
2. Pick Driver **ASIO**, buffer **128** (256 if it crackles) and click **POWER ON**.
3. Click the green ASIO4ALL icon next to the clock → the wrench (advanced view) → enable only the input your guitar is
   plugged into and the output with your headphones. Then click **POWER OFF** and **POWER ON** again.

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
cd app && npm install && npm run dist    # -> app/dist/Vitrium.exe
```
Without Electron, `Vitrium Live.cmd` starts the engine with Node.js and opens the page in your browser.

## Tests
```
node tests/test_amp.mjs                  # tube stages, tone stack, gain
node tests/test_cab.mjs                  # speaker and microphone physics
node tests/test_live.mjs                 # convolver = direct convolution, same sound for every buffer size, speed
node tests/test_dsp.mjs out              # the whole chain in Chromium (needs Playwright)
node tests/test_live_page.mjs out        # page + engine with a test sound card, both languages
node tests/test_app.mjs out              # the desktop app
```

## Notes
Brand and band names only describe a style; Vitrium is not affiliated with them and does not copy their products.
The amps and the cabinet are computed models with typical component values, not captures of real units.

## License
[MIT](LICENSE) © 2026 Mopouss. A Slovak guide is in [CITAJ.md](CITAJ.md).
