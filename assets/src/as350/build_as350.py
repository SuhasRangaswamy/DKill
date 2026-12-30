"""Builds the Airbus Helicopters (Eurocopter) AS350 Ecureuil / H125 and exports it for the game.

    blender --background --factory-startup --python assets/src/as350/build_as350.py -- assets/models/as350.glb [PICTURE_FOLDER]

Metres, x forward, y left, z up. The mast is at x = 0 and the skids stand on z = 0. Overall sizes are the published ones:
rotor 10.69 m, tail rotor 1.86 m, fuselage 10.93 m, height 3.14 m. Nodes: body, main_rotor, tail_rotor, weapons (hidden in free flight).
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
from kit import Mesh, bake_ao, export, lin, material, studio, tris

a = sys.argv[sys.argv.index('--') + 1:]
OUT, PICS = os.path.abspath(a[0]), os.path.abspath(a[1]) if len(a) > 1 else None
PAINT, PARTS = material('paint', .30, .05), material('parts', .5, .1)
GLASS = material('canopy_glass', .04, 0, vcol=False, alpha=.22, color=(.05, .08, .09, 1))
RED, WHITE, NAVY, BLK, DARK, GREY, ALU = 0xb3121a, 0xeceeea, 0x16243c, 0x101214, 0x1c1f22, 0x5d6468, 0x9ca2a6

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

# --- fuselage: rounded sections, then cut along the window and livery lines
ST = [(3.38, .02, 1.22, 1.28), (3.33, .20, 1.05, 1.46), (3.22, .36, .92, 1.62), (3.05, .52, .81, 1.78), (2.80, .67, .72, 1.94), (2.50, .78, .655, 2.08), (2.15, .865, .61, 2.195), (1.75, .915, .585, 2.27), (1.30, .935, .57, 2.31),
      (.70, .935, .565, 2.33), (0, .935, .565, 2.33), (-.60, .92, .575, 2.31), (-1.10, .85, .63, 2.27), (-1.60, .72, .76, 2.21), (-2.10, .555, .95, 2.14), (-2.60, .41, 1.13, 2.07), (-3.10, .315, 1.28, 2.015), (-3.60, .275, 1.38, 1.98),
      (-4.60, .235, 1.475, 1.955), (-5.60, .20, 1.555, 1.945), (-6.60, .165, 1.625, 1.945), (-7.15, .13, 1.68, 1.94), (-7.32, .04, 1.76, 1.87)]


def section(x, w, lo, hi, n=40):
    k = 2.0 if x < -2.8 else 2.0 + .75 * min(1, max(0, (3.4 - x) / 1.2)) * min(1, (x + 2.8) / 1.2)
    c, h, out = (lo + hi) / 2, (hi - lo) / 2, []
    for i in range(n):
        t = math.tau * i / n
        cy, sz = math.cos(t), math.sin(t)
        out.append(Vector((x, w * math.copysign(abs(cy) ** (2 / k), cy), c + h * math.copysign(abs(sz) ** (2 / k), sz))))
    return out


def dense(st, per=3):
    """Catmull-Rom between the stations."""
    out = []
    for i in range(len(st) - 1):
        p0, p1, p2, p3 = st[max(0, i - 1)], st[i], st[i + 1], st[min(len(st) - 1, i + 2)]
        for j in range(per):
            t = j / per
            out.append(tuple(.5 * (2 * b + (c - a_) * t + (2 * a_ - 5 * b + 4 * c - d) * t * t + (3 * b - a_ - 3 * c + d) * t ** 3) for a_, b, c, d in zip(p0, p1, p2, p3)))
    return out + [st[-1]]


# window outlines seen from the side (x, z), convex, anticlockwise
WIN = {
    'screen': [(2.20, 1.36), (3.50, 1.25), (3.50, 2.60), (1.86, 2.60), (1.86, 2.215)],
    'chin': [(2.42, .80), (3.02, .93), (3.16, 1.115), (2.36, 1.16)],
    'door': [(1.02, 1.40), (2.02, 1.34), (1.72, 2.16), (1.02, 2.18)],
    'rear': [(-.30, 1.42), (.82, 1.41), (.82, 2.18), (-.18, 2.16)],
    'aft': [(-1.02, 1.55), (-.52, 1.45), (-.44, 2.10), (-.86, 2.06)],
}


def inside(poly, x, z, e=0):
    return all((bx - ax) * (z - az) - (bz - az) * (x - ax) > e for (ax, az), (bx, bz) in zip(poly, poly[1:] + poly[:1]))


hull = Mesh('fuselage', PAINT, 50)
hull.loft([section(*s) for s in dense(ST)], WHITE, cap0=True, cap1=True)
bm = hull.bm


def cut(p, q):                                   # plane through two points of the side view
    d = Vector((q[0] - p[0], 0, q[1] - p[1])).normalized()
    bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces), plane_co=(p[0], 0, p[1]), plane_no=(d.z, 0, -d.x), dist=1e-5)


for poly in WIN.values():
    for p, q in zip(poly, poly[1:] + poly[:1]):
        if min(p[0], q[0]) < 3.4 and min(p[1], q[1]) < 2.5:
            cut(p, q)
for y in (-.035, .035, -.10, .10):
    bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces), plane_co=(0, y, 0), plane_no=(0, 1, 0), dist=1e-5)
# livery: red below a line that sweeps up along the tail, a navy stripe above it
LINE = [(3.6, 1.02), (.6, 1.12), (-1.8, 1.42), (-4.2, 1.86), (-7.6, 2.6)]
BAND = .085


def livery(x, z):
    for (x0, z0), (x1, z1) in zip(LINE, LINE[1:]):
        if x1 <= x <= x0:
            h = z - (z0 + (z1 - z0) * (x - x0) / (x1 - x0))
            return RED if h < 0 else NAVY if h < BAND else WHITE
    return RED


for p, q in zip(LINE, LINE[1:]):
    cut(p, q); cut((p[0], p[1] + BAND), (q[0], q[1] + BAND))
glass = Mesh('canopy_glass', GLASS, 60)
gone = []
for f in bm.faces:
    c = f.calc_center_median()
    kind = next((k for k, w in WIN.items() if inside(w, c.x, c.z)), None)
    if kind and not (kind == 'screen' and abs(c.y) < .035) and not (kind == 'chin' and abs(c.y) < .10) and not (kind in ('door', 'rear', 'aft') and abs(c.y) < .3):
        gone.append(f)
    else:
        hull._paint([f], livery(c.x, c.z))
glass_f = [([v.co.copy() for v in f.verts]) for f in gone]
for vs in glass_f:
    glass.raw(vs, [tuple(range(len(vs)))])
bmesh.ops.remove_doubles(glass.bm, verts=list(glass.bm.verts), dist=1e-4)
bmesh.ops.delete(bm, geom=gone, context='FACES')
bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
# black seals along the window edges
frame = Mesh('frame', PARTS, 50)
for e in bm.edges:
    if e.is_boundary:
        p, q = e.verts[0].co, e.verts[1].co
        if (p - q).length > 1e-4:
            d = (q - p).normalized() * .006
            frame.cyl(p - d, q + d, .013, BLK, n=6)

P = Mesh('fittings', PARTS, 40)
S = Mesh('cowl', PAINT, 45)
# door outlines and handles
side = {}


def skin_y(x, z):
    st = dense(ST, 6)
    w, lo, hi = next((s[1] + (t[1] - s[1]) * (x - s[0]) / (t[0] - s[0]), s[2] + (t[2] - s[2]) * (x - s[0]) / (t[0] - s[0]), s[3] + (t[3] - s[3]) * (x - s[0]) / (t[0] - s[0])) for s, t in zip(st, st[1:]) if t[0] <= x <= s[0])
    k = 2.0 + .75 * min(1, max(0, (3.4 - x) / 1.2)) * min(1, max(0, (x + 2.8) / 1.2))
    q = min(.999, abs((z - (lo + hi) / 2) / ((hi - lo) / 2)))
    return w * (1 - q ** k) ** (1 / k)


for sg in (1, -1):
    for line in ([(2.12, 1.28), (2.17, .95), (1.95, .72), (.95, .68), (.93, 1.4), (.93, 2.24)], [(.90, .68), (-.40, .70), (-.42, 1.3), (-.32, 2.22)], [(-.6, .86), (-1.35, .95), (-1.35, 1.36), (-.6, 1.32), (-.6, .86)]):
        pts = []
        for (x0, z0), (x1, z1) in zip(line, line[1:]):
            pts += [(x0 + (x1 - x0) * i / 6, z0 + (z1 - z0) * i / 6) for i in range(6)]
        pts.append(line[-1])
        P.tube([(x, sg * (skin_y(x, z) + .001), z) for x, z in pts], .0055, 0x23272a, 5)
    P.box((.13, .02, .03), (1.10, sg * (skin_y(1.10, 1.22) + .012), 1.22), 0x2a2d30, bevel=.006)
    P.box((.13, .02, .03), (-.22, sg * (skin_y(-.22, 1.22) + .012), 1.22), 0x2a2d30, bevel=.006)
    P.tube([(.88, sg * (skin_y(.88, 1.33) + .006), 1.33), (-1.3, sg * (skin_y(-1.3, 1.33) + .012), 1.33)], .012, 0x8a9094, 6)           # sliding door rail

# --- transmission and engine cowling on the roof
CW = [(1.30, .12, 2.28, 2.315), (1.12, .26, 2.24, 2.40), (.85, .36, 2.20, 2.53), (.45, .41, 2.2, 2.64), (0, .43, 2.18, 2.70), (-.55, .43, 2.15, 2.70), (-1.10, .41, 2.08, 2.66), (-1.65, .36, 2.0, 2.58), (-2.10, .29, 1.95, 2.47), (-2.40, .21, 1.95, 2.36)]
rings = []
for x, w, lo, hi in dense(CW, 3):
    rings.append([Vector((x, w * math.copysign(abs(math.cos(t)) ** .72, math.cos(t)), (lo + hi) / 2 + (hi - lo) / 2 * math.copysign(abs(math.sin(t)) ** .72, math.sin(t)))) for t in (math.tau * i / 28 for i in range(28))])
S.loft(rings, WHITE, cap0=True, cap1=True)
bmesh.ops.bisect_plane(S.bm, geom=list(S.bm.verts) + list(S.bm.edges) + list(S.bm.faces), plane_co=(0, 0, 2.36), plane_no=(0, 0, 1), dist=1e-5)
for f in S.bm.faces:
    c = f.calc_center_median()
    S._paint([f], NAVY if c.z < 2.36 else WHITE)
P.cyl((-2.10, 0, 2.38), (-2.62, 0, 2.47), .135, 0x4a443e, .155, 22, caps=False); P.cyl((-2.10, 0, 2.38), (-2.56, 0, 2.46), .115, 0x070707, .13, 22)            # exhaust
for sg in (1, -1):
    P.box((.34, .012, .16), (.52, sg * .412, 2.47), BLK, (0, .0, 0), .004)                                 # intake grilles
    for i in range(6):
        P.box((.012, .018, .15), (.38 + i * .055, sg * .416, 2.47), 0x3b4145)
    P.box((.40, .012, .12), (-1.2, sg * .405, 2.46), 0x25292c, bevel=.004)
P.cyl((0, 0, 2.62), (0, 0, 2.80), .16, 0x35393c, .10, 20)

# --- tail: fins, stabiliser, bumper, tail rotor gearbox
def fin(pts, t, col, m=S, y=0):
    """Thin plate with rounded edges from a side outline."""
    c = Vector((sum(p[0] for p in pts) / len(pts), y, sum(p[1] for p in pts) / len(pts)))
    A = [Vector((x, y + s * t, z)) * 1.0 for s in (1, -1) for x, z in [(c.x + (px - c.x) * .90, c.z + (pz - c.z) * .97) for px, pz in pts]]
    E_ = [Vector((x, y, z)) for x, z in pts]
    n = len(pts)
    V = A + E_
    F = [tuple(range(n)), tuple(range(n, 2 * n))[::-1]]
    for i in range(n):
        j = (i + 1) % n
        F += [(i, 2 * n + i, 2 * n + j, j), (n + i, n + j, 2 * n + j, 2 * n + i)]
    m.raw(V, F, col)


fin([(-6.35, 1.90), (-7.05, 1.88), (-7.38, 2.62), (-7.42, 2.98), (-7.12, 2.98), (-6.86, 2.62)], .045, RED)
fin([(-6.45, 1.68), (-7.10, 1.74), (-7.40, 1.12), (-7.38, .84), (-7.16, .84), (-6.88, 1.10)], .042, RED)
P.tube([(-6.75, 0, 1.18), (-6.95, 0, .80), (-7.25, 0, .68), (-7.55, 0, .74)], .018, GREY, 8)
for sg in (1, -1):                                       # tailplane, upside-down aerofoil
    q = []
    for y, c0, c1 in ((.10, -4.62, -5.10), (1.265, -4.66, -5.10)):
        L = c0 - c1
        q.append([Vector((c0 - L * f, sg * y, 1.72 + h * L)) for f, h in ((0, 0), (.08, -.055), (.3, -.095), (.65, -.06), (1, 0), (.65, .035), (.3, .05), (.08, .035))])
    S.loft(q, WHITE, cap0=True, cap1=True)
    P.box((.52, .02, .16), (-4.88, sg * 1.28, 1.72), RED, bevel=.008)
P.cyl((-6.62, .02, 1.98), (-6.62, -.30, 1.98), .075, 0x3c4144, .055, 16)
P.tube([(-2.7, 0, 2.10), (-4.4, 0, 2.02), (-6.5, 0, 2.0)], .055, WHITE, 10)                                   # drive shaft cover

# --- skids
for sg in (1, -1):
    y = sg * 1.12
    P.tube([(-1.95, y, .055), (-1.2, y, .045), (.2, y, .045), (1.75, y, .045), (2.20, y, .075), (2.46, y, .20), (2.56, y, .36)], .043, 0x2e3336, 12)
    for x in (1.42, -.92):
        P.tube([(x, sg * .10, .60), (x, sg * .55, .545), (x, sg * .92, .33), (x, y, .07)], [.040, .040, .038, .038], 0x2e3336, 10)
    P.box((.95, .13, .018), (1.35, sg * 1.02, .40), 0x4a5054, bevel=.005); P.box((.03, .16, .025), (1.0, sg * .95, .38), 0x2e3336); P.box((.03, .16, .025), (1.7, sg * .95, .38), 0x2e3336)
P.tube([(1.42, -.5, .555), (1.42, 0, .545), (1.42, .5, .555)], .040, 0x2e3336, 10); P.tube([(-.92, -.5, .555), (-.92, 0, .545), (-.92, .5, .555)], .040, 0x2e3336, 10)
# belly: landing light, cargo hook in its frame, aerials; roof: wire cutter, strobe, pitot
P.cyl((2.35, 0, .70), (2.40, 0, .60), .085, 0x2b2f31, n=18); P.cyl((2.40, 0, .602), (2.402, 0, .596), .072, 0xe9efe8, n=18)
for x, y in ((.28, .22), (.28, -.22), (-.28, .22), (-.28, -.22)):
    P.tube([(x, y, .60), (0, 0, .36)], .009, 0x9ca2a6, 6)
P.box((.10, .05, .12), (0, 0, .32), 0xc23a24, bevel=.012)
P.box((.16, .012, .22), (-2.9, 0, 1.22), WHITE, (0, .3, 0), .004); P.box((.14, .012, .20), (-1.55, 0, .62), WHITE, (0, .3, 0), .004)
P.tube([(3.10, .0, 1.76), (3.28, 0, 1.78), (3.62, 0, 1.76)], .012, 0xb9bec0, 6)
P.box((.34, .018, .10), (1.72, 0, 2.34), BLK, (0, -.45, 0), .004)
P.ball((-7.13, 0, 3.01), .05, 0xff2a18, 10); P.ball((2.05, -.80, .98), .035, 0x1fd060, 10); P.ball((2.05, .80, .98), .035, 0xff2a18, 10)
for sg in (1, -1):
    P.tube([(2.48, sg * .30, 1.385), (2.18, sg * .28, 1.95)], .008, BLK, 5)                                    # wipers

# --- cabin, seen through the windows
C = Mesh('cabin', PARTS, 40)
C.box((3.1, 1.60, .04), (.95, 0, .74), 0x2a2d2f); C.box((.06, 1.66, 1.35), (-.62, 0, 1.45), 0x3a3e40)
for y in (.42, -.42):
    C.box((.46, .46, .10), (1.42, y, 1.02), 0x24282b, bevel=.03); C.box((.10, .44, .66), (1.18, y, 1.38), 0x24282b, (0, -.14, 0), .03); C.box((.08, .24, .16), (1.10, y, 1.78), 0x24282b, (0, -.14, 0), .03)
C.box((.46, 1.45, .10), (-.18, 0, 1.02), 0x24282b, bevel=.03); C.box((.10, 1.45, .66), (-.46, 0, 1.38), 0x24282b, (0, -.12, 0), .03)
C.box((.16, .86, .34), (2.62, -.10, 1.22), BLK, (0, -.18, 0), .02); C.box((.50, .24, .42), (2.42, -.02, .95), 0x1b1e20, bevel=.02)
C.ball((1.32, -.42, 1.82), (.13, .115, .13), WHITE, 18); C.ball((1.38, -.42, 1.82), (.10, .10, .065), 0x0a0c0d, 14)       # pilot, right seat
C.ball((1.27, -.42, 1.42), (.13, .22, .24), 0x26384f, 16); C.ball((1.28, -.42, 1.18), (.14, .18, .18), 0x26384f, 14)
for sg in (.16, -.16):
    C.tube([(1.30, -.42 + sg * 1.25, 1.54), (1.42, -.42 + sg * 1.5, 1.30), (1.72, -.42 + sg * .6, 1.22)], [.055, .05, .035], 0x26384f, 8)
    C.tube([(1.35, -.42 + sg * .6, 1.10), (1.85, -.42 + sg * .7, 1.10), (2.20, -.42 + sg * .7, .82)], [.08, .07, .05], 0x26384f, 8)

# --- main rotor: Starflex hub and three blades. Seen from above the French rotor turns clockwise.
rot = Mesh('main_rotor', PARTS, 45)
rot.cyl((0, 0, -.22), (0, 0, .04), .055, ALU, n=16); rot.cyl((0, 0, -.03), (0, 0, .05), .13, 0x2a2d30, .10, 20); rot.cyl((0, 0, .05), (0, 0, .10), .06, 0x8f9598, .04, 14)
AF = [(0, 0), (.03, .045), (.12, .075), (.3, .085), (.6, .06), (1, .006), (.6, -.028), (.3, -.036), (.12, -.034), (.03, -.02)]
for k in range(3):
    R = Matrix.Rotation(k * math.tau / 3, 4, 'Z')
    rot.T = R
    rot.box((.46, .13, .035), (.24, 0, .012), 0xb78a2c, bevel=.012, taper=1); rot.box((.42, .11, .10), (.60, 0, .01), 0x24282a, bevel=.02)
    rot.tube([(.55, .16, -.13), (.42, .11, -.16), (.15, .05, -.18)], .014, ALU, 6); rot.box((.05, .20, .04), (.62, .10, -.03), 0x4a5054, bevel=.01)
    ring = []
    for r, c, tw in ((.72, .12, 11), (.88, .27, 10.5), (1.15, .35, 9.5), (2.5, .35, 6), (4.0, .35, 2), (5.10, .35, -1), (5.30, .33, -1.4), (5.345, .24, -1.5)):
        t = math.radians(tw + 4)                          # leading edge towards -y: clockwise
        ring.append([Vector((r, -((.27 - f) * c * math.cos(t) - h * c * math.sin(t)), (.27 - f) * c * math.sin(t) + h * c * math.cos(t) + .02 + r * .012)) for f, h in AF])
    fs = rot.loft(ring, 0x2b2e31, cap0=True, cap1=True)
    for f in fs:
        c = R.inverted() @ f.calc_center_median()
        if c.x > 5.0:
            rot._paint([f], 0xd9b21c)
rot.T = None
tail = Mesh('tail_rotor', PARTS, 45)
tail.cyl((0, .06, 0), (0, -.06, 0), .05, 0x8f9598, n=14)
for k in range(2):
    tail.T = Matrix.Rotation(k * math.pi, 4, 'Y')
    tail.loft([[Vector(((f - .3) * c, -(h * c + (f - .3) * .10), r)) for f, h in AF] for r, c in ((.10, .09), (.20, .185), (.60, .185), (.90, .185), (.93, .13))], 0xe6e8e4, cap0=True, cap1=True)
    tail.box((.20, .035, .12), (0, -.0, .80), 0xb3121a)
tail.T = None

# --- light armament for the campaign: a gun pod and two rails, as on the military Fennec
W = Mesh('weapons', PARTS, 40)
W.tube([(.62, -1.52, .86), (.62, -.70, .80), (.62, 0, .66), (.62, .70, .80), (.62, 1.52, .86)], .034, 0x3a4044, 8); W.tube([(.18, -1.52, .86), (.18, -.70, .80), (.18, 0, .66), (.18, .70, .80), (.18, 1.52, .86)], .034, 0x3a4044, 8)
W.cyl((1.45, 1.42, .74), (-.55, 1.42, .74), .155, 0x3f4a3c, n=20); W.cyl((1.45, 1.42, .74), (1.72, 1.42, .74), .155, 0x3f4a3c, .085, 20); W.cyl((-.55, 1.42, .74), (-.85, 1.42, .74), .155, 0x3f4a3c, .06, 20)
W.cyl((1.70, 1.42, .74), (2.35, 1.42, .74), .030, 0x15171a, n=12); W.cyl((2.28, 1.42, .74), (2.42, 1.42, .74), .042, 0x15171a, n=12)
for y in (-1.30, -1.62):
    W.box((1.5, .05, .06), (.35, y, .80), 0x2b2f31, bevel=.01); W.cyl((1.25, y, .68), (-.45, y, .68), .062, 0xd8dcd8, n=14); W.cyl((1.25, y, .68), (1.42, y, .68), .062, 0x2b2f31, .02, 14)
    for t in range(4):
        d = Vector((0, math.cos(t * math.pi / 2 + .785), math.sin(t * math.pi / 2 + .785)))
        for x, l in ((-.36, .20), (.95, .12)):
            p = Vector((x, y, .68)); u = Vector((1, 0, 0))
            W.raw([p + u * .10 + d * .06, p - u * .08 + d * .06, p - u * .12 + d * l, p + u * .0 + d * l], [(0, 1, 2, 3)], 0x4a5054)

objs = {'fuselage': hull.done(), 'frame': frame.done(), 'fittings': P.done(), 'cowl': S.done(), 'cabin': C.done(), 'glass': glass.done()}
mr, tr, wp = rot.done(), tail.done(), W.done()
bake_ao([objs[k] for k in ('fuselage', 'fittings', 'cowl', 'cabin')] + [wp], [objs[k] for k in ('fuselage', 'fittings', 'cowl', 'cabin')] + [wp], .5, 24, .35)
mr.location, tr.location = (0, 0, 3.0), (-6.62, -.36, 1.98)
bpy.context.view_layer.update()
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'as350.blend'), compress=True)
bpy.ops.object.select_all(action='DESELECT')
for o in objs.values():
    o.select_set(True)
bpy.context.view_layer.objects.active = objs['fuselage']
bpy.ops.object.join()
objs['fuselage'].name = objs['fuselage'].data.name = 'body'
print('triangles', {o.name: tris(o) for o in bpy.data.objects if o.type == 'MESH'})
export(OUT)
if PICS:
    os.makedirs(PICS, exist_ok=True)
    for n, cam, tgt, lens in (('left', (8.5, 10, 3.6), (-1.6, 0, 1.4), 50), ('front', (9, -5.5, 2.0), (0, 0, 1.4), 48), ('side', (-1.8, 17, 1.8), (-1.8, 0, 1.6), 50), ('rear', (-12, -8, 4.5), (-2, 0, 1.5), 50)):
        studio(cam, tgt, os.path.join(PICS, n + '.png'), (1100, 660), lens, 12, (50, 0, 130 if n in ('left', 'side') else 40))
