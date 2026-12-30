"""Builds the A-10C Thunderbolt II from scratch and exports it for the game.

    blender --background --factory-startup --python assets/src/a10/build_a10.py -- assets/models/a10.glb [PICTURE_FOLDER]

Metres. x forward, y left, z up; the origin is the centre of gravity, s = metres behind the gun muzzles. Real sizes: span 17.53 m,
length 16.26 m, wheel track 5.25 m, tailplane 5.74 m. Shapes after photographs: seven-barrel gun, bubble canopy, straight wing with
drooped tips, wheels half showing from their pods, two fans high on the back, twin fins.
Nodes: body, tub (hidden in the cockpit view), gun, fan_L, fan_R, gear_L, gear_R, gear_T (nose), flap_*, brk_* (split ailerons), stores.
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree
from mathutils.geometry import tessellate_polygon

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
from kit import Mesh, bake_ao, export, lin, material, studio, tris

a = sys.argv[sys.argv.index('--') + 1:]
OUT, PREVIEW = os.path.abspath(a[0]), os.path.abspath(a[1]) if len(a) > 1 else None
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
PAINT, PARTS, METAL = material('paint', .55, .05), material('parts', .65, 0), material('metal', .32, .75)
GLASS = material('canopy_glass', .04, 0, vcol=False, alpha=.26, color=(.10, .13, .13, 1))
TOP, LOW, DGREY, LINE, BLK, DARK, WHITE, RED, GUNM, ALU = 0x7f8a8e, 0x99a3a6, 0x565d61, 0x70797c, 0x0c0d0e, 0x1c1f21, 0xe9e9e4, 0xa3161a, 0x3b3f42, 0x9da3a6
CG = 7.85
X = lambda s: CG - s
GROUND = -2.05

# --- fuselage: s, half width, bottom, top, squareness
ST = [(.40, .05, -.42, -.30, 2), (.43, .19, -.57, -.15, 2.1), (.54, .335, -.70, -.02, 2.2), (.80, .455, -.80, .095, 2.35), (1.2, .54, -.865, .20, 2.5), (1.8, .605, -.90, .31, 2.7), (2.5, .645, -.91, .41, 2.9), (3.2, .66, -.91, .50, 3),
      (4.2, .665, -.91, .60, 3), (5.2, .665, -.91, .68, 3), (6.5, .665, -.90, .70, 3), (8, .66, -.88, .70, 3), (9.2, .65, -.84, .70, 3), (10.2, .62, -.72, .69, 2.9), (11.2, .56, -.54, .67, 2.8), (12.2, .49, -.36, .63, 2.6),
      (13.2, .42, -.20, .585, 2.5), (14.2, .36, -.06, .54, 2.4), (15.2, .28, .06, .48, 2.3), (15.9, .19, .14, .42, 2.2), (16.22, .07, .23, .34, 2)]
N = 64


def dense(st, per):
    out = []
    for i in range(len(st) - 1):
        p = [st[max(0, i - 1)], st[i], st[i + 1], st[min(len(st) - 1, i + 2)]]
        for j in range(per):
            t = j / per
            out.append(tuple(.5 * (2 * b + (c - z) * t + (2 * z - 5 * b + 4 * c - d) * t * t + (3 * b - z - 3 * c + d) * t ** 3) for z, b, c, d in zip(*p)))
    return out + [st[-1]]


def at(st, s):
    for i in range(len(st) - 1):
        if st[i][0] <= s <= st[i + 1][0]:
            t = (s - st[i][0]) / (st[i + 1][0] - st[i][0])
            return [q + (r - q) * t for q, r in zip(st[i], st[i + 1])]
    return st[0] if s < st[0][0] else st[-1]


DST = dense(ST, 5)


def hull_pt(st, t):
    s, w, lo, hi, k = st
    c, h = (lo + hi) / 2, (hi - lo) / 2
    return Vector((X(s), w * math.copysign(abs(math.cos(t)) ** (2 / k), math.cos(t)), c + h * math.copysign(abs(math.sin(t)) ** (2 / k), math.sin(t))))


body = Mesh('body', PAINT, 42)
rings = [[hull_pt(q, math.tau * i / N) for i in range(N)] for q in DST]
body.loft(rings, TOP, cap0=True, cap1=True)
t_ = body.bm.copy()
bmesh.ops.recalc_face_normals(t_, faces=list(t_.faces))
HULL = BVHTree.FromBMesh(t_)
# opening for the cockpit, between fixed columns of the loft so that its edge is smooth
SILL = math.radians(45)
gone = []
for f in body.bm.faces:
    c = f.calc_center_median()
    s = CG - c.x
    if 2.72 < s < 5.02 and c.z > .3 and all(v.co.y ** 2 <= (hull_pt(at(ST, CG - v.co.x), SILL).y + .012) ** 2 for v in f.verts):
        gone.append(f)
bmesh.ops.delete(body.bm, geom=gone, context='FACES')

# --- wing: sections of a thick cambered aerofoil. y, leading edge s, chord, z
WG = [(0, 6.15, 3.05, -.60), (2.75, 6.15, 3.05, -.60), (8.35, 6.62, 2.05, .088), (8.56, 6.66, 1.98, .085), (8.70, 6.74, 1.84, .02), (8.76, 6.84, 1.62, -.12), (8.765, 6.95, 1.42, -.24)]


def foil(f, m=.042, p=.42, t=.155):
    yt = 5 * t * (.2969 * math.sqrt(f) - .126 * f - .3516 * f ** 2 + .2843 * f ** 3 - .1036 * f ** 4)
    yc = m / p ** 2 * (2 * p * f - f * f) if f < p else m / (1 - p) ** 2 * (1 - 2 * p + 2 * p * f - f * f)
    return yc + yt, yc - yt, yc


def wing_at(y, f, side, table=WG):
    """side 1 upper, -1 lower, 0 middle; f = share of the chord."""
    _, le, c, z = at(table, abs(y))
    h = foil(f)[{1: 0, -1: 1, 0: 2}[side]]
    return Vector((X(le + c * f), y, z + h * c))


fr = lambda f0, f1, n: [f0 + (f1 - f0) * (.5 - .5 * math.cos(math.pi * i / n)) if f0 == 0 else f0 + (f1 - f0) * i / n for i in range(n + 1)]


def slab(m, sg, y0, y1, f0, f1, up=1, dn=-1, n=14, ny=None, col=TOP):
    fs = fr(f0, f1, n)
    ny = ny or max(1, int((y1 - y0) / .35))
    ys = [y0 + (y1 - y0) * i / ny for i in range(ny + 1)]
    r = [[wing_at(sg * y, f, up) for f in fs[::-1]] + [wing_at(sg * y, f, dn) for f in fs[1 if f0 == 0 else 0:]] for y in ys]
    m.loft(r, col, cap0=True, cap1=True)


HF = .735
wings = Mesh('wings', PAINT, 40)
move = {}
for sg, L in ((1, 'L'), (-1, 'R')):
    slab(wings, sg, .30, 2.36, 0, HF - .008)
    slab(wings, sg, 2.36, 2.95, 0, 1)
    slab(wings, sg, 2.95, 5.62, 0, HF - .008)
    slab(wings, sg, 5.62, 8.20, 0, HF - .008)
    slab(wings, sg, 8.20, 8.35, 0, 1)
    ys = [y for y, *_ in WG[2:]]
    fs = fr(0, 1, 14)
    wings.loft([[wing_at(sg * y, f, 1) for f in fs[::-1]] + [wing_at(sg * y, f, -1) for f in fs[1:]] for y in ys], TOP, cap1=True)
    for nme, y0, y1, u, d in (('flap_%s1' % L, .72, 2.345, 1, -1), ('flap_%s2' % L, 2.965, 5.605, 1, -1), ('brk_%sU' % L, 5.635, 8.185, 1, 0), ('brk_%sD' % L, 5.635, 8.185, 0, -1)):
        m = Mesh(nme, PAINT, 40)
        slab(m, sg, y0, y1, HF, 1, u, d, 6)
        move[nme] = (m, wing_at(sg * y0, HF, d if 'flap' in nme else 0), wing_at(sg * y1, HF, d if 'flap' in nme else 0), sg)
    wings.loft([[wing_at(sg * y, f, 1) for f in (1, .9, HF)] + [wing_at(sg * y, f, -1) for f in (HF, .9, 1)] for y in (.30, .71)], TOP, cap1=True)
wings.bm.normal_update()
WTREE = BVHTree.FromBMesh(wings.bm)

# --- tail: tailplane between two fins
tail = Mesh('tail', PAINT, 40)
sym = lambda f, t: 5 * t * (.2969 * math.sqrt(f) - .126 * f - .3516 * f ** 2 + .2843 * f ** 3 - .1036 * f ** 4)
fs = fr(0, 1, 12)
tail.loft([[Vector((X(13.62 + 1.92 * f), y, .28 + sym(f, .11) * 1.92)) for f in fs[::-1]] + [Vector((X(13.62 + 1.92 * f), y, .28 - sym(f, .11) * 1.92)) for f in fs[1:]] for y in [-2.76 + 5.52 * i / 14 for i in range(15)]], TOP)
FIN = [(-.36, 13.95, 15.05), (-.33, 13.78, 15.28), (-.22, 13.60, 15.52), (0, 13.44, 15.70), (.28, 13.40, 15.78), (.8, 13.50, 15.76), (1.4, 13.66, 15.71), (2.0, 13.82, 15.66), (2.30, 13.90, 15.62), (2.40, 13.96, 15.56), (2.43, 14.06, 15.44)]
for sg in (1, -1):
    tail.loft([[Vector((X(l + (t - l) * f), sg * 2.80 + sym(f, .085) * (t - l), z)) for f in fs[::-1]] + [Vector((X(l + (t - l) * f), sg * 2.80 - sym(f, .085) * (t - l), z)) for f in fs[1:]] for z, l, t in FIN], TOP, cap0=True, cap1=True)
tail.bm.normal_update()
TTREE = BVHTree.FromBMesh(tail.bm)

# --- engines
nac, inner, metal, P = Mesh('nacelles', PAINT, 40), Mesh('inner', PARTS, 40), Mesh('metal', METAL, 40), Mesh('parts', PARTS, 40)
EY, EZ, EN = 1.40, .98, 44


def turn(m, prof, y, z, c, up=0.0, cap=False):
    r = [[Vector((X(s), y + r_ * math.cos(math.tau * i / EN), z + max(0, s - 10.6) * up + r_ * math.sin(math.tau * i / EN))) for i in range(EN)] for s, r_ in prof]
    m.loft(r, c, cap1=cap)


fans = {}
for sg, L in ((1, 'L'), (-1, 'R')):
    y = sg * EY
    turn(nac, dense([(8.78, .625), (8.725, .640), (8.72, .665), (8.76, .695), (8.95, .74), (9.4, .775), (10.0, .785), (10.6, .765), (11.1, .715), (11.5, .645), (11.62, .615)], 3), y, EZ, TOP, .09)
    turn(inner, [(8.78, .625), (8.9, .607), (9.2, .60), (9.66, .60)], y, EZ, 0x34393b); turn(inner, [(11.62, .612), (11.55, .60), (11.1, .60), (11.05, .40)], y, EZ, 0x15110f, .09)
    turn(metal, dense([(11.05, .44), (11.6, .42), (12.0, .35), (12.22, .30)], 3), y, EZ, 0x6b5f52, .09); turn(inner, [(12.22, .295), (12.0, .29), (11.6, .27), (11.58, .05)], y, EZ, 0x0a0807, .09); turn(metal, [(11.7, .20), (12.1, .16), (12.5, .03)], y, EZ, 0x5c5046, .09, True)
    f = fans[L] = Mesh('fan_' + L, METAL, 40)
    f.cyl((-.10, 0, 0), (-.12, 0, 0), .595, 0x070809, n=36)
    for i in range(24):
        t0 = math.tau * i / 24
        for r0, r1, w0, w1 in ((.17, .39, .035, .05), (.39, .592, .05, .065)):
            q = [(x, r * math.cos(t0 + u), r * math.sin(t0 + u)) for r, w in ((r0, w0), (r1, w1)) for x, u in ((.02, -w / r), (-.07, w / r))]
            f.raw([q[0], q[1], q[3], q[2]], [(0, 1, 2, 3)], 0x54595c)
    f.loft([[Vector((x, r * math.cos(math.tau * i / 24), r * math.sin(math.tau * i / 24))) for i in range(24)] for x, r in ((-.05, .185), (.06, .165), (.17, .115), (.25, .05), (.27, .01))], 0x2b2e30, cap1=True)
    f.raw([(.175, .03, .10), (.255, .0, .035), (.175, -.03, .11)], [(0, 1, 2)], 0xd8d8d2)
    # strut between the back and the engine
    r = []
    for q in range(7):
        t = q / 6
        r.append([Vector((X(9.05 + 2.75 * f_ + .1 * t), sg * (.42 + .52 * t), .42 + .36 * t + u * (sym(f_, .16) * 2.4 + .02))) for u, L_ in ((1, fs[::-1]), (-1, fs[1:])) for f_ in L_])
    nac.loft(r, TOP)

# --- pods for the main wheels
pods = Mesh('pods', PAINT, 40)
PY, PZ = 2.62, -.90
POD = [(5.42, .03, .03, .0), (5.46, .14, .15, .0), (5.62, .235, .25, .0), (5.95, .295, .33, .0), (6.5, .315, .365, 0), (7.4, .32, .37, 0), (8.2, .30, .34, .03), (8.9, .22, .25, .10), (9.4, .11, .13, .19), (9.62, .02, .03, .24)]
for sg in (1, -1):
    pods.loft([[Vector((X(s), sg * PY + w * math.copysign(abs(math.cos(t)) ** .8, math.cos(t)), PZ + dz + h * math.copysign(abs(math.sin(t)) ** .8, math.sin(t)))) for t in (math.tau * i / 32 for i in range(32))] for s, w, h, dz in dense(POD, 4)], TOP, cap0=True, cap1=True)
    P.box((1.10, .30, .012), (X(6.72), sg * PY, PZ - .362), 0x0d0e0f)                                               # open wheel well

# --- canopy
glass, frame, tub = Mesh('canopy_glass', GLASS, 60), Mesh('frame', PAINT, 40), Mesh('tub', PARTS, 40)
CAN = [(2.36, .02, 88), (2.50, .16, 82), (2.75, .43, 68), (3.05, .74, 54), (3.32, .87, 46), (3.7, .92, 44.5), (4.1, .87, 44.5), (4.5, .71, 44.5), (4.9, .47, 47), (5.25, .21, 58), (5.45, .02, 80)]      # s, height above the sill, sill angle
M_ = 22


def arch(q):
    s, h, ang = q
    b = hull_pt(at(ST, s), math.radians(min(ang, 88)))
    return [Vector((X(s), b.y * math.copysign(abs(math.cos(t)) ** .86, math.cos(t)), b.z - .01 + h * abs(math.sin(t)) ** .86)) for t in (math.pi * i / M_ for i in range(M_ + 1))]


ARCH = [arch(q) for q in dense(CAN, 4)]
glass.loft(ARCH, 0xffffff, close=False)
GTREE = BVHTree.FromPolygons([p for r in ARCH for p in r], [(i * (M_ + 1) + k, i * (M_ + 1) + k + 1, (i + 1) * (M_ + 1) + k + 1, (i + 1) * (M_ + 1) + k) for i in range(len(ARCH) - 1) for k in range(M_)])
bar = lambda pts, r, c=DGREY, fl=.45: frame.tube(pts, r, c, 8, flat=fl)
frame.tube(arch((3.22, .85, 48)), .032, TOP, 8)
frame.tube([r[0] + Vector((0, .004, 0)) for r in ARCH], .032, TOP, 8); frame.tube([r[-1] - Vector((0, .004, 0)) for r in ARCH], .032, TOP, 8)
for sg in (1, -1):                                       # posts of the flat front pane
    pts = []
    for i in range(12):
        t = i / 11
        s = 2.50 + .72 * t
        h = GTREE.ray_cast(Vector((X(s), sg * (.13 + .13 * t), 3)), Vector((0, 0, -1)))[0]
        if h:
            pts.append(h)
    frame.tube(pts, .022, TOP, 8)
frame.tube(arch((4.95, .44, 48.5)), .03, TOP, 8)

# --- inside: tub, seat and pilot
tub.box((2.5, .92, .03), (X(3.95), 0, -.35), DARK)
for sg in (1, -1):
    tub.box((2.3, .03, .70), (X(3.92), sg * .47, .0), 0x30363a); tub.box((1.5, .17, .30), (X(4.1), sg * .37, .02), 0x202426)
tub.box((.04, .92, .85), (X(5.0), 0, .06), DARK); tub.box((.5, .70, .10), (X(2.98), 0, .47), 0x141617, (0, .1, 0), .04); tub.box((.05, .74, .46), (X(3.18), 0, .24), BLK)
tub.box((.10, .46, .95), (X(4.66), 0, .42), 0x33393b, (0, -.22, 0), .03); tub.box((.16, .34, .24), (X(4.76), 0, .98), 0x23282a, (0, -.22, 0), .04); tub.box((.44, .44, .12), (X(4.35), 0, -.02), 0x3a4238, bevel=.03)
tub.ball((X(4.42), 0, .98), (.145, .125, .145), 0x8f9698, 20); tub.ball((X(4.35), 0, .985), (.115, .108, .075), BLK, 16); tub.tube([(X(4.33), 0, .90), (X(4.25), 0, .82), (X(4.28), .06, .62)], [.05, .035, .02], 0x2b2f30, 8)
tub.ball((X(4.47), 0, .55), (.16, .23, .27), 0x4c5540, 16)
for sg in (.2, -.2):
    tub.tube([(X(4.45), sg * 1.05, .70), (X(4.25), sg * 1.5, .42), (X(3.85), sg * (1.4 if sg > 0 else .4), .22)], [.065, .058, .04], 0x4c5540, 8); tub.tube([(X(4.35), sg * .5, .10), (X(3.75), sg * .6, .16), (X(3.35), sg * .6, -.2)], [.09, .075, .05], 0x4c5540, 8)

# --- gun: seven barrels below the nose
GZ = -.575
gun = Mesh('gun', METAL, 40)
for i in range(7):
    t = math.tau * i / 7
    y, z = .118 * math.cos(t), .118 * math.sin(t)
    gun.cyl((0, y, z), (-1.0, y, z), .031, GUNM, n=14, caps=False); gun.cyl((0, y, z), (-.03, y, z), .031, 0x4d5255, .020, 14, False); gun.cyl((-.03, y, z), (-.031, y, z), .020, 0x030303, n=12)
gun.cyl((-.05, 0, 0), (-.15, 0, 0), .172, 0x7b8184, n=32); gun.cyl((-.42, 0, 0), (-.48, 0, 0), .172, 0x5d6366, n=32); gun.cyl((-.02, 0, 0), (-.9, 0, 0), .05, 0x5d6366, n=14)
for i in range(7):
    t = math.tau * (i + .5) / 7
    gun.cyl((-.045, .118 * math.cos(t), .118 * math.sin(t)), (-.049, .118 * math.cos(t), .118 * math.sin(t)), .026, 0x101213, n=10)
r = []
for s, w, up in ((.44, .205, .02), (.60, .215, .03), (.95, .22, .06), (1.5, .20, .12), (2.0, .12, .2)):              # fairing round the barrels
    r.append([Vector((X(s), w * math.cos(t), GZ - .02 + up + w * math.sin(t))) for t in (math.tau * i / 28 for i in range(28))])
nac.loft(r, TOP); P.cyl((X(.455), 0, GZ - .018), (X(.46), 0, GZ - .018), .198, 0x050505, n=28)

# --- landing gear, wheels down. Pivots inside the pods and the nose; everything swings forward
RW = .46
legs = {}


def wheel(m, x, y, z, r, w):
    m.loft([[Vector((x + q * math.cos(t), y + d, z + q * math.sin(t))) for t in (math.tau * i / 30 for i in range(30))] for d, q in ((-w * .5, r * .60), (-w * .5, r * .86), (-w * .36, r * .97), (0, r), (w * .36, r * .97), (w * .5, r * .86), (w * .5, r * .60))], 0x17181a)
    for e in (1, -1):
        m.cyl((x, y + e * w * .30, z), (x, y + e * w * .44, z), r * .61, 0xc9cdcd, r * .40, 24); m.cyl((x, y + e * w * .44, z), (x, y + e * w * .50, z), r * .16, 0x6d7376, n=12)


NZ, MZ = GROUND + .30, GROUND + RW
for sg, L in ((1, 'L'), (-1, 'R')):
    m = legs['gear_' + L] = Mesh('gear_' + L, PARTS, 40)
    x = X(8.35)
    m.cyl((x, sg * PY, PZ), (x, sg * PY, MZ + .24), .085, 0xd4d7d6, n=16); m.cyl((x, sg * PY, MZ + .30), (x, sg * PY, MZ + .02), .055, ALU, n=14)
    m.box((.12, .10, .16), (x, sg * (PY + .10), MZ + .05), 0xd4d7d6, bevel=.03); m.cyl((x, sg * (PY + .17), MZ), (x, sg * (PY - .08), MZ), .05, 0xd4d7d6, n=12)
    wheel(m, x, sg * (PY - .04), MZ, RW, .28)
    m.tube([(x - .06, sg * PY, PZ + .02), (x - .42, sg * PY, PZ - .05)], .03, 0xd4d7d6, 8)
m = legs['gear_T'] = Mesh('gear_T', PARTS, 40)
nx, ny = X(2.95), -.34
m.cyl((nx, ny, -.70), (nx + .02, ny, NZ + .28), .07, 0xd4d7d6, n=16); m.cyl((nx + .02, ny, NZ + .32), (nx + .02, ny, NZ + .02), .045, ALU, n=14)
m.box((.10, .05, .34), (nx + .02, ny + .13, NZ + .14), 0xd4d7d6, bevel=.02); m.box((.10, .05, .34), (nx + .02, ny - .13, NZ + .14), 0xd4d7d6, bevel=.02); m.box((.10, .28, .05), (nx + .02, ny, NZ + .31), 0xd4d7d6, bevel=.015)
wheel(m, nx + .02, ny, NZ, .30, .20); m.cyl((nx + .10, ny, -1.05), (nx + .16, ny, -1.05), .085, 0xe9efe8, n=18); m.tube([(nx - .04, ny, -1.1), (nx - .5, ny, -.86)], .028, 0xd4d7d6, 8)
for e in (1, -1):
    m.box((.75, .015, .30), (nx + .30, ny + e * .17, -.99), LOW, bevel=.004)

# --- loads under the wings
W = Mesh('stores', PARTS, 40)
OLV = 0x4b5338


def pylon(y, L=1.25, d=.27, s0=6.75):
    z = wing_at(y, .35, -1).z
    r = [[Vector((X(s0 + dx + (L - 2 * q) * f), y + e * .055 * (1 - abs(2 * f - 1) ** 3), zz)) for e, F in ((1, (0, .2, .5, .8, 1)), (-1, (.8, .5, .2))) for f in F] for dx, q, zz in ((0, 0, z + .08), (.06, .06, z - d * .5), (.14, .14, z - d))]
    W.loft(r, LOW, cap1=True)
    return z - d, X(s0 + L * .5)


def body_of(y, z, x, L, r, c, nose=.28, tail_=.30, tip=None):
    pr = [(0, .004), (.02, .25), (nose * .4, .72), (nose, 1), (1 - tail_, 1), (1 - tail_ * .4, .72), (1, .42)]
    W.loft([[Vector((x + L / 2 - L * f, y + r * q * math.cos(t), z + r * q * math.sin(t))) for t in (math.tau * i / 18 for i in range(18))] for f, q in dense(pr, 2)], c, cap1=True)
    if tip:
        W.ball((x + L * .47, y, z), (r * .75, r * .62, r * .62), tip, 12)


def fins(y, z, x, r0, r1, c0, c1, c, n=4, off=.785):
    for i in range(n):
        t = off + math.tau * i / n
        u = Vector((0, math.cos(t), math.sin(t)))
        w_ = Vector((0, -math.sin(t), math.cos(t))) * .006
        o = Vector((x, y, z))
        q = [o + u * r0 + Vector((c0, 0, 0)), o + u * r1 + Vector((c1, 0, 0)), o + u * r1, o + u * r0]
        W.raw([p + w_ for p in q] + [p - w_ for p in q], [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3)], c)


def bomb(y):
    z, x = pylon(y)
    z -= .15
    body_of(y, z, x, 2.2, .137, OLV, .34, .42); fins(y, z, x - 1.12, .05, .20, .34, .24, OLV); W.cyl((x + .66, y, z), (x + .72, y, z), .139, 0xc9a51c, n=18); W.box((.5, .06, .06), (x, y, z + .15), DARK)


def maverick(y):
    z, x = pylon(y, 1.5)
    W.box((1.9, .10, .10), (x, y, z - .04), LOW, bevel=.02); z -= .24
    body_of(y, z, x, 2.45, .152, 0x6d7458, .12, .02, 0x0d0f12); fins(y, z, x - 1.20, .14, .36, 1.35, .34, 0x6d7458); fins(y, z, x - 1.22, .14, .30, .12, .10, 0x3b4038)


def rockets(y):
    z, x = pylon(y)
    z -= .22
    W.cyl((x + .95, y, z), (x - .85, y, z), .20, 0x7d8586, n=26); W.cyl((x + .95, y, z), (x + 1.05, y, z), .20, 0x7d8586, .165, 26); W.cyl((x + 1.05, y, z), (x + 1.052, y, z), .16, 0x2a2d2f, n=24)
    for i in range(18):
        r_, t = (.062, i * math.tau / 6) if i < 6 else (.125, i * math.tau / 12)
        W.cyl((x + 1.053, y + r_ * math.cos(t), z + r_ * math.sin(t)), (x + 1.056, y + r_ * math.cos(t), z + r_ * math.sin(t)), .025, 0x050505, n=10)


for y in (1.72, -1.72, 3.55, -3.55):
    bomb(y)
for y in (4.6, -4.6):
    maverick(y)
rockets(5.65); rockets(-5.65)
z, x = pylon(-6.95, 1.2, .22); z -= .17                      # jamming pod on the right
W.box((2.6, .26, .30), (x, -6.95, z), 0x6c7560, bevel=.05); W.box((1.6, .20, .16), (x + .1, -6.95, z - .20), 0x6c7560, bevel=.04); W.ball((x + 1.28, -6.95, z), (.16, .12, .14), 0xb8b6a6, 14)
z, x = pylon(6.95, 1.2, .20); W.box((.9, .52, .07), (x, 6.95, z - .02), LOW, bevel=.02)          # two Sidewinders on the left
for e in (.27, -.27):
    y = 6.95 + e
    W.box((1.9, .06, .08), (x, y, z - .07), LOW, bevel=.015); W.cyl((x + 1.35, y, z - .18), (x - 1.45, y, z - .18), .064, 0xc9cdcd, n=14); W.ball((x + 1.36, y, z - .18), (.10, .062, .062), 0x15181a, 12)
    fins(y, z - .18, x + .92, .06, .27, .22, .02, 0xc9cdcd); fins(y, z - .18, x - 1.45, .06, .30, .46, .24, 0xc9cdcd)

# --- small parts
side = lambda s, z, sg, off=.0: (lambda h: h[0] + h[1] * off)(HULL.ray_cast(Vector((X(s), sg * 3, z)), Vector((0, -sg, 0))))
over = lambda s, y, off=0., tr=HULL: (lambda h: h[0] + h[1] * off)(tr.ray_cast(Vector((X(s), y, 4)), Vector((0, 0, -1))))
P.box((.62, .22, .02), over(1.55, 0, .003), 0x15181a, (0, -.17, 0), .01); P.box((.16, .13, .03), over(1.78, 0, .006), BLK, (0, -.17, 0), .01)           # refuelling door ahead of the windscreen
for s, h in ((5.9, .20), (7.2, .26), (12.6, .22)):
    q = over(s, 0); P.raw([(q.x + .12, .012, q.z - .02), (q.x - .14, .012, q.z - .02), (q.x - .16, .004, q.z + h), (q.x - .05, .004, q.z + h), (q.x + .12, -.012, q.z - .02), (q.x - .14, -.012, q.z - .02), (q.x - .16, -.004, q.z + h), (q.x - .05, -.004, q.z + h)], [(0, 1, 2, 3), (7, 6, 5, 4), (3, 2, 6, 7), (0, 3, 7, 4), (1, 5, 6, 2)], DGREY)
P.box((.55, .17, .05), over(8.4, 0, .01), DGREY, bevel=.02)
P.box((.30, .05, .62), (X(3.95), -.50, -1.08), LOW, bevel=.015); P.cyl((X(3.62), -.50, -1.42), (X(4.32), -.50, -1.42), .085, LOW, n=16); P.ball((X(3.62), -.50, -1.42), (.07, .083, .083), 0x16181a, 14)     # laser spot tracker, right
P.tube([over(2.2, .30), over(2.2, .30) + Vector((.02, 0, .10)), over(2.2, .30) + Vector((.24, 0, .13))], .012, ALU, 6)
P.tube([wing_at(-8.0, .02, 0) + Vector((0, 0, 0)), wing_at(-8.0, .02, 0) + Vector((.65, 0, .0))], .014, ALU, 6)                                  # pitot tube on the right wing
for y, c in ((8.74, 0xff2a18), (-8.74, 0x1fd060)):
    P.ball(wing_at(y, .3, 0) + Vector((0, math.copysign(.02, y), 0)), (.09, .03, .04), c, 10)
for sg in (1, -1):
    q = side(6.0, .15, sg, .02); P.box((.28, .02, .16), q, 0x1a1d1f, bevel=.01)                                    # cooling air vents
    for s, z in ((1.18, -.12), (4.2, -.62)):
        q = side(s, z, sg); P.cyl(q - Vector((0, sg * .02, 0)), q + Vector((0, sg * .010, 0)), .055 if s < 2 else .03, 0x0d0e0f, n=16)
    P.box((.4, .01, .22), Vector((X(15.62), sg * 2.80, 1.2)), DGREY) if 0 else None
P.box((.05, .03, .03), (X(16.2), 0, .29), 0xe9e9e4, bevel=.008)

# --- paint: marks lie a few millimetres above the skin
D = Mesh('marks', PAINT, 60)


def decal(poly, place, c, size=.07, holes=None):
    """Cuts a flat outline into small triangles and lays them on the skin."""
    V = [Vector((*p, 0)) for r in [poly] + (holes or []) for p in r]
    T = [(V[i], V[j], V[k]) for i, j, k in tessellate_polygon([[Vector((*p, 0)) for p in r] for r in [poly] + (holes or [])])]
    done, todo = [], T
    while todo:
        q = todo.pop()
        e = [(q[(i + 1) % 3] - q[i]).length for i in range(3)]
        m = max(e)
        if m > size:
            i = e.index(m)
            h = (q[i] + q[(i + 1) % 3]) / 2
            todo += [(q[i], h, q[(i + 2) % 3]), (h, q[(i + 1) % 3], q[(i + 2) % 3])]
        else:
            done.append(q)
    for q in done:
        w = [place(p.x, p.y) for p in q]
        if all(w):
            D.raw(w, [(0, 1, 2)], c)


def on_side(sg, off=.003, tree=HULL, y=3):
    def f(s, z):
        h = tree.ray_cast(Vector((X(s), sg * y, z)), Vector((0, -sg, 0)))
        return h[0] + h[1] * (off if h[1].y * sg > 0 else -off) if h[0] else None
    return f


def on_top(off=.003, tree=WTREE):
    def f(s, y):
        h = tree.ray_cast(Vector((X(s), y, 4)), Vector((0, 0, -1)))
        return h[0] + h[1] * (off if h[1].z > 0 else -off) if h[0] else None
    return f


def words(t, place, x, y, h, c, mirror=1, size=.08):
    cu = bpy.data.curves.new('t', 'FONT')
    cu.body, cu.size, cu.align_x, cu.align_y, cu.offset = t, h, 'CENTER', 'CENTER', .012 * h
    cu.resolution_u = 4
    o = bpy.data.objects.new('t', cu); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.update()
    me = o.to_mesh()
    for p in me.polygons:
        q = [me.vertices[i].co for i in p.vertices]
        decal([(x + mirror * v.x, y + v.y) for v in q], place, c, size)
    bpy.data.objects.remove(o)


def star(place, x, y, r, c, back):
    C = lambda R, n=28: [(x + R * math.cos(math.tau * i / n), y + R * math.sin(math.tau * i / n)) for i in range(n)]
    pts = [(x + R * math.sin(math.pi * i / 5), y + R * math.cos(math.pi * i / 5)) for i, R in ((i, r * .98 if i % 2 == 0 else r * .39) for i in range(10))]
    decal(C(r), place, c, .09, [pts])
    for e in (1, -1):
        b = [(x + e * r * .95, y + r * .32), (x + e * r * 2, y + r * .32), (x + e * r * 2, y - r * .22), (x + e * r * .95, y - r * .22)]
        i_ = [(x + e * r * 1.08, y + r * .20), (x + e * r * 1.88, y + r * .20), (x + e * r * 1.88, y - r * .10), (x + e * r * 1.08, y - r * .10)]
        decal(b, place, c, .09, [i_])


def line(pts, place, w=.012, c=LINE):
    for a_, b in zip(pts, pts[1:]):
        a_, b = Vector(a_), Vector(b)
        n = max(1, int((b - a_).length / .12))
        o = (b - a_).normalized().orthogonal() * w / 2
        for i in range(n):
            p, q = a_.lerp(b, i / n), a_.lerp(b, (i + 1) / n)
            v = [place(*(p + o)), place(*(q + o)), place(*(q - o)), place(*(p - o))]
            if all(v):
                D.raw(v, [(0, 1, 2, 3)], c)


for sg in (1, -1):
    S0, S1, S2 = on_side(sg, .005), on_side(sg, .008), on_side(sg, .011)
    mir = -1 if sg < 0 else 1
    # shark mouth: upper lip, corner, lower lip
    up = lambda s: -.405 + .10 * math.sin(max(0, min(1, (s - .46) / 1.35)) * math.pi * .62) - .02 * (s - .46)
    lo = lambda s: up(s) - .345 * max(0, 1 - ((s - .46) / 1.36) ** 2.2)
    xs = [.46 + 1.36 * i / 26 for i in range(27)]
    decal([(s, up(s)) for s in xs] + [(s, lo(s)) for s in xs[-2::-1]], S0, 0x120708, .06)
    mid = [(s, up(s) - (up(s) - lo(s)) * .36) for s in xs[1:-3]] + [(s, up(s) - (up(s) - lo(s)) * .64) for s in xs[-4:0:-1]]
    decal(mid, S1, RED, .06)
    for i in range(13):
        s0 = .47 + i * .098; w = .094; hgt = (up(s0) - lo(s0)) * .43
        decal([(s0, up(s0)), (s0 + w, up(s0 + w)), (s0 + w * .42, up(s0) - hgt)], S2, WHITE, .06)
        if i < 11:
            s0 += .045; decal([(s0, lo(s0)), (s0 + w, lo(s0 + w)), (s0 + w * .5, lo(s0) + hgt * .85)], S2, WHITE, .06)
    line([(s, up(s) + .006) for s in xs], S2, .018, 0x120708); line([(s, lo(s) - .006) for s in xs], S2, .018, 0x120708)
    eye = [(1.06 + .15 * math.cos(t), -.015 + .062 * math.sin(t) - .05 * math.cos(t)) for t in (math.tau * i / 22 for i in range(22))]
    decal(eye, S0, 0x120708, .06); decal([(1.06 + (x - 1.06) * .8, -.015 + (z + .015) * .74) for x, z in eye], S1, WHITE, .06); decal([(1.05 + .045 * math.cos(t), -.012 + .045 * math.sin(t)) for t in (math.tau * i / 14 for i in range(14))], S2, 0x120708, .06)
    words('173', S0, 2.05, .02, .30, 0x2a2f32, -mir if 0 else (1 if sg > 0 else -1))
    star(S0, 5.95, -.18, .21, DGREY, TOP)
    F = on_side(sg, .003, TTREE, 6)
    words('DK', F, 14.62, 1.25, .78, 0x2f3437, 1 if sg > 0 else -1, .12); words('78-173', F, 14.70, .72, .20, 0x2f3437, 1 if sg > 0 else -1, .12)
    decal([(13.94, 2.02), (15.64, 2.02), (15.62, 2.25), (13.99, 2.25)], F, 0xd9b51e, .12); decal([(13.92, 2.06 - .10), (15.645, 1.96), (15.64, 2.0), (13.93, 2.0)], F, 0x15181a, .12)
    # panel lines
    for s in (2.3, 5.55, 7.4, 9.0, 10.4, 11.8, 13.1):
        st = at(ST, s); line([(s, st[2] + .12), (s, st[3] - .10)], S0)
    line([(2.4, -.42), (13.0, .10)], S0); line([(5.6, .42), (13, .42)], S0, .010); line([(.95, -.02), (1.0, .02)], S0)
    for s, z, w, h in ((3.0, -.18, .55, .30), (4.6, -.55, .5, .26), (7.8, .12, .7, .24), (9.9, -.30, .6, .22)):
        line([(s, z), (s + w, z), (s + w, z + h), (s, z + h), (s, z)], S0, .010)
    TT = on_top(.003); y = lambda v: sg * v
    for v in (1.1, 1.8, 3.4, 4.2, 5.0, 6.2, 7.0, 7.8):
        le, ch = at(WG, v)[1:3]; line([(le + .10 * ch, y(v)), (le + .72 * ch, y(v))], TT)
    for f in (.14, .45):
        line([(at(WG, v)[1] + at(WG, v)[2] * f, y(v)) for v in (.72, 2.3, 3.0, 4.4, 5.8, 7.2, 8.2)], TT)
    decal([(at(WG, v)[1] + at(WG, v)[2] * f, y(v)) for v, f in ((1.0, .30), (1.0, .60), (1.12, .60), (1.12, .30))], TT, DGREY, .12)
star(lambda u, v: on_top(.003)(7.55 - v, 5.9 - u), 0, 0, .42, DGREY, TOP)
words('USAF', lambda u, v: on_top(.003)(7.65 - v, -5.9 - u), 0, 0, .62, DGREY, 1, .12)

# --- light underside, worn paint
bmesh.ops.remove_doubles(D.bm, verts=list(D.bm.verts), dist=1e-5)
marks = D.done(normals=False)
objs = {'body': [m.done() for m in (body, wings, tail, nac, pods, frame, inner, metal, P)] + [marks, glass.done()], 'tub': [tub.done()], 'gun': [gun.done()], 'stores': [W.done()]}
for k, m in legs.items():
    objs[k] = [m.done()]
for L, m in fans.items():
    objs['fan_' + L] = [m.done()]
hinges = {}
for k, (m, p0, p1, sg) in move.items():
    objs[k] = [m.done()]; hinges[k] = (p0, p1, sg)
bpy.data.objects['fan_L'].location, bpy.data.objects['fan_R'].location, bpy.data.objects['gun'].location = (X(9.45), EY, EZ), (X(9.45), -EY, EZ), (X(0), 0, GZ)
bpy.context.view_layer.update()
allm = [o for o in bpy.data.objects if o.type == 'MESH']
lo_, up_ = lin(LOW), lin(TOP)
for o in allm:
    if o.data.materials[0] != PAINT or o == marks:
        continue
    me, M = o.data, o.matrix_world
    col = me.color_attributes['Col'].data
    for li, l in enumerate(me.loops):
        n = me.corner_normals[li].vector
        p = M @ me.vertices[l.vertex_index].co
        k = max(0, min(1, (.15 - n.z) / .5)) if abs(p.y) < 2.7 or p.x > -5 else .4
        g = .5 * noise.noise(p * 1.7) + .35 * noise.noise(Vector((p.x * 1.2, p.y * 6, p.z * 6)))
        d = 1 + .16 * g
        if p.x > 5.4 and p.z < .1:
            d *= 1 - .22 * max(0, min(1, (p.x - 5.4) / 1.5)) * (.6 + .4 * noise.noise(p * 5))                    # gun soot
        if abs(p.y) > .75 and p.x < -2.9 and p.z > .4 and abs(p.y) < 2.3:
            d *= 1 - .20 * min(1, (-2.9 - p.x) / .8)
        c = [(q * (1 - k) + w * k) * d for q, w in zip(up_, lo_)]
        col[li].color = (*c[:3], 1)
blk = [o for o in allm if o.name not in ('canopy_glass', 'marks', 'fan_L', 'fan_R')]
bake_ao([o for o in allm if o.name not in ('canopy_glass', 'marks') and o.name[:3] != 'brk'], blk, .7, 20, .30)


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
    M = Matrix.Translation(p) @ (rot or Matrix.Identity(4))
    o.data.transform(M.inverted()); o.matrix_world = M


for k, v in objs.items():
    join(k, v)
for k, p in (('gear_L', (X(8.35), PY, PZ)), ('gear_R', (X(8.35), -PY, PZ)), ('gear_T', (nx, ny, -.72))):
    origin(bpy.data.objects[k], Vector(p))
for k, (p0, p1, sg) in hinges.items():
    y = (p1 - p0).normalized() * sg
    x = (Vector((1, 0, 0)) - y * y.x).normalized()
    origin(bpy.data.objects[k], p0, Matrix((x, y, x.cross(y))).transposed().to_4x4())
print('triangles', sum(tris(o) for o in bpy.data.objects if o.type == 'MESH'), {o.name: tris(o) for o in bpy.data.objects if o.type == 'MESH'})
bpy.context.view_layer.update()
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'a10.blend'), compress=True)
export(OUT, 86)
if PREVIEW:
    for n, cam, tgt, lens in (('left', (15, 13, 6), (-.3, 0, 0), 46), ('nose', (12.5, -4.2, .9), (5, 0, -.1), 60), ('front', (24, 0, 1.6), (0, 0, .2), 52), ('top', (-6, 0, 25), (-.4, 0, 0), 48), ('below', (10, 12, -9), (0, 0, 0), 46), ('rear', (-16, -12, 6), (-1, 0, .2), 50)):
        studio(cam, tgt, os.path.join(PREVIEW, n + '.png'), (900, 600), lens, 12, (50, 0, 130 if n != 'nose' else 60) if n != 'below' else (130, 0, 60))
