"""Offshore ship and rigs, after four reference pictures (see spec.md).
blender -b --factory-startup --python build_offshore.py -- NAME out.glb     NAME: support_ship, platform_complex, drilling_rig, jackup_rig
Axes: x forward, y left, z up. Metres. z = 0 is the water."""
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from helpers import Mesh, bake_ao, bounds, export, material, origin, split_long, tris

NAME, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
PAINT, STEEL = material('paint', .6), material('steel', .55)
S = Mesh('solid', PAINT, 50)        # walls, decks, tanks: gets extra points for soft shading
L = Mesh('lattice', STEEL, 50)      # thin bars
D = Mesh('marks', PAINT, 50)        # flat paint on the decks
CR = []                             # (mesh, pivot) of every crane
rnd = random.Random(7)

WHITE, OFF, GREY, DARK, BLK = 0xe4e6e4, 0xcfd0ca, 0x8b9092, 0x3b4043, 0x17191b
YEL, ORG, RUST, BEIGE, RED = 0xe0a81c, 0xd8662a, 0x8c4a34, 0xb3a383, 0xb8322a


# --- parts
def bar(a, b, r, c, m=None, n=4):
    (m or L).cyl(a, b, r, c, n=n, caps=False)


def prism(poly, z0, z1, c, m=None, top=None):
    m = m or S
    n = len(poly)
    m.raw([(x, y, z) for z in (z0, z1) for x, y in poly], [tuple(range(n))[::-1]] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], c)
    m.raw([(x, y, z1) for x, y in poly], [tuple(range(n))], c if top is None else top)


def rect(cx, cy, w, d): return [(cx - w / 2, cy - d / 2), (cx + w / 2, cy - d / 2), (cx + w / 2, cy + d / 2), (cx - w / 2, cy + d / 2)]


def truss(a, b, w0, w1, bays, c, r=.22, br=.12, m=None, cross=False, up=(0, 0, 1)):
    """Square lattice girder from a to b. c is a colour or a function of the bay number."""
    a, b = Vector(a), Vector(b)
    d = (b - a).normalized()
    u = d.cross(Vector(up))
    u = (u if u.length > .05 else Vector((0, 1, 0))).normalized()
    v = u.cross(d)
    P = lambda i, k: a.lerp(b, i / bays) + (u * (1, 1, -1, -1)[k % 4] + v * (1, -1, -1, 1)[k % 4]) * (w0 + (w1 - w0) * i / bays) / 2
    for i in range(bays):
        q = c(i) if callable(c) else c
        for k in range(4):
            bar(P(i, k), P(i + 1, k), r, q, m)
            bar(P(i + 1, k), P(i + 1, k + 1), br, q, m)
            bar(P(i, k + (i % 2)), P(i + 1, k + 1 - (i % 2)), br, q, m)
            if cross:
                bar(P(i, k + 1 - (i % 2)), P(i + 1, k + (i % 2)), br, q, m)


def rail(pts, z, c=OFF, closed=True, step=3.5):
    P = [Vector((x, y, z)) for x, y in pts]
    for a, b in zip(P, P[1:] + (P[:1] if closed else [])):
        n = max(1, round((b - a).length / step))
        for h in (.55, 1.1):
            bar(a + Vector((0, 0, h)), b + Vector((0, 0, h)), .045, c)
        for i in range(n):
            p = a.lerp(b, i / n)
            bar(p, p + Vector((0, 0, 1.1)), .05, c)


def windows(a, b, z, n, w=.9, h=.9, c=0x1c2730):
    """A row of n windows along the wall from a to b."""
    a, b = Vector((*a, z)), Vector((*b, z))
    t = math.atan2(b.y - a.y, b.x - a.x)
    for i in range(n):
        S.box((w, .16, h), a.lerp(b, (i + .5) / n), c, (0, 0, t))


def tank(a, b, r, c, n=14):
    """Cylinder with rounded ends."""
    a, b = Vector(a), Vector(b)
    d = (b - a).normalized()
    S.cyl(a, b, r, c, n=n, caps=False)
    for p, e in ((a, -d), (b, d)):
        S.cyl(p, p + e * r * .32, r, c, r * .72, n, False)
        S.cyl(p + e * r * .32, p + e * r * .46, r * .72, c, r * .1, n)


def ring(m, C, z, r0, r1, c, n=48, start=0.0):
    V = [(C[0] + r * math.cos(start + math.tau * i / n), C[1] + r * math.sin(start + math.tau * i / n), z) for r in (r0, r1) for i in range(n)]
    m.raw(V, [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)], c)


def helideck(C, z, inr, deck, circle, letter=WHITE, edge=WHITE, turn=0.0, frame=GREY):
    """Eight-sided deck with a landing circle, an H, a safety net and beams below. inr: centre to flat side."""
    R, a0 = inr / math.cos(math.pi / 8), math.pi / 8
    o = lambda r: [(C[0] + r * math.cos(a0 + math.tau * i / 8), C[1] + r * math.sin(a0 + math.tau * i / 8)) for i in range(8)]
    prism(o(R), z - .55, z, frame, top=deck)
    ring(D, C, z + .06, R * .925, R * .955, edge, 8, a0)
    ring(D, C, z + .06, inr * .56, inr * .66, circle)
    k, ca, sa = inr * .17, math.cos(turn), math.sin(turn)
    for x, y, w, h in ((0, k, 2.5 * k, .32 * k), (0, -k, 2.5 * k, .32 * k), (0, 0, .32 * k, 2 * k)):
        D.raw([(C[0] + (x + p * w / 2) * ca - (y + q * h / 2) * sa, C[1] + (x + p * w / 2) * sa + (y + q * h / 2) * ca, z + .07 + .01 * (w < h)) for p, q in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [(0, 1, 2, 3)], letter)
    A, B = [Vector((*p, z - .25)) for p in o(R)], [Vector((*p, z + .2)) for p in o(R + 1.7)]
    for i in range(8):
        j = (i + 1) % 8
        bar(B[i], B[j], .07, OFF)
        bar(A[i].lerp(B[i], .5), A[j].lerp(B[j], .5), .035, OFF)
        for k in range(8):
            bar(A[i].lerp(A[j], k / 8), B[i].lerp(B[j], k / 8), .045, OFF)
    for i in range(-2, 3):
        y = i * inr * .4
        w = min(inr, R * .92 - max(0, abs(y) - inr * .41)) * .95
        S.box((2 * w, .35, .9), (C[0], C[1] + y, z - .95), frame)
        S.box((.35, 2 * w, .7), (C[0] + y, C[1], z - .88), frame)


def crane(base, z, slew, reach, pitch, ped, cab, boom, r=1.1, w=1.8, bays=14, apex=8.0, drop=8.0):
    """Lattice crane. The part that turns is its own node, with its pivot on the pedestal."""
    p = Vector((*base, z))
    m = Mesh(f'crane_{len(CR) + 1}', STEEL, 50)
    m.T = Matrix.Translation(p) @ Matrix.Rotation(math.radians(slew), 4, 'Z')
    m.cyl((0, 0, 0), (0, 0, .8), r * 1.5, ped, n=16)
    m.box((r * 3.4, r * 2.6, r * 2), (-r * .7, 0, .8 + r), cab, bevel=.1)
    m.box((r * 1.5, r * 1.1, r * 1.5), (r * 1.6, r * 1.7, .8 + r), WHITE, bevel=.08)
    m.box((r * .1, r * .9, r * .8), (r * 2.37, r * 1.7, 1 + r), 0x1c2730)
    foot, top = Vector((r * 1.2, 0, .8 + r * 1.2)), Vector((-r * 1.2, 0, apex))
    e = math.radians(pitch)
    tip = foot + Vector((math.cos(e), 0, math.sin(e))) * reach
    for s in (1, -1):
        bar((r * .8, s * r, 1), top + Vector((0, s * .3, 0)), .16, cab, m)
        bar((-r * 2.2, s * r, 1), top + Vector((0, s * .3, 0)), .16, cab, m)
        bar(top + Vector((0, s * .3, 0)), foot.lerp(tip, .97) + Vector((0, s * w * .3, w * .4)), .05, BLK, m)
        bar(top + Vector((0, s * .3, 0)), foot.lerp(tip, .55) + Vector((0, s * w * .4, w * .5)), .04, BLK, m)
    k = foot.lerp(tip, .1)
    truss(foot, k, w * .5, w, 2, boom, .13, .07, m)
    truss(k, foot.lerp(tip, .85), w, w, bays, boom, .13, .07, m)
    truss(foot.lerp(tip, .85), tip, w, w * .45, 3, boom, .13, .07, m)
    if drop:
        bar(tip, tip - Vector((0, 0, drop)), .05, BLK, m)
        m.box((.7, .5, 1.1), tip - Vector((0, 0, drop)), YEL, bevel=.1)
    CR.append((m, p))


def legs(xs, ys, z1, r, c, z0=-14.0, splay=.06, brace=None, star=False):
    """Fixed steel legs, spreading a little towards the sea bed, with cross bracing."""
    cx, cy = sum(xs) / len(xs), sum(ys) / len(ys)
    P = lambda x, y, z: Vector((x + (x - cx) / max(1, abs(xs[-1] - cx)) * splay * (z1 - z), y + (y - cy) / max(1, abs(ys[-1] - cy)) * splay * (z1 - z), z))
    for x in xs:
        for y in ys:
            S.cyl(P(x, y, z0), P(x, y, z1), r, c, n=12, caps=False)
            if star:
                for i in range(4):
                    a = math.tau * i / 4 + .6
                    bar(P(x, y, 7), P(x, y, 0) + Vector((3 * math.cos(a), 3 * math.sin(a), -1)), r * .32, c, n=6)
    b = brace or c
    lv = (z0 + 1, 1.5, z1 - .8)
    E = [((x, y), (x2, y)) for y in ys for x, x2 in zip(xs, xs[1:])] + [((x, y), (x, y2)) for x in xs for y, y2 in zip(ys, ys[1:])]
    for p, q in E:
        for z in lv[1:]:
            bar(P(*p, z), P(*q, z), r * .42, b, n=6)
        for z, w in zip(lv, lv[1:]):
            bar(P(*p, z), P(*q, w), r * .34, b, n=6)
            bar(P(*q, z), P(*p, w), r * .34, b, n=6)


def clutter(x0, x1, y0, y1, z, cell, high, pal):
    """Deck machinery: boxes, vessels, pipes and small frames, one per cell of a grid."""
    nx, ny = max(1, round((x1 - x0) / cell)), max(1, round((y1 - y0) / cell))
    w, d = (x1 - x0) / nx, (y1 - y0) / ny
    for i in range(nx):
        for j in range(ny):
            x, y, c, h = x0 + (i + .5) * w, y0 + (j + .5) * d, rnd.choice(pal), high * rnd.uniform(.45, 1)
            k = rnd.random()
            if k < .34:
                S.box((w * .8, d * .75, h), (x, y, z + h / 2), c, bevel=.08)
                S.box((w * .4, d * .4, .7), (x + rnd.uniform(-.8, .8), y, z + h + .35), rnd.choice(pal))
            elif k < .54:
                r = min(d * .36, h * .45)
                for e in (-.3, .3):
                    S.box((.3, r * 1.6, r + .5), (x + e * w, y, z + (r + .5) / 2), DARK)
                tank((x - w * .36, y, z + r + .5), (x + w * .36, y, z + r + .5), r, c, 10)
            elif k < .70:
                r = min(w, d) * .22
                for e in (-.24, .24):
                    tank((x + e * w, y, z + .3), (x + e * w, y, z + h * rnd.uniform(1, 1.5)), r, c, 9)
            else:
                q = rnd.choice(pal)
                truss((x, y, z), (x, y, z + h * 1.2), min(w, d) * .8, min(w, d) * .8, 1, q, .13, .08)
                S.box((w * .85, d * .85, .2), (x, y, z + h * .62), GREY)
                S.box((w * .45, d * .5, h * .5), (x, y, z + h * .25), c)
    for i in range(max(2, nx)):                                                 # pipe runs above it all
        y, h = rnd.uniform(y0 + .5, y1 - .5), z + high * rnd.uniform(.5, 1.05)
        bar((x0, y, h), (x1, y, h), rnd.uniform(.13, .3), rnd.choice(pal), n=6)
        x = rnd.uniform(x0 + .5, x1 - .5)
        bar((x, y0, h + .5), (x, y1, h + .5), rnd.uniform(.13, .26), rnd.choice(pal), n=6)


def stairs(a, b, w=1.0, c=GREY):
    a, b = Vector(a), Vector(b)
    s = (b - a).cross(Vector((0, 0, 1))).normalized() * w / 2
    n = max(3, round((b - a).length / .9))
    for e in (s, -s):
        bar(a + e, b + e, .12, c)
        bar(a + e + Vector((0, 0, 1)), b + e + Vector((0, 0, 1)), .05, c)
    for i in range(n):
        p = a.lerp(b, (i + .5) / n)
        bar(p + s, p - s, .1, c)


def bridge(a, b, c, w=2.6):
    truss(a, b, w, w, max(4, round((Vector(b) - Vector(a)).length / 2.6)), c, .16, .1)
    a, b = Vector(a), Vector(b)
    d = b - a
    S.box((d.length, w * .8, .15), (a + b) / 2 - Vector((0, 0, w / 2 - .1)), GREY, (0, -math.asin(d.z / d.length), math.atan2(d.y, d.x)))


# --- models
def support_ship():
    GREEN, KEEL, DECK = 0x0c8a48, 0x7c2b25, 0xa8967c
    U = [0, .06, .14, .24, .36, .48, .58, .66, .73, .79, .84, .88, .915, .945, .968, .985, .996]
    bow = lambda z: 43.6 + .3 * z

    def loop(z, x0=-38.0, inset=0.0):
        P = []
        for u in U:
            x = x0 + (bow(z) - x0) * u
            run = 25 - .7 * max(0, z)
            s = max(0, (x - (bow(z) - run)) / run)
            b = 10.4 * (1 - s ** 2.5) ** .6 * (.80 if z < -4.5 else .95 if z < -3.5 else 1) - .05 * max(0, -31 - x) ** 1.5
            zz = max(z, -5 + 4.4 * (max(0, -19 - x) / 19) ** 1.4)
            P.append((x - inset * (u > .5) + inset * (u == 0), max(.05, b - inset), zz))
        return [Vector(p) for p in P] + [Vector((x, -y, z_)) for x, y, z_ in P[::-1]]
    S.loft([loop(z) for z in (-5, -4, -2.6, 0, .7)], KEEL, cap0=True, cap1=True)
    S.loft([loop(z) for z in (.7, 2.6, 4.4)], GREEN, cap0=True, cap1=True)
    S.loft([loop(4.4), loop(5.6), loop(5.6, inset=.35), loop(4.4, inset=.35)], GREEN)
    S.raw([p + Vector((0, 0, .06)) for p in loop(4.4, inset=.3)], [tuple(range(2 * len(U)))], DECK)
    S.loft([loop(z, 9) for z in (4.4, 6.4, 8.2)], GREEN, cap0=True, cap1=True)
    band = S.loft([loop(z, 4) for z in (8.2, 9.7, 11.2)], WHITE, cap0=True, cap1=True)
    S._paint([f for f in band if len(f.verts) == 4 and f.calc_center_median().x > 35], GREEN)      # the bow itself is green to the top
    prism(rect(6.5, 0, 5, 19.6), 4.4, 8.25, WHITE)
    e = [(p.x, p.y) for p in loop(11.2, 4, .25)]
    rail(e[::2], 11.2, OFF, step=4)
    for sg in (1, -1):                                                         # fenders, side openings and rubbing strake
        for x in range(-33, 8, 8):
            S.box((.9, .5, 2.6), (x, sg * (10.4 - .05 * max(0, -31 - x) ** 1.5), 3.4), BLK, bevel=.12)
        S.box((52, .35, .35), (-6, sg * 10.45, 1.9), 0x0d5a35)
        for x in (12, 16, 20):
            S.cyl((x, sg * 10.2, 7.4), (x, sg * 10.55, 7.4), .45, 0x1c2730, n=10)
        S.box((3, .3, 1.2), (31, sg * 9.0, 6.6), BLK, (0, 0, -sg * .42))
        rail([(x, sg * 10.1) for x in (-37, -24, -10, 3)], 5.6, OFF, False, 4)
    # quarters and bridge
    house = lambda x0, x1, w, k=3.5: [(x0, -w), (x1 - k, -w), (x1, -w * .5), (x1, w * .5), (x1 - k, w), (x0, w)]
    prism(house(5, 27.5, 9.2), 11.2, 14.0, WHITE, top=0xb9bdbb)
    rail(house(5.2, 27.2, 8.9), 14.0, OFF)
    prism(house(11, 27, 8.2), 14.0, 15.1, WHITE)
    prism(house(11.1, 26.9, 8.1), 15.1, 16.4, 0x16232c)
    prism(house(10.6, 27.6, 8.7), 16.4, 16.9, WHITE, top=0xc4c8c6)
    q = house(11, 27, 8.2)
    for a, b in zip(q, q[1:]):
        n = max(2, round((Vector(b) - Vector(a)).length / 1.7))
        for i in range(n + 1):
            p = Vector(a).lerp(Vector(b), i / n)
            S.box((.16, .16, 1.4), (p.x, p.y, 15.7), WHITE)
    prism(house(11, 27.3, 8.35), 14.65, 14.95, RED)
    for sg in (1, -1):
        prism(rect(19.5, sg * 9.0, 4.5, 3.4), 14.0, 16.9, WHITE)
        S.box((3.6, 3.5, 1.1), (19.5, sg * 9.05, 15.75), 0x16232c)
        for z, n in ((12.7, 9), (10.0, 10)):
            windows((7, sg * (9.2 if z > 11 else 10.35)), (22, sg * (9.2 if z > 11 else 10.35)), z, n)
        S.box((4, 2.6, 6), (8, sg * 5.6, 17), WHITE, (0, .12, 0), .3)           # funnels
        S.box((3.4, 2.2, 1.2), (8.5, sg * 5.6, 20.3), DARK, (0, .12, 0), .2)
    prism(rect(18, 0, 9, 8), 16.9, 19.4, WHITE, top=0xc4c8c6)
    windows((14, -4), (22, -4), 18.4, 5); windows((22.5, -3.5), (22.5, 3.5), 18.4, 4)
    rail(rect(18, 0, 9, 8), 19.4)
    prism(rect(16.5, 0, 4.4, 4.4), 19.4, 20.4, RED)                             # mast
    for y in (1.5, -1.5):
        truss((16.5, y, 20.4), (16.5, y, 31), 1.0, .6, 7, DARK, .12, .07)
        bar((16.5, y, 31), (16.5, y, 34.5), .08, DARK)
    for z, w in ((23, 5), (26, 6.5), (29, 5)):
        S.box((1.8, w, .25), (16.5, 0, z), DARK)
        S.box((.5, w * .8, .35), (17.6, 0, z + .7), 0x23272a if z < 28 else WHITE, bevel=.1)
    for x, y, z, r in ((22, 5.6, 18.4, 1.1), (12.8, -6.2, 18.3, 1.0), (13, 6.4, 18.6, 1.3), (21, -1.9, 20.9, .7)):
        S.cyl((x, y, 16.9 if z < 20 else 19.4), (x, y, z), .25, WHITE, n=8); S.ball((x, y, z), r, 0xf0f1ef, 14)
    # helideck over the bow
    H, hz = (41.5, 0), 16.6
    helideck(H, hz, 13, 0xa59e98, 0xe2cf2f, turn=math.pi / 2)
    for sg in (1, -1):
        for a, b in (((31, 8.4, 11), (33, 11, 15.4)), ((37, 6.0, 10.4), (43, 10.8, 15.4)), ((41, 4.0, 10.6), (50, 6.5, 15.4)), ((36, 7.2, 8), (30.5, 10.5, 15.4))):
            bar((a[0], sg * a[1], a[2]), (b[0], sg * b[1], b[2]), .28, WHITE, S, 8)
        bar((44, sg * 2, 10.6), (52, sg * 1.5, 15.4), .24, WHITE, S, 8)
        stairs((27, sg * 6.5, 14), (30, sg * 8.5, 16.4))
    # working deck: big white crane with its reel, folded towards the stern
    m = Mesh('crane_1', PAINT, 50)
    c0 = Vector((-12, -4.2, 11.4))
    S.cyl((-12, -4.2, 4.4), c0, 2.5, WHITE, 2.1, 20)
    S.cyl((-12, -4.2, 10.4), (-12, -4.2, 10.8), 3.1, GREY, n=20)
    m.T = Matrix.Translation(c0) @ Matrix.Rotation(math.radians(176), 4, 'Z')
    m.cyl((0, 0, 0), (0, 0, 1), 2.4, WHITE, n=20)
    m.box((4.6, 4.0, 4.2), (-.6, 0, 3), WHITE, bevel=.3)
    m.box((2, 1.6, 2.2), (2, 2.6, 2.4), WHITE, bevel=.2); m.box((.1, 1.3, 1.2), (3.03, 2.6, 2.7), 0x16232c)
    m.cyl((-3.4, -1.7, 5.4), (-3.4, 1.7, 5.4), 2.5, BLK, n=24)
    for y in (-1.8, 1.8):
        m.cyl((-3.4, y - .12, 5.4), (-3.4, y + .12, 5.4), 3.0, WHITE, n=24)
    P = [(0, 4.2), (8, 6.4), (16, 8.6), (21, 9.2)]
    W = [(1.6, 2.2), (1.4, 2.4), (1.1, 1.7), (.8, 1.1)]
    m.loft([[Vector((x, y * w, z + s * h / 2)) for y, s in ((1, 1), (-1, 1), (-1, -1), (1, -1))] for (x, z), (w, h) in zip(P, W)], WHITE, cap0=True, cap1=True)
    m.loft([[Vector((x, y * w, z + s * h / 2)) for y, s in ((1, 1), (-1, 1), (-1, -1), (1, -1))] for (x, z), (w, h) in zip([(20.6, 9.6), (22.4, 7), (20, 1.6)], [(1.0, 1.4), (.9, 1.6), (.5, .8)])], WHITE, cap0=True, cap1=True)
    for y in (-1, 1):
        m.cyl((1.8, y, 2.4), (9.5, y, 5.6), .32, GREY, n=10)
        m.cyl((15.5, y * .9, 8.6), (21.8, y * .7, 6.4), .2, GREY, n=8)
    CR.append((m, c0))
    S.box((3, 2.2, .7), (-25.5, -3.4, 18.6), GREY); [bar((-25.5 + d, -3.4, 4.4), (-25.5, -3.4, 18.4), .3, WHITE, S, 8) for d in (-2, 2)]     # boom rest
    for x, y, w, d, h, c in ((-2, 2.5, 6, 2.5, 2.6, WHITE), (-2, 5.4, 6, 2.5, 2.6, 0x2b5a9c), (-3, -7.6, 6, 2.5, 2.6, WHITE), (-19, 6.2, 4, 3.4, 2.4, YEL), (-24.5, 5.6, 3, 3, 3, YEL), (-22, -7.0, 3.6, 2.6, 1.8, YEL), (-27, -6.6, 2.4, 2.4, 2.4, YEL),
                             (-31, 6.6, 6, 2.5, 2.6, ORG), (-34, -6.2, 3, 3, 1.6, GREY), (-8.5, 6.4, 3, 4, 3.4, OFF)):
        S.box((w, d, h), (x, y, 4.46 + h / 2), c, bevel=.1)
        for i in range(1, int(w)):
            S.box((.12, d + .08, h * .86), (x - w / 2 + i, y, 4.46 + h / 2), c)
    for x, y in ((-31, 1.8), (-20.5, 1.2)):                                       # cable drums
        S.cyl((x, y - 1.4, 6.6), (x, y + 1.4, 6.6), 1.5, DARK, n=18)
        for e in (-1.5, 1.5):
            S.cyl((x, y + e - .12, 6.6), (x, y + e + .12, 6.6), 2.1, YEL, n=18)
    truss((-14, 8.6, 4.4), (-14, 8.6, 13), 1.4, 1.0, 5, WHITE, .12, .07); truss((-14, 8.6, 13), (2, 8.2, 11), 1.0, .6, 8, WHITE, .1, .06)       # second, slim crane
    S.cyl((-36.2, -7.5, 5), (-36.2, 7.5, 5), .6, DARK, n=12)                    # stern roller
    for sg in (-1, 1):                                                          # rescue boats in their cradles
        S.loft([[Vector((x, sg * 9.2 + w * math.cos(t), 8.6 + h * math.sin(t))) for t in (math.pi + math.pi * k / 8 for k in range(9))] for x, w, h in ((-1.2, .7, .7), (0, 1.1, 1.2), (3.2, 1.1, 1.2), (4.8, .15, .3))], ORG, close=False)
        S.box((5.2, 2.0, .3), (1.6, sg * 9.2, 8.6), RED, bevel=.1); S.box((1.4, 1.1, 1.2), (.8, sg * 9.2, 9.2), DARK, bevel=.15)
        for x in (0, 3.2):
            bar((x, sg * 7.8, 4.5), (x, sg * 7.6, 10.6), .16, WHITE); bar((x, sg * 7.6, 10.6), (x, sg * 9.4, 11.2), .16, WHITE); bar((x, sg * 9.4, 11.2), (x, sg * 9.2, 9), .04, BLK)


def clad(cx, cy, w, d, z0, h, wall, rim, ribs=2.4):
    """A walled deck module: floor and roof rims, ribbed walls, doors and openings."""
    prism(rect(cx, cy, w, d), z0, z0 + h, wall, top=GREY)
    for z in (z0, z0 + h):
        for a, b in zip(rect(cx, cy, w + .5, d + .5), rect(cx, cy, w + .5, d + .5)[1:] + rect(cx, cy, w + .5, d + .5)[:1]):
            m, t = (Vector(a) + Vector(b)) / 2, Vector(b) - Vector(a)
            S.box((t.length, .5, .8), (m.x, m.y, z), rim, (0, 0, math.atan2(t.y, t.x)))
    for sg in (1, -1):
        for i in range(int(w / ribs) + 1):
            x = cx - w / 2 + i * ribs
            S.box((.22, .3, h), (x, cy + sg * d / 2, z0 + h / 2), wall)
            if rnd.random() < .42:
                S.box((ribs * .75, .24, h * rnd.choice((.3, .45, .7))), (x + ribs / 2, cy + sg * d / 2, z0 + h * rnd.uniform(.42, .6)), rnd.choice((DARK, 0x6b5a46, OFF, 0xc2b493, RUST)))
        for i in range(int(d / ribs) + 1):
            y = cy - d / 2 + i * ribs
            S.box((.3, .22, h), (cx + sg * w / 2, y, z0 + h / 2), wall)
    rail(rect(cx, cy, w, d), z0 + h + .4, RUST, step=6)


def platform_complex():
    PAL = (BEIGE, OFF, OFF, RUST, GREY, 0xa8683f, 0xc9bda2, WHITE)
    LEG = 0xd2a42a
    band = lambda i: (RED, WHITE)[(i // 2) % 2]
    for cx, d in ((-60, 30), (0, 27), (60, 29)):
        legs([cx - 16, cx - 5.5, cx + 5.5, cx + 16], [-9, 9], 16, .95, LEG, splay=.05, star=True)
        clad(cx, 0, 42, d, 16, 9.5, 0xa88f74, RUST)
        S.box((38, 3.2, .3), (cx, -d / 2 - 1.8, 16.4), GREY); rail([(cx - 19, -d / 2 - 3.3), (cx + 19, -d / 2 - 3.3)], 16.5, YEL, False)
        for i in range(13):                                                     # frames, pipes and boxes hung on the front wall
            x, z = cx - 20 + i * 3.3, rnd.uniform(18, 24)
            q = rnd.choice(PAL)
            S.box((rnd.uniform(1, 2.8), 1.4, rnd.uniform(1.2, 3)), (x, -d / 2 - .8, z), q, bevel=.06)
            bar((x, -d / 2 - 1.2, 16.5), (x, -d / 2 - 1.2, 25.4), .16, rnd.choice((RUST, 0xb06a45, BEIGE)), n=6)
        for z in (18.4, 20.7, 23.2):
            bar((cx - 20.5, -d / 2 - 1.3, z), (cx + 20.5, -d / 2 - 1.3, z), .2, rnd.choice((0xb06a45, OFF, BEIGE)), n=6)
        for i in range(8):
            x = cx - 18 + i * 5.1
            bar((x, -d / 2, 14.6), (x, -d / 2 - 3.2, 16.3), .14, RUST)
        stairs((cx + 12, -d / 2 - 1.8, 16.5), (cx + 2, -d / 2 - 1.8, 25.5), c=YEL)
    # left: big roof of round vessels, orange crane
    clad(-54, 5, 27, 16, 25.5, 6, 0xb5a88c, RUST)
    for i in range(5):
        tank((-66, -.8 + i * 2.9, 33.4), (-43, -.8 + i * 2.9, 33.4), 1.4, (0xa9adab, 0xc4c6c0)[i % 2], 16)
    clutter(-80, -68.5, -13, 13, 25.6, 3.2, 6, PAL); clutter(-67, -40, -14, -3.6, 25.6, 3.2, 5.5, PAL); clutter(-67, -41, 11.5, 14, 31.6, 3, 4, PAL)
    S.cyl((-70, -11.5, 16), (-70, -11.5, 36), 1.3, ORG, n=16)
    crane((-70, -11.5), 36, 155, 26, 38, ORG, ORG, ORG, 1.2, 1.8, 10, 8)
    # middle: tall banded mast, crane post
    truss((-6, 7, 25.5), (-6, 7, 80), 6.4, 2.6, 18, band, .32, .16, cross=True)
    S.box((3.4, 3.4, .4), (-6, 7, 80), DARK); [bar((-6 + a, 7 + b, 80), (-6 + a, 7 + b, 84), .1, DARK) for a, b in ((1, 1), (-1, -1))]
    clad(11, 3, 17, 15, 25.5, 4.5, OFF, RUST)
    for i in range(4):
        tank((4, -2 + i * 3.2, 31.8), (18, -2 + i * 3.2, 31.8), 1.35, WHITE, 16)
    clutter(-20.5, -10.5, -12.8, 13, 25.6, 3.2, 6.5, PAL); clutter(-9, 20.5, -13, -5, 25.6, 3.0, 5, PAL); clutter(-2, 2, -4, 13, 25.6, 3.4, 6, PAL)
    S.cyl((-7, -14.8, 15), (-7, -14.8, 33), 1.15, 0xc9502c, n=16)
    crane((-7, -14.8), 33, 20, 24, 30, ORG, ORG, ORG, 1.1, 1.6, 9, 7)
    truss((20, 14.5, 16), (20, 14.5, 44), 4.4, 4.4, 9, band, .26, .14, cross=True)
    # right: quarters under a pale green helideck
    clad(52, 5, 20, 16, 25.5, 6.5, OFF, RUST)
    for z in (27.6, 30.4):
        windows((43, -3.0), (61, -3.0), z, 9)
    prism(rect(48, 6, 10, 11), 32, 35.5, WHITE)
    windows((43.5, .5), (52.5, .5), 34, 5)
    helideck((70, 3), 35.5, 11, 0x8fbfb0, WHITE, frame=GREY)
    for x in (64, 75):
        for y in (-5, 11):
            bar((x, y, 25.5), (x, y, 34.4), .35, OFF, S, 8)
    bar((64, -5, 26), (75, -5, 34), .18, OFF); bar((75, -5, 26), (64, -5, 34), .18, OFF); bar((75, -5, 26), (75, 11, 34), .18, OFF); bar((75, 11, 26), (75, -5, 34), .18, OFF)
    clutter(40, 80.5, -14, -5.4, 25.6, 3.2, 5, PAL); clutter(43, 53, 1, 11, 35.5, 3.4, 2.5, PAL); clutter(64, 80, -4, 12, 25.6, 4, 4, PAL)
    S.cyl((46, -14.6, 16), (46, -14.6, 31), 1.0, ORG, n=16); S.box((3, 3, 3), (46, -14.6, 32.4), ORG, bevel=.3)
    # small platform behind
    legs([20, 34], [42, 53], 21, .9, LEG, splay=.05)
    clad(27, 47.5, 20, 16, 21, 3.5, 0xa8683f, RUST)
    clutter(18, 36, 40.5, 54.5, 24.6, 3.6, 6, (WHITE, RED, 0x2f6fb0, 0xa8683f, OFF, RUST))
    truss((36, 46, 24.5), (41, 46, 42), 2.4, 1.6, 6, ORG, .2, .12)
    # link bridges
    bridge((-39, -2, 26), (-21, -2, 26), 0xc9b48a, 3.4); bridge((21, -4, 24), (39, -4, 24), 0xc27a48, 3.4)
    bridge((22, 13.5, 28), (26, 40, 26.4), 0xb9553a, 3.0)


def drilling_rig():
    BROWN, TAN = 0x7a4a30, 0x9a7a52
    PAL = (OFF, WHITE, GREY, 0xa9adab, TAN, 0x7d8587)
    X0, X1, Y0, Y1 = -34, 16, -22, 26
    cx, cy, w, d = (X0 + X1) / 2, (Y0 + Y1) / 2, X1 - X0, Y1 - Y0
    legs([-28, -9, 10], [-16, 2, 20], 13, 1.5, BROWN, splay=.07)
    # three open decks with frames between them
    for z, c, k in ((13, 0x6b563e, 0), (18.5, 0x7a6547, 1.5), (24.5, 0x8d8f8c, 0)):
        prism(rect(cx, cy, w + 2 * k, d + 2 * k), z - .8, z, TAN if z < 20 else 0x7d6a4a, top=c)
        rail(rect(cx, cy, w + 2 * k, d + 2 * k), z, YEL if z < 20 else 0xb8923a)
    for z0, z1 in ((13, 17.7), (18.5, 23.7)):
        q = rect(cx, cy, w - 1, d - 1)
        for a, b in zip(q, q[1:] + q[:1]):
            a, b = Vector((*a, z0)), Vector((*b, z0))
            for i in range(9):
                p, r = a.lerp(b, i / 9), a.lerp(b, (i + 1) / 9)
                up = Vector((0, 0, z1 - z0))
                bar(p, p + up, .28, 0x5f4a34)
                bar(*((p, r + up) if i % 2 else (r, p + up)), .16, 0x86683f)
        prism(rect(cx - 2, cy, w - 16, d - 15), z0, z1, 0x6e6455)
        clutter(X1 - 7.5, X1 - 1, Y0 + 2, Y1 - 2, z0, 4.2, 3.6, (TAN, GREY, OFF, RUST)); clutter(X0 + 5, X1 - 9, Y0 + 1, Y0 + 7, z0, 4.4, 3.6, (TAN, GREY, OFF)); clutter(X0 + 5, X1 - 9, Y1 - 7, Y1 - 1, z0, 4.4, 3.6, (TAN, GREY, OFF))
    # white quarters with rows of windows, domed tanks on the roof
    prism(rect(6, -3, 13, 17), 24.5, 34.5, WHITE, top=0xb4b8b7)
    for z in (26.4, 29.3, 32.2):
        windows((12.5, -11), (12.5, 5), z, 8, 1.0, 1.1); windows((0, -11.5), (12, -11.5), z, 6, 1.0, 1.1)
    prism(rect(6, -3, 15, 19), 34.5, 34.9, 0x7d8587); rail(rect(6, -3, 15, 19), 34.9)
    prism(rect(4, -6, 9, 10), 34.9, 41, 0xd5d8d6, top=0xb4b8b7); windows((8.5, -10), (8.5, -2), 39, 4)
    for y in (-8.6, -4):
        S.cyl((4, y, 41), (4, y, 44), 1.7, OFF, n=16); S.cyl((4, y, 44), (4, y, 44.5), 2.1, GREY, n=16); S.ball((4, y, 45.2), (2.0, 2.0, 1.5), 0xdfe1df, 16)
    prism(rect(9, -16, 9, 8), 24.5, 29.5, OFF)
    for x, y, r, h in ((7, 8, 1.4, 42), (7, 11.6, 1.4, 40), (3, 9.8, 1.1, 46)):
        S.cyl((x, y, 24.5), (x, y, h), r, 0xc2c7c8, n=16)
        for z in range(28, h, 4):
            S.cyl((x, y, z), (x, y, z + .3), r + .7, GREY, n=12)
        bar((x, y, h), (x, y, h + 6), .16, GREY, n=6)
    clutter(8, 15.5, 14, 25, 24.6, 3.8, 6, PAL); clutter(-2, 7, 14, 25, 24.6, 4.4, 9, PAL); clutter(-33, -20, -21, 25, 24.6, 4.8, 8, PAL); clutter(-19, -2, -21, -9, 24.6, 4.6, 7, PAL)
    # derrick on its raised floor
    dx, dy = -11, 13
    prism(rect(dx, dy, 15, 15), 24.5, 33, 0x848b8d, top=0x5c6265); rail(rect(dx, dy, 15, 15), 33)
    truss((dx, dy, 33), (dx, dy, 78), 10.5, 3.2, 15, 0x747b7e, .3, .15, cross=True)
    S.box((5.2, 5.2, .5), (dx, dy, 78.2), 0x6b7275); rail(rect(dx, dy, 5, 5), 78.4); S.box((2.6, 2.6, 2), (dx, dy, 79.6), GREY)
    bar((dx, dy, 80), (dx, dy, 87), .14, DARK); bar((dx, dy, 33), (dx, dy, 60), .25, DARK, n=6); S.box((1.6, 1.6, 3), (dx, dy, 60), YEL, bevel=.2)
    S.box((8, 4, .3), (dx, dy, 62), GREY)
    for k in range(9):
        bar((dx - 4 + k * .5, dy + 3, 33.2), (dx - 4 + k * .5, dy + 2.2, 61), .1, 0x55595b)
    # yellow cranes
    for (x, y), s, z1 in (((17.5, -19), -100, 36), ((17.5, 13), 78, 38)):
        S.cyl((x, y, 13 if y > 0 else 18), (x, y, z1), 1.15, YEL, n=18); S.cyl((x, y, 26), (x, y, 26.4), 2.3, 0xb8923a, n=18); S.cyl((x, y, z1 - 2), (x, y, z1 - 1.6), 2.1, 0xb8923a, n=18)
        crane((x, y), z1, s, 27, 6, YEL, 0xc98f1c, 0x5b5f60, 1.15, 1.8, 13, 8.5, 7)
    # side boom with a flare
    truss((-16, 26, 27), (-16, 50, 34), 4.4, 1.6, 9, 0x6f777a, .2, .12, cross=True); bar((-16, 26, 16), (-16, 42, 30), .3, 0x6f777a)
    bar((-16, 26, 29.5), (-16, 52, 36.4), .16, OFF, n=6); S.cyl((-16, 51, 35.6), (-16, 52.6, 38), .3, DARK, .5, 10)
    # helideck on its own tower, joined by a walkway
    H, hz = (36, -10), 25.5
    helideck(H, hz, 14.5, 0x86ad95, 0xe3b93a, turn=.5)
    hx, hy = H
    legs([hx - 8, hx + 8], [hy - 8, hy + 8], hz - 1.4, .9, BROWN, splay=.05, brace=0x5d5148)
    for sx in (1, -1):
        for sy in (1, -1):
            for a, b in (((8, 8), (12.5, 6)), ((8, 8), (6, 12.5))):
                bar((hx + sx * a[0], hy + sy * a[1], hz - 9), (hx + sx * b[0], hy + sy * b[1], hz - 1.4), .3, 0x5d5148, n=6)
    for z in (hz - 9, hz - 5):
        q = [Vector((hx + a, hy + b, z)) for a, b in ((-8, -8), (8, -8), (8, 8), (-8, 8))]
        for a, b in zip(q, q[1:] + q[:1]):
            bar(a, b, .25, 0x5d5148); bar(a, b + Vector((0, 0, 4)), .18, 0x5d5148); bar(b, a + Vector((0, 0, 4)), .18, 0x5d5148)
    prism(rect(hx + 6, hy - 13.5, 9, 5), hz - 4.5, hz - 4.2, TAN); rail(rect(hx + 6, hy - 13.5, 9, 5), hz - 4.2, YEL)
    stairs((hx + 9, hy - 13.5, hz - 4.2), (hx + 3, hy - 13.6, hz - .2)); [bar((hx + a, hy - 15.8, hz - 4.4), (hx + a, hy - 8.4, hz - 9), .18, 0x5d5148) for a in (2.5, 9.5)]
    bridge((16, 2, 22.6), (25, 0, 22.6), TAN, 2.6)
    stairs((24, 0, 21.6), (24.5, 4.6, 25.2))


def jackup_rig():
    HW, HL, Z0, Z1 = 19, 32, -3.6, 3.2
    PALE, SIDE, DK = 0xd9dee0, 0xb9c1c5, 0x7d888e
    for y in (HW - 5, -(HW - 5)):                                               # barge: two long and two short sides round an open well
        prism(rect(0, y, 2 * HL, 10), Z0, Z1, SIDE, top=DK)
    prism(rect(HL - 9, 0, 18, 18.2), Z0, Z1, SIDE, top=DK); prism(rect(-(HL - 8), 0, 16, 18.2), Z0, Z1, SIDE, top=DK)
    rail(rect(0, 0, 2 * HL - .4, 2 * HW - .4), Z1, WHITE); rail([(HL - 18, -9), (HL - 18, 9), (-(HL - 16), 9), (-(HL - 16), -9)], Z1, WHITE)
    for sg in (1, -1):
        S.box((2 * HL, .3, .5), (0, sg * (HW + .1), 2.3), 0x5c6a73); S.box((2 * HL, .16, 1.6), (0, sg * (HW + .02), -.2), 0x2b3b48)
    lx, ly = HL - 6.5, HW - 5.5
    for x in (lx, -lx):
        for y in (ly, -ly):
            sg = 1 if y > 0 else -1
            for a, b, w, d in ((-3.6, 0, 1.8, 9), (3.6, 0, 1.8, 9), (0, 3.6, 9, 1.8), (0, -3.6, 9, 1.8)):      # jacking house round the leg
                S.box((w, d, 7), (x + a, y + b, Z1 + 3.5), PALE, bevel=.15)
            S.cyl((x, y, Z1 + 7), (x, y, Z1 + 8), 3.0, WHITE, 2.7, 20, False)
            for k in (-2.6, 0, 2.6):
                S.box((1.6, .2, 3.4), (x + k, y + sg * 4.55, Z1 + 3.4), 0x9aa5ab)
            for k in range(3):
                S.box((.2, 7, .25), (x + (4.55 if x > 0 else -4.55), y, Z1 + 1.6 + k * 2), 0x9aa5ab)
            rail(rect(x, y, 9, 9), Z1 + 7, WHITE)
            S.cyl((x, y, -12), (x, y, 55), 2.0, 0x15181c, n=20, caps=False); S.cyl((x, y, 55), (x, y, 68), 2.02, 0xaab6bd, n=20)
            S.cyl((x, y, 68), (x, y, 68.05), 1.5, DARK, n=20)
            S.cyl((x, y, -14), (x, y, -12), 3.6, 0x15181c, 2.4, 20)
            for a in (0, math.pi):                                              # rack along the leg
                for k in range(33):
                    S.box((.35, .5, .8), (x + 2.05 * math.cos(a), y + 2.05 * math.sin(a), 13 + k * 1.27), 0x2a2f34)
    # quarters by the helideck
    prism(rect(HL - 7, 0, 11, 15), Z1, Z1 + 9, WHITE, top=0xaeb6b9)
    for z in (5.4, 8.2, 11):
        windows((HL - 1.5, -7), (HL - 1.5, 7), z, 7); windows((HL - 12.5, -7), (HL - 12.5, 7), z, 6)
    prism(rect(HL - 8, -2, 7, 8), Z1 + 9, Z1 + 12, WHITE); windows((HL - 4.5, -5.5), (HL - 4.5, 1.5), 13.8, 4); rail(rect(HL - 7, 0, 11, 15), Z1 + 9, WHITE)
    truss((HL - 9, -5, Z1 + 12), (HL - 9, -5, 27), 1.2, .8, 6, WHITE, .1, .06); S.ball((HL - 6.5, .4, 16.6), 1.1, 0xf0f1ef)
    H = (HL + 9.5, -7)
    helideck(H, 15.5, 11, 0xb3241f, WHITE, turn=math.pi / 2, frame=OFF)
    for y in (-13, -7, -1):
        bar((HL - .3, y, 4), (HL + 13, y, 14.2), .32, WHITE, S, 8); bar((HL - .3, y, 14), (HL + 13, y, 14.2), .25, WHITE, S, 8); bar((HL - .3, y, 9), (HL + 5, y, 14.2), .2, WHITE, S, 6)
    # heavy crane at the other end, boom laid along the barge, clear of the helideck and between the legs
    base = Vector((-HL + 11, 0, 13.4))
    S.cyl((base.x, 0, Z1), base, 3.4, PALE, 3.0, 24); S.cyl((base.x, 0, 12.8), base, 4.4, WHITE, n=24)
    m = Mesh('crane_1', STEEL, 50)
    m.T = Matrix.Translation(base) @ Matrix.Rotation(math.radians(9.5), 4, 'Z')
    m.cyl((0, 0, 0), (0, 0, 1.2), 3.8, WHITE, n=24)
    m.box((12, 8, .8), (-1.5, 0, 1.6), OFF); m.box((6, 6.5, 4), (-4.6, 0, 4), WHITE, bevel=.2); m.box((3, 2.4, 3), (3, 4.4, 3.4), WHITE, bevel=.2); m.box((.1, 2, 1.4), (4.54, 4.4, 3.9), 0x1c2730)
    for y in (-1.6, 1.6):
        m.cyl((-.6, y - 1, 3.4), (-.6, y + 1, 3.4), 1.2, DARK, n=16)
    top = Vector((-6, 0, 25))
    for y in (-3.4, 3.4):
        t = top + Vector((0, y * .35, 0))
        truss((3, y, 2), t, 1.1, .7, 8, WHITE, .16, .09, m); bar((-7, y, 2), t, .32, WHITE, m, 6)
        for k in (.3, .6):
            bar(Vector((3, y, 2)).lerp(t, k), Vector((-7, y, 2)).lerp(t, k), .16, WHITE, m)
        bar(t, (76, y * .4, 3.6), .08, OFF, m); bar(t, (42, y * .5, 4.6), .08, OFF, m); bar(t + Vector((0, 0, .5)), (60, y * .4, 4.2), .06, OFF, m)
    for k in (.3, .6, .97):
        bar(Vector((3, -3.4, 2)).lerp(top + Vector((0, -1.2, 0)), k), Vector((3, 3.4, 2)).lerp(top + Vector((0, 1.2, 0)), k), .16, WHITE, m)
    truss((4, 0, 3), (12, 0, 3), 2.4, 4.0, 3, WHITE, .24, .12, m); truss((12, 0, 3), (62, 0, 2.6), 4.0, 4.0, 18, WHITE, .24, .12, m, cross=True); truss((62, 0, 2.6), (78, 0, 2), 4.0, 1.4, 6, WHITE, .22, .11, m, cross=True)
    m.box((44, 1.0, .12), (36, 0, 4.9), OFF)
    m.cyl((78, -.7, 2), (78, .7, 2), .9, DARK, n=14); bar((78, 0, 1.4), (78, 0, -5), .07, BLK, m); m.box((1.1, .8, 1.8), (78, 0, -5.6), YEL, bevel=.15)
    CR.append((m, base))
    for y in (4.4, 9.0):
        bar((HL - 12.5, y, Z1 + 9), (HL - 12.5, y, 14), .35, WHITE, S, 8)       # boom rest
    S.box((1, 7, .5), (HL - 12.5, 6.7, 14.1), WHITE)
    # things on the open deck
    for x, y, w, d, h, c in ((10, 15, 6, 2.5, 2.6, WHITE), (3, 15.5, 2, 2, 1.4, OFF), (-3, 13, 3, 2.4, 1.4, DK), (-8, 15.4, 4, 2.4, 1.0, 0x5c6a73), (-14, 12.4, 2.4, 2.4, 1.2, OFF), (8, -14, 6, 2.5, 2.6, 0x4a6c8c), (1, -14.6, 6, 2.5, 2.6, WHITE), (-7, -13.4, 6, 2.5, 2.6, OFF), (-13, -15, 3, 2, 2, YEL)):
        S.box((w, d, h), (x, y, Z1 + h / 2), c, bevel=.08)
    for x in (-10, 0, 14):
        S.box((.3, 9, .06), (x, 14, Z1 + .05), 0x5c6a73)


globals()[NAME]()

# --- finish
solid = S.done()
split_long(solid, 5.0 if NAME != 'platform_complex' else 9.0)
lattice, marks = L.done(), D.done(normals=False)
cranes = []
for m, p in CR:
    m.T = None
    cranes.append((m.done(), p))
every = [solid, lattice] + [o for o, _ in cranes]
bake_ao(every, every, 6.0, 20, .28)
for o, p in cranes:
    origin(o, p)
bpy.ops.object.select_all(action='DESELECT')
solid.select_set(True); lattice.select_set(True)
bpy.context.view_layer.objects.active = solid
bpy.ops.object.join()
solid.name = solid.data.name = 'body'
allo = [solid, marks] + [o for o, _ in cranes]
lo, hi = bounds(allo)
print(NAME, 'size x %.1f  y %.1f  z %.1f..%.1f m' % (hi.x - lo.x, hi.y - lo.y, lo.z, hi.z), ' triangles', sum(tris(o) for o in allo), {o.name: tris(o) for o in allo})
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.path.dirname(os.path.abspath(__file__)), NAME + '.blend'), compress=True)
export(OUT)
