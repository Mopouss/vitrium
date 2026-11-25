#!/usr/bin/env python3
"""Assembles src/* into the single self-contained file Vitrium.html (open it in Chrome or Edge)."""
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent
SRC = ROOT / "src"
WORKLET = ["dsp_common.js", "dsp_tube.js", "dsp_tonestack.js", "dsp_amp.js", "worklet.js"]
APP = ["i18n.js", "cabsim.js", "app.js"]


def read(name):
    return (SRC / name).read_text(encoding="utf-8")


def main():
    worklet = "\n".join(read(f) for f in WORKLET)
    app = "\n".join(read(f) for f in APP)
    for name, code in (("worklet", worklet), ("app", app)):
        low = code.lower()
        if "</script" in low or "<!--" in code:
            sys.exit(f"build error: {name} code contains a sequence that would break the inline <script>")
    html = read("template.html")
    for marker, code in (("/*@CSS@*/", read("style.css")), ("//@WORKLET@", worklet), ("//@APP@", app)):
        if html.count(marker) != 1:
            sys.exit(f"build error: marker {marker} not found exactly once")
        html = html.replace(marker, code)
    out = ROOT / "Vitrium.html"
    out.write_text(html, encoding="utf-8")
    print(f"wrote {out} ({len(html.encode('utf-8')) / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
