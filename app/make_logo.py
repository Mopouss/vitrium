# Makes every logo file from the Vitrium logo (app/logo-source.png, 1254x1254: a glass V, a drop and "VITRIUM"
# glowing on black). The parts are cut out with real transparency: the logo is light on black, so a pixel's
# brightness becomes its opacity and the colour is un-mixed from the black - over black it looks exactly like
# the original, over anything else it is glass instead of a black box. run: python make_logo.py
#   app/icon.png, icon.ico 512 px app icon and the Windows icon (exe, taskbar, shortcuts): the V and the drop, transparent
#   app/v-body.png, v-drop.png, v-word.png   parts for the animated splash (positions: PARTS below)
#   app/logo.png           512 px full original logo (README, still splash picture)
#   ../src/img/mark.png    128 px V for the page (top bar, title bar, browser tab)
#   ../docs/logo.png       320 px full logo for the README
#   app/installer-sidebar.bmp   the picture on the left of the installer pages
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
src = np.asarray(Image.open(HERE / 'logo-source.png').convert('RGB')).astype(np.float32)

# boxes in source pixels (left, top, right, bottom) – splash.html uses the same numbers
PARTS = {'body': (225, 320, 918, 806), 'drop': (918, 322, 1030, 482), 'word': (246, 858, 1014, 942)}
FLOOR = 12.0  # the logo's black is not quite 0 (and has a faint violet haze)
FEATHER = 24  # px: opacity fades out towards the edges of every cut, so no straight edge shows


def cut(box, gamma=0.85, scale=0.6):
    l, t, r, b = box
    c = src[t:b, l:r]
    m = c.max(axis=2)
    a = np.clip((m - FLOOR) / (255 - FLOOR), 0, 1)                     # brightness = how much is there
    col = np.clip((c - FLOOR * (1 - a[..., None])) / np.maximum(a[..., None], 1e-4), 0, 255)  # un-mix from black
    a = np.where(a < 0.02, 0, a ** gamma)                              # a touch more body, no black noise
    h, w = a.shape
    fy = np.clip(np.minimum(np.arange(h), np.arange(h)[::-1]) / FEATHER, 0, 1)
    fx = np.clip(np.minimum(np.arange(w), np.arange(w)[::-1]) / FEATHER, 0, 1)
    a = a * np.outer(fy, fx)
    rgba = np.dstack([col, a * 255]).astype(np.uint8)
    im = Image.fromarray(rgba, 'RGBA')
    return im.resize((round(im.width * scale), round(im.height * scale)), Image.LANCZOS) if scale != 1 else im


for name, box in PARTS.items():
    cut(box).save(HERE / f'v-{name}.png', optimize=True)

# icon: V + drop together, centred on a transparent square
full = cut((PARTS['body'][0], PARTS['drop'][1], PARTS['drop'][2], PARTS['body'][3]), gamma=0.75, scale=1)
side = int(max(full.size) * 1.06)
sq = Image.new('RGBA', (side, side), (0, 0, 0, 0))
sq.alpha_composite(full, ((side - full.width) // 2, (side - full.height) // 2))
sq.resize((512, 512), Image.LANCZOS).save(HERE / 'icon.png', optimize=True)
(HERE.parent / 'src' / 'img').mkdir(exist_ok=True)
sq.resize((128, 128), Image.LANCZOS).save(HERE.parent / 'src' / 'img' / 'mark.png', optimize=True)

# Windows .ico: every size its own picture; small ones from a bolder cut so the V stays readable
bold = cut((PARTS['body'][0], PARTS['drop'][1], PARTS['drop'][2], PARTS['body'][3]), gamma=0.45, scale=1)
sqb = Image.new('RGBA', (side, side), (0, 0, 0, 0))
sqb.alpha_composite(bold, ((side - bold.width) // 2, (side - bold.height) // 2))
ico_sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
def with_shadow(im):  # a soft dark-violet halo keeps the V visible on a light taskbar too
    from PIL import ImageFilter
    a = im.getchannel('A').filter(ImageFilter.GaussianBlur(im.width / 40))
    sh = Image.new('RGBA', im.size, (34, 8, 60, 0)); sh.putalpha(a.point(lambda v: int(v * .55)))
    sh.alpha_composite(im); return sh
frames = [(with_shadow(sqb) if s <= 48 else sq).resize((s, s), Image.LANCZOS) for s in ico_sizes]
frames[-1].save(HERE / 'icon.ico', sizes=[(s, s) for s in ico_sizes], append_images=frames[:-1])

# installer sidebar (NSIS wants 164x314, 24-bit BMP): dark glass with a violet glow, the V and the word
W_, H_ = 164, 314
yy, xx = np.mgrid[0:H_, 0:W_].astype(np.float32)
g1 = np.exp(-(((xx - 82) / 120) ** 2 + ((yy - 110) / 110) ** 2))[..., None] * np.array([70, 24, 110], np.float32)
g2 = np.exp(-(((xx - 160) / 90) ** 2 + ((yy - 320) / 90) ** 2))[..., None] * np.array([90, 20, 70], np.float32)
side_img = Image.fromarray(np.clip(np.array([7, 6, 11], np.float32) + g1 + g2, 0, 255).astype(np.uint8), 'RGB').convert('RGBA')
v = full.copy(); v.thumbnail((132, 132), Image.LANCZOS); side_img.alpha_composite(v, ((W_ - v.width) // 2, 70))
wd = cut(PARTS['word'], scale=1); wd.thumbnail((118, 30), Image.LANCZOS); side_img.alpha_composite(wd, ((W_ - wd.width) // 2, 70 + v.height + 16))
side_img.convert('RGB').save(HERE / 'installer-sidebar.bmp')

orig = Image.open(HERE / 'logo-source.png').convert('RGB')
orig.resize((512, 512), Image.LANCZOS).save(HERE / 'logo.png', optimize=True)
orig.resize((320, 320), Image.LANCZOS).save(HERE.parent / 'docs' / 'logo.png', optimize=True)
print('icon.png, v-body/drop/word.png, logo.png, src/img/mark.png, docs/logo.png written')
