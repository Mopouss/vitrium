<p align="center"><img src="docs/logo.png" width="180" alt="Vitrium"></p>

# Vitrium

**Free, open-source guitar amp & effects with a liquid glass look – a Windows app and a single HTML page.**

Vitrium computes tube amps from their circuits (12AX7/12AT7/12AY7 stages, tone stacks, EL34/6L6/EL84/6V6/KT88/6550
power amps), mics a speaker cabinet with microphones you drag across the speaker, and has the pedals, effects and
looper you need to play without any other tool – for bass too. The Windows app adds a recording studio (guitar, bass,
drums, keys and vocals on one timeline) and a guitar tab editor. The interface is in English, Slovak, Czech, German, Spanish, Polish and Portuguese.

![Vitrium](docs/screenshot.png)

## Download and install (Windows 10 / 11)
**Mac / Linux:** the app (low-latency engine, studio, tabs, amp capture, VST3 plugin) is Windows-only for now. Its
engine talks to Windows audio (WASAPI, ASIO) and Windows system calls, and it has never been built or tested on a
Mac. On a Mac the page `Vitrium.html` alone runs in a current Chrome or Edge (amp, pedals, cab, presets, NAM), with
the browser's longer latency.

1. Download **`Vitrium-Setup.exe`** from the [Releases](../../releases) page.
2. Run it. Windows may say *“Windows protected your PC”* because the app is not code-signed yet:
   click **More info → Run anyway**.
3. Follow the installer (licence, folder, install). It installs for your user only – no admin rights – and puts a
   **Vitrium** shortcut on the desktop and in the Start menu. Tick *Run Vitrium* at the end.
4. In Vitrium, the **Settings** panel opens on the first start: pick your **Input** (where the guitar is plugged in)
   and **Output** (your headphones), click **Power on**, then **Set input**.

**Updates:** *Settings → About → Check for updates* (Vitrium only goes online when you click it). Most updates install
right there with **Install update** – your settings and presets stay. Usually only the changed files (about 1 MB)
are downloaded and used after a restart; when the app itself changed, Vitrium downloads the new version, checks it,
installs it silently and opens again. The installer itself is one click: no wizard, Vitrium opens when it is done.

Uninstall it any time from *Settings → Apps* in Windows. Vitrium is free and stays free; there is an optional
**Support Vitrium** button for anyone who wants to help.

*Browser version:* `Vitrium.html` also runs in Chrome or Edge on any system, but on Windows browsers add 60 ms or
more of latency – use the app there.

## Features
- **16 guitar amps and 5 bass amps computed from components**, from clean to high gain: Jazz Clean (solid-state),
  US Clean, Tweed, Brit Chime, Brit Crunch, Boutique OD, Citrus, Brit 800, Brit Hot Rod, Super Lead, Cali Mark
  (with 5-band EQ), Cali Recto, Solid Metal (solid-state), Modern, Modern 51, German HG; for bass Flip Top, Bass 300,
  Bass Punch (with 5-band EQ), Bass DI and Brit Bass. Switchable power tubes (EL34 / 6L6 / EL84 / 6V6 / KT88 / 6550).
  The background glow takes the colours of the selected amp.
- **NAM captures:** load your own Neural Amp Modeler file (.nam, for example from TONE3000) as the amp – the pedals, cab
  and effects of Vitrium stay around it. The newer A2 files (NAM 0.7, TONE3000's default since June 2026; Vitrium
  plays their full size, A2-Full), WaveNet A1 (standard, lite, feather, nano, gated or not), LSTM and linear models run
  in Vitrium's own engine (WebAssembly SIMD: an A2-Full capture takes about 3.5 % of one CPU core, an A1 standard
  about 5 %), offline. Gain sets
  how much signal goes into the model, Bass / Middle / Treble / Presence are an EQ after it. Vitrium measures each model
  once when it is loaded, so a clean capture plays as loud as a high-gain one and as the other amps. Not supported yet:
  A2 options beyond the standard A2 design (FiLM, bottleneck, head1x1, grouped or slimmable layers) and the old ConvNet;
  Vitrium says so instead of playing them wrong. A "What is NAM" button explains where to get captures. Loaded models
  stay in a small library (up to 30): pick one from the list, remove the ones you do not need; a saved preset (or a
  studio track) remembers which capture it played with. A model trained at another rate than the sound card's (a 48 kHz
  capture on a 44.1 kHz interface) runs between two resamplers, like in the NAM plugin: it sounds the same, at about
  0.8 ms of extra delay.
- **Scenes:** up to four versions of a preset (A-D, like the snapshots of a hardware modeler) – for example rhythm,
  solo and clean. Each keeps the pedals on/off, every knob and whether amp B plays; the amp models, NAM capture and cab stay. Switching has no gap,
  and delay and reverb ring out over it (spillover; also when a pedal or the preset changes – it can be switched off in
  Settings → Sound). Double-click a scene to name it; saved presets carry their scenes.
- **Setlists and stage mode:** songs in the order you play them, each with a preset, a scene, a tempo for the delay
  (quarter, dotted eighth, eighth or triplets) and notes. The **On stage** view shows the song in big letters with what
  comes next; switch with the arrow keys, PageUp / PageDown or space (what Bluetooth page turners and foot switches send),
  or a MIDI foot switch (Next / Previous song). Presets are kept by name; a setlist exports to a file with the own presets it uses.
- **Preset browser, favourites, undo:** the magnifier (or Ctrl+F) opens a browser that searches names, descriptions
  and groups (with or without diacritics), with filters for ★ favourites, recently used, own presets and each group; the
  arrow keys audition one preset after another. Every change of the sound is a step: Ctrl+Z / Ctrl+Y or ↶ ↷ (also back
  over a preset change). **A/B** compares your edits with the saved preset, back and forth, without losing them.
- **MIDI control:** a MIDI footswitch, pedalboard or controller (USB) drives Vitrium. Right-click a knob, a pedal
  switch, the preset arrows or a looper button and press a button or move a pedal on the controller ("MIDI learn").
  Pedals on/off, every knob (CC sweeps its whole range), an expression pedal as a volume pedal or as a wah that switches
  itself on (and off at the heel), next/previous preset, Program Change (your presets or the whole list), looper, tuner,
  mute, tap tempo, recording. Momentary buttons and latching switches are told apart by themselves; one switch can
  drive several things. Settings → MIDI control lists and removes the assignments and shows the last message received.
- **Free pedal order:** drag a pedal by its name (or focus it and press Alt + ← / →) to move it in its row – a fuzz
  before the wah, the drive before the compressor, reverb before the delay, modulation after the echo. The noise gate
  stays first, and the order is saved with the preset.
- **Two amps:** "Two amps" under the knobs adds amp B next to A, like two heads behind an ABY box. Both get the same
  pedals and go through the same cab; A | B picks which one the head edits, Mix A–B blends them (also from an
  expression pedal over MIDI). Vitrium matches the polarity of B to A by itself, so the two do not thin each other out;
  Ø flips it. B can play in one scene and be off in another.
- **Practice player:** the note button in the header opens a bar along the bottom of the window. Open or drop a song
  (MP3, WAV, FLAC, OGG, M4A…) and play along: speed 40–125 % without a change of key, the key ±12 semitones without a
  change of speed, an A–B loop dragged on the waveform (click = jump, double-click = the whole song). The song plays
  through the same output as your guitar but is not recorded with it. Play / pause can go on a MIDI pedal.
  The **Chords** button shows the chord playing now and the next one, with the names along the waveform, and guesses
  the key and how far the recording is off concert pitch (in cents); the names follow the key knob. It is an
  estimate, computed on your computer: with clean guitar or piano and bass it is mostly right, in a dense mix with
  distorted guitars the roots usually are but major and minor often get mixed up. It knows major and minor chords only.
  **Scales** shows the fretboard with a scale in the song's key (or one you pick) and lights up the note you play; the
  **speed trainer** plays the loop a little faster every few passes until it reaches your target.
  **Instruments (app)** splits the song into drums, bass, guitar, vocals, piano and the rest, so you can mute the
  guitar (or any part) and play it yourself – the change is heard at once, and the beginning is ready long before the
  rest. It runs Demucs (htdemucs_6s by Meta) on your own computer with Vitrium's own engine, but the model itself is not
  included: its weights are licensed for research only, so you download the 55 MB file once and load it (the card has
  both buttons). On a 6-core PC a 4-minute song takes about two minutes. A split song is remembered (losslessly, the
  last 40 songs or 2 GB in `%LOCALAPPDATA%\Vitrium\stems`), so it comes back in a few seconds when you open it again;
  **Save the parts** writes each instrument – and the mix as you hear it, e.g. without the guitar – as FLAC or WAV to
  `Music\Vitrium\Instruments\<song>`.
- **Jam:** the Jam button in the header makes a backing loop on the spot – drums, bass and keys in 7 styles (rock,
  blues, metal, funk, pop, calm, drone on one chord), in the key and tempo you choose – and you play over it. "Another
  idea" makes a new one, "To the Studio" sends its chords to the backing band. Everything is synthesized by Vitrium.
- **Helper:** the Helper button (or F1) opens a panel where you write in your own words what you want ("play a solo
  over a song", "tune the guitar", "sound like Nirvana") and it shows you where it is in Vitrium; "warmer", "less bass"
  or "too fizzy" changes the sound directly, with Undo. Works offline, no AI model.
- **Capture your own amp (app):** with the NAM amp picked, "Capture my amp…" records your real amp, pedal or preamp
  through the audio interface and learns a NAM model of it on your own computer – no internet, no account. Vitrium
  plays its own 2.5-minute test signal (sync chirps, sweeps, noise, plucked-string playing) into the amp, records the
  answer at the same sample, finds the round trip and any clock drift from the two chirps, and trains a WaveNet of
  NAM's sizes (standard, lite, feather) on all CPU cores (own WebAssembly SIMD; standard about 13 min on 6 cores). The
  result is an ordinary .nam file: it goes into your NAM library, plays at once and can be saved for other NAM
  players. A level test helps set the output and input; never connect a speaker output to the interface (load box,
  DI out or a mic). ASIO gives the steadiest timing for the recording.
- **VST3 plugin (app, Windows):** put Vitrium on a track in your DAW (Reaper, Cubase, Studio One, Bitwig, Ableton…).
  Settings → "VST3 plugin" installs it for your user (no admin rights). The plugin is a thin bridge: inside the DAW's
  own audio callback it hands each block to the running Vitrium app, which plays it through the same chain as its
  window and hands it back, so it sounds exactly like Vitrium and you set it in Vitrium's window (presets, knobs, cab,
  NAM). No added latency; offline rendering (export) works too; each instance gets its own chain at the DAW's sample
  rate. Without Vitrium running the guitar passes through dry; a read-only "Vitrium" parameter shows the link.
- **Cabinet simulator:** 8 cabinets (4 for guitar; 8x10, 4x10, 1x15 and 4x15 for bass), 8 speaker types,
  4 microphones; drag the mic across the speaker, distance, tilt, front/back, a second mic, a room mic, phase alignment,
  frequency response graph, low/high cut – or load your own IR (.wav). Picking a bass amp switches to a bass cab and
  a bass mic position by itself (and back for a guitar amp).
- **Before the amp:** noise gate, compressor, wah (pedal / auto-wah / auto filter), pitch (octave down, bass from guitar,
  octave up, both octaves, fifth, custom shift, detune, harmony in key – the second voice follows the scale: in C major a
  third above C is E, above D it is F; one note at a time, chords confuse it), drive with 8 types (boost, overdrive, transparent OD, distortion, metal,
  fuzz, sustain fuzz, octave fuzz). Also: **swell** on the gate pedal (each note fades in, like a violin), **whammy**
  (a foot position bends the pitch up to two octaves), a **guitar synth** (synth and synth bass, no wrong notes and no
  added latency) and an **acoustic simulator** on the drive pedal (an electric guitar that sounds like an acoustic).
- **After the amp:** 7-band EQ, doubler, modulation with 10 types (chorus, flanger, phaser, tremolo, vibrato, vibe,
  rotary speaker, auto-pan, ring mod, killswitch stutter), delay with 5 types (digital, ping-pong, analog, tape, reverse) and tap tempo,
  reverb with 5 types (room, hall, plate, spring, shimmer), **freeze** (holds the chord you just played as a pad to
  play over) and a FET-style **studio compressor** in a rack after the reverb.
- **Looper:** up to 60 s in stereo – record, play, overdub more layers, stop, clear.
- **149 presets** in groups – thrash, heavy and power metal, black/death/doom, DSBM, modern and nu metal, rock and
  blues, grunge and indie, clean and ambient, bass, leads – plus an *Empty* preset with everything off. No bass? *Bass
  from guitar* plays your guitar an octave lower through a bass amp. Band styles are approximations checked against
  interviews and rig rundowns; each says what is documented and what is estimated. The sources for every band preset
  are listed in [docs/preset-sources.md](docs/preset-sources.md).
- **Your own presets:** save as many as you like under your own names, rename, delete, export and import.
- **Studio** (Windows app): record a song track by track – takes go through the amp with the sound card's latency
  taken out. Up to 16 tracks (guitar, bass, vocals, keys, drums, sound effects, audio files) with volume, pan, mute,
  solo and effects; metronome and count-in, a loop, section markers, several takes of a part to pick from, fades,
  split, duplicate, repeat, reverse and undo. Drums from a step sequencer or a library of beats and fills (rock,
  metal, punk, funk, pop, disco, blues, reggae, hip-hop, jazz) with 5 kits; keys from a piano roll, the PC keyboard or
  a MIDI keyboard with 11 sounds; vocals with EQ, compressor, chorus, reverb, delay and autotune (heard live while you
  record too); 12 one-shot effects (riser, crash, whoosh…); a mixer; export of the song to WAV or FLAC (24 bit, FLAC lossless and about a third smaller) or MP3 (320 or
  192 kb/s, encoded with LAME). Projects are folders
  in Music\Vitrium\Studio, and every drum, key and effect sound is synthesized by Vitrium itself.
- **Change the sound after recording (re-amp):** every take through the amp also keeps the guitar's clean input (DI),
  frame for frame. Switch a track to "Hear it through the current amp" and the takes play through the amp as it is set
  now – change the preset, knobs, cab or NAM while it plays. "Use this sound" renders new takes (the originals stay as
  choices, undo works); one clip can be re-amped from the Clip panel too. An export re-amps a track that is still being
  heard through the amp.
- **Backing band:** Library → Backing band writes drums, bass and keys from your chords ("Am F C G" or with bars
  "| Am | F C | G7 | % |"; slash chords, sus, 7th, 9th, dim and power chords) or suggests a typical progression for a
  key and a style (rock, metal, punk, pop, funk, disco, blues, reggae, hip-hop, jazz, ballad). Drums get fills and a crash
  at each section and an ending; the bass starts every chord on its bass note; the keys move smoothly from chord to
  chord. The band arrives as ordinary tracks (one undo step), all synthesized, ready to edit.
- **Tabs** (Windows app): a guitar tab editor you type from the keyboard – frets, note lengths, techniques (bend,
  slide, hammer-on, palm mute…), chords, tunings, capo – played back through the amp or an acoustic guitar with a
  metronome and slow-down, saved as TXT or PDF. Vitrium can also write a tab from a studio recording (single notes).
- **Record** what you play to WAV (Music\Vitrium), safety limiter.
- **Tuner** with three views: a needle, a strobe (bands stand still when in tune, the lower one moves twice as fast for
  the last cent) and all strings at once – strum the open strings and each one shows how far off it is. Tunings:
  standard, Drop D, half / whole step down, Drop C, DADGAD, Open G, 4- and 5-string bass; reference A4 415–466 Hz.
  All strings at once is an estimate: the lower strings' overtones fall right on the B and the high E string (and the
  low D's octave on the D in Drop D), so such a reading is marked ≈ – finish those strings one at a time.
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
- **Looks:** Glass, Dark and Gothic metal (Settings → App).
- **Languages:** English by default; Slovak, Czech, German, Spanish, Polish and Portuguese in **Settings → App → Language**.
  The Czech, German, Spanish, Polish and Portuguese texts were translated without a native speaker yet – corrections are
  welcome (see *Translations* below). Preset names and descriptions stay in English; engine messages fall back to English.
  When a long language does not fit the top bar in one row, the bar gets tighter (Settings shows only its gear).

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

## Translations
The other languages translate the English texts. Each `src/lang/<code>.tsv` line is `id<TAB>text`, where the id is a hash of
the English text, so a changed English text simply shows in English until it is translated again.
```
node tools/i18n.mjs export                  # tools/i18n/en.txt: every English text, numbered
node tools/i18n.mjs import de de_1.txt ...  # lines "N|text" (or N<TAB>text) -> src/lang/de.tsv; checks {placeholders} and tags
node tools/i18n.mjs check                   # how much of each language is translated
```
To fix a word, edit the line in `src/lang/<code>.tsv` and run `python build.py`.

## How it works
- `src/` – the app: UI in `app.js` (texts written in Slovak, English in `i18n.js`, other languages in `src/lang/*.tsv`), DSP in `dsp_*.js` + `worklet.js`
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

The VST3 plugin (`vst/`) is built before `npm run dist`, which packs it into the installer:
```
vst\build.cmd                            # -> vst/build/VST3/Release/Vitrium.vst3 (+ a test host); the SDK validator runs on it
```
It needs Visual Studio 2022 Build Tools (C++), CMake 3.25+ and the Steinberg VST3 SDK (MIT,
https://github.com/steinbergmedia/vst3sdk); set `VST3_SDK` / `CMAKE` if they are not in `%USERPROFILE%\Tools`.
The plugin ships with the installer only: an in-app update does not bring it (Settings hides the section then).

### Releasing an update players can install without the installer
The page (`Vitrium.html`) and the engine (`live/*.mjs`) can be updated from inside the app. Bump `app/package.json`'s
version, then:
```
python build.py
cd app && npm run dist && cd ..           # -> app/dist/Vitrium-Setup.exe
node make_update.mjs [--min-shell 1.1.0]   # -> dist-update/vitrium-update.json, .sig, -info.json (+ the installer's SHA-256)
```
Attach the three files and that exact `Vitrium-Setup.exe` to a GitHub release tagged `v<version>`. The package is signed with
an ed25519 key: `node make_update.mjs keygen` made it once; the private key lives outside the repository
(`~/.vitrium/update-signing-key.pem` – back it up, never commit it), the public key is `app/update-key.pem` inside the
app. The app checks the signature and every file's hash before and after saving and falls back to the installed files
if anything is off. Raise `--min-shell` when a release also changes `app/main.mjs` or the native libraries – older apps
then download `Vitrium-Setup.exe`, compare its SHA-256 with the signed one and run it silently (`/S --updated
--force-run`): Vitrium closes, the new version replaces it and opens.

## Tests
```
node tests/test_amp.mjs                  # tube stages, tone stack, gain
node tests/test_cab.mjs                  # speaker and microphone physics
node tests/test_fx.mjs                   # every effect type and the looper
node tests/test_live.mjs                 # convolver = direct convolution, same sound for every buffer size, speed
node tests/test_tonematch.mjs            # tone match finds a known EQ again
node tests/test_nam.mjs                  # NAM captures: engine vs a reference, WebAssembly = JavaScript, speed, the amp in the chain
node tests/test_scenes.mjs               # scenes A-D: own sound, saved with the preset, spillover setting (Chromium)
node tests/test_setlist.mjs              # setlists and stage mode: editor, keys, MIDI, export/import, English (Chromium + Electron)
node tests/test_browse.mjs               # preset browser, favourites, recent, undo / redo, A/B compare (Chromium + Electron)
node tests/test_midi.mjs                 # MIDI control: learn, buttons, switches, knobs, expression pedal, Program Change (Chromium)
node tests/test_chain.mjs                # pedal order and two amps: UI, presets, scenes, MIDI (Chromium)
node tests/test_player.mjs               # practice player DSP: speed without a change of key, key, A-B loop, end, engine
node tests/test_player_page.mjs out      # practice player bar in Chromium and in the app (engine plays the song)
node tests/test_stems.mjs                # instruments of the song: resampler, segments, card; with VITRIUM_DEMUCS=<.th> the split,
                                         # the cache (same song again) and Save the parts (FLAC / WAV)
node tests/test_chords.mjs out           # chords and key of synthesized songs, the Chords button in Chromium and the app
node tests/test_harmony.mjs              # harmonizer: pitch tracker, notes in the key, the pedal in the page
node tests/test_tuner.mjs out            # tuner: all strings at once on synthesized strums, needle / strobe / all strings in the app
node tests/test_nam_train.mjs [--speed]  # own NAM training: exact gradient, export = engine, WebAssembly = JavaScript, it learns, alignment, workers
node tests/test_reamp.mjs                # amp capture in the engine: signal out, amp recorded sample-locked, level test, abort
node tests/test_capture_app.mjs out      # amp capture dialog in the app: level, record, learn, the model in the NAM library
node tests/test_bridge.mjs               # VST3 bridge in the engine with a JS stand-in for the plugin: exact sound, IR at 44.1 kHz, speed
node tests/test_vst.mjs [out]            # the built Vitrium.vst3 in a test host: exact sound, no latency, bypass, offline, two instances, Settings
node tests/test_noise.mjs                # noise reduction: less hiss, same notes
node tests/test_dsp.mjs out              # the whole chain in Chromium (needs Playwright)
node tests/test_live_page.mjs out        # page + engine with a test sound card, both languages
node tests/test_lang.mjs out             # all 7 languages: texts used, nothing Slovak left, the layout holds (Chromium + Electron)
node tests/test_app.mjs out              # the desktop app
node tests/test_update.mjs               # in-app updates: signature, install, restart, fall back (local stand-in for GitHub)
node tests/test_studio.mjs               # studio engine: takes, latency, mix, drums, notes, effects, tabs, export
node tests/test_band.mjs                 # backing band: chord symbols, notes fit the chords, drums, one undo step, export (Electron)
node tests/test_studio_reamp.mjs         # re-amp: DI = the input frame for frame, live through the amp, new takes = the amp on the DI, export
node tests/test_export.mjs               # FLAC (Chromium decodes the exact samples, MD5) and MP3 (sounds like the source), studio export
node tests/test_studio_app.mjs out       # the studio and tabs in the desktop app (in English, no Slovak left)
```

## Notes
Brand and band names only describe a style; Vitrium is not affiliated with them and does not copy their products.
The amps and the cabinet are computed models with typical component values, not captures of real units (only a NAM
file you load yourself is a capture, and it is the work of whoever made it).

## License
Vitrium © 2026 Mopouss, free software under the [GNU General Public License v3](LICENSE) or (at your option) any later
version. You may use, study, change and share it, also commercially – but every copy and every changed version you
pass on must stay under the GPL, with its source code, so nobody can turn Vitrium into a closed program.

The name **Vitrium** and the V logo are not part of that license: changed versions must carry another name and logo.
Fonts: Instrument Serif and Instrument Sans (SIL Open Font License, `src/fonts`). NAM support (`src/dsp_nam.js`) is
Vitrium's own code written after the MIT-licensed NeuralAmpModelerCore by Steven Atkinson (same weight order and maths).
The instrument separation (`live/demucs.mjs`) is Vitrium's own code written after the MIT-licensed Demucs by Meta
(Hybrid Transformer Demucs, same weights and maths); the Demucs model weights are not part of Vitrium (research-only
license) – each user downloads them from Meta.
MP3 export uses LAME (https://lame.sourceforge.net) through lamejs 1.2.1 by Alex Zhukov (https://github.com/zhuker/lamejs),
GNU LGPL 3.0, kept unchanged in `live/lame_mp3.mjs`. The FLAC encoder (`live/flac.mjs`) is Vitrium's own code.
The Jam's recorded instruments (`src/jam_bank.js`, made by `tools/jam_bank.mjs`) are all CC0 1.0: drums from Big Rusty Drums by
Karoryfer Samples, bass from Bass Guitar YR by Andrea Biasior (FreePats), guitar from Power Chords Std DI by Carbonthief
(played through Vitrium's own amp and cab), keys from Upright Piano KW, Rock Organ Emulation and FM Piano 1 (FreePats).
The studio's and the tabs' recorded instruments (`sounds/`, made by `tools/studio_bank.mjs`, decoded by Vitrium's own
`live/flac_dec.mjs`) are all CC0 1.0 too: piano, electric piano, both organs, tenor sax, nylon guitar (Spanish Classical
Guitar) and the clean electric guitar (EGuitar FSBS) from FreePats; strings, trumpet, trombone and glockenspiel from the
Versilian Studios Chamber Orchestra 2 Community Edition (VSCO 2 CE); the bass guitar from Fashionbass and the drum kits
from Big Rusty Drums by Karoryfer Samples; hand claps from World Percussion (FreePats). A Slovak guide is in [CITAJ.md](CITAJ.md).
