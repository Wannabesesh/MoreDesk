"""Draws the MoreDesk icon: a dark squircle with a glass widget strip; the first column is the lime accent.

    python scripts/make-icon.py        ->  build/icon.ico, build/icon.png, src/assets/icon.png
Needs Pillow (pip install pillow).
"""
import os
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
S = 1024
LIME = (200, 255, 62)


def vgrad(w, h, top, bottom):
    col = Image.new('RGBA', (1, h))
    for y in range(h):
        t = y / max(1, h - 1)
        col.putpixel((0, y), tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3)) + (255,))
    return col.resize((w, h))


def rmask(w, h, r):
    m = Image.new('L', (w, h), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, w - 1, h - 1), r, fill=255)
    return m


def layer():
    return Image.new('RGBA', (S, S), (0, 0, 0, 0))


img = layer()
img.paste(vgrad(S, S, (34, 37, 46), (9, 10, 13)), (0, 0), rmask(S, S, 232))
ring = layer()
ImageDraw.Draw(ring).rounded_rectangle((6, 6, S - 7, S - 7), 228, outline=(255, 255, 255, 30), width=6)
img = Image.alpha_composite(img, ring)

# the widget strip: a wide glass panel
X0, Y0, X1, Y1 = 92, 352, S - 92, 672
glow = layer()
ImageDraw.Draw(glow).rounded_rectangle((X0 + 20, Y0 + 40, X0 + 300, Y1 - 10), 60, fill=LIME + (120,))
img = Image.alpha_composite(img, glow.filter(ImageFilter.GaussianBlur(70)))
panel = layer()
d = ImageDraw.Draw(panel)
d.rounded_rectangle((X0, Y0, X1, Y1), 56, fill=(255, 255, 255, 22), outline=(255, 255, 255, 46), width=5)
img = Image.alpha_composite(img, panel)

# columns: the lime hero, then two columns of "news rows"
PAD = 34
hero = (X0 + PAD, Y0 + PAD, X0 + PAD + 270, Y1 - PAD)
col = layer()
d = ImageDraw.Draw(col)
d.rounded_rectangle(hero, 34, fill=LIME + (255,))
cx = hero[2] + 48
cw = (X1 - PAD - 10 - cx - 40) // 2
for k in range(2):
    x = cx + k * (cw + 40)
    for i, w in enumerate([.55, 1.0, .8, .92] if k == 0 else [.5, .85, 1.0, .7]):
        y = Y0 + PAD + 10 + i * 62
        a = 175 if i == 0 else 80
        d.rounded_rectangle((x, y, x + int(cw * w), y + 26), 13, fill=(241, 241, 236, a))
img = Image.alpha_composite(img, col)

# a soft sheen on the hero
sheen = layer()
ImageDraw.Draw(sheen).polygon([(hero[0], hero[1]), (hero[0] + 170, hero[1]), (hero[0], hero[1] + 210)], fill=(255, 255, 255, 70))
m = Image.new('L', (S, S), 0)
m.paste(rmask(hero[2] - hero[0], hero[3] - hero[1], 34), hero[:2])
sheen.putalpha(Image.composite(sheen.getchannel('A'), Image.new('L', (S, S), 0), m))
img = Image.alpha_composite(img, sheen)

os.makedirs(os.path.join(ROOT, 'build'), exist_ok=True)
os.makedirs(os.path.join(ROOT, 'src', 'assets'), exist_ok=True)
img.save(os.path.join(ROOT, 'build', 'icon.png'))
img.save(os.path.join(ROOT, 'build', 'icon.ico'), sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (24, 24), (16, 16)])
img.resize((256, 256), Image.LANCZOS).save(os.path.join(ROOT, 'src', 'assets', 'icon.png'))
print('ok')
