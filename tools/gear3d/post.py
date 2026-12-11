# Turns the Blender renders (tools/gear3d/out, made by gear.py) into the images the page uses (src/img/gear):
#   pedal_<finish>.webp - per paint finish (lacquer, hammer, matte), the enclosure's light only; flake.webp = a
#                     metal-flake sparkle tile the page lays under the lacquer light: black (shade) and white (sheen) with alpha, so any pedal colour under
#                     it looks painted; the screws and jacks on top in their own colours. A 9-slice border-image.
#   pedalmask.webp  - where the enclosure is (body + screws + jacks): the page paints the pedal colour only there.
#   knob_<colour>.webp - pedal knobs (black, cream, chrome, red, gold) with their floor shadow (the page turns only its pointer line).
#   fs.webp         - the footswitch with its floor shadow.
# Run: python tools/gear3d/post.py   - it prints the CSS numbers for .pedal::before (slices, widths, insets).
from pathlib import Path
import math
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
OUT = HERE / 'out'
DST = HERE.parent.parent / 'src' / 'img' / 'gear'
DST.mkdir(parents=True, exist_ok=True)
PX_PER_MM = 6          # gear.py render scale of the enclosure
D_MM, TILT = 22.0, 22  # enclosure depth and camera tilt in gear.py
CSS_PER_MM = 2.4       # how big the enclosure is drawn on the page


def load(name):
    return np.asarray(Image.open(OUT / name).convert('RGBA')).astype(np.float64) / 255.0


def bbox(alpha, thr=0.02):
    ys, xs = np.where(alpha > thr)
    return ys.min(), ys.max() + 1, xs.min(), xs.max() + 1


def light_overlay(body, gain=1.0):
    """The light on a white painted object as an overlay: darker than its top face = black with alpha, brighter = white."""
    rgb, a = body[..., :3], body[..., 3]
    lum = rgb @ np.array([0.2126, 0.7152, 0.0722])
    y0, y1, x0, x1 = bbox(a)
    base = float(np.median(lum[y0 + (y1 - y0) // 3: y0 + (y1 - y0) // 2, x0 + (x1 - x0) // 3: x1 - (x1 - x0) // 3]))
    d = lum - base
    out = np.zeros(body.shape)
    dark = d < 0
    out[..., :3] = np.where(dark[..., None], 0.0, 1.0)
    out[..., 3] = np.clip(np.where(dark, -d / base, d / (1 - base)) * gain, 0, 1) * a
    return out, base


def over(dst, src):
    """Alpha-composite src over dst (both straight alpha)."""
    sa, da = src[..., 3:4], dst[..., 3:4]
    oa = sa + da * (1 - sa)
    rgb = np.where(oa > 0, (src[..., :3] * sa + dst[..., :3] * da * (1 - sa)) / np.maximum(oa, 1e-9), 0)
    return np.concatenate([rgb, oa], axis=-1)


def soft_shadow(a):
    """Floor shadows from the shadow catcher: drop the faint haze and fade them out before the image edge."""
    h, w = a.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    r = np.hypot((xx - w / 2) / (w / 2), (yy - h / 2) / (h / 2))
    fade = np.clip((0.7 - r) / 0.22, 0, 1)  # gone before the element's edge (the page shows ~70 % of the image)
    sh = a[..., 3] < 0.995  # the object itself is opaque
    al = np.where(sh, np.clip((a[..., 3] - 0.03) / 0.97, 0, 1) * fade, a[..., 3])
    out = a.copy(); out[..., 3] = al
    return out


def save(a, name, q=88):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA')
    im.save(DST / name, 'WEBP', quality=q, alpha_quality=95, method=6)
    print(name, im.size, (DST / name).stat().st_size, 'bytes')
    return im


# ---- the pedal enclosure: one light overlay per paint finish (same outline, so one mask) ----
def sparkle_tile(n=128, density=0.05, seed=7):
    """Metal flake as a small seamless tile the page lays under the light overlay (cheaper than a whole sparkly render):
    white specks of random brightness, a few dark ones."""
    rng = np.random.default_rng(seed)
    t = np.zeros((n, n, 4))
    bright = (rng.random((n, n)) < density) * rng.random((n, n)) ** 2
    dark = (rng.random((n, n)) < density * 0.6) * 0.35
    t[..., :3] = (bright > 0)[..., None] * 1.0
    t[..., 3] = np.maximum(bright * 0.9, dark)
    return t


parts = load('enc_parts.png')
bodies = {f: load(f'enc_body_{f}.png') for f in ('lacquer', 'hammer', 'matte')}
body = bodies['lacquer']
cover = np.maximum(body[..., 3], parts[..., 3])
y0, y1, x0, x1 = bbox(cover)
y0, x0 = max(0, y0 - 2), max(0, x0 - 2); y1, x1 = y1 + 2, x1 + 2
for f, b in bodies.items():
    ov, base = light_overlay(b, gain=1.15)
    save(over(ov, parts)[y0:y1, x0:x1], f'pedal_{f}.webp', q=80 if f == 'hammer' else 88)
    print('  paint base level', f, round(base, 3))
save(sparkle_tile(), 'flake.webp', q=90)
cover, balpha = cover[y0:y1, x0:x1], body[y0:y1, x0:x1, 3]
mask = np.zeros(cover.shape + (4,)); mask[..., :3] = 1; mask[..., 3] = cover
save(mask, 'pedalmask.webp', q=80)
H, W = cover.shape
by0, by1, bx0, bx1 = bbox(balpha, 0.5)  # the body's outline (no jacks)
wall = D_MM * math.sin(math.radians(TILT)) * PX_PER_MM  # the front wall, as seen
face_bottom = by1 - wall
s = CSS_PER_MM / PX_PER_MM
sl = {'top': round(by0 + 26 * PX_PER_MM), 'right': round(W - bx1 + 8 * PX_PER_MM),
      'bottom': round(H - face_bottom + 7 * PX_PER_MM), 'left': round(bx0 + 8 * PX_PER_MM)}
ins = {'top': by0 * s, 'right': (W - bx1) * s, 'bottom': (H - face_bottom) * s, 'left': bx0 * s}
side = ['top', 'right', 'bottom', 'left']
print('image', W, 'x', H)
print('CSS  .pedal::before {{ inset: {}; }}'.format(' '.join(f'{-(ins[k] + 1):.0f}px' for k in side)))
print('CSS  slices {} fill / widths {}'.format(' '.join(str(sl[k]) for k in side), ' '.join(f'{sl[k] * s:.0f}px' for k in side)))

# ---- knob and footswitch: as rendered, with soft floor shadows ----
for k in ('black', 'cream', 'chrome', 'red', 'gold'):
    save(soft_shadow(load(f'knob_{k}.png')), f'knob_{k}.webp')
save(soft_shadow(load('footswitch.png')), 'fs.webp')

# ---- the speaker of the cab panel (gear.py speaker()): kept square, cone r = 122 of 400 units ----
if (OUT / 'speaker.png').exists():
    save(load('speaker.png'), 'speaker.webp', q=86)
