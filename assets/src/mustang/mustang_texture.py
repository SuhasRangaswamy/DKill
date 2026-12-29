"""Paints the skin of P-51D "Pauline" (6N-C, 505th Fighter Squadron, 339th Fighter Group), after photos of a scale model.

    python mustang_texture.py OUT.png      (needs Pillow and numpy)
"""
import math
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont
import atlas as A

SERIAL = ('472', '437')                 # 44-72437: fin, rudder
P, rng = A.PPM, np.random.RandomState(5)
OD, BLACK, NAVY, WHITE, RED = (74, 76, 56), (24, 25, 26), (26, 34, 66), (232, 233, 230), (190, 30, 28)
LINE = (112, 116, 120)


def noise(cell):
    n = A.SIZE // cell + 3
    im = Image.fromarray((rng.rand(n, n) * 255).astype('uint8')).resize((A.SIZE + 2 * cell,) * 2, Image.BICUBIC)
    return np.asarray(im.crop((cell, cell, cell + A.SIZE, cell + A.SIZE))).astype(np.float32) / 255 - .5


base = 172 + 15 * noise(400) + 10 * noise(110) + 6 * noise(24) + 4 * noise(4)
img = Image.fromarray(np.clip(np.stack([base - 1, base + 2, base + 5], -1), 0, 255).astype('uint8'))
d = ImageDraw.Draw(img)


def font(px, *names):
    for n in names:
        try:
            return ImageFont.truetype('C:/Windows/Fonts/' + n, px)
        except OSError:
            pass
    raise SystemExit('no font: ' + ', '.join(names))


def poly(v, pts, c): d.polygon([v(*p) for p in pts], fill=c)


def line(v, pts, w=2, c=LINE, rivets=True):
    q = [v(*p) for p in pts]
    d.line(q, fill=c, width=w)
    if rivets:
        for (ax, ay), (bx, by) in zip(q, q[1:]):
            L = math.hypot(bx - ax, by - ay)
            if L < 24:
                continue
            nx, ny = -(by - ay) / L * 6, (bx - ax) / L * 6
            for t in np.arange(6, L - 3, 11):
                x, y = ax + (bx - ax) * t / L + nx, ay + (by - ay) * t / L + ny
                d.point([(x, y), (x + 1, y)], fill=(142, 146, 150))


def tint(v, a, b, k):
    """Bare-metal sheets differ slightly in tone."""
    (x0, y0), (x1, y1) = v(*a), v(*b)
    box = tuple(int(q) for q in (min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1)))
    img.paste(Image.eval(img.crop(box), lambda p: max(0, min(255, int(p * k)))), box)


def star(cx, cy, r, rot=0, bars=True):
    """US national insignia: white star on a blue disc with white bars. rot turns it for the wings."""
    def T(x, y):
        c, s = math.cos(rot), math.sin(rot)
        return cx + x * c - y * s, cy + x * s + y * c
    e = r / 8
    if bars:
        for sx in (-1, 1):
            d.polygon([T(sx * .5 * r, -.25 * r - e), T(sx * (2 * r + e), -.25 * r - e), T(sx * (2 * r + e), .25 * r + e), T(sx * .5 * r, .25 * r + e)], fill=NAVY)
            d.polygon([T(sx * .5 * r, -.25 * r), T(sx * 2 * r, -.25 * r), T(sx * 2 * r, .25 * r), T(sx * .5 * r, .25 * r)], fill=WHITE)
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=NAVY)
    pts = []
    for i in range(10):
        a, q = -math.pi / 2 + i * math.pi / 5, r * (.99 if i % 2 == 0 else .378)
        pts.append(T(q * math.cos(a), q * math.sin(a)))
    d.polygon(pts, fill=WHITE)


def label(t, cx, cy, h, c, names, stroke=0, squeeze=1.0, rot=0):
    f = font(int(h * 1.6), *names)
    m = Image.new('L', (int(h * 1.6 * len(t)) + 80, int(h * 3)), 0)
    ImageDraw.Draw(m).text((40, h * .5), t, font=f, fill=255, stroke_width=stroke)
    m = m.crop(m.getbbox())
    m = m.resize((max(1, int(m.width * h / m.height * squeeze)), int(h)), Image.LANCZOS)
    if rot:
        m = m.rotate(rot, expand=True, resample=Image.BICUBIC)
    img.paste(Image.new('RGB', m.size, c), (int(cx - m.width / 2), int(cy - m.height / 2)), m)


BLOCK, SCRIPT = ('bahnschrift.ttf', 'arialbd.ttf'), ('BRUSHSCI.TTF', 'segoescb.ttf', 'segoesc.ttf', 'ariali.ttf')

for side, V in (('L', A.left), ('R', A.right)):
    for s0, s1, z0, z1, k in ((1.0, 2.6, -.12, -.6, 1.05), (2.6, 3.4, .45, -.6, .96), (4.3, 5.2, .5, -.2, 1.04), (5.2, 6.1, .5, -.6, .97), (6.9, 7.8, .45, -.4, 1.05), (4.1, 5.2, -.7, -1.2, .95)):
        tint(V, (s0, z0), (s1, z1), k)
    for s in (.98, 2.62, 3.42, 4.28, 5.2, 6.1, 6.9, 7.72, 8.35):
        line(V, [(s, .62), (s, -1.2)])
    for z0, z1 in ((.02, .0), (-.32, -.30)):
        line(V, [(.98, z0), (2.62, z1)])
    line(V, [(2.62, .12), (5.2, .14), (8.35, .2)])
    line(V, [(2.62, -.28), (5.2, -.26), (8.0, .02)])
    line(V, [(4.2, -.70), (6.4, -.60)])
    line(V, [(1.6, -.30), (1.6, -.62)])
    line(V, [(5.45, .10), (5.95, .10), (5.95, -.22), (5.45, -.22), (5.45, .10)])
    # fin and rudder
    line(V, [(9.07, 1.7), (9.02, -.05)], 3, (84, 88, 92))
    for z in (.62, .9, 1.18, 1.42):
        line(V, [(8.0, z), (9.75, z)])
    # exhaust stain
    for i in range(26):
        s = 2.3 + i * .05
        x, y = V(s, .06 - i * .006)
        o = Image.new('L', (22, 44), int(46 * (1 - i / 26)))
        img.paste(Image.new('RGB', (22, 44), (88, 84, 80)), (int(x - 11), int(y - 22)), o)
    # olive drab anti-glare panel, checkered nose band
    poly(V, [(.98, .175), (2.5, .215), (3.2, .40), (3.56, .43), (3.56, .8), (.98, .8)], OD)
    for i in range(3):
        for j in range(12):
            c = RED if (i + j) % 2 else WHITE
            poly(V, [(.62 + i * .12, .5 - j * .095), (.62 + (i + 1) * .12, .5 - j * .095), (.62 + (i + 1) * .12, .405 - j * .095), (.62 + i * .12, .405 - j * .095)], c)
    # squadron code, star and aircraft letter
    x, y = V(5.17, .185); label('6N', x, y, .47 * P, BLACK, BLOCK, 3, .92)
    x, y = V(6.43, .15); star(x, y, .335 * P)
    x, y = V(7.42, .165); label('C', x, y, .47 * P, BLACK, BLOCK, 3, .92)
    x, y = V(1.72, -.285); label('Pauline', x, y, .27 * P, (196, 44, 40), SCRIPT, 1, 1.12, 5 if side == 'L' else -3)
    # serial number across fin and rudder; the first half is always nearest the nose on the left side
    a, b = SERIAL if side == 'L' else SERIAL[::-1]
    x, y = V(8.77, .80); label(a, x, y, .19 * P, BLACK, BLOCK, 1, .95)
    x, y = V(9.36, .80); label(b, x, y, .19 * P, BLACK, BLOCK, 1, .95)
    # black tail tip and rudder patch
    poly(V, [(8.4, 1.50), (9.9, 1.50), (9.9, 1.8), (8.4, 1.8)], BLACK)
    poly(V, [(9.45, .98), (9.62, .98), (9.58, 1.36), (9.41, 1.36)], BLACK)
    # small stencils
    x, y = V(5.72, .43); d.ellipse([x - 9, y - 9, x + 9, y + 9], fill=RED)
    for s, z in ((2.2, -.45), (4.7, .36), (6.0, -.35), (4.0, -.5)):
        x, y = V(s, z); d.rectangle([x - 14, y - 2, x + 14, y - 1], fill=(60, 62, 64)); d.rectangle([x - 14, y + 3, x + 8, y + 4], fill=(60, 62, 64))
# victory flags under the windscreen, left side only
for i in range(7):
    for j in range(4):
        x, y = A.left(3.62 + i * .098, .335 - j * .092)
        d.rectangle([x, y, x + 25, y + 23], fill=RED, outline=WHITE)
        d.ellipse([x + 7, y + 6, x + 18, y + 17], fill=WHITE)
        d.rectangle([x + 11, y + 7, x + 13, y + 16], fill=BLACK); d.rectangle([x + 8, y + 10, x + 17, y + 12], fill=BLACK)
x, y = A.left(3.44, .30); d.rectangle([x - 16, y, x + 18, y + 40], fill=(70, 72, 74))
for i in range(6):
    d.rectangle([x - 12, y + 4 + i * 6, x + 13, y + 5 + i * 6], fill=(200, 202, 204))

# spine
poly(A.spine, [(0, -.6), (.98, -.6), (.98, .6), (0, .6)], WHITE)
for i in range(3):
    for j in range(12):
        poly(A.spine, [(.62 + i * .12, -.55 + j * .095), (.62 + (i + 1) * .12, -.55 + j * .095), (.62 + (i + 1) * .12, -.455 + j * .095), (.62 + i * .12, -.455 + j * .095)], RED if (i + j) % 2 else WHITE)
poly(A.spine, [(.98, -.6), (3.56, -.6), (3.56, .6), (.98, .6)], OD)
line(A.spine, [(.98, 0), (3.1, 0)], 3, (52, 54, 40))
for s in (1.6, 2.2, 2.62):
    line(A.spine, [(s, -.5), (s, .5)], 2, (54, 56, 42))
for s in (5.7, 6.1, 6.9, 7.72):
    line(A.spine, [(s, -.5), (s, .5)])


def wing(V, top):
    def le(y): return 2.62 + .073 * abs(y)
    def te(y): return 5.26 - .18 * abs(y)
    def at(y, f): return le(y) + (te(y) - le(y)) * f, y
    for sg in (-1, 1):
        for y0, y1, f0, f1, k in ((.5, 1.7, .1, .5, 1.05), (1.7, 2.8, .1, .72, .96), (2.8, 4.1, .1, .45, 1.04), (4.1, 5.2, .45, .74, .95)):
            (sa, ya), (sb, yb) = at(sg * y0, f0), at(sg * y1, f1)
            tint(V, (sa, ya), (sb, yb), k)
        for f in (.12, .40, .60):
            line(V, [at(sg * .45, f), at(sg * 5.45, f)])
        for y in (.98, 1.75, 2.78, 3.45, 4.1, 4.75, 5.3):
            line(V, [at(sg * y, .02), at(sg * y, .74)])
        line(V, [at(sg * .45, .765), at(sg * 5.28, .765)], 4, (78, 82, 86), False)
        line(V, [at(sg * 2.78, .765), at(sg * 2.78, 1)], 4, (78, 82, 86), False)
        line(V, [at(sg * 5.28, .765), at(sg * 5.28, 1)], 4, (78, 82, 86), False)
        # gun bay and ammunition doors
        line(V, [at(sg * 2.05, .17), at(sg * 2.70, .17), at(sg * 2.70, .55), at(sg * 2.05, .55), at(sg * 2.05, .17)], 3)
        # black tips
        poly(V, [(2.2, sg * 5.48), (5.3, sg * 5.48), (5.3, sg * 5.75), (2.2, sg * 5.75)], BLACK)
        if top:
            for f0, f1 in ((.80, .985),):       # red walkway limits on the flaps
                line(V, [at(sg * .56, f0), at(sg * .98, f0 + .005), at(sg * .98, f1), at(sg * .56, f1)], 8, RED, False)
            x, y = V(*at(sg * 1.62, .50)); d.ellipse([x - 13, y - 13, x + 13, y + 13], fill=RED); line(V, [at(sg * 1.48, .56), at(sg * 1.80, .56)], 2, RED, False)
            x, y = V(*at(sg * 1.35, .36)); d.ellipse([x - 9, y - 9, x + 9, y + 9], fill=BLACK); d.rectangle([x - 1, y - 6, x + 1, y + 6], fill=WHITE)
            for y0 in (2.1, 2.9):
                x, y = V(*at(sg * y0, .45)); d.line([x - 24, y, x + 24, y], fill=(70, 72, 76), width=3); d.line([x, y - 12, x, y + 12], fill=(70, 72, 76), width=3)
        else:
            line(V, [at(sg * .98, .80), at(sg * .98, .985)], 9, RED, False)
            for i in range(3):
                x, y = V(*at(sg * 5.12, .28 + i * .11)); d.ellipse([x - 12, y - 12, x + 12, y + 12], outline=(60, 60, 60), fill=((170, 40, 36), (52, 110, 70), (186, 130, 40))[i])
            for i in range(3):
                x, y = V(*at(sg * (2.2 + i * .2), .33)); d.rectangle([x - 10, y - 22, x + 10, y + 22], fill=(58, 60, 62))
    s, y = at(3.95 if top else -3.95, .40)
    x, v = V(s, y); star(x, v, .47 * P)


wing(A.wing_top, True)
wing(A.wing_bottom, False)
for V in (A.stab_top, A.stab_bottom):
    for sg in (-1, 1):
        line(V, [(8.72, sg * .15), (8.72, sg * 1.98)], 4, (78, 82, 86), False)
        for y in (.5, 1.0, 1.5):
            line(V, [(7.9, sg * y), (8.72, sg * y)])
        line(V, [(8.3, sg * .15), (8.42, sg * 1.9)])
        poly(V, [(7.6, sg * 1.84), (9.2, sg * 1.84), (9.2, sg * 2.1), (7.6, sg * 2.1)], BLACK)
img.save(sys.argv[1])
