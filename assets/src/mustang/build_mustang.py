"""Builds the P-51D Mustang "Pauline" and exports the game model.

    python assets/src/mustang/mustang_texture.py assets/src/mustang/mustang_skin.png
    blender --background --factory-startup --python assets/src/mustang/build_mustang.py -- assets/models/mustang.glb [PREVIEW_DIR]

Proportions follow published P-51D dimensions (length 9.83 m, span 11.28 m, propeller 3.4 m) and photos of a scale model.
Metres, nose +X, left +Y. s below is the distance behind the spinner tip; x = 3.4 - s, thrust line at z = 0.
Nodes: body, tub (simple cockpit), prop, gear_L, gear_R, gear_T (legs, each pivoted where it
folds), blades, doors (inner doors and open wells, shown while the gear is out), flap_L, flap_R.
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.dirname(HERE)]
import atlas as A
from kit import Mesh, bake_ao, export, lin, material, split_long, studio, tris

args = sys.argv[sys.argv.index('--') + 1:]
OUT, PREVIEW = os.path.abspath(args[0]), os.path.abspath(args[1]) if len(args) > 1 else None
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
X = lambda s: 3.4 - s
skin = bpy.data.images.load(os.path.join(HERE, 'mustang_skin.png'))
PAINT = material('paint', .36, .62, image=skin)
PARTS = material('parts', .5, .1)
METAL = material('metal', .34, .7)
GLASS = material('canopy_glass', .04, 0, vcol=False, alpha=.16, color=(.80, .88, .90, 1))

ALU, BLK, RUB, STEEL, GRN, DARK = 0xb0b4b8, 0x111213, 0x17171a, 0x8c9094, 0x5d6b41, 0x070808


def lerp(a, b, t): return a + (b - a) * t


def table(rows, s):
    """Smooth (monotone-ish cubic) lookup in a table of stations."""
    if s <= rows[0][0]:
        return rows[0][1:]
    for i in range(len(rows) - 1):
        a, b = rows[i], rows[i + 1]
        if s <= b[0]:
            h = b[0] - a[0]
            t = (s - a[0]) / h
            p, q = rows[max(i - 1, 0)], rows[min(i + 2, len(rows) - 1)]
            out = []
            for k in range(1, len(a)):
                m0 = (b[k] - p[k]) / (b[0] - p[0])
                m1 = (q[k] - a[k]) / (q[0] - a[0])
                d = (b[k] - a[k]) / h
                lim = lambda m: 0 if m * d <= 0 else max(-3 * abs(d), min(3 * abs(d), m))
                m0, m1 = lim(m0), lim(m1)
                out.append((2 * t ** 3 - 3 * t * t + 1) * a[k] + (t ** 3 - 2 * t * t + t) * h * m0 + (3 * t * t - 2 * t ** 3) * b[k] + (t ** 3 - t * t) * h * m1)
            return out
    return rows[-1][1:]


# --- fuselage: s, top, bottom, half width, height of the widest point, upper and lower squareness
FUS = [(.62, .385, -.385, .385, 0, 2, 2), (.80, .425, -.445, .405, -.01, 2.1, 2.1), (1.2, .465, -.545, .425, -.02, 2.25, 2.3), (1.8, .50, -.62, .438, -.04, 2.35, 2.5),
       (2.6, .53, -.665, .445, -.06, 2.4, 2.7), (3.2, .555, -.69, .445, -.06, 2.4, 2.8), (3.8, .575, -.70, .443, -.05, 2.4, 2.8), (4.6, .59, -.70, .435, -.04, 2.35, 2.7),
       (5.4, .585, -.655, .405, -.01, 2.25, 2.5), (6.2, .535, -.535, .345, .03, 2.15, 2.3), (7.1, .455, -.355, .258, .07, 2.05, 2.1), (8.0, .385, -.17, .168, .12, 2, 2), (8.8, .33, -.03, .085, .16, 2, 2),
       (9.15, .29, .05, .035, .17, 2, 2)]


def ring(s, n=40, grow=0.0):
    top, bot, hw, zw, nu, nl = table(FUS, s)
    out = []
    for i in range(n):
        a = math.tau * (i + .5) / n
        c, q = math.cos(a), math.sin(a)
        e = nu if q > 0 else nl
        y = math.copysign(abs(c) ** (2 / e), c) * (hw + grow)
        z = zw + math.copysign(abs(q) ** (2 / e), q) * ((top - zw if q > 0 else zw - bot) + grow)
        out.append(Vector((X(s), y, z)))
    return out


def half_width(s, z):
    top, bot, hw, zw, nu, nl = table(FUS, s)
    r, e = ((z - zw) / (top - zw), nu) if z > zw else ((zw - z) / (zw - bot), nl)
    return hw * max(0, 1 - min(1, abs(r)) ** e) ** (1 / e)


SILL, C0, C1 = .47, 3.16, 5.30                    # cockpit opening
body = Mesh('fuselage', PAINT, 50)
st = sorted({.62 + i * .1 for i in range(86)} | {C0, C1, 9.15})
st = [s for s in st if s <= 9.15]
faces = body.loft([ring(s, 56) for s in st], 0xffffff, cap1=True)
gone = [f for f in faces if X(C1) < f.calc_center_median().x < X(C0) and f.calc_center_median().z > SILL]
import bmesh
bmesh.ops.delete(body.bm, geom=gone, context='FACES')

# air intake lip under the spinner and the radiator scoop
def duct(m, rows, n=20, col=0xffffff, flat=2.6):
    rings = []
    for s, top, bot, hw in rows:
        zc, hh = (top + bot) / 2, (top - bot) / 2
        rings.append([Vector((X(s), math.copysign(abs(math.cos(a)) ** (2 / flat), math.cos(a)) * hw, zc + math.copysign(abs(math.sin(a)) ** (2 / flat), math.sin(a)) * hh)) for a in (math.tau * (i + .5) / n for i in range(n))])
    return m.loft(rings, col)


duct(body, [(.60, -.30, -.50, .15), (.70, -.28, -.525, .175), (1.1, -.28, -.57, .20), (1.7, -.28, -.625, .22), (2.4, -.3, -.62, .20)], 20)
SCOOP = [(4.02, -.735, -1.02, .285), (4.10, -.70, -1.055, .312), (4.45, -.60, -1.105, .325), (4.9, -.5, -1.115, .325), (5.4, -.4, -1.035, .305), (5.9, -.3, -.90, .28), (6.30, -.2, -.765, .25), (6.42, -.62, -.735, .235)]
duct(body, SCOOP[:-1], 26)
inner = Mesh('ducts', PARTS)
duct(inner, [(4.02, -.735, -1.02, .285), (4.12, -.75, -1.0, .27), (4.5, -.74, -1.0, .25)], 26, DARK)
inner.box((.02, .5, .3), (X(4.5), 0, -.87), DARK)
duct(inner, [(.60, -.30, -.50, .15), (.68, -.32, -.48, .13), (.95, -.33, -.47, .11)], 20, DARK)
inner.box((.02, .24, .18), (X(.94), 0, -.4), DARK)
inner.box((.02, .42, .30), (X(6.28), 0, -.56), DARK)
# open radiator exit flap
body.box((.52, .44, .022), (X(6.50), 0, -.80), 0xffffff, (0, math.radians(-13), 0), .006)

# --- wing
def foil(t, n=22, camber=.014):
    """NAA laminar-style section: (fraction of chord, half-thickness line) going round from the trailing edge over the top."""
    def th(x): return t * (1.18 * math.sqrt(x) * (1 - x) ** .9 * (1 + .9 * x) * .62 + .012 * (1 - x) * x)
    xs = [(1 - math.cos(math.pi * i / n)) / 2 for i in range(n + 1)]
    k = t / 2 / max(th(x) for x in xs)
    cam = lambda x: camber * 4 * x * (1 - x)
    up = [(x, cam(x) + th(x) * k) for x in reversed(xs)]
    lo = [(x, cam(x) - th(x) * k) for x in xs[1:-1]]
    return up + lo


def wing_le(y): y = abs(y); return 2.62 + .073 * y - max(0, 1.12 - y) ** 1.5 * .42
def wing_te(y): return 5.26 - .18 * abs(y)
def wing_z(y): return -.52 + math.tan(math.radians(5)) * abs(y)


HINGE = .765
TIP = [(5.45, 1, 1), (5.56, .985, .93), (5.62, .95, .72), (5.64, .90, .35)]


def wing_ring(y, cut=None, chord=1.0, thick=1.0):
    le, te = wing_le(y), wing_te(y)
    mid = le + (te - le) * .45
    le, te = mid + (le - mid) * chord, mid + (te - mid) * chord
    t = lerp(.155, .115, min(1, abs(y) / 5.6)) * thick
    out = []
    for f, h in foil(t):
        if cut:
            f = min(f, cut)
        out.append(Vector((X(le + (te - le) * f), y, wing_z(y) + (h + .012 * (.5 - f)) * (te - le))))
    return out


wings = Mesh('wing', PAINT, 40)
FL0, FL1 = .50, 2.76
for sg in (1, -1):
    ys = [.33, .44, FL0]                                  # nothing inside the fuselage: the cockpit is there
    wings.loft([wing_ring(sg * y) for y in ys], 0xffffff)
    ys = [FL0, .7, .9, 1.12, 1.5, 1.9, 2.3, FL1]
    wings.loft([wing_ring(sg * y, HINGE) for y in ys], 0xffffff, cap0=True, cap1=True)
    ys = [FL1, 3.2, 3.8, 4.4, 5.0, 5.3]
    wings.loft([wing_ring(sg * y) for y in ys] + [wing_ring(sg * y, None, c, t) for y, c, t in TIP], 0xffffff, cap0=True, cap1=True)


def flap(name, sg):
    """Origin on the hinge line, so the game can lower it."""
    m = Mesh(name, PAINT, 40)
    rings = []
    for y in (FL0 + .015, 1.2, 2.0, FL1 - .015):
        le, te, r = wing_le(y), wing_te(y), []
        t = lerp(.155, .115, y / 5.6)
        pts = [p for p in foil(t) if p[0] >= HINGE]
        up = [p for p in pts if p[1] >= .003 or p[0] > .999]
        for f, h in pts:
            r.append(Vector((X(le + (te - le) * f), sg * y, wing_z(y) + (h + .012 * (.5 - f)) * (te - le))))
        hx = X(le + (te - le) * (HINGE - .015))
        zs = [p.z for p in r]
        r.append(Vector((hx, sg * y, (max(zs) + min(zs)) / 2)))
        rings.append(r)
    m.loft(rings, 0xffffff, cap0=True, cap1=True)
    return m


def hinge_point(y, sg):
    le, te = wing_le(y), wing_te(y)
    return Vector((X(le + (te - le) * HINGE), sg * y, wing_z(y) + .0))


# --- tail
def slab(m, outline, thick, axis, n=16):
    """Tapered symmetric surface. outline: rows of (span, s of leading edge, s of trailing edge)."""
    rings = []
    for q, le, te in outline:
        c, r = te - le, []
        for f, h in foil(thick(q), n, 0):
            s, off = le + c * f, h * c
            r.append(Vector((X(s), off, q)) if axis == 'z' else Vector((X(s), q, .40 + off)))
        rings.append(r)
    m.loft(rings, 0xffffff, cap0=True, cap1=True)


tail = Mesh('tail', PAINT, 45)
slab(tail, [(-.02, 9.0, 9.22), (.06, 8.85, 9.55), (.18, 8.3, 9.74), (.34, 7.95, 9.815), (.50, 8.06, 9.83), (.8, 8.25, 9.80), (1.1, 8.43, 9.72), (1.38, 8.59, 9.63), (1.52, 8.68, 9.56), (1.60, 8.80, 9.46), (1.635, 8.98, 9.28)],
     lambda q: lerp(.10, .07, max(0, q) / 1.6), 'z')
# dorsal fillet
fil = []
for s, h, w in ((6.65, .505, .02), (7.1, .53, .035), (7.6, .60, .05), (8.0, .72, .06), (8.3, .90, .055)):
    zb = table(FUS, s)[0] - .05
    fil.append([Vector((X(s), -w, zb)), Vector((X(s), -w * .5, lerp(zb, h, .8))), Vector((X(s), 0, h)), Vector((X(s), w * .5, lerp(zb, h, .8))), Vector((X(s), w, zb))])
tail.loft(fil, 0xffffff, close=False)
stab = Mesh('stab', PAINT, 40)
slab(stab, [(y * sg, le, te) for sg in (-1,) for y, le, te in ((2.0, 8.45, 8.92), (1.985, 8.38, 8.955), (1.93, 8.31, 8.98), (1.6, 8.24, 9.02), (.8, 8.09, 9.08), (.05, 7.95, 9.12))]
     + [(y, le, te) for y, le, te in ((.05, 7.95, 9.12), (.8, 8.09, 9.08), (1.6, 8.24, 9.02), (1.93, 8.31, 8.98), (1.985, 8.38, 8.955), (2.0, 8.45, 8.92))], lambda q: .09, 'y')

# --- fittings
parts, metal = Mesh('fittings', PARTS), Mesh('fittings_metal', METAL)
for sg in (1, -1):                               # exhaust stacks and their shroud
    for i in range(6):
        s = 1.20 + i * .205
        w = half_width(s, .11)
        parts.tube([(X(s - .02), sg * (w - .03), .118), (X(s + .03), sg * (w + .035), .112), (X(s + .13), sg * (w + .075), .10)], [.045, .043, .036], 0x1b1917, 10, flat=.75)
    n = [(X(s), sg * (half_width(s, .175) + .012), .172) for s in (1.08, 1.3, 1.7, 2.1, 2.42)]
    parts.tube(n, .022, 0x1a1b1b, 6)
    n = [(X(s), sg * (half_width(s, .05) + .006), .048) for s in (1.08, 1.3, 1.7, 2.1, 2.42)]
    parts.tube(n, .014, 0x1a1b1b, 6)
    for i, y in enumerate((2.20, 2.42, 2.64)):       # six .50 calibre guns
        z = wing_z(y) + .012
        x0 = X(wing_le(y))
        parts.cyl((x0 - .10, sg * y, z), (x0 + .035, sg * y, z), .034, 0x2a2b2d, .030)
        parts.cyl((x0 + .02, sg * y, z), (x0 + .085, sg * y, z), .019, 0x131415)
        parts.cyl((x0 + .0855, sg * y, z), (x0 + .087, sg * y, z), .010, 0x000000)
    # drop tanks on short pylons
    ty, tz = 2.42, -.86
    r0 = .27
    prof = [(0, .0), (.03, .30), (.10, .55), (.24, .84), (.40, .98), (.52, 1), (.66, .93), (.80, .74), (.92, .42), (.98, .17), (1, 0.0)]
    rings = [[Vector((X(2.72 + 2.05 * f), sg * ty + r0 * q * math.cos(a), tz + r0 * q * math.sin(a))) for a in (math.tau * i / 22 for i in range(22))] for f, q in [(f, max(q, .004)) for f, q in prof]]
    metal.loft(rings, ALU)
    metal.tube([(X(2.72 + 2.05 * .47), sg * ty + (r0 + .004) * math.cos(a), tz + (r0 + .004) * math.sin(a)) for a in (math.tau * i / 28 for i in range(29))], .008, 0x9a9ea2, 5)
    parts.ball((X(2.86), sg * ty + sg * .02, tz + .118), (.028, .035, .03), 0xb01c18, 10)
    metal.box((.72, .07, .22), (X(3.62), sg * ty, -.50), ALU, bevel=.02)
    for s in (3.42, 3.82):
        parts.cyl((X(s), sg * (ty - .10), -.47), (X(s), sg * (ty - .13), -.64), .010, 0x505458, n=6)
        parts.cyl((X(s), sg * (ty + .10), -.45), (X(s), sg * (ty + .13), -.64), .010, 0x505458, n=6)
    # navigation lights
    parts.ball((X(3.32), sg * 5.60, wing_z(5.6) + .012), (.05, .03, .022), 0xa01010 if sg > 0 else 0x0c6a2c, 10)
parts.cyl((X(3.1), -4.62, wing_z(4.62) - .13), (X(2.72), -4.62, wing_z(4.62) - .13), .012, 0x55595c, n=8)   # pitot head
parts.box((.14, .014, .12), (X(3.16), -4.62, wing_z(4.62) - .08), 0x9ba0a4)
parts.cyl((X(6.05), 0, .52), (X(6.10), 0, .86), .016, 0x9a9fa3, .010, 8)                                  # aerial mast
parts.cyl((X(5.9), 0, -.55), (X(5.9), 0, -.60), .05, 0x3a3c3e)

# --- canopy: flat armoured windscreen, curved side panes, bubble hood
glass = Mesh('canopy_glass', GLASS, 50)
frame = Mesh('canopy_frame', METAL)
F_B0, F_B1 = Vector((X(3.08), .205, .545)), Vector((X(3.60), .185, .955))       # front pane, left edge bottom and top
BOW = [(.435, .45), (.432, .56), (.405, .70), (.352, .83), (.275, .925), (.185, .975), (.09, .995), (0, 1.0)]
sB = 3.74
bow = [Vector((X(sB + (.12 * (1 - (z - .45) / .55))), y, z)) for y, z in BOW]
m1 = lambda v: Vector((v.x, -v.y, v.z))
glass.raw([F_B0, F_B1, m1(F_B1), m1(F_B0)], [(0, 1, 2, 3)])
side = [Vector((X(3.02), .30, .53)), Vector((X(3.25), .385, .50)), Vector((X(3.5), .425, .47))]
for f in (lambda v: v, m1):
    lo = [f(v) for v in (F_B0, side[0], side[1], side[2], bow[0])]
    edge = [f(F_B0.lerp(F_B1, t)) for t in (0, .25, .5, .75, 1)]
    bw = [f(v) for v in bow]
    rings = []
    for i in range(9):                         # ruled surface between the front pane edge and the bow, bulged outwards
        t, r = i / 8, []
        for j in range(8):
            u = j / 7
            a = F_B0.lerp(F_B1, u)
            k = u * (len(bow) - 3)
            b = bow[int(k)].lerp(bow[min(int(k) + 1, len(bow) - 1)], k - int(k))
            p = a.lerp(b, t)
            p.y += .05 * math.sin(math.pi * t) * (1 - u * .4)
            p.z -= .03 * math.sin(math.pi * t) * (1 - u)
            r.append(f(p))
        rings.append(r)
    glass.loft(rings, 0xffffff, close=False)
    frame.tube([f(F_B0), f(F_B1)], .015, ALU, 6)
    frame.tube([r[0] for r in rings], .015, ALU, 6)
roof = [F_B1, (F_B1 + bow[5]) / 2, bow[5]]
glass.raw([F_B1, m1(F_B1), m1(bow[5]), Vector((bow[7].x, 0, bow[7].z)), bow[5]], [(0, 1, 2, 3, 4)])
frame.tube([F_B0, m1(F_B0)], .016, ALU, 6)
frame.tube([F_B1, m1(F_B1)], .015, ALU, 6)
hoop = bow + [m1(v) for v in reversed(bow[:-1])]
frame.tube([v + Vector((.004, 0, 0)) for v in hoop], .021, ALU, 6)
HOOD = [(sB, 1.0, .435, .45), (4.0, 1.065, .442, .46), (4.35, 1.10, .445, .47), (4.75, 1.065, .43, .475), (5.1, .975, .385, .475), (5.4, .85, .31, .475), (5.6, .73, .21, .48), (5.74, .60, .08, .50)]
rings = []
for i in range(20):
    s = lerp(sB, 5.74, i / 19)
    top, hw, z0 = table(HOOD, s)
    r = []
    for j in range(25):
        a = math.pi * j / 24
        c, q = math.cos(a), math.sin(a)
        r.append(Vector((X(s + .12 * (1 - q) * (1 - i / 19)), math.copysign(abs(c) ** (2 / 2.35), c) * hw, z0 + (abs(q) ** (2 / 2.1)) * (top - z0))))
    rings.append(r)
glass.loft(rings, 0xffffff, close=False)
for j in (0, 24):
    frame.tube([r[j] + Vector((0, 0, .012)) for r in rings], .024, ALU, 6)
frame.tube([v + Vector((-.012, 0, 0)) for v in rings[0]], .017, ALU, 6)

# --- cockpit seen from outside
tub = Mesh('tub', PARTS)
tub.box((2.1, .72, .02), (X(4.3), 0, -.28), 0x2c3326)
for sg in (1, -1):
    rows = [[Vector((X(s), sg * (half_width(s, z) - .022), z)) for z in (-.28, -.1, .1, .28, .40, SILL - .01)] for s in (3.2, 3.6, 4.0, 4.4, 4.8, 5.26)]
    tub.loft(rows, GRN, close=False)
    tub.box((.9, .10, .16), (X(4.0), sg * .32, .16), 0x1c1e1c, bevel=.01)
tub.box((.02, .56, .66), (X(3.20), 0, .10), DARK)
tub.box((.02, .56, .72), (X(5.27), 0, .08), GRN)
tub.box((.26, .56, .03), (X(3.36), 0, .535), 0x0f1010, (0, math.radians(4), 0), .01)
tub.box((.03, .64, .34), (X(3.44), 0, .33), 0x141515, bevel=.01)
tub.box((.14, .15, .13), (X(3.38), 0, .625), 0x17181a, bevel=.03)                              # K-14 gunsight
tub.box((.42, .42, .06), (X(4.42), 0, -.08), 0x4a5136, bevel=.015)
tub.box((.05, .40, .66), (X(4.66), 0, .24), 0x4a5136, (0, math.radians(-9), 0), .015)
tub.box((.012, .36, .34), (X(4.78), 0, .62), 0x4d5a3a, (0, math.radians(-6), 0), .004)          # head armour
tub.box((.06, .20, .17), (X(4.735), 0, .72), 0x2a211a, bevel=.025)
tub.box((.34, .30, .24), (X(5.06), 0, .44), 0x131414, bevel=.02)                             # radio and battery
tub.box((.26, .22, .10), (X(5.06), 0, .60), 0x24282a, bevel=.015)
SUIT, HELM = 0x5a4a30, 0x3a281a
px = X(4.38)
tub.ball((px - .02, 0, .30), (.13, .19, .25), SUIT, 16)
tub.ball((px + .015, 0, .70), (.105, .085, .125), HELM, 16)
tub.ball((px + .075, 0, .672), (.05, .062, .075), 0xb98a68, 12)
tub.box((.03, .13, .045), (px + .115, 0, .72), 0x1a2024, bevel=.012)
tub.ball((px + .115, 0, .635), (.045, .05, .055), 0x20241f, 10)
for sg in (1, -1):
    tub.tube([(px, sg * .18, .43), (px + .10, sg * .24, .20), (px + .36, sg * (.10 if sg < 0 else .26), .16)], [.065, .055, .042], SUIT, 8)
    tub.tube([(px + .02, sg * .10, -.0), (px + .42, sg * .15, .07), (px + .62, sg * .13, -.2)], [.09, .08, .06], SUIT, 8)

# --- undercarriage, down
legs = {}


def leg_set(name):
    legs[name] = [Mesh(name + '_parts', PARTS), Mesh(name + '_metal', METAL)]
    return legs[name]


dark, well = leg_set('doors')
AX, AZ, GY = X(2.80), -1.60, 1.80


def wheel(m, at, r, w, tread=True):
    cx, cy, cz = at
    prof = [(-.5, .60), (-.5, .82), (-.40, .95), (-.2, 1), (.2, 1), (.40, .95), (.5, .82), (.5, .60)]
    rings = [[Vector((cx + r * q * math.cos(a), cy + w * f, cz + r * q * math.sin(a))) for a in (math.tau * i / 30 for i in range(30))] for f, q in prof]
    m.loft(rings, RUB)
    if tread:
        for i in range(30):
            a = math.tau * i / 30
            for f in (-.24, 0, .24):
                b = a + (0 if f else .1)
                m.box((.030, w * .2, .012), (cx + r * math.cos(b), cy + w * f, cz + r * math.sin(b)), 0x101012, (0, -b - math.pi / 2, 0))
    for sg in (1, -1):
        gmet.cyl((cx, cy + sg * w * .30, cz), (cx, cy + sg * w * .44, cz), r * .60, 0x9a9ea2, r * .52, 22)
        for i in range(10):
            a = math.tau * i / 10
            m.cyl((cx + r * .36 * math.cos(a), cy + sg * w * .43, cz + r * .36 * math.sin(a)), (cx + r * .36 * math.cos(a), cy + sg * w * .445, cz + r * .36 * math.sin(a)), r * .075, 0x2b2c2e, n=8)
        gmet.cyl((cx, cy + sg * w * .3, cz), (cx, cy + sg * w * .56, cz), r * .16, 0xb8bcc0)


for sg in (1, -1):
    gear, gmet = leg_set('gear_L' if sg > 0 else 'gear_R')
    wheel(gear, (AX, sg * (GY - .02), AZ), .343, .20)
    top = (X(2.93), sg * (GY + .16), wing_z(GY) - .02)
    gmet.cyl(top, (AX - .015, sg * (GY + .15), -1.16), .052, 0x9ea3a7)
    gmet.cyl((AX - .015, sg * (GY + .15), -1.16), (AX, sg * (GY + .145), AZ), .034, 0xd6dade)
    gmet.cyl((AX, sg * (GY + .16), AZ), (AX, sg * (GY - .08), AZ), .03, 0xa4a9ad)
    for a, b in (((-.045, -1.10), (-.17, -1.27)), ((-.17, -1.27), (-.04, -1.47))):          # torque links
        gmet.cyl((AX + a[0], sg * (GY + .15), a[1]), (AX + b[0], sg * (GY + .15), b[1]), .017, 0x9ea3a7, n=8)
    gear.tube([(X(2.96), sg * (GY + .10), -.45), (AX - .07, sg * (GY + .10), -1.0), (AX - .03, sg * (GY + .07), AZ + .1)], .008, 0x111111, 6)
    # leg fairing, outboard
    p = [(X(2.62), -.50), (X(3.16), -.50), (X(3.14), -.95), (X(3.05), -1.42), (X(2.62), -1.42), (X(2.58), -.95)]
    y0, y1 = sg * (GY + .225), sg * (GY + .24)
    gmet.raw([(x, y0, z) for x, z in p] + [(x, y1, z) for x, z in p], [tuple(range(6)), tuple(range(6, 12))] + [(i, (i + 1) % 6, 6 + (i + 1) % 6, 6 + i) for i in range(6)], ALU)
    # inner doors hang at the centre line
    p = [(X(2.48), -.60), (X(3.36), -.62), (X(3.33), -.98), (X(3.05), -1.10), (X(2.68), -1.08), (X(2.50), -.92)]
    y0, y1 = sg * .20, sg * .215
    well.raw([(x, y0 + sg * .16 * max(0, (-.6 - z)), z) for x, z in p] + [(x, y1 + sg * .16 * max(0, (-.6 - z)), z) for x, z in p], [tuple(range(6)), tuple(range(6, 12))] + [(i, (i + 1) % 6, 6 + (i + 1) % 6, 6 + i) for i in range(6)], ALU)
    # open wells: dark cut-outs just under the skin
    out, N = [], 26
    for i in range(N):
        a = math.tau * i / N
        out.append((2.92 + .40 * math.cos(a), .72 + .40 * math.sin(a)))
    def low(s, y):
        le, te = wing_le(y), wing_te(y)
        f = max(.001, min(1, (s - le) / (te - le)))
        t = lerp(.155, .115, y / 5.6)
        pts = [p for p in foil(t)[22:]]
        for (f0, h0), (f1, h1) in zip(pts, pts[1:]):
            if f0 <= f <= f1:
                h = lerp(h0, h1, (f - f0) / (f1 - f0))
                break
        else:
            h = pts[0][1]
        return wing_z(y) + (h + .012 * (.5 - f)) * (te - le) - .008
    dark.raw([(X(s), sg * y, low(s, y)) for s, y in out], [tuple(range(N))], 0x15170f)
    leg = [(2.80, 1.0), (3.12, 1.0), (3.08, 1.9), (2.84, 1.9)]
    dark.raw([(X(s), sg * y, low(s, y)) for s, y in leg], [(0, 1, 2, 3)], 0x15170f)
# tail wheel
TWX = X(7.32)
gear, gmet = leg_set('gear_T')
wheel(gear, (TWX, 0, -.80), .160, .11, False)
gmet.tube([(TWX + .10, 0, -.32), (TWX + .06, .0, -.52), (TWX + .02, .085, -.62), (TWX, .085, -.80)], .024, 0x9ea3a7, 8)
gmet.tube([(TWX + .06, 0, -.52), (TWX + .02, -.085, -.62), (TWX, -.085, -.80)], .020, 0x9ea3a7, 8)
for sg in (1, -1):
    z0 = -.30
    p = [(TWX + .42, -.36), (TWX - .22, -.24), (TWX - .20, -.42), (TWX + .40, -.55)]
    well.raw([(x, sg * (.13 + .10 * (z0 - z)), z) for x, z in p] + [(x, sg * (.142 + .10 * (z0 - z)), z) for x, z in p], [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], ALU)
dark.raw([(TWX + .42, .10, -.385), (TWX - .22, .08, -.255), (TWX - .22, -.08, -.255), (TWX + .42, -.10, -.385)], [(0, 1, 2, 3)], 0x12130d)

# --- propeller: four cuffed Hamilton Standard blades and a black spinner
prop = Mesh('prop', PARTS, 45)
PX = X(.40)
sp = [(0, .012), (.03, .075), (.09, .15), (.18, .225), (.30, .30), (.44, .352), (.56, .378), (.612, .384)]
prop.loft([[Vector((X(s) - PX, r * math.cos(a), r * math.sin(a))) for a in (math.tau * i / 32 for i in range(32))] for s, r in sp], 0x0d0e0f, cap0=True, cap1=True)
blades = Mesh('blades', PARTS, 45)
BL = [(.27, .20, .16, 58), (.45, .285, .10, 50), (.62, .30, .085, 43), (.72, .275, .07, 39), (.95, .300, .055, 33), (1.25, .310, .045, 28), (1.5, .295, .035, 25), (1.62, .265, .03, 24), (1.68, .19, .028, 23.5), (1.70, .08, .025, 23.5)]
for k in range(4):
    R = Matrix.Rotation(math.pi / 4 + k * math.pi / 2, 4, 'X')
    rings = []
    for r, c, t, tw in BL:
        a, q = math.radians(tw), []
        for f, h in foil(t, 8, .03):
            u, v = (f - .38) * c, h * c
            q.append(R @ Vector((-u * math.sin(a) + v * math.cos(a), u * math.cos(a) + v * math.sin(a), r)))
        rings.append(q)
    blades.loft(rings, 0x0e0f10, cap0=True, cap1=True)
    for r0, r1, w, c in ((1.0, 1.10, .055, 0xc23a24), (.80, .815, .05, 0xc9b040), (.835, .85, .05, 0xc9b040)):
        a = math.radians(33)
        for face in (1, -1):
            q = []
            for u, r in ((-w, r0), (w, r0), (w, r1), (-w, r1)):
                v = .013 if face > 0 else -.010
                q.append(R @ Vector((-u * math.sin(a) + v * math.cos(a), u * math.cos(a) + v * math.sin(a), r)))
            blades.raw(q, [(0, 1, 2, 3)], c)

# --- finish: objects, skin coordinates
def uv(o, kind):
    me = o.data
    lay = me.uv_layers['UVMap'].data
    for p in me.polygons:
        n = p.normal
        for li in p.loop_indices:
            v = me.vertices[me.loops[li].vertex_index].co
            s, y, z = 3.4 - v.x, v.y, v.z
            if kind == 'wing':
                q = A.wing_top(s, y) if n.z > 0 else A.wing_bottom(s, y)
            elif kind == 'stab':
                q = A.stab_top(s, y) if n.z > 0 else A.stab_bottom(s, y)
            elif n.z > .80 and p.center.z > .2 and abs(y) < .5:
                q = A.spine(s, y)
            else:
                q = A.left(s, z) if p.center.y > 0 else A.right(s, z)
            lay[li].uv = (q[0] / A.SIZE, 1 - q[1] / A.SIZE)


objs = {'body': [], 'prop': []}
for m, kind in ((body, 'side'), (wings, 'wing'), (tail, 'side'), (stab, 'stab')):
    o = m.done(); uv(o, kind); objs['body'].append(o)
fl = {}
for name, sg in (('flap_L', 1), ('flap_R', -1)):
    o = flap(name, sg).done(); uv(o, 'wing'); fl[name] = (o, sg)
for m in (inner, parts, metal, frame):
    objs['body'].append(m.done())
objs['tub'] = [tub.done()]                  # hidden in the cockpit view, which has its own interior
g = glass.done(normals=False); objs['body'].append(g)
for name, ms in legs.items():
    objs[name] = [m.done() for m in ms]
objs['prop'].append(prop.done()); objs['blades'] = [blades.done()]
blk = [o for o in bpy.data.objects if o.type == 'MESH' and o.name not in ('canopy_glass', 'prop', 'blades')]
bake_ao([o for o in blk if o.data.materials[0] != PAINT], blk, .5, 24, .35)


def join(name, obs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = name
    return o


def origin(o, p, rot=None):
    """Moves the pivot without moving the part."""
    M = Matrix.Translation(p) @ (rot or Matrix.Identity(4))
    o.data.transform(M.inverted())
    o.matrix_world = M


final = [join(k, v) for k, v in objs.items()]
bpy.data.objects['prop'].location = bpy.data.objects['blades'].location = (PX, 0, 0)
for name, p in (('gear_L', (AX, GY + .15, -.47)), ('gear_R', (AX, -GY - .15, -.47)), ('gear_T', (TWX + .10, 0, -.32))):
    origin(bpy.data.objects[name], Vector(p))
for name, (o, sg) in fl.items():
    a, b = hinge_point(FL0, sg), hinge_point(FL1, sg)
    y = (b - a).normalized() * sg                      # local Y runs along the hinge, always towards the left wing
    x = (Vector((1, 0, 0)) - y * y.x).normalized()
    R = Matrix((x, y, x.cross(y))).transposed().to_4x4()
    origin(o, a, R)
    final.append(o)
print('triangles', {o.name: tris(o) for o in bpy.data.objects if o.type == 'MESH'})
bpy.context.view_layer.update()
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'mustang.blend'), compress=True)
export(OUT, 86)
if PREVIEW:
    for name, (o, sg) in fl.items():
        o.matrix_world = o.matrix_world @ Matrix.Rotation(math.radians(38), 4, 'Y')
    bpy.data.objects['blades'].rotation_euler.x = .12
    for n, cam, tgt, lens in (('left', (6.5, 10.5, 4.6), (-1.4, 0, -.1), 50), ('right', (4.5, -10.5, 4.6), (-1.4, 0, -.1), 50), ('front', (13, 0, 1.6), (0, 0, -.2), 50), ('top', (-9.5, 0, 9.5), (-1.2, 0, 0), 45), ('below', (-8, 6, -7), (-1, 0, -.3), 45), ('cab', (2.3, 3.2, 1.9), (-.8, 0, .5), 50)):
        studio(cam, tgt, os.path.join(PREVIEW, n + '.png'), (1100, 720), lens, 16, (50, 0, 130 if n != 'right' else 30) if n != 'below' else (130, 0, 60))
