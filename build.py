#!/usr/bin/env python3
"""Assembles src/* into the single self-contained file Vitrium.html (open it in Chrome or Edge)."""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent
SRC = ROOT / "src"
WORKLET = ["dsp_common.js", "dsp_tube.js", "dsp_tonestack.js", "dsp_amp.js", "dsp_nam.js", "worklet.js"]
APP = ["i18n.js", "cabsim.js", "tonematch.js", "dsp_nam.js", "app.js"]


def read(name):
    return (SRC / name).read_text(encoding="utf-8")


# fonts (SIL Open Font License, see src/fonts/OFL-*.txt) are embedded so the page works offline
LATIN = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD"
LATIN_EXT = "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF"
FONTS = [  # family, style, weight, file
    ("Instrument Serif", "normal", "400", "instrument-serif-{sub}-400-normal.woff2"),
    ("Instrument Serif", "italic", "400", "instrument-serif-{sub}-400-italic.woff2"),
    ("Instrument Sans", "normal", "400 700", "instrument-sans-{sub}-wght-normal.woff2"),
]


def font_css():
    import base64
    out = []
    for fam, style, weight, pattern in FONTS:
        for sub, rng in (("latin", LATIN), ("latin-ext", LATIN_EXT)):
            data = base64.b64encode((SRC / "fonts" / pattern.format(sub=sub)).read_bytes()).decode("ascii")
            out.append(f"@font-face {{ font-family: '{fam}'; font-style: {style}; font-weight: {weight}; font-display: block; "
                       f"src: url(data:font/woff2;base64,{data}) format('woff2'); unicode-range: {rng}; }}")
    return "\n".join(out) + "\n"


def splice(code, marker, *parts):
    """Replace the whole line that holds marker with the text of src/part(s) (kept in their own files so they can
    be read and edited without opening the large app.js / i18n.js)."""
    lines = code.split("\n")
    hits = [i for i, line in enumerate(lines) if marker in line]
    if len(hits) != 1:
        sys.exit(f"build error: marker {marker} not found exactly once")
    lines[hits[0]] = "\n".join(read(p).rstrip("\r\n") for p in parts)
    return "\n".join(lines)


def lang_data():
    """src/lang/<code>.tsv ("id<TAB>text", see tools/i18n.mjs) as one JSON object { code: { id: text } }."""
    import json
    out = {}
    for f in sorted((SRC / "lang").glob("*.tsv")):
        m = {}
        for line in f.read_text(encoding="utf-8").splitlines():
            if "\t" in line:
                k, v = line.split("\t", 1)
                m[k] = re.sub(r"\\(.)", lambda g: {"n": "\n", "t": "\t"}.get(g.group(1), g.group(1)), v)
        out[f.stem] = m
    return json.dumps(out, ensure_ascii=False, separators=(",", ":"))


def read_app_file(name):
    code = read(name)
    if name == "i18n.js":
        code = splice(code, "//@PRESETS_EN@", "presets_en.js")
        code = splice(code, "//@STUDIO_EN@", "studio_en.js")  # English texts of the studio and the tabs
        code = splice(code, "//@HELPER_EN@", "helper_en.js")  # English texts of the helper
        code = code.replace("  //@LANGS@", "  const LANG_DATA = " + lang_data() + ";", 1)  # cs, de, es, pl, pt (src/lang/*.tsv)
    if name == "app.js":
        code = splice(code, "//@PRESETS@", "presets.js")
        # the Studio and Tabs views share app.js's scope; studio.js comes last because it starts them
        code = splice(code, "//@STUDIO@", "studio_dock.js", "studio_tabs.js", "studio_band.js", "studio.js")
        code = splice(code, "//@MIDI@", "midi.js")  # MIDI footswitch / controller
        code = splice(code, "//@PLAYER@", "chords.js", "player.js")  # practice player (backing track)
        code = splice(code, "//@CAPTURE@", "capture.js")  # own amp capture (recording + NAM training)
        code = splice(code, "//@SETLIST@", "setlist.js")  # setlists and gig mode
        code = splice(code, "//@TUNER@", "tuner.js")  # tuner modes: strobe, all strings at once
        code = splice(code, "//@BROWSE@", "browse.js")  # preset browser, favourites, undo / redo, compare
        code = splice(code, "//@PEDALART@", "pedalart.js")  # pedal looks by genre (art, paint, finish, knobs)
        code = splice(code, "//@RACK@", "rack.js")  # studio compressor rack unit
        code = splice(code, "//@CHAIN@", "chain.js")  # signal chain strip above the pedals
        code = splice(code, "//@TONEWORDS@", "tonewords.js")  # tone in words for the helper ("teplejšie", "menej basov")
        code = splice(code, "//@FRETBOARD@", "fretboard.js")  # fretboard with scales above the practice player
        code = splice(code, "//@TRAINER@", "trainer.js")  # speed trainer of the practice player
        code = splice(code, "//@JAM@", "jam.js")  # Jam: a loop made on the spot for the practice player
        code = splice(code, "//@STEMS@", "stems.js")  # instruments of the player's song (Demucs in the engine)
        code = splice(code, "//@JAMBANK@", "jam_bank.js")  # its recorded instruments (tools/jam_bank.mjs)
        code = splice(code, "//@HELPER@", "helper.js")  # helper "S čím ti pomôžem?" (? in the header, F1)
        # the version shown in Settings = the desktop app's version (app/package.json)
        import json
        version = json.loads((ROOT / "app" / "package.json").read_text(encoding="utf-8"))["version"]
        if code.count("@APP_VERSION@") != 1:
            sys.exit("build error: @APP_VERSION@ not found exactly once in app.js")
        code = code.replace("@APP_VERSION@", version)
    return code


def main():
    worklet = "\n".join(read(f) for f in WORKLET)
    app = "\n".join(read_app_file(f) for f in APP)
    namtrain = read("nam_train.js")  # NAM training: run by the page and, from the same text, by its Web Workers
    for name, code in (("worklet", worklet), ("app", app), ("namtrain", namtrain)):
        low = code.lower()
        if "</script" in low or "<!--" in code:
            sys.exit(f"build error: {name} code contains a sequence that would break the inline <script>")
    html = read("template.html")
    import base64
    logo = "data:image/png;base64," + base64.b64encode((SRC / "img" / "mark.png").read_bytes()).decode("ascii")
    html = html.replace("@LOGO_URL@", logo)
    # rendered gear (tools/gear3d): each src/img/gear/<name>.webp becomes the CSS variable --gear-<name>
    gear = {p.stem: "data:image/webp;base64," + base64.b64encode(p.read_bytes()).decode("ascii") for p in sorted((SRC / "img" / "gear").glob("*.webp"))}
    gear_css = "".join(f" --gear-{k}: url({v});" for k, v in gear.items())
    css = font_css() + f":root {{ --logo: url({logo});{gear_css} }}\n" + read("style.css")
    for marker, code in (("/*@CSS@*/", css), ("//@WORKLET@", worklet), ("//@NAMTRAIN@", namtrain), ("//@APP@", app)):
        if html.count(marker) != 1:
            sys.exit(f"build error: marker {marker} not found exactly once")
        html = html.replace(marker, code)
    out = ROOT / "Vitrium.html"
    out.write_text(html, encoding="utf-8")
    print(f"wrote {out} ({len(html.encode('utf-8')) / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
