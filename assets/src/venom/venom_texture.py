"""Paints the UH-1Y skin atlas (colour + height) used by build_venom.py.

    python venom_texture.py OUTDIR      (needs Pillow and numpy)

Real metres are projected straight on to the skin: row 1 is the left side (nose left), row 2 the right
side (nose right), row 3 the view from above. build_venom.py assigns matching UVs.
"""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

OUT = sys.argv[1]
PPM = 400                      # pixels per metre
X0, X1 = -9.9, 5.1             # fore-aft range
ZH, YH = 3.9, 2.4              # side height, half width of the top view
W = int((X1 - X0) * PPM)
HS, HT = int(ZH * PPM), int(2 * YH * PPM)
H = 2 * HS + HT
rng = np.random.RandomState(7)

LIGHT, TOPC = (126, 133, 136), (100, 109, 114)
MARK, DARK, LINE = (92, 104, 116), (20, 21, 22), (92, 98, 102)


def noise(w, h, cell):
    a = rng.rand(h // cell + 3, w // cell + 3) * 255
    im = Image.fromarray(a.astype('uint8')).resize((w + 2 * cell, h + 2 * cell), Image.BICUBIC)
    return np.asarray(im.crop((cell, cell, cell + w, cell + h))).astype(float) / 255 - .5


def font(px, name='arialbd.ttf'):
    return ImageFont.truetype('C:/Windows/Fonts/' + name, px)


def rrect(d, b, r, fill, outline=None, width=0):
    def shape(b, r, c):
        x0, y0, x1, y1 = b
        r = min(r, (x1 - x0) / 2, (y1 - y0) / 2)
        d.rectangle([x0 + r, y0, x1 - r, y1], fill=c)
        d.rectangle([x0, y0 + r, x1, y1 - r], fill=c)
        for cx in (x0 + r, x1 - r):
            for cy in (y0 + r, y1 - r):
                d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=c)
    shape(b, r, outline or fill)
    if outline:
        shape([b[0] + width, b[1] + width, b[2] - width, b[3] - width], r - width, fill)


class View:
    def __init__(self, kind):
        self.kind, self.w, self.h = kind, W, HT if kind == 'top' else HS
        base = np.zeros((self.h, W, 3)) + (TOPC if kind == 'top' else LIGHT)
        if kind == 'top':      # nose and tail boom tops are close to the side colour
            x = X1 - np.arange(W) / PPM
            f = (.25 + .75 * np.clip((3.3 - x) / .5, 0, 1) * np.clip((x + 3.4) / .6, 0, 1))[None, :, None]
            base = np.array(LIGHT) * (1 - f) + np.array(TOPC) * f + base * 0
        if kind != 'top':      # darker upper surfaces fade into the light sides
            z = ZH - np.arange(self.h) / PPM
            f = np.clip((z - 2.25) / .30, 0, 1)[:, None, None]
            base = base * (1 - f) + np.array(TOPC) * f
        n = 17 * noise(W, self.h, 330) + 14 * noise(W, self.h, 90) + 9 * noise(W, self.h, 24) + 3 * noise(W, self.h, 5)
        streak = noise(W, self.h // 8, 6)
        streak = np.asarray(Image.fromarray(((streak + .5) * 255).astype('uint8')).resize((W, self.h), Image.BICUBIC)).astype(float) / 255 - .5
        self.col = Image.fromarray(np.clip(base + (n + 5 * streak)[:, :, None], 0, 255).astype('uint8'))
        self.hgt = Image.new('L', (W, self.h), 200)
        self.dc, self.dh = ImageDraw.Draw(self.col), ImageDraw.Draw(self.hgt)

    def p(self, x, v):
        u = (x - X0) if self.kind == 'right' else (X1 - x)
        return u * PPM, (YH - v if self.kind == 'top' else ZH - v) * PPM

    def line(self, pts, rivets=True, w=3):
        q = [self.p(*a) for a in pts]
        self.dc.line(q, fill=LINE, width=w)
        self.dh.line(q, fill=90, width=w + 1)
        if rivets:
            for (ax, ay), (bx, by) in zip(q, q[1:]):
                L = np.hypot(bx - ax, by - ay)
                if L < 30:
                    continue
                nx, ny = -(by - ay) / L * 9, (bx - ax) / L * 9
                for t in np.arange(10, L - 5, 19):
                    cx, cy = ax + (bx - ax) * t / L + nx, ay + (by - ay) * t / L + ny
                    self.dc.ellipse([cx - 2, cy - 2, cx + 2, cy + 2], fill=(104, 111, 114))
                    self.dh.ellipse([cx - 2, cy - 2, cx + 2, cy + 2], fill=250)

    def rect(self, xa, xb, za, zb, **k):
        self.line([(xa, za), (xb, za), (xb, zb), (xa, zb), (xa, za)], **k)

    def fill(self, xa, xb, za, zb, c=DARK, r=10, frame=True):
        (a, b), (d, e) = self.p(xa, za), self.p(xb, zb)
        bx = [min(a, d), min(b, e), max(a, d), max(b, e)]
        if frame:
            f = [bx[0] - 12, bx[1] - 12, bx[2] + 12, bx[3] + 12]
            rrect(self.dc, f, r + 8, fill=(146, 151, 153), outline=LINE, width=3)
            rrect(self.dh, f, r + 8, fill=250)
        rrect(self.dc, bx, r, fill=c)
        rrect(self.dh, bx, r, fill=20)

    def text(self, s, x, z, h, c=MARK, rot=0, name='arialbd.ttf'):
        f = font(int(h * PPM * 1.38), name)
        x0, y0, x1, y1 = f.getbbox(s)
        im = Image.new('L', (x1 - x0 + 8, y1 - y0 + 8), 0)
        ImageDraw.Draw(im).text((4 - x0, 4 - y0), s, font=f, fill=225)
        if rot:
            im = im.rotate(rot if self.kind == 'left' else -rot, expand=True)
        u, v = self.p(x, z)
        self.col.paste(Image.new('RGB', im.size, c), (int(u - im.width / 2), int(v - im.height / 2)), im)

    def star(self, x, z, r):
        u, v = self.p(x, z)
        R = r * PPM
        bg = (150, 157, 161)
        self.dc.rectangle([u - 2 * R, v - .30 * R, u + 2 * R, v + .30 * R], fill=MARK)
        self.dc.rectangle([u - 1.9 * R, v - .17 * R, u + 1.9 * R, v + .17 * R], fill=bg)
        self.dc.rectangle([u - 1.9 * R, v - .05 * R, u + 1.9 * R, v + .05 * R], fill=MARK)
        self.dc.ellipse([u - R * 1.06, v - R * 1.06, u + R * 1.06, v + R * 1.06], fill=bg)
        self.dc.ellipse([u - R, v - R, u + R, v + R], fill=MARK)
        pts = []
        for i in range(10):
            a, q = -np.pi / 2 + i * np.pi / 5, R * (.97 if i % 2 == 0 else .37)
            pts.append((u + q * np.cos(a), v + q * np.sin(a)))
        self.dc.polygon(pts, fill=bg)


def bx(x):                     # the tail boom is 4.8% shorter than the line drawing (see build_venom.py)
    return x if x > -3 else -3 + (x + 3) * .952


def side(kind):
    v = View(kind)
    # nose
    v.line([(4.42, 1.50), (4.36, .86)])
    v.line([(4.42, 1.36), (3.45, 1.52)])
    v.line([(3.95, 1.66), (3.80, 1.36)])
    v.line([(3.42, 1.72), (3.36, .60)])
    # cockpit door and the plug behind it
    v.line([(3.30, 1.26), (3.26, .70), (2.30, .70), (2.30, 2.20), (2.80, 2.20), (3.22, 1.32), (3.30, 1.26)])
    v.line([(3.26, .98), (2.30, .98)])
    v.fill(2.42, 2.54, 1.18, 1.23, (60, 64, 67), 4, False)
    v.line([(1.74, .66), (1.74, 2.24)])
    v.line([(1.24, .66), (1.24, 2.24)])
    v.line([(1.74, 1.16), (1.24, 1.16)])
    v.rect(1.84, 2.18, 1.40, 1.95)
    v.fill(1.92, 2.12, .84, 1.06, DARK, 14)
    v.fill(2.60, 3.12, 1.16, 1.19, (160, 163, 158), 4, False)
    # roof edge, floor line, lower panels
    v.line([(2.8, 2.28), (-1.6, 2.28)])
    v.line([(3.3, .64), (-2.7, .68)])
    for x in (.6, -.1, -1.0):
        v.line([(x, .48), (x, .66)])
    # the open sliding door carries the number (drawn over the rear cabin)
    v.rect(-1.08, -3.10, .78, 2.12)
    v.line([(-1.99, .78), (-1.99, 2.12)])
    v.rect(-1.16, -1.95, 1.30, 2.04, rivets=False)
    v.rect(-2.03, -2.96, 1.30, 2.04, rivets=False)
    v.text('32', -2.0, 1.03, .30, (92, 114, 140))
    v.text('32', 2.02, 1.23, .16, (92, 114, 140))
    # roof fairing and pylon
    v.line([(1.45, 2.52), (1.45, 2.80)])
    v.line([(-.08, 2.72), (-.08, 3.58)])
    v.line([(-.08, 3.23), (-1.15, 3.21)])
    v.rect(.15, .45, 2.95, 3.2)
    v.rect(-.35, -.72, 2.88, 3.13)
    v.fill(-.50, -.76, 2.90, 3.16, (84, 90, 93), 6)
    v.rect(-1.5, -1.95, 2.8, 3.08)
    # engine nacelle
    for x in (-.42, -1.03, -2.45):
        v.line([(x, 1.92), (x, 2.84)])
    v.line([(-1.03, 2.28), (-2.45, 2.22)])
    for x in (-1.2, -1.4, -2.0, -2.2):
        v.fill(x - .05, x + .05, 2.56, 2.58, (70, 75, 78), 1, False)
    # tail boom
    v.rect(-3.75, -4.15, 1.05, 1.40)
    v.line([(-2.9, 1.70), (bx(-8.6), 1.70)])
    for x in (-4.4, -5.9, -7.0):
        v.line([(bx(x), .85), (bx(x), 1.70)])
    v.star(-3.86 if kind == 'left' else -3.9, 1.46, .13)
    v.text('MARINES', -4.98, 1.40, .26)
    v.fill(-6.52, -6.82, 1.12, 1.36, (92, 96, 98), 4, False)
    # fin
    v.line([(bx(-7.8), 1.80), (bx(-8.85), 1.52)])
    v.line([(-7.85, 1.87), (-8.65, 2.76)])
    v.text('UH-1Y', -8.10, 2.10, .10, rot=-22)
    v.text('168500', -8.04, 1.90, .085, rot=-22)
    u, w = v.p(-8.05, 1.60)
    v.dc.ellipse([u - 26, w - 26, u + 26, w + 26], outline=(120, 70, 66), width=8)
    return v


def top():
    v = View('top')
    for s in (1, -1):
        v.line([(3.45, 0), (3.52, s * .45), (3.36, s * .95)])
        v.line([(4.42, s * .02), (4.30, s * .50)])
        v.line([(4.15, s * .30), (3.55, s * .34)])
        v.line([(2.80, s * .12), (2.80, s * .95)])
        v.line([(2.80, s * .92), (-1.6, s * .98)])
        for x in (1.74, 1.24):
            v.line([(x, s * .75), (x, s * 1.1)])
        v.line([(bx(-7.05), s * .3), (bx(-7.2), s * 1.5)])
        v.line([(bx(-7.6), s * .3), (bx(-7.6), s * 1.5)])
        for x in (-.42, -1.03, -2.45):
            v.line([(x, s * .3), (x, s * 1.1)])
        # green-tinted roof windows
        v.fill(2.70, 2.22, s * .30, s * .78, (58, 92, 82), 20)
    v.line([(4.15, -.30), (4.15, .30)])
    for x in (-3.6, -4.6, -5.6, -6.6):
        v.line([(x, -.1), (x, .1)], rivets=False)
    return v


views = [side('left'), side('right'), top()]
col, hgt = Image.new('RGB', (W, H)), Image.new('L', (W, H))
for v, y in zip(views, (0, HS, 2 * HS)):
    col.paste(v.col, (0, y))
    hgt.paste(v.hgt, (0, y))
col.save(OUT + '/venom_skin.jpg', quality=90)
hgt.filter(ImageFilter.GaussianBlur(1)).save(OUT + '/venom_height.jpg', quality=88)
print(W, H)
