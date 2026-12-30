"""Builds the Airbus Helicopters (Eurocopter) AS350 Ecureuil / H125 and exports it for the game.

    blender --background --factory-startup --python assets/src/as350/build_as350.py -- assets/models/as350.glb [PICTURE_FOLDER]

Metres, x forward, y left, z up. The mast is at x = 0 and the skids stand on z = 0. Overall sizes are the published ones:
rotor 10.69 m, tail rotor 1.86 m, fuselage 10.93 m. The outline is measured from side-view photographs: solid sloping nose, flat two-piece
windscreen, rounded door windows with a second one below, green roof windows, boxy gearbox cowling, steps along the skids.
Nodes: body, main_rotor, tail_rotor, weapons (hidden in free flight).
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
from kit import Mesh, bake_ao, export, lin, material, studio, tris

a = sys.argv[sys.argv.index('--') + 1:]
OUT, PICS = os.path.abspath(a[0]), os.path.abspath(a[1]) if len(a) > 1 else None
PAINT, PARTS = material('paint', .30, .05), material('parts', .5, .1)
GLASS = material('canopy_glass', .04, 0, vcol=False, alpha=.22, color=(.05, .08, .09, 1))
GREEN = material('skylight_glass', .08, 0, vcol=False, alpha=.55, color=(.0, .20, .14, 1))
RED, WHITE, BLUE, BLK, GREY, ALU, SKID = 0xc01a22, 0xeeeeea, 0x1b3488, 0x101214, 0x5d6468, 0x9ca2a6, 0x8b9194

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

# --- fuselage: rounded sections (x, half width, bottom, top)
ST = [(3.31, .03, 1.04, 1.13), (3.27, .15, .95, 1.23), (3.15, .30, .86, 1.36), (2.98, .435, .80, 1.465), (2.80, .54, .755, 1.55), (2.68, .60, .73, 1.62), (2.40, .72, .69, 1.84), (2.12, .81, .66, 2.055), (1.92, .855, .642, 2.185), (1.70, .89, .628, 2.265),
      (1.30, .925, .61, 2.315), (.70, .935, .60, 2.33), (.05, .925, .60, 2.32), (-.50, .87, .625, 2.285), (-1.0, .77, .70, 2.22), (-1.5, .63, .83, 2.13), (-2.0, .49, .985, 2.04), (-2.5, .385, 1.115, 1.975), (-3.1, .31, 1.235, 1.93),
      (-4.0, .262, 1.35, 1.89), (-5.0, .225, 1.44, 1.855), (-6.0, .19, 1.515, 1.825), (-6.8, .16, 1.565, 1.80), (-7.12, .12, 1.60, 1.775), (-7.22, .03, 1.66, 1.72)]


def section(x, w, lo, hi, n=56):
    a_ = min(1, max(0, (3.3 - x) / 1.1)) * min(1, max(0, (x + 2.8) / 1.4))
    k = 2.0 + .75 * a_
    c, h, out = (lo + hi) / 2, (hi - lo) / 2, []
    for i in range(n):
        t = math.tau * i / n
        cy, sz = math.cos(t), math.sin(t)
        u = math.copysign(abs(sz) ** (2 / k), sz)
        lean = 1 - (.17 if u > 0 else .10) * a_ * u * u              # the cabin narrows towards the roof and the belly
        out.append(Vector((x, w * lean * math.copysign(abs(cy) ** (2 / k), cy), c + h * u)))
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


def rounded(poly, r, n=7):
    """Rounds the corners of an outline; r is one radius or one per corner."""
    out, m = [], len(poly)
    for i, q in enumerate(poly):
        q = Vector(q); a_, b = Vector(poly[i - 1]) - q, Vector(poly[(i + 1) % m]) - q
        rr = r[i] if isinstance(r, (list, tuple)) else r
        la, lb = a_.length, b.length
        a_.normalize(); b.normalize()
        d = min(rr / math.tan(a_.angle(b) / 2), la * .49, lb * .49)
        p0, p1 = q + a_ * d, q + b * d
        out += [p0 * (1 - t) ** 2 + q * 2 * t * (1 - t) + p1 * t * t for t in (j / n for j in range(n + 1))]
    return out


# windows seen from the side (x, z), cut through each half of the hull from |y| = the last number outwards
WIN = {
    'screen': ([(2.27, 1.485), (2.72, 1.60), (3.30, 1.86), (3.30, 2.70), (1.885, 2.70), (1.885, 2.10)], [.09, .3, .01, .01, .01, .10], .022),
    'chin': ([(2.27, .82), (2.66, .85), (2.98, 1.02), (2.88, 1.215), (2.36, 1.325)], [.17, .22, .13, .20, .17], .20),
    'door': ([(1.55, 1.49), (2.13, 1.46), (1.845, 2.09), (1.55, 2.10)], [.10, .10, .13, .12], .30),
    'step': ([(1.52, .90), (1.98, .90), (2.13, 1.05), (2.13, 1.30), (1.56, 1.32)], [.13, .10, .10, .09, .10], .30),
    'rear': ([(.62, 1.47), (1.36, 1.47), (1.36, 2.09), (.66, 2.07)], [.11, .10, .11, .12], .30),
}
ROOF = [(1.28, .17), (1.74, .16), (1.70, .50), (1.52, .60), (1.28, .60)]                  # green windows above the pilots (x, y)

raw = Mesh('raw', PAINT, 180)
raw.loft([section(*q) for q in dense(ST)], WHITE, cap0=True, cap1=True)
solid = raw.done()
solid.data.use_fake_user = True
CUT = bpy.data.materials.new('cut')


def prism(outline, place, kind):
    """Closed block that cuts one window; its faces carry the second material slot."""
    m = Mesh(kind, PAINT)
    n = len(outline)
    m.raw([place(q, e) for e in (0, 1) for q in outline], [tuple(range(n)), tuple(range(n, 2 * n))[::-1]] + [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)])
    o = m.done(); o.data.materials.append(CUT)
    for q in o.data.polygons:
        q.material_index = 1
    return o


def boolean(o, cutter, op):
    m = o.modifiers.new('b', 'BOOLEAN')
    m.operation, m.object, m.solver = op, cutter, 'EXACT'
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    o.modifiers.remove(m)
    return me


solid.data.materials.append(CUT)
panes = {'canopy_glass': [], 'skylight': []}
work = solid.copy(); work.data = solid.data.copy(); bpy.context.scene.collection.objects.link(work)
cutters = []
for k, (poly, r, y0) in WIN.items():
    for sg in (1, -1):
        cutters.append(('canopy_glass', prism(rounded(poly, r), lambda q, e: Vector((q[0], sg * (y0 if e == 0 else 1.6), q[1])), k)))
for sg in (1, -1):
    cutters.append(('skylight', prism(rounded(ROOF, .07), lambda q, e: Vector((q[0], sg * q[1], 2.0 if e == 0 else 2.7)), 'roof')))
for kind, c in cutters:
    g = boolean(solid, c, 'INTERSECT')
    panes[kind].append([[g.vertices[i].co.copy() for i in q.vertices] for q in g.polygons if q.material_index == 0])
    work.data = boolean(work, c, 'DIFFERENCE')
hull = Mesh('fuselage', PAINT, 50)
hull.bm.free(); hull.bm = bm = bmesh.new(); bm.from_mesh(work.data)
hull.col, hull.uv = bm.loops.layers.float_color.get('Col') or bm.loops.layers.float_color.new('Col'), bm.loops.layers.uv.get('UVMap') or bm.loops.layers.uv.new('UVMap')
bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index == 1], context='FACES')
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
sm = solid.data
TREE = BVHTree.FromPolygons([v.co for v in sm.vertices], [tuple(q.vertices) for q in sm.polygons])
VN = [v.normal.copy() for v in sm.vertices]


def normal_at(p):
    """Normal of the uncut hull, so that the cuts leave no marks in the shine."""
    q, n, i, _ = TREE.find_nearest(p)
    vs = sm.polygons[i].vertices
    w = [1 / ((sm.vertices[v].co - q).length + 1e-4) for v in vs]
    return sum((VN[v] * a_ for v, a_ in zip(vs, w)), Vector()).normalized()


def skin(x, z, sg, off=0.0):
    """Point of the hull's side at (x, z)."""
    q, n, i, _ = TREE.ray_cast(Vector((x, sg * 3, z)), Vector((0, -sg, 0)))
    return q + n * off


# livery: white, blue bands round the back of the cabin that run into a blue boom, thin line along the belly
BANDS = [(1.05, 1.11), (1.22, 1.30), (1.40, 1.51), (1.62, 1.78)]
for z in [z for q in BANDS for z in q] + [.80, .825]:
    bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces), plane_co=(0, 0, z), plane_no=(0, 0, 1), dist=1e-4)
SL = .55                                                          # slant of the front ends of the bands
for x0, x1 in ((.42, None), (-1.55, None)):
    bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces), plane_co=(x0, 0, 1.4), plane_no=Vector((1, 0, SL if x0 > 0 else -.9)).normalized(), dist=1e-4)


def livery(x, z):
    front, back = x + SL * (z - 1.4) < .42, x - .9 * (z - 1.4) < -1.55
    if back:
        return BLUE if z > 1.62 else WHITE
    if front and any(a_ < z < b for a_, b in BANDS):
        return BLUE
    return BLUE if .80 < z < .825 else WHITE


for f in bm.faces:
    c = f.calc_center_median()
    f.material_index = 0
    hull._paint([f], livery(c.x, c.z))
bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
glass, sky = Mesh('canopy_glass', GLASS, 60), Mesh('skylight_glass', GREEN, 60)
for m, k in ((glass, 'canopy_glass'), (sky, 'skylight')):
    for part in panes[k]:
        for vs in part:
            m.raw(vs, [tuple(range(len(vs)))])
    bmesh.ops.remove_doubles(m.bm, verts=list(m.bm.verts), dist=1e-4)
# black seals along the window edges
frame = Mesh('frame', PARTS, 50)
for e in bm.edges:
    if e.is_boundary:
        p, q = e.verts[0].co, e.verts[1].co
        if (p - q).length > 1e-4:
            d = (q - p).normalized() * .004
            frame.cyl(p - d, q + d, .0105, BLK, n=6, caps=False)
for o in [work, solid] + [c for _, c in cutters]:                  # the mesh of the uncut hull stays for normal_at
    bpy.data.objects.remove(o)

P = Mesh('fittings', PARTS, 40)
S = Mesh('cowl', PAINT, 45)
# door outlines, hinges and handles
for sg in (1, -1):
    def seam(line, r=.006):
        q = [Vector(v) for v in line]
        pts = []
        for a_, b in zip(q, q[1:]):
            pts += [a_.lerp(b, i / 8) for i in range(8)]
        for _ in range(6):                                                                                       # soften the corners
            pts = [pts[0]] + [(u + v * 2 + w) / 4 for u, v, w in zip(pts, pts[1:], pts[2:])] + [pts[-1]]
        P.tube([skin(x, z, sg, .001) for x, z in pts + [q[-1]]], r, 0x33383b, 5)
    seam([(1.46, .70), (1.98, .70), (2.215, .92), (2.225, 1.38), (1.90, 2.165), (1.47, 2.20)]); seam([(.50, .72), (1.44, .70), (1.45, 1.4), (1.45, 2.20), (.55, 2.185), (.49, 1.40)])
    seam([(-.55, .80), (-.10, .74), (-.10, 1.36), (-.55, 1.36)])                                               # baggage door
    for x in (1.56, .60):
        P.box((.12, .016, .028), skin(x, 1.395, sg, .010), 0x2a2d30, bevel=.006)
    P.tube([skin(x, 1.40, sg, .012) for x in (.42, .1, -.2, -.46)], .010, 0x8a9094, 6)                          # sliding door rail
    for x in (2.0, 1.75, .95, .62):
        P.box((.05, .012, .035), skin(x, .745, sg, .004), 0x2a2d30, bevel=.004)
    P.box((.10, .010, .035), skin(.16, 1.99, sg, .002), BLK, bevel=.004); P.box((.10, .010, .035), skin(-.55, 1.93, sg, .002), BLK, bevel=.004)      # vents

# --- gearbox and engine cowling: tall box with a steep front, then lower over the engine
CW = [(.98, .30, 2.22, 2.325), (.92, .36, 2.20, 2.40), (.86, .39, 2.18, 2.53), (.78, .405, 2.17, 2.655), (.66, .41, 2.17, 2.715), (.42, .415, 2.16, 2.74), (0, .42, 2.15, 2.75), (-.50, .42, 2.12, 2.74), (-.90, .415, 2.08, 2.69), (-1.20, .40, 2.04, 2.58), (-1.50, .37, 1.99, 2.455),
      (-1.90, .31, 1.94, 2.33), (-2.35, .23, 1.90, 2.20), (-2.80, .15, 1.88, 2.09), (-3.10, .10, 1.87, 2.02)]
E2 = .33
rings = []
for x, w, lo, hi in dense(CW, 3):
    q = []
    for t in (math.tau * i / 40 for i in range(40)):
        u = math.copysign(abs(math.sin(t)) ** E2, math.sin(t))
        q.append(Vector((x, w * (1 - .13 * max(0, u)) * math.copysign(abs(math.cos(t)) ** E2, math.cos(t)), (lo + hi) / 2 + (hi - lo) / 2 * u)))
    rings.append(q)
S.loft(rings, WHITE, cap0=True, cap1=True)
for z in (2.30, 2.335):
    bmesh.ops.bisect_plane(S.bm, geom=list(S.bm.verts) + list(S.bm.edges) + list(S.bm.faces), plane_co=(0, 0, z), plane_no=(0, 0, 1), dist=1e-5)
for f in S.bm.faces:
    c = f.calc_center_median()
    S._paint([f], BLUE if c.x < -1.85 or (c.x < .5 and 2.30 < c.z < 2.335) else WHITE)
P.cyl((-1.55, 0, 2.43), (-2.16, 0, 2.50), .130, 0x54493f, .150, 26, caps=False); P.cyl((-1.55, 0, 2.43), (-2.10, 0, 2.49), .110, 0x070707, .128, 26); P.cyl((-1.60, 0, 2.436), (-1.66, 0, 2.443), .144, 0x8d8378, .144, 26)      # exhaust
for sg in (1, -1):
    def panel(x0, x1, z0, z1, col, off=.004):                                                                 # follows the leaning side of the box
        yy = lambda z: .42 * (1 - .13 * max(0, ((z - 2.45) / .295))) + off
        P.raw([(x, sg * yy(z), z) for x, z in ((x0, z0), (x1, z0), (x1, z1), (x0, z1))], [(0, 1, 2, 3)], col)
    panel(.10, .50, 2.52, 2.66, 0x08090a, .002)
    P.tube([(.10, sg * .418, 2.52), (.50, sg * .413, 2.52), (.50, sg * .39, 2.66), (.10, sg * .395, 2.66), (.10, sg * .418, 2.52)], .008, 0xc9ccca, 6)               # intake
    P.tube([(-.10, sg * .424, 2.36), (-.10, sg * .40, 2.62), (-.16, sg * .375, 2.70)], .0035, 0x2b2f32, 5); P.tube([(-.98, sg * .418, 2.30), (-.98, sg * .40, 2.60)], .0035, 0x2b2f32, 5)
    for i in range(5):
        P.box((.20, .010, .012), (-1.26, sg * .398, 2.24 + i * .032), 0x25292c)
P.cyl((0, 0, 2.70), (0, 0, 2.80), .17, 0x35393c, .11, 20)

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


fin([(-6.52, 1.78), (-7.14, 1.74), (-7.63, 3.02), (-7.66, 3.17), (-7.36, 3.17), (-7.27, 3.05)], .042, WHITE)
fin([(-6.55, 1.60), (-7.08, 1.63), (-7.10, 1.05), (-7.06, .84), (-6.84, .84), (-6.76, 1.02)], .038, WHITE)
P.tube([(-6.86, 0, .86), (-6.92, 0, .74), (-7.02, 0, .70), (-7.12, 0, .74)], .014, GREY, 8)
for sg in (1, -1):                                       # tailplane, upside-down aerofoil, square tips
    q = []
    for y, c0, c1 in ((.10, -5.34, -5.80), (1.245, -5.36, -5.80), (1.265, -5.39, -5.77)):
        L = c0 - c1
        q.append([Vector((c0 - L * f, sg * y, 1.66 + h * L)) for f, h in ((0, 0), (.08, -.055), (.3, -.095), (.65, -.06), (1, 0), (.65, .035), (.3, .05), (.08, .035))])
    S.loft(q, WHITE, cap0=True, cap1=True)
P.cyl((-6.62, .02, 1.80), (-6.62, -.30, 1.80), .075, 0x3c4144, .055, 16)
D_ = [[Vector((x, w * math.copysign(abs(math.cos(t)) ** .6, math.cos(t)), z + .075 * math.copysign(abs(math.sin(t)) ** .6, math.sin(t)))) for t in (math.tau * i / 16 for i in range(16))] for x, w, z in ((-2.95, .085, 1.955), (-4.0, .075, 1.915), (-5.0, .07, 1.875), (-6.0, .065, 1.845), (-6.55, .06, 1.825))]
S.loft(D_, BLUE, cap0=True, cap1=True)                                                                          # drive shaft cover
for x in (-3.6, -4.4, -5.2, -5.9):
    P.box((.035, .165, .012), (x, 0, 2.06 + (x + 2.95) * .0365 - .035), 0x9ca2a6)
FIN = [(2.02, WHITE), (2.12, BLUE), (2.22, WHITE), (2.50, RED), (2.60, WHITE), (2.72, BLUE), (2.84, WHITE), (2.96, BLUE), (9, WHITE)]         # bands on the upper fin
for z, _ in FIN[:-1]:
    fs = [f for f in S.bm.faces if f.calc_center_median().x < -6.6 and f.calc_center_median().z > 1.7]
    bmesh.ops.bisect_plane(S.bm, geom=list({v for f in fs for v in f.verts}) + list({e for f in fs for e in f.edges}) + fs, plane_co=(0, 0, z), plane_no=(0, 0, 1), dist=1e-5)
for f in S.bm.faces:
    c = f.calc_center_median()
    if c.x < -6.56 and c.z > 1.93 and abs(c.y) < .05:
        S._paint([f], next(col for z, col in FIN if c.z < z) if c.z > 2.02 else BLUE)

# --- skids: runners that slope up in front into a long step, arched cross tubes with shock struts
for sg in (1, -1):
    y = sg * 1.12
    P.tube([(-1.90, y, .05), (-1.2, y, .043), (0, y, .043), (1.55, y, .043), (1.80, y, .055), (2.02, y, .16), (2.20, y - sg * .02, .30), (2.34, y - sg * .05, .40)], .042, SKID, 12)
    P.box((3.24, .115, .030), (.70, sg * 1.055, .425), SKID, bevel=.010); P.box((3.0, .085, .006), (.68, sg * 1.055, .443), 0x23272a)
    P.box((.16, .10, .05), (2.26, sg * 1.07, .40), SKID, (0, .3, 0), .012)
    for x in (.98, -.80):
        P.tube([(x, sg * .10, .60), (x, sg * .55, .555), (x, sg * .86, .42), (x, sg * 1.03, .22), (x, y, .06)], [.042, .042, .040, .038, .038], SKID, 12)
        P.cyl((x - .05, y, .045), (x + .05, y, .045), .056, 0x5d6468, n=12)
        P.tube([(x, sg * .92, .37), (x, sg * 1.03, .42)], .018, SKID, 6)
    for x in (-1.75, -.6, .6, 1.5):
        P.box((.22, .06, .012), (x, y, .006), 0x2b2f31)
for x in (.98, -.80):
    P.tube([(x, -.5, .565), (x, 0, .56), (x, .5, .565)], .042, SKID, 10)
# belly: landing light, cargo hook in its frame, aerials; roof: wire cutter, strobe, pitot
P.cyl((2.30, .0, .72), (2.34, .0, .60), .095, 0x2b2f31, n=20); P.cyl((2.34, 0, .602), (2.343, 0, .594), .080, 0xe9efe8, n=20)
for sg in (1, -1):
    q = skin(3.05, 1.03, sg); P.ball(q, (.05, .035, .05), 0x16181a, 12)                                     # nose lamps
for x, y in ((.28, .22), (.28, -.22), (-.28, .22), (-.28, -.22)):
    P.tube([(x, y, .60), (0, 0, .36)], .009, 0x9ca2a6, 6)
P.box((.10, .05, .12), (0, 0, .32), 0xc23a24, bevel=.012)
P.box((.16, .014, .26), (-3.2, 0, 1.14), WHITE, (0, .3, 0), .004); P.box((.14, .012, .20), (-1.55, 0, .62), WHITE, (0, .3, 0), .004)
P.tube([(2.86, .16, .77), (2.90, .16, .70), (3.12, .16, .69)], .011, 0xb9bec0, 6)                     # pitot below the nose
P.box((.36, .018, .10), (1.56, 0, 2.38), WHITE, (0, -.50, 0), .004)                                # wire cutter
P.ball((-7.51, 0, 3.19), .045, 0xff2a18, 10)
P.ball(skin(-.2, 1.56, -1), .03, 0x1fd060, 10); P.ball(skin(-.2, 1.56, 1), .03, 0xff2a18, 10)
for sg in (1, -1):
    q = [TREE.ray_cast(Vector((x, sg * y, 4)), Vector((0, 0, -1)))[0] + Vector((.008, 0, .016)) for x, y in ((2.72, .10), (2.50, .20), (2.22, .30))]
    P.tube(q, .008, BLK, 5); P.cyl(q[0], q[0] - Vector((0, 0, .04)), .018, BLK, n=10)                                    # wipers

# --- cabin, seen through the windows
C = Mesh('cabin', PARTS, 40)
C.box((2.0, 1.10, .03), (1.15, 0, .765), 0x2a2d2f); C.box((.50, .74, .03), (2.38, 0, .83), 0x2a2d2f)
q = [Vector((.10, p.y * .97, 1.46 + (p.z - 1.46) * .97)) for p in section(.10, .925, .60, 2.32)]                 # rear wall, the shape of the hull
C.raw(q, [tuple(range(len(q)))], 0x34383a)
for y in (.40, -.40):
    C.box((.46, .46, .10), (1.62, y, 1.00), 0x24282b, bevel=.03); C.box((.09, .44, .62), (1.37, y, 1.36), 0x1d2022, (0, -.14, 0), .03); C.box((.07, .30, .20), (1.30, y, 1.72), 0x1d2022, (0, -.14, 0), .03)
C.box((.44, 1.50, .10), (.52, 0, 1.00), 0x24282b, bevel=.03)
for y in (-.54, -.18, .18, .54):
    C.box((.08, .33, .66), (.26, y, 1.38), 0x24282b, (0, -.12, 0), .03)
C.box((.14, 1.00, .34), (2.40, 0, 1.24), BLK, (0, -.18, 0), .03); C.box((.28, 1.00, .03), (2.44, 0, 1.43), BLK, (0, .06, 0), .012); C.box((.55, .22, .42), (2.22, 0, .93), 0x1b1e20, bevel=.02)
C.ball((1.52, -.40, 1.80), (.13, .115, .13), WHITE, 18); C.ball((1.58, -.40, 1.80), (.10, .10, .065), 0x0a0c0d, 14)       # pilot, right seat
C.ball((1.47, -.40, 1.42), (.13, .22, .24), 0x26384f, 16); C.ball((1.48, -.40, 1.18), (.14, .18, .18), 0x26384f, 14)
for sg in (.16, -.16):
    C.tube([(1.50, -.40 + sg * 1.25, 1.54), (1.60, -.40 + sg * 1.5, 1.30), (1.86, -.40 + sg * .6, 1.22)], [.055, .05, .035], 0x26384f, 8)
    C.tube([(1.55, -.40 + sg * .6, 1.10), (2.02, -.40 + sg * .7, 1.10), (2.34, -.40 + sg * .7, .82)], [.08, .07, .05], 0x26384f, 8)

# --- main rotor: Starflex hub and three blades. Seen from above the French rotor turns clockwise.
rot = Mesh('main_rotor', PARTS, 45)
rot.cyl((0, 0, -.24), (0, 0, .04), .055, ALU, n=18); rot.cyl((0, 0, -.19), (0, 0, -.155), .155, 0x3a3e41, n=24); rot.cyl((0, 0, -.145), (0, 0, -.125), .125, ALU, n=24)      # mast, swash plate
rot.cyl((0, 0, -.03), (0, 0, .045), .13, 0x2a2d30, .11, 22); rot.cyl((0, 0, .045), (0, 0, .13), .045, 0x8f9598, n=14)
rot.cyl((0, 0, .13), (0, 0, .150), .30, 0x4c5255, .29, 36); rot.cyl((0, 0, .150), (0, 0, .185), .29, 0x5d6468, .10, 36)                                                       # round vibration damper on top
AF = [(0, 0), (.03, .045), (.12, .075), (.3, .085), (.6, .06), (1, .006), (.6, -.028), (.3, -.036), (.12, -.034), (.03, -.02)]
for k in range(3):
    R = Matrix.Rotation(k * math.tau / 3, 4, 'Z')
    rot.T = R
    rot.box((.46, .15, .035), (.24, 0, .012), 0x8d7a4c, bevel=.012, taper=1); rot.box((.40, .13, .022), (.60, 0, .058), 0x777d80, bevel=.008); rot.box((.40, .13, .022), (.60, 0, -.036), 0x777d80, bevel=.008)
    rot.cyl((.46, 0, -.03), (.46, 0, .055), .052, 0x1a1c1e, n=16); rot.cyl((.72, .03, -.05), (.72, .03, .075), .016, ALU, n=8); rot.cyl((.72, -.03, -.05), (.72, -.03, .075), .016, ALU, n=8)
    rot.tube([(.55, .16, -.13), (.42, .11, -.16), (.15, .05, -.18)], .014, ALU, 6); rot.box((.05, .20, .04), (.62, .10, -.03), 0x4a5054, bevel=.01)
    ring = []
    for r, c, tw in ((.72, .12, 11), (.88, .27, 10.5), (1.15, .35, 9.5), (2.5, .35, 6), (4.0, .35, 2), (5.10, .35, -1), (5.30, .33, -1.4), (5.345, .24, -1.5)):
        t = math.radians(tw + 4)                          # leading edge towards -y: clockwise
        ring.append([Vector((r, -((.27 - f) * c * math.cos(t) - h * c * math.sin(t)), (.27 - f) * c * math.sin(t) + h * c * math.cos(t) + .02 + r * .012)) for f, h in AF])
    fs = rot.loft(ring, 0x5f6568, cap0=True, cap1=True)
    for f in fs:
        c = R.inverted() @ f.calc_center_median()
        if c.x > 5.0:
            rot._paint([f], 0xdfe2de)
rot.T = None
tail = Mesh('tail_rotor', PARTS, 45)
tail.cyl((0, .06, 0), (0, -.06, 0), .05, 0x8f9598, n=14)
for k in range(2):
    tail.T = Matrix.Rotation(k * math.pi, 4, 'Y')
    tail.loft([[Vector(((f - .3) * c, -(h * c + (f - .3) * .10), r)) for f, h in AF] for r, c in ((.10, .09), (.20, .185), (.60, .185), (.90, .185), (.93, .13))], 0xe6e8e4, cap0=True, cap1=True)
    tail.box((.19, .030, .10), (0, -.0, .82), RED); tail.box((.19, .030, .10), (0, -.0, .60), RED)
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

objs = {'fuselage': hull.done(), 'frame': frame.done(), 'fittings': P.done(), 'cowl': S.done(), 'cabin': C.done(), 'glass': glass.done(), 'sky': sky.done()}
me = objs['fuselage'].data
me.normals_split_custom_set([normal_at(me.vertices[l.vertex_index].co) for l in me.loops])
for k in ('glass', 'sky'):
    m_ = objs[k].data
    m_.normals_split_custom_set([normal_at(m_.vertices[l.vertex_index].co) for l in m_.loops])
mr, tr, wp = rot.done(), tail.done(), W.done()
bake_ao([objs[k] for k in ('fuselage', 'fittings', 'cowl', 'cabin')] + [wp], [objs[k] for k in ('fuselage', 'fittings', 'cowl', 'cabin')] + [wp], .5, 24, .35)
mr.location, tr.location = (0, 0, 3.0), (-6.62, -.36, 1.80)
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
    for n, cam, tgt, lens in (('left', (7.2, 5.2, 1.9), (.4, 0, 1.55), 52), ('front', (9, -5.5, 2.0), (-.4, 0, 1.5), 52), ('side', (-1.8, 17, 1.8), (-1.8, 0, 1.6), 50), ('rear', (-12, -8, 4.5), (-2, 0, 1.5), 50)):
        studio(cam, tgt, os.path.join(PICS, n + '.png'), (1100, 660), lens, 12, (50, 0, 130 if n in ('left', 'side') else 40))
