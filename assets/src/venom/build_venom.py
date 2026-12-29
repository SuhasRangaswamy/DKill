"""Builds a Bell UH-1Y Venom in Blender, in real metres, and saves venom.blend.

    python venom_texture.py TEXDIR
    blender --background --python build_venom.py -- TEXDIR venom.blend

Frame: +x forward from the rotor mast, +y left, +z up from the bottom of the skids.
Sources: published figures (rotor 14.88 m, overall 17.78 m, height 4.5 m, tail rotor 2.97 m); the UH-1N dimension
drawing for the shared Huey cross-sections, with the UH-1Y's 0.53 m longer cabin; and key points solved from three
photographs. The engines, rotor system and tail are shared with the AH-1Z, so those parts follow
../viper/build_viper.py.

Objects: "main_rotor" (origin on the hub, spins about z), "tail_rotor" (origin on its hub, spins about y), the
rest hangs from the empty "UH-1Y". Collections: airframe, rotors, stores.
"""
import math
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

ARGS = sys.argv[sys.argv.index('--') + 1:]
TEX, OUT = ARGS[0], ARGS[1]
PPM, X0, X1, ZH, YH = 400, -9.9, 5.1, 3.9, 2.4      # must match venom_texture.py
ATLAS_H = 2 * ZH + 2 * YH

HUB = Vector((0, 0, 3.94))
TAIL_HUB = Vector((-8.85, .50, 3.02))
R_MAIN, R_TAIL = 7.44, 1.486

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
COL = {}
for n in ('airframe', 'rotors', 'stores'):
    COL[n] = bpy.data.collections.new(n)
    scene.collection.children.link(COL[n])
root = bpy.data.objects.new('UH-1Y', None)
COL['airframe'].objects.link(root)


def bx(x):
    return x if x > -3 else -3 + (x + 3) * .952


# ------------------------------------------------------------------ materials
def lin(h):
    f = lambda v: v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4
    return tuple(f(int(h[i:i + 2], 16) / 255) for i in (1, 3, 5)) + (1,)


def mat(name, color, rough=.5, metal=0., alpha=1.):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = m.diffuse_color = lin(color)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Alpha'].default_value = alpha
    return m


PAINT = mat('paint', '#8f969a', .55)
nt = PAINT.node_tree
bsdf = nt.nodes['Principled BSDF']
for fn, sock in (('venom_skin.jpg', 'Base Color'), ('venom_height.jpg', None)):
    img = bpy.data.images.load(TEX + '/' + fn)
    img.pack()
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = img
    if sock:
        nt.links.new(t.outputs['Color'], bsdf.inputs[sock])
    else:
        img.colorspace_settings.name = 'Non-Color'
        bump = nt.nodes.new('ShaderNodeBump')
        bump.inputs['Distance'].default_value = .004
        bump.inputs['Strength'].default_value = .5
        nt.links.new(t.outputs['Color'], bump.inputs['Height'])
        nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])

GREY = mat('grey', '#8d9498', .5)
FRAME = mat('sensor_grey', '#9aa0a2', .45)
DARK = mat('dark_metal', '#25272a', .42, .55)
BLACK = mat('black', '#0b0c0d', .6)
RUBBER = mat('walkway_black', '#1c1d1e', .85)
BLADE = mat('blade', '#4a4d4e', .5)
CUFF = mat('cuff', '#34373a', .45)
STEEL = mat('steel', '#74787a', .35, .8)
OLIVE = mat('olive_drab', '#3d4132', .6)
WHITE = mat('missile_white', '#c9ccca', .45)
LENS = mat('lens', '#06080c', .04, .2)
SEEKER = mat('seeker', '#23282b', .18, .2)
CKPT = mat('cockpit', '#26292b', .75)
SEAT = mat('seat', '#33372f', .85)
SCREEN = mat('screen', '#0a1614', .1)
STRIP = mat('formation_light', '#a5a48f', .5)
GLASS = mat('canopy_glass', '#18211f', .03, 0, .45)
if hasattr(GLASS, 'surface_render_method'):
    GLASS.surface_render_method = 'BLENDED'


# ------------------------------------------------------------------ mesh helpers
def pchip(t, y, q):
    """Monotone cubic interpolation, columns of y against t."""
    t, y, q = np.asarray(t, float), np.asarray(y, float), np.asarray(q, float)
    h = np.diff(t)[:, None]
    d = np.diff(y, axis=0) / h
    m = np.zeros_like(y)
    m[0], m[-1] = d[0], d[-1]
    if len(t) > 2:
        a, b = d[:-1], d[1:]
        w1, w2 = 2 * h[1:] + h[:-1], h[1:] + 2 * h[:-1]
        with np.errstate(all='ignore'):
            v = (w1 + w2) / (w1 / a + w2 / b)
        m[1:-1] = np.where(a * b > 0, v, 0)
    i = np.clip(np.searchsorted(t, q, 'right') - 1, 0, len(t) - 2)
    hh = h[i]
    s = ((q - t[i])[:, None]) / hh
    return ((1 + 2 * s) * (1 - s) ** 2 * y[i] + s * (1 - s) ** 2 * hh * m[i]
            + s * s * (3 - 2 * s) * y[i + 1] + s * s * (s - 1) * hh * m[i + 1])


def link(me, name, material, col='airframe', smooth=40, parent=root, uv=None):
    o = bpy.data.objects.new(name, me)
    COL[col].objects.link(o)
    if material and not me.materials:
        me.materials.append(material)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
        me.set_sharp_from_angle(angle=math.radians(smooth))
    if parent:
        o.parent = parent
        o.matrix_parent_inverse = parent.matrix_world.inverted()
    if uv or (uv is None and PAINT.name in [m.name for m in me.materials]):
        project_uv(me)
    return o


def project_uv(me):
    """Side or top projection on to the atlas, chosen per face from its normal."""
    lay = me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap')
    for p in me.polygons:
        n = p.normal
        for li in p.loop_indices:
            x, y, z = me.vertices[me.loops[li].vertex_index].co
            if n.z < -.80:
                u, v = (X1 - x), ZH - (.24 + .15 * max(-1.3, min(1.3, y)))
            elif n.z > .80:
                u, v = (X1 - x), 2 * ZH + YH - y
            elif n.y >= 0:
                u, v = (X1 - x), ZH - z
            else:
                u, v = (x - X0), 2 * ZH - z
            lay.data[li].uv = (u / (X1 - X0), 1 - v / ATLAS_H)


def raw(verts, faces, name='m', mi=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in verts], [], faces)
    if mi is not None:
        me.polygons.foreach_set('material_index', mi)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    return me


def rings(rs, name='loft', cap=(True, True), mi=None):
    """Skin closed rings of equal length. mi gives a material index per span (caps use the end spans)."""
    n, k = len(rs[0]), len(rs)
    v = np.concatenate(rs)
    f, m = [], []
    for i in range(k - 1):
        for j in range(n):
            f.append((i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j))
            m.append(mi[i] if mi else 0)
    if cap[0]:
        f.append(tuple(range(n)))
        m.append(mi[0] if mi else 0)
    if cap[1]:
        f.append(tuple((k - 1) * n + j for j in range(n))[::-1])
        m.append(mi[-1] if mi else 0)
    return raw(v, f, name, m if mi else None)


def spow(a, e):
    return np.sign(a) * np.abs(a) ** e


def oval(ca, cb, ra, rb, n=2., seg=48):
    """Superellipse in a plane: two coordinate arrays."""
    t = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    return ca + ra * spow(np.cos(t), 2 / n), cb + rb * spow(np.sin(t), 2 / n)


def xloft(st, seg=48, sub=6, sy=1):
    """Loft along x. Station: x, yc, zc, half width, half height, exponent."""
    st = np.array(st, float)
    q = np.linspace(0, len(st) - 1, (len(st) - 1) * sub + 1)
    out = []
    for x, yc, zc, a, b, n in pchip(np.arange(len(st)), st, q):
        y, z = oval(yc * sy, zc, a, b, n, seg)
        out.append(np.stack([np.full(seg, x), y, z], 1))
    return out


def zloft(st, seg=48, sub=6, yc=0):
    """Loft along z. Station: z, x front, x rear, half width, exponent."""
    st = np.array(st, float)
    q = np.linspace(0, len(st) - 1, (len(st) - 1) * sub + 1)
    out = []
    for z, xf, xr, w, n in pchip(np.arange(len(st)), st, q):
        x, y = oval((xf + xr) / 2, yc, (xf - xr) / 2, w, n, seg)
        out.append(np.stack([x, y, np.full(seg, z)], 1))
    return out


def tube(path, r, name, material, seg=12, col='airframe', parent=root, sub=8, flat=1.0, caps=True, uv=None):
    """Sweep an ellipse along a smooth path. r may be a list; flat squashes the section sideways to x."""
    path = np.array(path, float)
    r = np.array(r if hasattr(r, '__len__') else [r] * len(path), float)
    t = np.arange(len(path))
    q = np.linspace(0, len(path) - 1, (len(path) - 1) * sub + 1)
    p = pchip(t, path, q)
    rr = pchip(t, r[:, None], q)[:, 0]
    tan = np.gradient(p, axis=0)
    tan /= np.linalg.norm(tan, axis=1)[:, None]
    ref = np.array([1., 0, 0]) if abs(tan[:, 0]).max() < .8 else np.array([0, 0, 1.])
    out = []
    a = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    for c, d, w in zip(p, tan, rr):
        u = ref - d * ref.dot(d)
        u /= np.linalg.norm(u)
        s = np.cross(d, u)
        out.append(c + w * np.cos(a)[:, None] * u + w * flat * np.sin(a)[:, None] * s)
    return link(rings(out, name, (caps, caps)), name, material, col, parent=parent, uv=uv)


def rod(a, b, r, name, material, r2=None, seg=20, col='airframe', parent=root):
    r2 = r if r2 is None else r2
    return tube([a, b], [r, r2], name, material, seg, col, parent, sub=1)


def lathe(profile, origin, name, material, col='airframe', parent=root, seg=32, mi=None):
    """Spin (x, r) around the x axis through origin."""
    o = np.array(origin, float)
    a = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    rs = [o + np.stack([np.full(seg, x), r * np.cos(a), r * np.sin(a)], 1) for x, r in profile]
    me = rings(rs, name, mi=mi)
    if isinstance(material, (list, tuple)):
        for m in material:
            me.materials.append(m)
        material = None
    return link(me, name, material, col, parent=parent)


def box(c, s, name, material, bevel=.0, rot=(0, 0, 0), col='airframe', parent=root, seg=3):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=s, verts=bm.verts)
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=seg, profile=.5, affect='EDGES')
    M = Matrix.Translation(c) @ Matrix.Rotation(rot[2], 4, 'Z') @ Matrix.Rotation(rot[1], 4, 'Y') @ Matrix.Rotation(rot[0], 4, 'X')
    bmesh.ops.transform(bm, matrix=M, verts=bm.verts)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return link(me, name, material, col, parent=parent)


def ball(c, r, name, material, col='airframe', parent=root, seg=40):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=1)
    bmesh.ops.scale(bm, vec=r if hasattr(r, '__len__') else (r, r, r), verts=bm.verts)
    bmesh.ops.translate(bm, vec=c, verts=bm.verts)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return link(me, name, material, col, parent=parent)


def prism(poly, axis, a, b, name='prism'):
    """Extrude a 2D polygon: axis 'y' takes (x, z) points, axis 'z' takes (x, y), axis 'x' takes (y, z)."""
    f = {'y': lambda p, h: (p[0], h, p[1]), 'z': lambda p, h: (p[0], p[1], h), 'x': lambda p, h: (h, p[0], p[1])}[axis]
    n = len(poly)
    v = [f(p, a) for p in poly] + [f(p, b) for p in poly]
    fc = [tuple(range(n)), tuple(range(n, 2 * n))[::-1]]
    fc += [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return raw(v, fc, name)


def rounded(poly, r=.06, k=5):
    out = []
    n = len(poly)
    P = [np.array(p, float) for p in poly]
    for i in range(n):
        a, b, c = P[i - 1], P[i], P[(i + 1) % n]
        u, w = a - b, c - b
        rr = min(r, .4 * np.linalg.norm(u), .4 * np.linalg.norm(w))
        s, e = b + u / np.linalg.norm(u) * rr, b + w / np.linalg.norm(w) * rr
        for t in np.linspace(0, 1, k):
            out.append(tuple((1 - t) ** 2 * s + 2 * t * (1 - t) * b + t * t * e))
    return out


def boolean(o, cutter_me, op='DIFFERENCE'):
    c = bpy.data.objects.new('cutter', cutter_me)
    scene.collection.objects.link(c)
    m = o.modifiers.new('b', 'BOOLEAN')
    m.operation, m.solver, m.object = op, 'EXACT', c
    dg = bpy.context.evaluated_depsgraph_get()
    dg.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    o.modifiers.clear()
    if any(m is None for m in me.materials):                 # the cutter brings an empty material slot
        me.polygons.foreach_set('material_index', [0] * len(me.polygons))
        while len(me.materials) > 1:
            me.materials.pop(index=len(me.materials) - 1)
    o.data = me
    bpy.data.objects.remove(c)
    return o


def mirror(fn):
    for s in (1, -1):
        fn(s, 'L' if s > 0 else 'R')


# ------------------------------------------------------------------ fuselage: one skin from nose to fin
#        x      ztop  zbot  zmid  halfw  ntop nbot
FUS = [(4.66, 1.26, 1.15, 1.20, .05, 2.0, 2.0),
       (4.62, 1.37, 1.04, 1.20, .25, 2.0, 2.0),
       (4.50, 1.48, .92, 1.18, .46, 2.0, 2.0),
       (4.30, 1.58, .81, 1.16, .63, 2.2, 2.2),
       (4.05, 1.65, .725, 1.14, .77, 2.3, 2.3),
       (3.75, 1.71, .65, 1.12, .90, 2.4, 2.4),
       (3.45, 1.77, .59, 1.10, 1.00, 2.6, 2.7),
       (3.22, 2.07, .555, 1.10, 1.075, 2.9, 2.9),
       (2.99, 2.38, .53, 1.11, 1.13, 3.0, 3.1),
       (2.86, 2.45, .52, 1.12, 1.155, 3.1, 3.2),
       (2.50, 2.49, .50, 1.14, 1.20, 3.3, 3.4),
       (1.70, 2.52, .48, 1.16, 1.26, 3.5, 3.6),
       (.60, 2.53, .475, 1.18, 1.285, 3.6, 3.7),
       (-.60, 2.52, .475, 1.18, 1.27, 3.6, 3.6),
       (-1.30, 2.48, .49, 1.18, 1.17, 3.5, 3.4),
       (-1.90, 2.40, .54, 1.20, .98, 3.4, 3.2),
       (-2.35, 2.22, .60, 1.22, .78, 3.2, 3.1),
       (-2.75, 1.96, .67, 1.26, .575, 3.0, 3.0),
       (-3.10, 1.80, .73, 1.29, .455, 3.0, 2.9),
       (-3.45, 1.755, .78, 1.30, .42, 3.0, 2.9),
       (-4.20, 1.745, .85, 1.32, .385, 3.0, 2.7),
       (bx(-5.6), 1.74, .95, 1.36, .315, 2.8, 2.5),
       (bx(-6.85), 1.73, 1.06, 1.42, .250, 2.7, 2.4),
       (bx(-8.0), 1.71, 1.27, 1.50, .190, 2.5, 2.3),
       (bx(-8.6), 1.69, 1.39, 1.54, .120, 2.3, 2.2),
       (bx(-8.9), 1.63, 1.46, 1.54, .050, 2.2, 2.2)]
FUS_X = -np.array([s[0] for s in FUS])
FUS_V = np.array([s[1:] for s in FUS])


def fus_params(x):
    return pchip(FUS_X, FUS_V, [-x])[0]


def fus_ring(x, inset=0., floor=None, seg=112):
    zt, zb, zm, w, n1, n2 = fus_params(x)
    zt, zb, w = zt - inset, zb + inset, w - inset
    t = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    c, s = np.cos(t), np.sin(t)
    n = np.where(s >= 0, n1, n2)
    y = w * spow(c, 2 / n)
    z = zm + np.where(s >= 0, zt - zm, zm - zb) * spow(s, 2 / n)
    if floor is not None:
        z = np.maximum(z, floor)
    return np.stack([np.full(seg, x), y, z], 1)


def side_y(x, z, out=0.):
    """Half width of the fuselage at height z."""
    zt, zb, zm, w, n1, n2 = fus_params(x)
    q, n = (abs(z - zm) / (zt - zm), n1) if z > zm else (abs(z - zm) / (zm - zb), n2)
    return w * max(0, 1 - q ** n) ** (1 / n) + out


def above_roof(rs):
    """Keep parts that sit on the roof from hanging down into the cabin."""
    for r in rs:
        x = r[0, 0]
        if x > -1.35:
            zt, zb, zm, w, n1, n2 = fus_params(x)
            top = zm + (zt - zm) * np.clip(1 - np.clip(np.abs(r[:, 1]) / w, 0, 1) ** n1, 0, 1) ** (1 / n1)
            r[:, 2] = np.maximum(r[:, 2], top - .025)
    return rs


xs = np.concatenate([[4.66, 4.65, 4.635, 4.62, 4.60, 4.57, 4.54], np.arange(4.5, -3.4, -.05), np.linspace(-3.4, bx(-8.9), 70)])
SHELL = rings([fus_ring(x) for x in xs], 'fuselage')
fus = link(SHELL.copy(), 'fuselage', PAINT)
FLOOR = .74
boolean(fus, rings([fus_ring(x, .05, FLOOR, 72) for x in np.arange(3.60, -1.30, -.06)]))        # cockpit and cabin
for s in (1, -1):
    WS = rounded([(s * .045, 1.83), (s * .045, 2.345), (s * .55, 2.335), (s * .86, 2.25), (s * .955, 1.95), (s * .955, 1.50), (s * .60, 1.73)], .05)
    DOORWIN = rounded([(3.17, 1.36), (2.86, 2.08), (2.42, 2.10), (2.42, 1.36)], .05)
    PLUGWIN = rounded([(1.62, 1.34), (1.62, 2.02), (1.36, 2.02), (1.36, 1.34)], .05)
    CABIN = rounded([(1.20, .76), (1.20, 2.12), (-1.08, 2.12), (-1.08, .76)], .06)
    boolean(fus, prism(WS, 'x', 2.55, 4.2))
    for poly in (DOORWIN, PLUGWIN, CABIN):
        boolean(fus, prism(poly, 'y', s * .80, s * 1.6))
fus.data.materials.append(CKPT)                               # line the cabin: everything well inside the skin is dark
for p in fus.data.polygons:
    x, y, z = p.center
    if -1.4 < x < 3.65:
        zt, zb, zm, w, n1, n2 = fus_params(x)
        q = abs(y / (w - .03)) ** (n1 if z > zm else n2) + (abs((z - zm) / (zt - .03 - zm)) ** n1 if z > zm else abs((zm - z) / (zm - zb - .03)) ** n2)
        p.material_index = 1 if q < 1 else 0
project_uv(fus.data)
for p in fus.data.polygons:
    p.use_smooth = True
fus.data.set_sharp_from_angle(angle=math.radians(35))


def skin_patch(poly, axis, a, b, name, material, scale=0.):
    """A piece of the fuselage's own surface moved out along its normals by `scale`."""
    me = SHELL.copy()
    for v, n in zip(me.vertices, [v.normal.copy() for v in me.vertices]):
        v.co += n * scale
    o = link(me, name, None)
    boolean(o, prism(poly, axis, a, b), 'INTERSECT')
    lim = min(abs(a), abs(b)) + .003                              # keep the skin, drop the cut faces
    bm = bmesh.new()
    bm.from_mesh(o.data)
    if axis == 'x':
        bad = [f for f in bm.faces if abs(f.normal.x) > .999 or f.calc_center_median().x < a + .003]
    else:
        bad = [f for f in bm.faces if abs(f.calc_center_median().y) < lim]
    bmesh.ops.delete(bm, geom=bad, context='FACES')
    bm.to_mesh(o.data)
    bm.free()
    o.data.materials.clear()
    o.data.materials.append(material)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


for s, t in ((1, 'L'), (-1, 'R')):
    skin_patch([(s * .03, 1.75), (s * .03, 2.37), (s * .60, 2.36), (s * .90, 2.27), (s * .985, 1.95), (s * .985, 1.46), (s * .60, 1.69)], 'x', 2.6, 4.2, 'windshield_' + t, GLASS, -.012)
    skin_patch([(3.21, 1.33), (2.88, 2.11), (2.39, 2.13), (2.39, 1.33)], 'y', s * .80, s * 1.6, 'door_glass_' + t, GLASS, -.012)
    skin_patch([(1.65, 1.31), (1.65, 2.05), (1.33, 2.05), (1.33, 1.31)], 'y', s * .80, s * 1.6, 'plug_glass_' + t, GLASS, -.012)
    skin_patch(rounded([(3.46, 1.17), (3.66, 1.17), (4.06, .95), (4.02, .84), (3.78, .77), (3.46, .88)], .16, 8), 'y', s * .30, s * 1.4, 'chin_window_' + t, LENS, .004)
    # window divider and frames
    rod((2.80, s * side_y(2.80, 1.36, -.01), 1.36), (2.80, s * side_y(2.80, 2.10, -.01), 2.10), .014, 'door_divider_' + t, GREY, seg=8)

# cockpit
box((1.15, 0, FLOOR), (4.6, 2.10, .03), 'cabin_floor', CKPT)
box((-1.20, 0, 1.45), (.05, 2.2, 1.55), 'aft_bulkhead', CKPT, .02)
box((3.22, 0, 1.40), (.22, 1.55, .42), 'instrument_panel', CKPT, .05, (0, math.radians(-12), 0))
box((3.28, 0, 1.64), (.34, 1.62, .06), 'coaming', BLACK, .02)
box((2.70, 0, 1.00), (.95, .30, .50), 'centre_console', CKPT, .04)
for s in (1, -1):
    for y in (.20, .58):
        box((3.105, s * y, 1.45), (.012, .30, .22), 'display', SCREEN, 0, (0, math.radians(-12), 0))
    box((2.35, s * .55, 1.08), (.48, .50, .16), 'pilot_seat_pan', SEAT, .04)
    box((2.08, s * .55, 1.45), (.12, .50, .70), 'pilot_seat_back', SEAT, .05, (0, math.radians(-10), 0))
    box((2.00, s * .55, 1.88), (.09, .28, .20), 'pilot_headrest', SEAT, .035, (0, math.radians(-10), 0))
    for k in (1, -1):
        box((2.15, s * .55 + k * .27, 1.38), (.34, .03, .55), 'pilot_armour', CKPT, .01)
    rod((2.72, s * .55, .80), (2.66, s * .55, 1.30), .018, 'cyclic', BLACK)
    for y in (.28, .80):                                     # troop seats along the aft bulkhead
        box((-.93, s * y, 1.12), (.42, .44, .06), 'troop_seat', SEAT, .02)
        box((-1.14, s * y, 1.52), (.05, .44, .72), 'troop_seat_back', SEAT, .02)
        for k in (1, -1):
            rod((-.77, s * y + k * .2, .76), (-.77, s * y + k * .2, 1.10), .013, 'troop_seat_leg', STEEL, seg=8)

# ------------------------------------------------------------------ sliding doors, slid open along the rear cabin


DOOR_IN = .09                                                # the open door angles in slightly towards the tail


def door(s, t):
    zz = np.concatenate([[.68], np.linspace(.74, 2.12, 22), [2.17]])
    def sect(x, o):
        return [(x, s * (side_y(.2, min(z, 2.2)) + o), z) for z in zz]
    rs = []
    for x in np.linspace(-1.00, -3.18, 24):
        k = .055 - DOOR_IN * (-x - 1.0)
        rs.append(np.array(sect(x, k + .035) + sect(x, k)[::-1]))
    o = link(rings(rs, 'sliding_door_' + t), 'sliding_door_' + t, PAINT)
    for poly in ([(-1.22, 1.36), (-1.22, 1.98), (-1.90, 1.98), (-1.90, 1.36)], [(-2.08, 1.36), (-2.08, 1.98), (-2.90, 1.98), (-2.90, 1.36)]):
        boolean(o, prism(rounded(poly, .07), 'y', s * .9, s * 1.7))
        c = np.mean(poly, 0)
        g = side_y(.2, c[1]) + .035
        gw = abs(poly[0][0] - poly[2][0]) + .03
        gl = rings([np.array([(x, s * (side_y(.2, z) + .055 - DOOR_IN * (-x - 1.0) + d), z) for z, d in [(z, .022) for z in np.linspace(1.34, 2.0, 8)] + [(z, .012) for z in np.linspace(2.0, 1.34, 8)]]) for x in np.linspace(c[0] + gw / 2, c[0] - gw / 2, 6)])
        link(gl, 'sliding_door_glass_' + t, GLASS)
    project_uv(o.data)
    for z in (.70, 2.19):
        y = s * (side_y(-.6, min(z, 2.19)) + .015)
        box((.05, y, z), (2.4, .035, .03), 'door_track_' + t, GREY, .006)
    box((-1.10, s * (side_y(.2, 1.3) + .095), 1.20), (.05, .03, .16), 'door_handle_' + t, DARK, .01)


mirror(door)

# ------------------------------------------------------------------ nose: sensors, sight ball, aerials, wire cutters


def nose_side(s, t):
    # missile-warning housings that grow out of the nose
    link(rings(xloft([(3.42, .74, 1.27, .16, .16, 2), (3.62, .755, 1.255, .15, .155, 2), (3.88, .765, 1.23, .125, .13, 2), (4.02, .77, 1.215, .10, .10, 2), (4.05, .77, 1.215, .075, .075, 2)], 32, 6, s), 'nose_sensor_' + t), 'nose_sensor_' + t, PAINT)
    rod((4.03, s * .77, 1.215), (4.10, s * .77, 1.215), .062, 'nose_sensor_ring_' + t, BLACK, .055)
    ball((4.095, s * .77, 1.215), (.02, .045, .045), 'nose_sensor_lens_' + t, LENS, seg=20)
    ball((3.80, s * .925, 1.10), .04, 'nose_receiver_' + t, DARK, seg=16)
    tube([(3.08, s * .55, 2.31), (3.24, s * .36, 2.08), (3.33, s * .25, 1.96)], .014, 'wiper_' + t, BLACK, 8)
    rod((3.10, s * .60, 2.28), (3.12, s * .22, 2.24), .012, 'wiper_arm_' + t, BLACK, seg=8)
    ball((2.10, s * side_y(2.1, 1.0, .005), .72), (.05, .02, .03), 'position_light_' + t, LENS, seg=16)


mirror(nose_side)
rod((4.60, 0, 1.20), (4.74, 0, 1.20), .035, 'nose_probe', DARK, .012)
T = (3.90, 0, .56)                                            # BRITE Star sight ball
rod((T[0], 0, .86), (T[0], 0, .70), .20, 'sight_mount', FRAME, .215, 36)
ball(T, (.225, .235, .225), 'sight_ball', FRAME)
for s in (1, -1):
    box((T[0], s * .225, T[2] + .08), (.20, .05, .30), 'sight_yoke', FRAME, .03)
rod((T[0] + .15, .05, T[2]), (T[0] + .222, .05, T[2]), .095, 'sight_window_ring', DARK, seg=32)
ball((T[0] + .212, .05, T[2]), (.025, .080, .080), 'sight_window', LENS)
rod((T[0] + .14, -.10, T[2] - .03), (T[0] + .205, -.10, T[2] - .03), .050, 'sight_laser_ring', DARK, seg=24)
ball((T[0] + .198, -.10, T[2] - .03), (.02, .042, .042), 'sight_laser', LENS)


def blade_plate(poly, y, th, name, material=GREY):
    link(prism(poly, 'y', y - th / 2, y + th / 2), name, material)


blade_plate([(2.42, 2.48), (2.86, 2.90), (2.90, 2.90), (2.60, 2.48)], 0, .03, 'wire_cutter_top', DARK)
blade_plate([(3.42, .62), (3.62, .34), (3.66, .34), (3.60, .62)], 0, .03, 'wire_cutter_bottom', DARK)
box((2.20, 0, 2.58), (.22, .18, .14), 'roof_beacon', DARK, .03)
box((3.20, 0, 2.09), (.80, .055, .035), 'windshield_post', PAINT, .008, (0, math.radians(53.4), 0))
rod((3.55, .30, 1.78), (3.62, .30, 1.90), .012, 'nose_aerial', DARK, seg=8)

# ------------------------------------------------------------------ rotor pylon and rear decking
link(rings(zloft([(2.62, 1.30, -1.30, .50, 2.6), (2.80, 1.14, -1.30, .40, 2.4), (3.00, .97, -1.25, .375, 2.4),
                  (3.18, .82, -1.12, .385, 2.5), (3.34, .70, -.90, .425, 2.6), (3.46, .63, -.70, .490, 2.6),
                  (3.57, .61, -.54, .535, 2.4), (3.62, .60, -.52, .540, 2.4), (3.625, .50, -.42, .44, 2.4)], 72), 'rotor_pylon'),
     'rotor_pylon', PAINT)
link(rings(xloft([(.30, 0, 2.86, .30, .28, 3), (-.10, 0, 2.90, .36, .32, 3.6), (-1.2, 0, 2.90, .385, .305, 4),
                  (-1.80, 0, 2.88, .375, .27, 4), (-2.02, 0, 2.84, .35, .22, 3.4), (-2.14, 0, 2.76, .28, .10, 2.6)], 60), 'rear_deck'), 'rear_deck', PAINT)
lathe([(-1.85, .10), (-2.27, .115), (-2.27, .095), (-2.05, .085)], (0, 0, 2.95), 'deck_exhaust', DARK)
rod((-2.06, 0, 2.95), (-2.05, 0, 2.95), .09, 'deck_exhaust_core', BLACK)
# intake grille and sensor on the front of the pylon
grille = rounded([(-.16, 3.02), (.16, 3.02), (.16, 3.13), (-.16, 3.13)], .05)


def pylon_patch(poly, out, name, material):
    """A piece of the pylon's own front surface, lifted by `out`, so fittings follow its curve."""
    me = bpy.data.objects['rotor_pylon'].data.copy()
    me.materials.clear()
    me.transform(Matrix.Translation((out, 0, 0)))
    o = link(me, name, material)
    boolean(o, prism(poly, 'x', .5, 1.3), 'INTERSECT')
    o.data.materials.clear()
    o.data.materials.append(material)


pylon_patch(grille, .004, 'pylon_grille', BLACK)
for z in (3.045, 3.075, 3.105):
    pylon_patch([(-.14, z - .005), (.14, z - .005), (.14, z + .005), (-.14, z + .005)], .010, 'grille_bar', GREY)
ball((.60, 0, 3.47), (.10, .06, .07), 'pylon_light', GREY, seg=20)
# roof fairing ahead of and under the pylon
link(rings(above_roof(xloft([(2.05, 0, 2.44, .30, .06, 2.6), (1.85, 0, 2.46, .55, .15, 2.8), (1.45, 0, 2.48, .66, .26, 3), (1.0, 0, 2.50, .66, .33, 3),
                  (.3, 0, 2.52, .52, .36, 3), (-.6, 0, 2.50, .50, .35, 3), (-1.5, 0, 2.42, .50, .30, 3), (-2.2, 0, 2.20, .46, .24, 3), (-2.75, 0, 1.96, .26, .14, 2.6)], 72)), 'roof_fairing'), 'roof_fairing', PAINT)

# ------------------------------------------------------------------ engines


def engine(s, t):
    st = [(-.30, .650, 2.29, .100, .25, 2.8), (.02, .650, 2.31, .125, .300, 2.8), (.10, .650, 2.315, .140, .318, 2.8),
          (.135, .650, 2.315, .172, .345, 2.8), (.115, .650, 2.31, .208, .378, 2.8), (.02, .648, 2.30, .250, .415, 2.7),
          (-.30, .645, 2.285, .300, .450, 2.6), (-.93, .635, 2.275, .315, .465, 2.6), (-1.70, .635, 2.27, .315, .468, 2.6),
          (-2.22, .640, 2.27, .315, .460, 2.5), (-2.45, .665, 2.265, .313, .415, 2.4), (-2.66, .72, 2.258, .315, .325, 2.5),
          (-2.84, .755, 2.25, .335, .275, 2.7), (-3.06, .790, 2.24, .350, .245, 3), (-3.09, .796, 2.24, .350, .242, 3),
          (-3.18, .805, 2.24, .350, .242, 3), (-3.19, .807, 2.24, .325, .218, 3), (-2.85, .755, 2.24, .29, .196, 3)]
    st = [(a - .28 if a > -.5 else a - .12, b + .05 * min(1, max(0, (a + 3) / .8)), z + .10 * min(1, max(0, (a + 2.7) / 1.0)), *c) for a, b, z, *c in st]
    sub = 6
    mi = [1] * (2 * sub) + [0] * (12 * sub) + [2] * (2 * sub) + [1] * sub
    rs = xloft(st, 64, sub, s)
    for r in rs:                                             # the exhaust is cut at an angle, so it faces outboard
        k = np.clip((-2.3 - r[:, 0]) / .7, 0, 1)
        r[:, 0] += k * .38 * (np.abs(r[:, 1]) - .78)
    above_roof(rs[:12 * sub])
    me = rings(rs, 'engine_' + t, mi=mi)
    for m in (PAINT, BLACK, DARK):
        me.materials.append(m)
    link(me, 'engine_' + t, None)
    # saddle that joins the nacelle to the fuselage
    link(rings(above_roof(xloft([(-.40, .62, 2.36, .10, .12, 3), (-.7, .64, 2.30, .20, .20, 3), (-1.8, .60, 2.16, .20, .24, 3),
                      (-2.6, .38, 1.94, .15, .20, 3), (-3.0, .28, 1.84, .10, .10, 3)], 40, 6, s)), 'engine_saddle_' + t), 'engine_saddle_' + t, PAINT)


mirror(engine)

# ------------------------------------------------------------------ tail: drive-shaft cover, fin, stabiliser, bumper
link(rings(xloft([(-2.2, 0, 1.95, .10, .30, 3), (-2.9, 0, 1.85, .125, .14, 3), (-3.3, 0, 1.80, .11, .11, 3),
                  (-5.5, 0, 1.79, .10, .10, 3), (bx(-7.7), 0, 1.78, .09, .095, 3), (bx(-8.3), 0, 1.78, .06, .07, 3)], 32), 'driveshaft_cover'), 'driveshaft_cover', PAINT)
for x in (-3.9, -5.2, -6.5):
    box((x, 0, 1.79), (.03, .225, .212), 'cover_band', GREY, .01)
fin = []
FIN = [(1.42, -7.70, -8.47, .125), (1.60, -7.60, -8.62, .135), (1.87, -7.66, -8.72, .125), (2.30, -8.13, -8.90, .108),
       (2.62, -8.49, -9.03, .100), (2.74, -8.62, -9.07, .098), (2.79, -8.70, -9.05, .08)]
FIN = [(z + .14 * max(0, z - 1.87) / .92, xf + .10, xr + .10, w) for z, xf, xr, w in FIN]
for z, xf, xr, w in pchip(np.arange(len(FIN)), np.array(FIN), np.linspace(0, len(FIN) - 1, 43)):
    x, y = oval(0, 0, 1, 1, 2, 48)
    u = (1 - x) / 2                                          # 0 leading edge, 1 trailing edge
    y = np.sign(y) * w * np.sqrt(np.clip(u, 0, 1)) * (1 - u ** 2.2 * .72) * 1.55 * np.where(u > .999, .0, 1)
    fin.append(np.stack([xf + (xr - xf) * u, np.clip(y, -w, w), np.full(48, z)], 1))
link(rings(fin, 'fin'), 'fin', PAINT)
# tail rotor gearbox and shaft
rod((-8.83, .02, 2.84), (-8.83, .02, 3.12), .125, 'tail_gearbox', DARK, .115, 28)
rod((-8.83, -.16, 3.02), (-8.83, .20, 3.02), .115, 'tail_gearbox_cross', DARK, .10, 28)
ball((-8.83, -.17, 3.02), (.10, .05, .10), 'tail_gearbox_cap', DARK, seg=20)
rod((-8.85, .18, 3.02), (-8.85, .50, 3.02), .045, 'tail_shaft', STEEL)
box((-8.70, .13, 3.14), (.12, .14, .08), 'tail_servo', DARK, .02)
for a in (0, 2.1, 4.2):
    rod((-8.83 + .10 * math.cos(a), .15, 3.02 + .10 * math.sin(a)), (-8.83 + .085 * math.cos(a), .34, 3.02 + .085 * math.sin(a)), .012, 'tail_link', DARK, seg=8)
rod((-8.48, 0, 1.70), (-8.58, 0, 1.70), .035, 'tail_light', LENS)


def airfoil(chord, th, n=40):
    """Closed section: x from 0 (leading edge) to -chord, z thickness."""
    u = (1 - np.cos(np.linspace(0, np.pi, n // 2))) / 2
    h = 5 * th * (.2969 * np.sqrt(u) - .126 * u - .3516 * u ** 2 + .2843 * u ** 3 - .1036 * u ** 4)
    return np.concatenate([-u, -u[-2:0:-1]]) * chord, np.concatenate([h, -h[-2:0:-1]]) * chord


def panel(st, sub=5, twist=None):
    """Lifting surface along y. Station: y, leading-edge x, chord, thickness ratio, z."""
    st = np.array(st, float)
    out = []
    for y, xl, c, th, z in pchip(np.arange(len(st)), st, np.linspace(0, len(st) - 1, (len(st) - 1) * sub + 1)):
        x, h = airfoil(c, th)
        out.append(np.stack([xl + x, np.full(len(x), y), z + h], 1))
    return out


def stab(s, t):
    link(rings(panel([(s * .10, -6.66, .85, .13, 1.47), (s * .60, -6.66, .85, .12, 1.47), (s * 1.10, -6.76, .75, .12, 1.47),
                      (s * 1.45, -6.90, .61, .12, 1.47), (s * 1.57, -6.98, .53, .11, 1.47), (s * 1.60, -7.05, .45, .05, 1.47)])), 'stabiliser_' + t, PAINT)


mirror(stab)
link(rings([np.stack([np.full(24, x), *oval(0, zc, a, b, 2.2, 24)], 1) for x, _, zc, a, b, _ in pchip(np.arange(5), np.array([
    (-8.0, 0, 1.34, .10, .10, 0), (-8.35, 0, 1.24, .065, .085, 0), (-8.55, 0, 1.17, .045, .055, 0),
    (-8.9, 0, 1.075, .04, .03, 0), (-9.22, 0, 1.01, .045, .022, 0)], float), np.linspace(0, 4, 33))], 'tail_bumper'), 'tail_bumper', PAINT)
rod((-9.18, 0, 1.018), (-9.27, 0, 1.0), .035, 'tail_bumper_shoe', DARK)

# belly fittings
box((.2, 0, .47), (1.4, .5, .05), 'belly_plate', PAINT, .02)
rod((2.6, .35, .52), (2.6, .35, .42), .08, 'landing_light', STEEL, .07)
ball((2.6, .35, .42), (.065, .065, .02), 'landing_light_lens', LENS, seg=20)
for x, y in ((1.9, -.4), (1.0, .3), (-.6, 0)):
    blade_plate([(x + .08, .50), (x - .02, .36), (x - .08, .36), (x - .08, .50)], y, .02, 'belly_aerial', DARK)
blade_plate([(-4.6, .90), (-4.72, .72), (-4.82, .72), (-4.80, .90)], 0, .015, 'vhf_blade')
for s in (1, -1):
    box((bx(-5.7), s * .315, 1.60), (.16, .06, .06), 'boom_light', WHITE, .015)
    box((-3.42, s * .425, 1.20), (.20, .03, .26), 'boom_vent', BLACK, .01)

# ------------------------------------------------------------------ skids


def skid(s, t):
    y = s * 1.30
    tube([(2.58, y, .265), (2.52, y, .215), (2.36, y, .110), (2.12, y, .058), (0, y, .055), (-1.22, y, .055)], .055, 'skid_' + t, GREY, 16)
    rod((-1.20, y, .055), (-1.25, y, .055), .060, 'skid_cap_' + t, STEEL)
    box((.4, y, .110), (2.9, .055, .018), 'skid_tread_' + t, RUBBER)
    for x, n in ((1.72, 'front'), (-.72, 'rear')):
        tube([(x, 0, .53), (x, s * .40, .52), (x, s * .72, .46), (x, s * 1.02, .32), (x, s * 1.22, .17), (x, s * 1.29, .08)],
             [.070, .070, .068, .064, .060, .055], 'strut_%s_%s' % (n, t), GREY, 20, flat=.60)
        rod((x - .15, y, .058), (x + .15, y, .058), .074, 'skid_saddle', GREY, .074)
    tube([(1.72, s * 1.02, .40), (1.6, s * 1.16, .40), (1.35, s * 1.22, .40), (1.1, s * 1.16, .40), (1.0, s * 1.0, .46)], .018, 'step_' + t, DARK, 8)


mirror(skid)

# ------------------------------------------------------------------ seven-tube rocket pods on their arms, and door guns


def rocket_pod(s, t):
    tube([(-.15, s * 1.00, .60), (-.15, s * 1.45, .66), (-.15, s * 1.66, .88)], [.07, .065, .055], 'pod_arm_' + t, DARK, 14, col='stores')
    box((-.15, s * 1.70, .93), (.80, .10, .10), 'pod_rack_' + t, DARK, .025, col='stores')
    c = np.array([-.10, s * 1.72, .73])
    R = .130
    lathe([(.76, R * .95), (.80, R), (.79, R * .92), (.75, R * .9)], c, 'pod_rim_' + t, DARK, 'stores')
    lathe([(.77, R), (.70, R), (-.70, R), (-.88, R * .86), (-.89, R * .7)], c, 'rocket_pod_' + t, OLIVE, 'stores')
    rod(c + (.70, 0, 0), c + (.76, 0, 0), R * .94, 'pod_face_' + t, DARK, col='stores', seg=32)
    for y, z in [(0, 0)] + [(.079 * math.cos(a), .079 * math.sin(a)) for a in np.arange(6) * math.pi / 3]:
        rod(c + (.70, y, z), c + (.775, y, z), .034, 'pod_bore', BLACK, col='stores', seg=16)
        ball(c + (.765, y, z), (.045, .020, .020), 'rocket_nose', OLIVE, 'stores', seg=12)


def door_gun(s, t):
    # GAU-17 on its pintle, swung forward
    k = dict(col='stores')
    rod((.75, s * 1.16, .74), (.75, s * 1.30, 1.10), .035, 'gun_pintle_' + t, DARK, **k)
    box((.70, s * 1.36, 1.16), (.42, .17, .19), 'gun_body_' + t, DARK, .035, **k)
    box((.52, s * 1.36, 1.02), (.26, .14, .16), 'gun_motor_' + t, BLACK, .03, **k)
    rod((.88, s * 1.36, 1.17), (1.05, s * 1.36, 1.17), .062, 'gun_rotor_' + t, DARK, .052, **k)
    for i in range(6):
        a = i * math.pi / 3
        y, z = s * 1.36 + .034 * math.cos(a), 1.17 + .034 * math.sin(a)
        rod((1.02, y, z), (1.68, y, z), .0115, 'gun_barrel', DARK, seg=10, **k)
    for x in (1.30, 1.60):
        rod((x, s * 1.36, 1.17), (x + .03, s * 1.36, 1.17), .052, 'gun_clamp', DARK, seg=20, **k)
    for y in (1.27, 1.45):
        rod((.50, s * y, 1.20), (.36, s * y, 1.22), .016, 'gun_grip', BLACK, seg=8, **k)
    tube([(.62, s * 1.30, 1.08), (.50, s * 1.12, .92), (.36, s * .98, .95), (.24, s * .92, 1.05)], .045, 'gun_feed_' + t, DARK, 10, **k)
    box((.12, s * .90, 1.02), (.34, .26, .42), 'ammo_can_' + t, CKPT, .02, **k)


for f in (rocket_pod, door_gun):
    mirror(f)

# ------------------------------------------------------------------ main rotor
bpy.context.view_layer.update()


def rotor_root(name, loc):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = .5
    COL['rotors'].objects.link(e)
    e.location = loc
    e.parent = root
    bpy.context.view_layer.update()
    return e


mr = rotor_root('main_rotor', HUB)
K = dict(col='rotors', parent=mr)


def to_hub(o, az, at=HUB):
    """Geometry built around the origin pointing along +x: turn to azimuth, move to the hub."""
    o.data.transform(Matrix.Rotation(az, 4, 'Z'))
    o.matrix_parent_inverse = Matrix.Identity(4)
    o.location = (0, 0, 0)
    return o


def zcyl(z0, z1, r0, r1, name, m, seg=40):
    return to_hub(rod((0, 0, z0), (0, 0, z1), r0, name, m, r1, seg, **K), 0)


zcyl(-.42, .12, .105, .105, 'mast', STEEL)
zcyl(-.37, -.27, .30, .30, 'swashplate_fixed', DARK)
zcyl(-.27, -.20, .27, .25, 'swashplate_rotating', STEEL)
zcyl(-.10, .06, .22, .22, 'hub_lower', DARK)
zcyl(.06, .12, .17, .13, 'hub_cap', DARK)
zcyl(.12, .42, .045, .035, 'hub_nut', DARK)
# low-airspeed sensor on top of the mast
zcyl(.40, .43, .17, .17, 'air_data_plate', DARK)
zcyl(.43, .52, .035, .03, 'air_data_post', DARK)
to_hub(ball((0, 0, .61), (.055, .055, .10), 'air_data_head', DARK, seg=20, **K), 0)
a = np.linspace(0, 2 * np.pi, 33)
to_hub(tube(np.stack([0 * a, .115 * np.cos(a), .61 + .115 * np.sin(a)], 1), .009, 'air_data_ring', DARK, 8, sub=1, **K), 0)


def section(r, le, te, h, z, tw, n=40, squash=1.0):
    """Blade section at radius r; leading edge towards +y (the rotor turns anticlockwise seen from above)."""
    c = le - te
    u, t = airfoil(c, h)
    y = le + u
    p = np.stack([np.full(len(y), r), y, t], 1)
    a = math.radians(tw)
    y0 = le - c * .3
    yy, zz = p[:, 1] - y0, p[:, 2]
    p[:, 1], p[:, 2] = y0 + yy * math.cos(a) - zz * math.sin(a), z + yy * math.sin(a) + zz * math.cos(a)
    return p


def loft_y(st, sub):
    st = np.array(st, float)
    q = np.linspace(0, len(st) - 1, (len(st) - 1) * sub + 1)
    return pchip(np.arange(len(st)), st, q)


for i in range(4):
    az = i * math.pi / 2
    up = 0 if i % 2 == 0 else .07                             # two yokes, stacked
    zb = lambda r: up * max(0, 1 - r / 1.6) + .006 * r        # slight pre-cone
    t = '_%d' % i
    to_hub(box((.24, 0, up + .02), (.48, .25, .085), 'yoke' + t, DARK, .03, **K), az)
    # cuff: fat oval tube from the hub to the fold hinge
    cs = []
    for r, w, h, dz in loft_y([(.38, .15, .070, .02), (.52, .165, .090, .02), (.80, .150, .090, .01), (1.2, .125, .080, .0),
                               (1.74, .115, .074, .0), (1.92, .12, .070, .0)], 6):
        y, z = oval(0, zb(r) + dz * .6, w, h, 2.4, 32)
        cs.append(np.stack([np.full(32, r), y, z], 1))
    to_hub(link(rings(cs, 'cuff' + t), 'cuff' + t, CUFF, **K), az)
    # elastomeric damper and pitch horn
    to_hub(rod((.46, 0, up + .07), (.46, 0, up + .145), .075, 'damper' + t, DARK, .065, 24, **K), az)
    to_hub(rod((.46, 0, up + .145), (.46, 0, up + .165), .045, 'damper_bolt' + t, STEEL, **K), az)
    to_hub(box((.44, .22, up - .04), (.10, .22, .07), 'pitch_horn' + t, DARK, .015, **K), az)
    to_hub(rod((.44, .30, up - .06), (.20, .135, -.225), .022, 'pitch_link' + t, STEEL, seg=12, **K), az)
    # tall damper housings, the blocks that stand out in photographs
    to_hub(box((.49, 0, up + .02), (.13, .20, .40), 'damper_block' + t, DARK, .035, **K), az)
    # folding hinge
    zc = zb(1.99)
    to_hub(box((1.99, 0, zc), (.17, .27, .135), 'fold_block' + t, DARK, .03, **K), az)
    for y in (.13, -.13):
        to_hub(rod((1.99, y, zc - .10), (1.99, y, zc + .10), .050, 'fold_pin' + t, DARK, seg=16, **K), az)
    to_hub(box((2.11, 0, zc), (.16, .22, .12), 'fold_fork' + t, DARK, .02, **K), az)
    # blade: chord 0.64 m, root cut-out on the trailing side, swept tapered tip
    bs = []
    for r, le, te, h, tw in loft_y([(1.95, .13, -.13, .42, 7), (2.10, .16, -.15, .30, 7), (2.30, .18, -.26, .19, 7), (2.55, .19, -.42, .13, 6.5),
                                    (2.80, .19, -.45, .115, 6), (4.6, .19, -.45, .105, 2.5), (6.55, .19, -.45, .095, -1),
                                    (6.75, .175, -.45, .09, -1.4), (7.0, .06, -.45, .085, -1.8), (7.22, -.09, -.45, .08, -2.2), (7.315, -.18, -.44, .05, -2.4)], 6):
        bs.append(section(r + .125, le, te, h, zb(r), tw))
    to_hub(link(rings(bs, 'blade' + t), 'blade' + t, BLADE, **K), az)
    to_hub(box((6.54, -.475, zb(6.4) + .005), (.34, .08, .010), 'trim_tab' + t, BLADE, rot=(math.radians(-1), 0, 0), **K), az)

# shape key "droop": 1 = parked blades hanging under their own weight, -1 = coned up in hard flight
for o in list(COL['rotors'].objects):
    if o.name.startswith(('blade', 'trim_tab')):
        o.shape_key_add(name='Basis')
        k = o.shape_key_add(name='droop')
        k.slider_min, k.value = -1.5, 0
        for v in k.data:
            v.co.z -= .42 * max(0, (v.co.to_2d().length - 1.9) / 5.4) ** 1.7

# ------------------------------------------------------------------ tail rotor (turns about y)
tr = rotor_root('tail_rotor', TAIL_HUB)
KT = dict(col='rotors', parent=tr)


def to_tail(o, a):
    o.data.transform(Matrix.Rotation(a, 4, 'Y'))
    o.matrix_parent_inverse = Matrix.Identity(4)
    return o


to_tail(rod((0, -.10, 0), (0, .12, 0), .085, 'tr_hub', DARK, .075, 24, **KT), 0)
for i in range(4):
    a, oy, t = i * math.pi / 2 + math.radians(35), (.05 if i % 2 else -.05), '_%d' % i
    to_tail(box((.13, oy, 0), (.26, .075, .14), 'tr_yoke' + t, DARK, .02, **KT), a)
    to_tail(rod((.20, oy - .02, .10), (.05, -.16, .06), .012, 'tr_link' + t, STEEL, seg=8, **KT), a)
    st = []
    for r, le, te, h, tw in loft_y([(.22, .05, -.05, .5, 9), (.33, .09, -.11, .16, 9), (.42, .09, -.115, .12, 8.5), (1.0, .09, -.115, .11, 4), (1.47, .09, -.115, .10, 0), (R_TAIL, .08, -.11, .05, 0)], 5):
        p = section(r, le, te, h, 0, tw)
        st.append(np.stack([p[:, 0], p[:, 2] + oy, p[:, 1]], 1))
    to_tail(link(rings(st, 'tr_blade' + t), 'tr_blade' + t, GREY, **KT), a)

# ------------------------------------------------------------------ checks and save
bpy.context.view_layer.update()
lo, hi = np.full(3, 1e9), np.full(3, -1e9)
tris = 0
for o in scene.objects:
    if o.type == 'MESH':
        v = np.array([o.matrix_world @ x.co for x in o.data.vertices])
        lo, hi = np.minimum(lo, v.min(0)), np.maximum(hi, v.max(0))
        tris += sum(len(p.vertices) - 2 for p in o.data.polygons)
fv = np.array([v.co for v in fus.data.vertices])
print('bounds', lo.round(3), hi.round(3), 'triangles', tris, 'objects', len(scene.objects))
print('fuselage verts', len(fv), 'overall length (rotors turning)', round(R_MAIN - TAIL_HUB.x + R_TAIL, 3), 'height', round(TAIL_HUB.z + R_TAIL, 3))
bm = bmesh.new()
bm.from_mesh(fus.data)
print('fuselage open edges', sum(1 for e in bm.edges if len(e.link_faces) != 2))
bm.free()

# ready-to-render view
COL['view'] = bpy.data.collections.new('view')
scene.collection.children.link(COL['view'])
w = bpy.data.worlds.new('sky')
w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (.62, .72, .88, 1)
scene.world = w
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
sun.data.energy, sun.data.angle = 3.5, .012
sun.rotation_euler = Vector((.5, -.6, .9)).to_track_quat('Z', 'Y').to_euler()
cam = bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
cam.location = (17, -15, 6.5)
cam.rotation_euler = (Vector((-1.2, 0, 2.1)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
cam.data.lens = 48
for o in (sun, cam):
    COL['view'].objects.link(o)
scene.camera = cam
scene.render.engine = 'CYCLES'
scene.cycles.samples, scene.cycles.use_denoising = 64, True
scene.render.resolution_x, scene.render.resolution_y = 1920, 1080
scene.view_settings.look = 'AgX - Medium High Contrast'
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=OUT, compress=True)
