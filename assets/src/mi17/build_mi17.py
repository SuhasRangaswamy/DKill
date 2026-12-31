"""Builds the Mi-17 transport helicopter and exports it for the game. Sizes, decisions and guesses are in spec.md.

    blender --background --factory-startup --python assets/src/mi17/build_mi17.py -- assets/models/mi17.glb [PICTURE_FOLDER]

Metres, x forward, y left, z up. The mast is at x = 0 and the wheels stand on z = 0. Nodes: body, main_rotor, tail_rotor.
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
from kit import Mesh, bake_ao, export, material, split_long, studio, tris

a = sys.argv[sys.argv.index('--') + 1:]
OUT, PICS = os.path.abspath(a[0]), os.path.abspath(a[1]) if len(a) > 1 else None
PAINT, PARTS = material('paint', .46, .05), material('parts', .55, .1)
GLASS = material('canopy_glass', .05, 0, vcol=False, alpha=.42, color=(.03, .05, .06, 1))
SKY, LINE, BLK, DARK, ALU, TEAL, YEL, TYRE = 0x889192, 0x565f62, 0x0c0d0e, 0x2a2e31, 0x9ca2a6, 0x1f9a8c, 0xe0a61a, 0x17181a

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

# --- fuselage: rounded sections (x, half width, bottom, top)
ST = [(5.60, .05, 1.28, 1.37), (5.54, .25, 1.19, 1.45), (5.38, .51, 1.06, 1.555), (5.20, .72, .95, 1.65), (5.02, .87, .865, 1.745), (4.78, 1.00, .78, 2.08), (4.53, 1.08, .715, 2.44), (4.30, 1.13, .665, 2.635), (3.99, 1.18, .61, 2.775), (3.60, 1.22, .565, 2.845), (3.10, 1.245, .545, 2.86), (2.50, 1.25, .54, 2.86),
      (1.2, 1.25, .54, 2.86), (0, 1.25, .54, 2.86), (-1.2, 1.25, .54, 2.86), (-2.25, 1.25, .55, 2.86), (-2.65, 1.235, .88, 2.86), (-3.10, 1.19, 1.35, 2.87), (-3.50, 1.10, 1.74, 2.91), (-3.90, .95, 2.01, 2.98), (-4.40, .77, 2.13, 3.07), (-5.10, .63, 2.17, 3.10),
      (-6.2, .55, 2.19, 3.06), (-7.6, .48, 2.23, 2.99), (-9.2, .405, 2.28, 2.92), (-10.6, .34, 2.33, 2.865), (-11.4, .27, 2.40, 2.83), (-11.75, .16, 2.48, 2.76), (-11.86, .03, 2.58, 2.66)]


def sup(t, e): return math.copysign(abs(t) ** e, t)


def section(x, w, lo, hi, n=64):
    k = 2.1 + .45 * min(1, max(0, (5.3 - x) / .8)) * min(1, max(0, (x + 4.6) / 1.6)) + .35 * max(0, 1 - abs(x - 4.35) / .9)            # fuller round the windscreen
    return [Vector((x, w * sup(math.cos(t), 2 / k), (lo + hi) / 2 + (hi - lo) / 2 * sup(math.sin(t), 2 / k))) for t in (math.tau * i / n for i in range(n))]


def dense(st, per=3):
    out = []
    for i in range(len(st) - 1):
        p0, p1, p2, p3 = st[max(0, i - 1)], st[i], st[i + 1], st[min(len(st) - 1, i + 2)]
        for j in range(per):
            t = j / per
            out.append(tuple(.5 * (2 * b + (c - a_) * t + (2 * a_ - 5 * b + 4 * c - d) * t * t + (3 * b - a_ - 3 * c + d) * t ** 3) for a_, b, c, d in zip(p0, p1, p2, p3)))
    return out + [st[-1]]


def rounded(poly, r, n=6):
    out, m = [], len(poly)
    for i, q in enumerate(poly):
        q = Vector(q); a_, b = Vector(poly[i - 1]) - q, Vector(poly[(i + 1) % m]) - q
        la, lb = a_.length, b.length
        a_.normalize(); b.normalize()
        d = min(r / math.tan(a_.angle(b) / 2), la * .49, lb * .49)
        p0, p1 = q + a_ * d, q + b * d
        out += [p0 * (1 - t) ** 2 + q * 2 * t * (1 - t) + p1 * t * t for t in (j / n for j in range(n + 1))]
    return out


def ring(cx, cz, r, n=26): return [Vector((cx + r * math.cos(t), cz + r * math.sin(t))) for t in (math.tau * i / n for i in range(n))]


raw = Mesh('raw', PAINT, 180)
raw.loft([section(*q) for q in dense(ST)], SKY, cap0=True, cap1=True)
solid = raw.done()
solid.data.use_fake_user = True
solid.data.materials.append(bpy.data.materials.new('cut'))


def prism(outline, place):
    """Closed block that cuts one window; its faces carry the second material slot."""
    m, n = Mesh('cutter', PAINT), len(outline)
    m.raw([place(q, e) for e in (0, 1) for q in outline], [tuple(range(n)), tuple(range(n, 2 * n))[::-1]] + [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)])
    o = m.done(); o.data.materials.append(bpy.data.materials['cut'])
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


def front(poly, r, x0=3.7):                 # cut seen from the front (y, z)
    return prism(rounded(poly, r), lambda q, e: Vector((x0 if e == 0 else 6, q[0], q[1])))


def side(outline, sg, y0):                  # cut seen from the side (x, z), from |y| = y0 outwards
    return prism(outline, lambda q, e: Vector((q[0], sg * (y0 if e == 0 else 1.7), q[1])))


PORT = [2.36, .87, -.05, -.78, -1.70]                   # round cabin windows, the first one is in the door
# Glass after the side drawing: upright windscreen far forward, sills that step down towards the back, one big side window, one chin pane.
cut = [front([(-.275, 1.80), (.275, 1.80), (.262, 2.42), (-.262, 2.42)], .05)]
low = [front([(-.30, 1.10), (.30, 1.10), (.32, 1.58), (-.32, 1.58)], .07, 4.7)]                      # panes in the nose, for the view from the seat only
for sg in (1, -1):
    cut.append(front([(sg * y, z) for y, z in ((.335, 1.795), (.79, 1.715), (.675, 2.365), (.322, 2.415))], .05))
    cut.append(prism(rounded([(4.37, 1.555), (5.25, 1.67), (5.05, 2.39), (4.075, 2.31)], .05), lambda q, e: Vector((q[0], sg * (.86 - .18 * (q[1] - 1.7) if e == 0 else 1.7), q[1]))))
    cut.append(side(rounded([(3.50, 1.475), (4.265, 1.50), (3.975, 2.29), (3.50, 2.29)], .07), sg, .6))
    cut.append(side(rounded([(4.43, 1.055), (4.85, 1.09), (4.95, 1.375), (4.43, 1.375)], .10), sg, .5))
    cut += [side(ring(x, 1.92, .205), sg, .6) for x in PORT]
    low.append(front([(sg * y, z) for y, z in ((.40, 1.12), (.62, 1.17), (.64, 1.54), (.42, 1.57))], .06, 4.95))
work = solid.copy(); work.data = solid.data.copy(); bpy.context.scene.collection.objects.link(work)
panes = []
for c in cut:
    g = boolean(solid, c, 'INTERSECT')
    panes.append([[g.vertices[i].co.copy() for i in q.vertices] for q in g.polygons if q.material_index == 0])
    work.data = boolean(work, c, 'DIFFERENCE')
seat = work.copy(); seat.data = work.data.copy(); bpy.context.scene.collection.objects.link(seat)
for c in low:
    seat.data = boolean(seat, c, 'DIFFERENCE')
TREE = BVHTree.FromPolygons([v.co for v in solid.data.vertices], [tuple(q.vertices) for q in solid.data.polygons])
VN, POLY = [v.normal.copy() for v in solid.data.vertices], [(tuple(q.vertices)) for q in solid.data.polygons]
VC = [v.co.copy() for v in solid.data.vertices]


def normal_at(p):
    """Normal of the uncut hull, so that the cuts leave no marks in the shine."""
    q, n, i, _ = TREE.find_nearest(p)
    w = [1 / ((VC[v] - q).length + 1e-4) for v in POLY[i]]
    return sum((VN[v] * a_ for v, a_ in zip(POLY[i], w)), Vector()).normalized()


def skin(x, z, sg, off=0.0):
    """Point of the hull's side at (x, z)."""
    q, n, i, _ = TREE.ray_cast(Vector((x, sg * 3, z)), Vector((0, -sg, 0)))
    return q + n * off if q else None


def hull_from(o, name, seals):
    h = Mesh(name, PAINT, 50)
    h.bm.free(); h.bm = bm = bmesh.new(); bm.from_mesh(o.data)
    h.col, h.uv = bm.loops.layers.float_color.get('Col') or bm.loops.layers.float_color.new('Col'), bm.loops.layers.uv.get('UVMap') or bm.loops.layers.uv.new('UVMap')
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index == 1], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    for f in bm.faces:
        f.material_index = 0
    h._paint(list(bm.faces), SKY)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    for e in bm.edges:
        if e.is_boundary:
            p, q = e.verts[0].co, e.verts[1].co
            if (p - q).length > 1e-4:
                d = (q - p).normalized() * .004
                front_ = p.x > 2.5
                seals.cyl(p - d, q + d, .017 if front_ else .012, 0x7d878b if front_ else 0x3a4043, n=6, caps=False)
    return h


frame, frame2 = Mesh('frame', PARTS, 50), Mesh('frame_seat', PARTS, 50)
hull, hull2 = hull_from(work, 'fuselage', frame), hull_from(seat, 'fuselage_seat', frame2)
glass = Mesh('canopy_glass', GLASS, 60)
for part in panes:
    for vs in part:
        glass.raw(vs, [tuple(range(len(vs)))])
bmesh.ops.remove_doubles(glass.bm, verts=list(glass.bm.verts), dist=1e-4)
for o in [work, seat, solid] + cut + low:
    bpy.data.objects.remove(o)

def plate(x): return .012 + .085 * max(0, (x - 3.46) / .88) ** 1.5


P, S = Mesh('fittings', PARTS, 40), Mesh('cowl', PAINT, 45)


def seam(m, line, sg, r=.006, soft=5, c=LINE):
    q = [Vector(v) for v in line]
    pts = []
    for a_, b in zip(q, q[1:]):
        k = max(2, int((b - a_).length / .16))
        pts += [a_.lerp(b, i / k) for i in range(k)]
    pts.append(q[-1])
    for _ in range(soft):
        pts = [pts[0]] + [(u + v * 2 + w) / 4 for u, v, w in zip(pts, pts[1:], pts[2:])] + [pts[-1]]
    w = [skin(x, z, sg, .001) for x, z in pts]
    if all(w):
        m.tube(w, r, c, 5)


# --- skin details: door, frames, panels, sills
for sg in (1, -1):
    # armour plate beside the nose, standing off the skin in front
    pl = [[skin(4.34 - .88 * i / 14, 1.00 + .41 * j / 8, sg, off) for j in range(9)] for i, off in [(i, plate(4.34 - .88 * i / 14)) for i in range(15)]]
    S.loft(pl, SKY, close=False)
    inn = [skin(4.32, 1.00 + .41 * j / 8, sg, .004) for j in range(9)]
    P.loft([pl[0], inn], BLK, close=False)
    for k in (0, -1):
        S.loft([[q[k] for q in pl], [skin(4.34 - .88 * i / 14, 1.00 if k == 0 else 1.41, sg, .0) for i in range(15)]], SKY, close=False)
    seam(P, [(2.96, .72), (2.96, 2.64)], sg); seam(P, [(3.36, 1.44), (3.36, 2.34), (3.98, 2.35)], sg, .005, 2)
    for x in (.42, -.41, -1.24, -2.42):
        seam(P, [(x, 1.52), (x, 2.68)], sg, .0045)
    seam(P, [(2.96, 2.62), (-3.4, 2.62)], sg, .0045); seam(P, [(-2.42, 1.52), (-3.55, 2.12), (-4.3, 2.35)], sg, .005)
    for x in (-5.0, -6.6, -8.2, -9.8):
        pts = [q for q in (skin(x, z, sg, .001) for z in (2.26, 2.4, 2.5, 2.6, 2.75, 2.88)) if q]
        P.tube(pts, .005, LINE, 5)
    P.tube([skin(x, 2.70, sg, .030) for x in (2.80, 2.0, 1.3, .6)], .016, ALU, 6)                          # door rail
for sg in (1, -1):
    seam(P, [(1.72, .74), (2.84, .74), (2.84, 2.58), (1.72, 2.58), (1.72, .74)] if sg > 0 else [(1.90, .74), (2.84, .74), (2.84, 2.50), (1.90, 2.50), (1.90, .74)], sg, .010, 2, 0x545d61)       # doors: a larger one on the left
    P.box((.14, .03, .035), skin(2.00, 1.50, sg, .012), DARK, bevel=.008)
P.box((.75, .10, .025), (2.28, 1.20, .60), DARK, bevel=.008)
P.box((.22, .03, .035), skin(3.16, 1.36, 1, .012), DARK, bevel=.008); P.box((.22, .03, .035), skin(3.16, 1.36, -1, .012), DARK, bevel=.008)
for sg in (1, -1):                                              # ramp: outline and hinges, seen on the slant
    P.tube([(x, sg * y, z) for x, y, z in ((-2.30, .78, .57), (-2.65, .80, .865), (-3.10, .78, 1.345), (-3.50, .62, 1.735))], .010, LINE, 6)
    P.box((.10, .16, .05), (-2.22, sg * .5, .53), DARK, bevel=.012)
P.tube([(-2.25, y, .535) for y in (-.78, 0, .78)], .010, LINE, 6)

# --- tanks along the sides, with straps
for sg, x0, x1 in ((1, 1.12, -2.10), (-1, .92, -2.18)):
    rings = []
    for x, r in ((x0, .02), (x0 - .03, .15), (x0 - .10, .27), (x0 - .22, .36), (x0 - .40, .42), (x0 - .62, .44), (x1 + .55, .44), (x1 + .34, .42), (x1 + .18, .35), (x1 + .07, .24), (x1 + .01, .10), (x1, .02)):
        rings.append([Vector((x, sg * 1.40 + r * math.cos(t), 1.06 + r * 1.02 * math.sin(t))) for t in (math.tau * i / 32 for i in range(32))])
    S.loft(rings, SKY, cap0=True, cap1=True)
    for x in (x0 - .72, (x0 + x1) / 2, x1 + .66):
        P.cyl((x - .025, sg * 1.40, 1.06), (x + .025, sg * 1.40, 1.06), .449, 0x7b858a, n=32, caps=False)
        P.box((.07, .30, .05), (x, sg * 1.24, 1.47), 0x7b858a, (sg * .5, 0, 0), .012)
    P.cyl((x0 - .95, sg * 1.52, 1.48), (x0 - .95, sg * 1.53, 1.515), .06, DARK, n=14)
    for i in range(4):
        P.box((.50, .012, .006), ((x0 + x1) / 2 + .35, sg * (1.40 + .447 * math.cos(-.3 + i * .22)), 1.06 + .455 * math.sin(-.3 + i * .22)), LINE)

# --- cylinders high on each side (heater and cooler), open in front
for sg in (1, -1):
    y, z = sg * 1.36, 2.62
    S.loft([[Vector((x, y + r * math.cos(t), z + r * math.sin(t))) for t in (math.tau * i / 24 for i in range(24))] for x, r in ((2.50, .125), (2.62, .135), (2.66, .165), (2.62, .195), (2.45, .215), (1.60, .215), (1.32, .195), (1.18, .13), (1.14, .02))], SKY, cap1=True)
    P.cyl((2.46, y, z), (2.47, y, z), .13, BLK, n=20); P.box((.05, .02, .24), (2.60, y, z), 0x454c50)
    S.box((.95, .34, .18), (1.92, sg * 1.18, 2.60), SKY, bevel=.05)

# --- engine and gearbox cowling: superellipse rings (x, half width, bottom, top)
CW = [(2.12, .60, 2.72, 3.36), (2.02, .69, 2.70, 3.47), (1.7, .74, 2.68, 3.51), (1.25, .765, 2.66, 3.53), (.98, .77, 2.65, 3.56), (.70, .77, 2.65, 3.66), (.35, .765, 2.65, 3.80), (-.4, .755, 2.65, 3.84), (-.95, .74, 2.65, 3.82), (-1.5, .71, 2.66, 3.76), (-1.95, .66, 2.68, 3.66), (-2.30, .59, 2.70, 3.50), (-2.62, .50, 2.72, 3.32), (-3.05, .42, 2.74, 3.22), (-3.7, .33, 2.78, 3.17), (-4.4, .20, 2.90, 3.14), (-4.7, .08, 3.0, 3.10)]
rings = []
for x, w, lo, hi in dense(CW, 3):
    q = []
    for t in (math.tau * i / 44 for i in range(44)):
        u = sup(math.sin(t), .62)
        q.append(Vector((x, w * (1 - .20 * max(0, u) ** 2) * sup(math.cos(t), .62), (lo + hi) / 2 + (hi - lo) / 2 * u)))
    rings.append(q)
S.loft(rings, SKY, cap0=True, cap1=True)
CT = None
_bm = S.bm.copy(); bmesh.ops.recalc_face_normals(_bm, faces=list(_bm.faces)); _bm.normal_update(); CT = BVHTree.FromBMesh(_bm); _bm.free()


def cow(x, z, sg, off=.004):
    q, n, i, _ = CT.ray_cast(Vector((x, sg * 1.1, z)), Vector((0, -sg, 0)))
    return q + Vector((n.x, n.y, n.z)) * (off if n.y * sg > 0 else -off)


def patch(x0, x1, z0, z1, sg, c, off=.004, slant=0.0, n=8):
    """Coloured area that follows the side of the cowling."""
    pts = [[cow(x0 + (x1 - x0) * i / n + slant * (z1 - z0) * j / 12, z0 + (z1 - .26 * i / n - z0) * j / 12, sg, off) for i in range(n + 1)] for j in range(13)]
    P.loft(pts, c, close=False)


for sg in (1, -1):
    # ball-shaped dust filters with their dark ring behind
    P.cyl((2.02, sg * .375, 3.18), (2.20, sg * .375, 3.18), .30, 0x4a5155, .30, 30)
    S.ball((2.40, sg * .37, 3.18), (.33, .335, .335), SKY, 32)
    P.cyl((2.20, sg * .375, 3.18), (2.235, sg * .375, 3.18), .318, 0x6d777b, .335, 32, caps=False)
    P.cyl((2.735, sg * .375, 3.18), (2.752, sg * .375, 3.18), .07, 0x7f898d, .05, 18)
    # exhaust: oval mouth, burnt panel behind it
    x, z = .50, 3.28
    n = Vector((.12, sg, .10)).normalized()
    c = cow(x, z, sg, 0)
    P.T = Matrix.Translation(c) @ n.to_track_quat('Z', 'Y').to_matrix().to_4x4() @ Matrix.Diagonal((1.0, 1.22, 1, 1))
    P.cyl((0, 0, -.10), (0, 0, .13), .255, 0x4c4641, .245, 30, caps=False); P.cyl((0, 0, -.02), (0, 0, .12), .20, 0x050505, .235, 30); P.tube([(.243 * math.cos(t), .243 * math.sin(t), .13) for t in (math.tau * i / 30 for i in range(31))], .013, 0x7b6d5c, 6)
    P.T = None
    patch(.62, -1.55, 2.93, 3.52, sg, 0x1b1d1f, .012, -.45, 40)
    for q in (-.55, -1.02):
        P.tube([cow(q, z, sg, .016) for z in (2.93, 3.05, 3.2, 3.34, 3.44)], .007, 0x4a5053, 5)
    for x0 in (1.62, 1.12, -1.75):
        P.tube([cow(x0, z, sg, .003) for z in (2.88, 3.0, 3.12, 3.26)], .0055, LINE, 5)
    P.tube([cow(x_, 2.90, sg, .003) for x_ in (1.9, 1.4, .9, .4, -.2, -.8, -1.4, -2.0)], .0055, LINE, 5)
    for i in range(5):
        P.box((.30, .014, .016), cow(-2.15, 2.86 + i * .042, sg, .002), 0x3a4043)
# fan intake above the engines, facing forward
S.cyl((1.10, 0, 3.60), (.42, 0, 3.60), .285, SKY, .30, 30, caps=False); S.ball((.42, 0, 3.55), (.75, .36, .30), SKY, 24)
P.tube([(1.10, .27 * math.cos(t), 3.60 + .27 * math.sin(t)) for t in (math.tau * i / 30 for i in range(31))], .022, 0x8b9599, 8); P.cyl((1.02, 0, 3.60), (1.03, 0, 3.60), .262, 0x08090a, n=28)
for k in range(8):
    t = k * math.tau / 8; P.box((.012, .03, .24), (1.045, .13 * math.sin(t), 3.60 + .13 * math.cos(t)), 0x33393c, (-t, 0, 0))
P.ball((1.05, 0, 3.60), .06, 0x4a5155, 12)
P.cyl((0, 0, 3.66), (0, 0, 3.86), .40, 0x6d777b, .22, 28)

# --- boom: drive shaft cover, tailplane, fin that carries the tail rotor, bumper, aerials, radar box
q = lambda x, w, z, h: [Vector((x, w * sup(math.cos(t), .7), z + h * sup(math.sin(t), .7))) for t in (math.tau * i / 16 for i in range(16))]
S.loft([q(-4.4, .13, 3.08, .10), q(-6, .12, 3.075, .09), q(-8, .11, 2.985, .08), q(-10, .10, 2.90, .075), q(-11.3, .09, 2.84, .07)], SKY, cap0=True, cap1=True)
AF = [(0, 0), (.03, .045), (.12, .078), (.3, .09), (.6, .062), (1, .008), (1, -.008), (.6, -.062), (.3, -.09), (.12, -.078), (.03, -.045)]
S.loft([[Vector((lx - f * ch, h * ch * th, z)) for f, h in AF] for lx, ch, z, th in ((-10.55, 1.55, 2.46, 1.6), (-11.02, 1.25, 2.86, 1.5), (-11.52, 1.08, 3.24, 1.45), (-12.02, .98, 3.62, 1.5), (-12.18, .92, 3.76, 1.45), (-12.32, .72, 3.86, .9))], SKY, cap0=True, cap1=True)
for sg in (1, -1):
    S.loft([[Vector((lx - f * ch, sg * y, 2.62 + h * ch)) for f, h in AF] for y, lx, ch in ((.20, -9.72, .74), (1.30, -9.78, .66), (1.36, -9.84, .52))], SKY, cap0=True, cap1=True)
    P.tube([(-10.62, sg * .10, 2.36), (-11.25, 0, 1.92)], .022, 0x7b858a, 8)
P.tube([(-10.35, 0, 2.36), (-11.25, 0, 1.92), (-11.48, 0, 1.86)], [.025, .03, .03], 0x7b858a, 8); P.box((.30, .09, .05), (-11.42, 0, 1.84), DARK, bevel=.015)
S.ball((-12.62, .02, 3.68), (.30, .15, .17), SKY, 18); P.cyl((-12.68, .08, 3.68), (-12.68, .36, 3.68), .10, 0x4d5458, .075, 18)
S.box((1.05, .52, .30), (-5.9, 0, 2.03), SKY, bevel=.09)                                                                  # radar box
for x, h in ((-4.9, .30), (-7.3, .34)):
    P.box((.22, .02, h), (x, 0, (3.17 if x > -6 else 3.07) + h / 2), 0xb7b56a if x > -6 else SKY, (0, -.35, 0), .006)
P.tube([(-6.2, 0, 3.10), (-6.35, 0, 3.70)], .008, DARK, 5)
P.ball((-12.98, 0, 3.86), .045, 0xe9ece8, 10); P.ball((-.6, 0, 3.80), .06, 0xff2a18, 10)

# --- nose: lamps, pitot tubes, wipers, mirror box, aerials
for sg, c in ((1, 0xff2a18), (-1, 0x1fd060)):
    P.ball(skin(3.50, .86, sg), (.06, .035, .04), c, 10)
    P.tube([skin(4.42, .84, sg, 0), skin(4.42, .84, sg, 0) + Vector((.20, sg * .10, -.20))], .012, 0x8b9599, 6); e = skin(4.42, .84, sg, 0) + Vector((.20, sg * .10, -.20)); P.tube([e - Vector((.10, 0, 0)), e + Vector((.30, 0, 0))], .013, 0xb9bec0, 6)
    w = [TREE.ray_cast(Vector((9, sg * y, z)), Vector((-1, 0, 0))) for y, z in ((.58, 1.74), (.51, 1.90), (.44, 2.10))]
    P.tube([q_[0] + q_[1] * .025 for q_ in w], .010, BLK, 5); P.ball(w[0][0], .035, DARK, 8)
    P.tube([(3.35, sg * .72, 2.70), (3.22, sg * .80, 3.20)], .010, 0xb9bec0, 5)
P.box((.24, .20, .17), (3.30, -.98, 2.90), 0x565e62, bevel=.03); P.box((.02, .15, .12), (3.43, -.98, 2.90), BLK)                          # camera box, right side of the roof
P.cyl((3.30, -.98, 2.70), (3.30, -.98, 2.84), .035, DARK, n=10)
P.cyl((3.95, 0, .63), (3.98, 0, .54), .13, 0x565e62, n=22); P.cyl((3.98, 0, .541), (3.981, 0, .534), .11, 0xe9efe8, n=22)
P.box((.16, .016, .22), (1.0, 0, .45), SKY, (0, .3, 0), .004); P.box((.16, .016, .22), (3.55, .25, .46), SKY, (0, .3, 0), .004)
for x, y in ((.45, .55), (.45, -.55), (-.45, .55), (-.45, -.55)):                                                                     # cargo hook under the floor
    P.tube([(x, y, .55), (0, 0, .30)], .012, ALU, 6)
P.box((.12, .07, .16), (0, 0, .27), 0xc23a24, bevel=.015)


# --- wheels: twin nose wheels, main wheels on a tripod of struts
def wheel(x, y, r, w):
    pts = [(-.5, .60), (-.5, .82), (-.42, .94), (-.2, 1), (.2, 1), (.42, .94), (.5, .82), (.5, .60)]
    P.loft([[Vector((x + r * k * math.sin(t), y + u * w, r + r * k * math.cos(t))) for t in (math.tau * i / 30 for i in range(30))] for u, k in pts], TYRE)
    P.cyl((x, y - w * .40, r), (x, y + w * .40, r), r * .61, 0xc3c8c8, n=26); P.cyl((x, y - w * .54, r), (x, y + w * .54, r), r * .26, 0x596064, n=18)
    for k in range(8):
        t = k * math.tau / 8
        P.cyl((x + r * .42 * math.sin(t), y - w * .42, r + r * .42 * math.cos(t)), (x + r * .42 * math.sin(t), y + w * .42, r + r * .42 * math.cos(t)), r * .07, DARK, n=8)


for sg in (1, -1):
    wheel(-1.50, sg * 2.25, .432, .28); wheel(2.78, sg * .20, .30, .17)
    P.cyl((-1.50, sg * 1.96, .43), (-1.50, sg * 2.14, .43), .07, 0x7b858a, n=14)
    P.cyl((-1.50, sg * 2.00, .40), (-1.50, sg * 1.60, 1.25), .062, 0x8b9599, .075, 16); P.cyl((-1.50, sg * 1.60, 1.25), (-1.50, sg * 1.24, 1.80), .075, SKY, .06, 16); P.cyl((-1.50, sg * 1.93, .58), (-1.50, sg * 1.74, 1.04), .046, 0xd5d9d9, n=12)
    P.tube([(-1.50, sg * 2.02, .44), (-1.50, sg * .72, .60)], .055, 0x8b9599, 10); P.tube([(-1.48, sg * 1.98, .42), (-.55, sg * .74, .58)], .048, 0x8b9599, 10)
    P.box((.16, .14, .12), (-1.50, sg * 1.23, 1.80), SKY, bevel=.03)
P.cyl((2.78, -.13, .30), (2.78, .13, .30), .05, 0x7b858a, n=12); P.cyl((2.78, 0, .28), (2.80, 0, .75), .070, 0x8b9599, .085, 16); P.tube([(2.78, 0, .44), (3.40, 0, .60)], .04, 0x8b9599, 8); P.box((.7, .46, .06), (2.80, 0, .545), 0x565e62, bevel=.02)


# --- markings laid on the skin
def words(s, x, z, h, sg, c=0x1d2123, off=.006):
    """Letters set on the side of the hull, readable from both sides."""
    cu = bpy.data.curves.new('t', 'FONT'); cu.body, cu.size, cu.align_x, cu.align_y, cu.resolution_u = s, h * 1.38, 'CENTER', 'CENTER', 3
    o = bpy.data.objects.new('t', cu); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o)
    b = bmesh.new(); b.from_mesh(me)
    for _ in range(3):
        es = [e for e in b.edges if e.calc_length() > .10]
        if es:
            bmesh.ops.subdivide_edges(b, edges=es, cuts=1)
    bmesh.ops.triangulate(b, faces=list(b.faces)); b.verts.index_update()
    V = [skin(x - sg * v.co.x, z + v.co.y, sg, off + (plate(x - sg * v.co.x) if x > 3 else 0)) for v in b.verts]
    D.raw(V, [[v.index for v in (f.verts if sg > 0 else reversed(f.verts))] for f in b.faces], c); b.free()


D = Mesh('marks', PARTS)
for sg in (1, -1):
    words('DK 171', -7.4, 2.60, .30, sg); words('DK 171', 3.86, 1.20, .13, sg)

# --- cockpit and cabin, seen through the windows
C = Mesh('cabin', PARTS, 40)
q = section(2.90, 1.21, .60, 2.80); C.raw(q, [tuple(range(len(q)))], 0x59646a)
C.T = Matrix.Translation((.38, 0, -.17))
C.box((1.7, 1.75, .03), (3.35, 0, .98), 0x5d676d)
C.box((.8, 1.2, .05), (2.92, 0, 2.62), TEAL, (0, .06, 0), .01)
for sg in (1, -1):
    C.box((.10, .60, .44), (4.18, sg * .56, 1.66), TEAL, (0, -.15, 0), .02); C.box((.30, .66, .03), (4.25, sg * .57, 1.90), 0x17191a, bevel=.01)
    C.box((.46, .48, .11), (3.36, sg * .55, 1.42), 0x8a7a3a, bevel=.03); C.box((.09, .46, .70), (3.10, sg * .55, 1.80), 0x59605a, (0, -.12, 0), .03); C.box((.3, .3, .4), (3.36, sg * .55, 1.18), DARK)
    y = sg * .55                                                # pilots
    C.ball((3.28, y, 2.24), (.135, .115, .135), 0xd9dcd8, 18); C.ball((3.34, y, 2.24), (.105, .10, .065), BLK, 14); C.ball((3.22, y, 1.86), (.13, .22, .25), 0x4b5340, 16); C.ball((3.24, y, 1.62), (.14, .18, .18), 0x4b5340, 14)
    for k in (1, -1):
        C.tube([(3.24, y + k * .20, 1.98), (3.36, y + k * .25, 1.74), (3.66, y + k * .09, 1.62)], [.055, .05, .035], 0x4b5340, 8); C.tube([(3.30, y + k * .10, 1.52), (3.78, y + k * .12, 1.50), (4.05, y + k * .12, 1.12)], [.08, .07, .05], 0x4b5340, 8)
C.box((.30, .42, .55), (4.05, 0, 1.24), TEAL, (0, -.35, 0), .02)
C.T = None
for x in PORT:                                                  # dark lining behind the round windows
    for sg in (1, -1):
        C.cyl((x, sg * 1.10, 1.92), (x, sg * 1.11, 1.92), .26, 0x14181a, n=18)

# --- main rotor: articulated hub, five blades, yellow caps. Seen from above it turns clockwise.
rot = Mesh('main_rotor', PARTS, 45)
rot.cyl((0, 0, -.72), (0, 0, .05), .085, ALU, n=20); rot.cyl((0, 0, -.50), (0, 0, -.44), .30, 0x3a3e41, n=28); rot.cyl((0, 0, -.42), (0, 0, -.38), .25, ALU, n=28); rot.cyl((0, 0, -.09), (0, 0, .10), .27, 0x4a5054, .23, 28); rot.cyl((0, 0, .10), (0, 0, .24), .14, 0x6b7276, .12, 20)
rot.cyl((0, 0, .24), (0, 0, .31), .155, YEL, .13, 20)
BF = [(0, 0), (.03, .04), (.12, .068), (.3, .075), (.6, .05), (1, .005), (.6, -.03), (.3, -.045), (.12, -.045), (.03, -.028)]
for k in range(5):
    R = Matrix.Rotation(k * math.tau / 5 + .3, 4, 'Z')
    rot.T = R
    rot.box((.42, .17, .13), (.40, 0, .01), 0x3f4549, bevel=.03); rot.cyl((.56, 0, -.11), (.56, 0, .13), .085, 0x5d6468, n=18); rot.cyl((.56, .16, .01), (.56, -.16, .01), .065, 0x4a5054, n=14)
    rot.cyl((.60, 0, .01), (1.12, 0, .0), .095, 0x33383b, .075, 18); rot.box((.24, .22, .10), (1.20, 0, -.005), 0x4a5054, bevel=.02)
    rot.cyl((.36, -.17, .20), (.64, -.17, .20), .068, YEL, n=14); rot.ball((.36, -.17, .20), .068, YEL, 12); rot.ball((.64, -.17, .20), .068, YEL, 12); rot.tube([(.5, -.17, .14), (.5, -.10, .04)], .02, DARK, 6)
    rot.tube([(.78, .20, -.02), (.50, .24, -.22), (.30, .16, -.42)], .018, ALU, 6); rot.box((.09, .26, .05), (.80, .12, -.01), 0x4a5054, bevel=.012)
    rs = []
    for r, c, tw in ((1.28, .16, 9), (1.50, .20, 9), (1.95, .50, 8.6), (2.6, .52, 8), (4.2, .52, 6), (6.0, .52, 4), (8.0, .52, 2), (10.2, .52, .5), (10.58, .50, .2), (10.65, .40, 0)):
        t = math.radians(tw)                              # leading edge towards -y; the blades hang a little
        rs.append([Vector((r, -((.27 - f) * c * math.cos(t) - h * c * math.sin(t)), (.27 - f) * c * math.sin(t) + h * c * math.cos(t) - .0062 * (r - 1.2) ** 2 + .02 * (r - 1.2))) for f, h in BF])
    fs = rot.loft(rs, 0x565d61, cap0=True, cap1=True)
    for f in fs:
        if (R.inverted() @ f.calc_center_median()).x > 10.4:
            rot._paint([f], YEL)
rot.T = None
tail = Mesh('tail_rotor', PARTS, 45)
tail.cyl((0, -.10, 0), (0, .10, 0), .10, 0x4a5054, n=18); tail.cyl((0, .10, 0), (0, .18, 0), .05, YEL, .03, 12)
for k in range(3):
    tail.T = Matrix.Rotation(k * math.tau / 3 + .2, 4, 'Y')
    tail.cyl((0, 0, .06), (0, 0, .42), .05, 0x33383b, n=12)
    fs = tail.loft([[Vector(((f - .3) * c, h * c + (f - .3) * .10, r)) for f, h in BF] for r, c in ((.40, .10), (.58, .27), (1.0, .27), (1.55, .27), (1.72, .27), (1.90, .27), (1.955, .20))], 0x565d61, cap0=True, cap1=True)
    inv = tail.T.inverted()
    for f in fs:
        if (inv @ f.calc_center_median()).z > 1.72:
            tail._paint([f], 0xc02a20)
tail.T = None

objs = {'fuselage': hull.done(), 'frame': frame.done(), 'fittings': P.done(), 'cowl': S.done(), 'cabin': C.done(), 'glass': glass.done(), 'marks': D.done(normals=False)}
h2, f2 = hull2.done(), frame2.done()
for o in (objs['fuselage'], objs['glass'], h2):
    me = o.data
    me.normals_split_custom_set([normal_at(me.vertices[l.vertex_index].co) for l in me.loops])
mr, tr = rot.done(), tail.done()
ao = [objs[k] for k in ('fuselage', 'fittings', 'cowl', 'cabin')]
bake_ao(ao, ao, .6, 24, .38)
mr.location, tr.location = (0, 0, 4.45), (-12.68, .42, 3.68)
bpy.context.view_layer.update()
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'mi17.blend'), compress=True)
bpy.data.objects.remove(h2); bpy.data.objects.remove(f2)
bpy.ops.object.select_all(action='DESELECT')
for o in objs.values():
    o.select_set(True)
bpy.context.view_layer.objects.active = objs['fuselage']
bpy.ops.object.join()
objs['fuselage'].name = objs['fuselage'].data.name = 'body'
B = [Vector(c) for o in (objs['fuselage'],) for c in o.bound_box]
print('body from', [round(min(v[i] for v in B), 2) for i in range(3)], 'to', [round(max(v[i] for v in B), 2) for i in range(3)])
print('triangles', {o.name: tris(o) for o in bpy.data.objects if o.type == 'MESH'})
export(OUT)
if PICS:
    os.makedirs(PICS, exist_ok=True)
    for n, cam, tgt, lens, sun in (('p27', (17, -1.0, 2.0), (0, 0, 2.1), 62, (55, 0, 60)), ('p30', (13, 7.0, 2.2), (.6, 0, 2.1), 50, (55, 0, 130)), ('p31', (10.5, 19, 2.6), (-2.2, 0, 2.1), 50, (55, 0, 150)), ('p32', (10, -8.5, .6), (.6, 0, 2.1), 50, (55, 0, 40)), ('rear', (-17, -11, 5), (-4, 0, 2.2), 50, (50, 0, -30)), ('nose', (4.0, 14, 1.8), (4.0, 0, 1.8), 85, (50, 0, 160)), ('side', (-3.6, 27, 2.6), (-3.6, 0, 2.5), 50, (50, 0, 160))):
        studio(cam, tgt, os.path.join(PICS, n + '.png'), (1100, 660), lens, 12, sun)
