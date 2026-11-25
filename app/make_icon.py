# Draws the Vitrium app icon (icon.png, 512x512) in the liquid glass style: a tinted glass tile with
# a glass speaker, three knobs and a soft highlight. run: python make_icon.py
from PIL import Image, ImageDraw, ImageFilter

S = 2048  # drawn large, then scaled down for smooth edges
k = S / 1024
r = lambda *v: [round(x * k) for x in v]


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(len(a)))


# background tile: diagonal gradient between the two glow colours of the app
grad = Image.new('RGBA', (S, S))
c0, c1 = (214, 58, 48, 255), (88, 36, 132, 255)
px = grad.load()
for y in range(S):
    for x in range(0, S, 4):
        col = lerp(c0, c1, min(1, max(0, (x + y) / (2 * S))))
        for i in range(4):
            if x + i < S:
                px[x + i, y] = col
mask = Image.new('L', (S, S), 0)
ImageDraw.Draw(mask).rounded_rectangle(r(24, 24, 1000, 1000), radius=round(220 * k), fill=255)
img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
img.paste(grad, (0, 0), mask)

glass = Image.new('RGBA', (S, S), (0, 0, 0, 0))
g = ImageDraw.Draw(glass)
# frosted panel
g.rounded_rectangle(r(120, 120, 904, 904), radius=round(150 * k), fill=(255, 255, 255, 46), outline=(255, 255, 255, 120), width=round(10 * k))
# knobs
for x in (330, 512, 694):
    g.ellipse(r(x - 52, 236, x + 52, 340), fill=(255, 255, 255, 215))
    g.line(r(x, 288, x + 22, 252), fill=(70, 30, 80, 255), width=round(14 * k))
# speaker: glass ring, darker cone, bright dust cap
g.ellipse(r(512 - 220, 640 - 220, 512 + 220, 640 + 220), fill=(255, 255, 255, 70), outline=(255, 255, 255, 230), width=round(22 * k))
g.ellipse(r(512 - 165, 640 - 165, 512 + 165, 640 + 165), fill=(30, 12, 40, 120))
g.ellipse(r(512 - 62, 640 - 62, 512 + 62, 640 + 62), fill=(255, 255, 255, 190))
img = Image.alpha_composite(img, glass)

# specular highlight in the top left corner, clipped to the tile
hl = Image.new('RGBA', (S, S), (0, 0, 0, 0))
ImageDraw.Draw(hl).ellipse(r(-420, -520, 760, 470), fill=(255, 255, 255, 70))
hl = hl.filter(ImageFilter.GaussianBlur(round(190 * k)))
hl_mask = Image.new('L', (S, S), 0)
hl_mask.paste(hl.getchannel('A'), (0, 0), mask)
hl.putalpha(hl_mask)
img = Image.alpha_composite(img, hl)

img.resize((512, 512), Image.LANCZOS).save('icon.png')
print('wrote icon.png')
