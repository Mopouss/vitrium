# Makes every logo file from the Vitrium logo (app/logo-source.png, 1254x1254: a glass V and "VITRIUM" on a
# glowing rounded tile). run: python make_logo.py
#   app/icon.png      512 px app icon (Windows .exe, taskbar, shortcuts): the tile with the V only – the word is
#                     unreadable at icon sizes – re-centred, transparent outside the tile
#   app/logo.png      512 px full logo for the splash screen
#   ../src/img/mark.png  96 px icon for the page (top bar, title bar, browser tab)
#   ../docs/logo.png  320 px full logo for the README
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageFilter

HERE = Path(__file__).resolve().parent
src = Image.open(HERE / 'logo-source.png').convert('RGB')
W, H = src.size
BLACK = (1, 0, 2)

# --- icon: drop the word, move the V down to the middle of the tile
# soft-edged black patches remove the word and the V (no visible seams on the slightly glowing background),
# then the V is laid back 55 px lower with a "lighten" blend, so its dark surroundings change nothing
v = src.crop((200, 300, 1060, 820))                          # the V with its glow and the drop
hole = Image.new('L', src.size, 0)
hd = ImageDraw.Draw(hole)
hd.rectangle([228, 848, 1032, 952], fill=255)                # "VITRIUM"
hd.rectangle([205, 305, 1055, 815], fill=255)                # the V
hole = hole.filter(ImageFilter.GaussianBlur(12)).point(lambda x: min(255, 2 * x))  # soft edge, fully black inside
ic = Image.composite(Image.new('RGB', src.size, BLACK), src, hole)
layer = Image.new('RGB', src.size, BLACK); layer.paste(v, (200, 300 + 55))  # tile centre is ~55 px lower
ic = ImageChops.lighter(ic, layer)
box = (112, 97, 1143, 1143)                                  # the tile with its glowing outline
ic = ic.crop(box)
S = 4                                                        # anti-aliased rounded mask
mask = Image.new('L', (ic.width * S, ic.height * S), 0)
ImageDraw.Draw(mask).rounded_rectangle([5 * S, 5 * S, (ic.width - 5) * S, (ic.height - 5) * S], radius=170 * S, fill=255)
mask = mask.resize(ic.size, Image.LANCZOS)
tile = ic.convert('RGBA'); tile.putalpha(mask)
side = max(tile.size)
sq = Image.new('RGBA', (side, side), (0, 0, 0, 0)); sq.paste(tile, ((side - tile.width) // 2, (side - tile.height) // 2), tile)
sq.resize((512, 512), Image.LANCZOS).save(HERE / 'icon.png')
(HERE.parent / 'src' / 'img').mkdir(exist_ok=True)
sq.resize((96, 96), Image.LANCZOS).save(HERE.parent / 'src' / 'img' / 'mark.png', optimize=True)

# --- full logo (splash, README)
src.resize((512, 512), Image.LANCZOS).save(HERE / 'logo.png', optimize=True)
src.resize((320, 320), Image.LANCZOS).save(HERE.parent / 'docs' / 'logo.png', optimize=True)
print('icon.png, logo.png, src/img/mark.png, docs/logo.png written')
