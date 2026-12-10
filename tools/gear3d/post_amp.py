# The amp head's images for the page (src/img/gear), from gear.py's amphead() renders (tools/gear3d/out):
#   amp_<trim>.webp  - the frame's light (black / white with alpha, so the page's tolex colour shows through), the
#                      shadow it throws into the front, and the corner caps + piping in their own colours
#                      (trims: chrome, brass, black). A compact 9-slice: the corners, and a short piece of each edge.
#   ampmask.webp     - where the tolex is (the page paints its colour and grain only there).
#   tolex_levant / tolex_tweed.webp - seamless grain tiles (light only) the page lays over the tolex colour.
#   grille_<cloth>.webp - seamless grille cloth tiles in their own colours (silver, wheat, oxblood, black, salt).
#   brushed.webp     - a seamless brushed-metal tile (light only) for the control panel.
# Run: python tools/gear3d/post_amp.py  - prints the CSS numbers for .amp::before / ::after.
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
OUT = HERE / 'out'
DST = HERE.parent.parent / 'src' / 'img' / 'gear'
PX_PER_MM = 6
CSS_PER_MM = 1.6   # the head's frame on the page: 14 mm -> about 22 px
SLICE_MM = 20      # the corner slices (they hold the whole corner cap)
MID = 24           # px of each edge kept between the corners (the edges are even, so they stretch cleanly)


def load(name):
    return np.asarray(Image.open(OUT / name).convert('RGBA')).astype(np.float64) / 255.0


def save(a, name, q=88, size=None):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA')
    if size: im = im.resize(size, Image.LANCZOS)
    im.save(DST / name, 'WEBP', quality=q, alpha_quality=95, method=6)
    print(name, im.size, (DST / name).stat().st_size, 'bytes')


def over(dst, src):
    sa, da = src[..., 3:4], dst[..., 3:4]
    oa = sa + da * (1 - sa)
    rgb = np.where(oa > 0, (src[..., :3] * sa + dst[..., :3] * da * (1 - sa)) / np.maximum(oa, 1e-9), 0)
    return np.concatenate([rgb, oa], axis=-1)


LUM = np.array([0.2126, 0.7152, 0.0722])


def overlay(lum, a, base, gain=1.15):
    d = lum - base
    out = np.zeros(lum.shape + (4,))
    out[..., :3] = np.where(d[..., None] < 0, 0.0, 1.0)
    out[..., 3] = np.clip(np.where(d < 0, -d / base, d / (1 - base)) * gain, 0, 1) * a
    return out


# ---- the frame ----
fr = load('amp_frame.png')
fa = fr[..., 3]
flum = fr[..., :3] @ LUM
h, w = fa.shape
band = fa[int(h * 0.01):int(h * 0.05), w // 3: 2 * w // 3]  # the top edge of the frame, flat part
base = float(np.median(flum[int(h * 0.01):int(h * 0.05), w // 3: 2 * w // 3][band > 0.99]))
ov = overlay(flum, fa, base)
sh = load('amp_shadow.png')[..., 3]
inner = sh[h // 3: 2 * h // 3, w // 3: 2 * w // 3]
m = float(np.median(inner))  # the light above blocks a little everywhere: keep only what the frame adds
shadow = np.zeros(fr.shape); shadow[..., 3] = np.clip((sh - m) / (1 - m), 0, 1) * 0.9 * (1 - fa)
print('tolex base', round(base, 3), 'baffle haze', round(m, 3))
trims = {t: load(f'amp_trim_{t}.png') for t in ('chrome', 'brass', 'black')}
cover = np.maximum(fa, trims['chrome'][..., 3])
ys, xs = np.where(cover > 0.02)
y0, y1, x0, x1 = ys.min() - 2, ys.max() + 3, xs.min() - 2, xs.max() + 3
S = SLICE_MM * PX_PER_MM


def compact(a):
    """Corners + a short middle piece of each edge (the page stretches the edges)."""
    a = a[y0:y1, x0:x1]
    H, W = a.shape[:2]
    cy, cx = H // 2, W // 2
    rows = np.r_[0:S, cy - MID // 2: cy + MID // 2, H - S: H]
    cols = np.r_[0:S, cx - MID // 2: cx + MID // 2, W - S: W]
    return a[rows][:, cols]


for t, tr in trims.items():
    img = over(over(shadow, ov), tr)
    c = compact(img)
    save(c, f'amp_{t}.webp', q=86, size=(c.shape[1] // 2, c.shape[0] // 2))
mk = np.zeros(fr.shape); mk[..., :3] = 1; mk[..., 3] = fa
c = compact(mk); save(c, 'ampmask.webp', q=80, size=(c.shape[1] // 2, c.shape[0] // 2))
# the frame's inner edge, from the crop's top-left edge (for the CSS inset)
ys2, xs2 = np.where(fa[y0:y1, x0:x1][:, (x1 - x0) // 2] < 0.5)[0], None
inner_top = [y for y in range(10, (y1 - y0) // 2) if fa[y0 + y, (x0 + x1) // 2] < 0.5][0]
s = CSS_PER_MM / PX_PER_MM
print('CSS  slice', S // 2, '(image px, half size) / width', f'{S * s:.1f}px', '; frame inner edge at', f'{inner_top * s:.1f}px', 'from the outer edge')


# ---- seamless tiles ----
rng = np.random.default_rng(11)


def shade(height, k=1.0):
    """Light on a height map from the top left (wrap-around gradients, so the tile stays seamless)."""
    gx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / 2
    gy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / 2
    n = np.stack([-gx * k, -gy * k, np.ones_like(height)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    L = np.array([-0.55, -0.55, 0.63]); L /= np.linalg.norm(L)
    return n @ L - L[2]


def light_tile(v, amp):
    t = np.zeros(v.shape + (4,))
    t[..., :3] = (v > 0)[..., None] * 1.0
    t[..., 3] = np.clip(np.abs(v) * amp, 0, 1)
    return t


def worley(n, pts):
    """Distance to the nearest point on a torus (seamless)."""
    p = rng.random((pts, 2)) * n
    yy, xx = np.mgrid[0:n, 0:n].astype(float)
    d = np.full((n, n), 1e9)
    for py, px in p:
        dy = np.abs(yy - py); dy = np.minimum(dy, n - dy)
        dx = np.abs(xx - px); dx = np.minimum(dx, n - dx)
        d = np.minimum(d, dy * dy + dx * dx)
    return np.sqrt(d)


def periodic_noise(n, cutoff):
    f = np.fft.fftfreq(n)
    fy, fx = np.meshgrid(f, f, indexing='ij')
    spec = np.fft.fft2(rng.standard_normal((n, n))) * np.exp(-(fx ** 2 + fy ** 2) / (2 * cutoff ** 2))
    v = np.real(np.fft.ifft2(spec)); return v / np.abs(v).max()


N = 256
# levant: pebbled vinyl - little domes (cells) with soft valleys, a fine grain on top
d = worley(N, 1500)
pebble = -np.minimum(d, 4.0) / 4.0
save(light_tile(shade(pebble * 1.6 + periodic_noise(N, 0.2) * 0.15, 1.0), 0.75), 'tolex_levant.webp', q=72)
# tweed: a lacquered twill - diagonal ribs, two yarn shades, a light cross weave
yy, xx = np.mgrid[0:N, 0:N].astype(float)
u = (xx + yy) % 8 / 8
rib = np.sqrt(np.clip(1 - (2 * u - 1) ** 2, 0, 1))
yarn = np.where(((xx + yy) // 8) % 3 == 0, -0.35, 0.1) + periodic_noise(N, 0.08) * 0.25
cross = 0.15 * np.cos((xx - yy) * 2 * np.pi / 4)
tw = shade(rib * 2.0 + cross, 1.0) + yarn * 0.55
save(light_tile(tw, 0.7), 'tolex_tweed.webp', q=82)
# brushed metal: fine streaks along x
ns = np.real(np.fft.ifft2(np.fft.fft2(rng.standard_normal((N, N))) * np.exp(-(np.fft.fftfreq(N)[None, :] ** 2) / (2 * 0.004 ** 2))))
ns /= np.abs(ns).max()
save(light_tile(ns * 0.6, 0.22), 'brushed.webp', q=82)


def grille(name, cols, basket=False, rand=None, pitch=6, n=192):
    """Woven cloth: round threads over and under each other, each thread its own colour from the list."""
    yy, xx = np.mgrid[0:n, 0:n]
    i, j = yy // pitch, xx // pitch  # weft row, warp column
    uy, ux = (yy % pitch + 0.5) / pitch, (xx % pitch + 0.5) / pitch
    prof = lambda u: np.sqrt(np.clip(1 - (2 * u - 1) ** 2 * 1.25, 0, 1))
    top_warp = ((i // 2 + j // 2) % 2 == 0) if basket else ((i + j) % 2 == 0)
    k = n // pitch
    if rand is not None:
        r = np.random.default_rng(5).random(k)
        cw = np.array([cols[1] if r[t] < rand else cols[0] for t in range(k)])
        r2 = np.random.default_rng(6).random(k)
        cf = np.array([cols[1] if r2[t] < rand else cols[0] for t in range(k)])
    else:
        cw = np.array([cols[t % len(cols)] for t in range(k)]); cf = np.array([cols[(t + 1) % len(cols)] for t in range(k)])
    warp_c, weft_c = cw[j], cf[i]
    # the thread on top shows its round profile across its width, and dips at the crossing ends
    on_w = top_warp
    lw = prof(ux) * (0.75 + 0.25 * np.sin(np.pi * uy))
    lf = prof(uy) * (0.75 + 0.25 * np.sin(np.pi * ux))
    col = np.where(on_w[..., None], warp_c * (0.35 + 0.75 * lw)[..., None], weft_c * (0.35 + 0.75 * lf)[..., None])
    gap = np.where(on_w, prof(ux), prof(uy)) < 0.15
    col = np.where(gap[..., None], col * 0.35, col)
    fuzz = 1 + periodic_noise(n, 0.15)[..., None] * 0.08
    t = np.ones((n, n, 4)); t[..., :3] = np.clip(col * fuzz, 0, 1)
    save(t, f'grille_{name}.webp', q=84)


hexc = lambda s: np.array([int(s[k:k + 2], 16) / 255 for k in (1, 3, 5)])
grille('silver', [hexc('#1c1c1f'), hexc('#1c1c1f'), hexc('#5d5e63')], pitch=4)
grille('wheat', [hexc('#c6ad7c'), hexc('#a38b5f')], basket=True)
grille('oxblood', [hexc('#5a1a1c'), hexc('#5a1a1c'), hexc('#5a1a1c'), hexc('#8a6a3a')], pitch=4)
grille('black', [hexc('#202022'), hexc('#2c2c2f')], basket=True)
grille('salt', [hexc('#232325'), hexc('#77746d')], rand=0.4, pitch=4)
