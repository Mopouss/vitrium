# assets for the "three looks" ad (themes.html) from shots/themes (made by capture_themes.mjs):
# window shots as JPG + a tiny copy for the blurred room light, and the Look setting cropped to two rows
from pathlib import Path
from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent
S, OUT = HERE / 'shots' / 'themes', HERE / 'assets' / 'themes'
OUT.mkdir(parents=True, exist_ok=True)
for f in sorted(S.glob('*.png')):
    if f.name.startswith(('look_', '_')):
        continue
    im = Image.open(f).convert('RGB')
    im.save(OUT / (f.stem + '.jpg'), quality=92)
    im.resize((64, 40), Image.LANCZOS).filter(ImageFilter.GaussianBlur(3)).save(OUT / (f.stem + '_tint.png'))
for t in ('glass', 'gothic'):
    im = Image.open(S / f'look_{t}.png').convert('RGB')
    top = 112 if t == 'glass' else 104  # the Language and Look rows
    im.crop((0, top, im.width, top + 170)).save(OUT / f'look_{t}.png')
print(sorted(p.name for p in OUT.iterdir()))
