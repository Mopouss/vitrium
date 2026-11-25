# Draws the GitAmp app icon (icon.png, 512x512): an amp head with three knobs on a speaker cabinet.
# run: python make_icon.py
from PIL import Image, ImageDraw

S = 2048  # drawn large, then scaled down for smooth edges
ORANGE, DARK, PANEL, CONE, CAP = (242, 165, 65, 255), (22, 24, 28, 255), (35, 38, 43, 255), (40, 40, 40, 255), (70, 70, 70, 255)
img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
k = S / 1024
r = lambda *v: [round(x * k) for x in v]

d.rounded_rectangle(r(24, 24, 1000, 1000), radius=round(190 * k), fill=DARK)
# amp head
d.rounded_rectangle(r(120, 150, 904, 420), radius=round(56 * k), fill=PANEL, outline=ORANGE, width=round(20 * k))
for x in (300, 512, 724):
    d.ellipse(r(x - 56, 229, x + 56, 341), fill=ORANGE)
    d.ellipse(r(x - 34, 251, x + 34, 319), fill=DARK)
    d.line(r(x, 285, x + 22, 252), fill=ORANGE, width=round(16 * k))
# cabinet with speaker
d.rounded_rectangle(r(120, 470, 904, 904), radius=round(56 * k), fill=PANEL)
d.ellipse(r(512 - 190, 687 - 190, 512 + 190, 687 + 190), fill=ORANGE)
d.ellipse(r(512 - 162, 687 - 162, 512 + 162, 687 + 162), fill=CONE)
d.ellipse(r(512 - 64, 687 - 64, 512 + 64, 687 + 64), fill=CAP)

img.resize((512, 512), Image.LANCZOS).save('icon.png')
print('wrote icon.png')
