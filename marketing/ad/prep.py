# assets for the ad: full-resolution logo parts (same cut as app/make_logo.py, scale 1), shot crops, ambient tints
import shutil
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
APP = Path(__file__).resolve().parents[2] / 'app'
OUT = Path('assets'); S = Path('shots')
src = np.asarray(Image.open(APP / 'logo-source.png').convert('RGB')).astype(np.float32)
PARTS = {'body': (225, 320, 918, 806), 'drop': (918, 322, 1030, 482), 'word': (246, 858, 1014, 942)}
FLOOR, FEATHER = 12.0, 24
def cut(box, gamma=0.85):
    l, t, r, b = box; c = src[t:b, l:r]; m = c.max(axis=2)
    a = np.clip((m - FLOOR) / (255 - FLOOR), 0, 1)
    col = np.clip((c - FLOOR * (1 - a[..., None])) / np.maximum(a[..., None], 1e-4), 0, 255)
    a = np.where(a < 0.02, 0, a ** gamma); h, w = a.shape
    fy = np.clip(np.minimum(np.arange(h), np.arange(h)[::-1]) / FEATHER, 0, 1)
    fx = np.clip(np.minimum(np.arange(w), np.arange(w)[::-1]) / FEATHER, 0, 1)
    return Image.fromarray(np.dstack([col, a * np.outer(fy, fx) * 255]).astype(np.uint8), 'RGBA')
for n, b in PARTS.items(): cut(b).save(OUT / f'v-{n}.png')
for f in APP.glob('fonts/*.woff2'): shutil.copy(f, OUT / f.name)
# window shots: as they are + a tiny copy for the blurred room light behind them
for n in ['p1', 'p2', 'p3', 'p4', 'p5', 'rec']:
    im = Image.open(S / f'{n}.png').convert('RGB'); im.save(OUT / f'{n}.jpg', quality=93)
    im.resize((64, 40), Image.LANCZOS).filter(ImageFilter.GaussianBlur(3)).save(OUT / f'{n}_tint.png')
tm = Image.open(S / 'tm.png').convert('RGB'); tm.crop((0, 980, 1120, 1850)).save(OUT / 'tm_res.png')
nr = Image.open(S / 'nr.png').convert('RGB'); print('nr', nr.size); nr.save('nr_full.png')
