"""Modelling helpers for Blender build scripts. Metres. Colours are linear RGB in vertex colour "Col"."""
import math
import random

import bmesh
import numpy as np
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import tessellate_polygon


def lin(c):
    """0xRRGGBB (sRGB) to linear."""
    f = lambda v: v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4
    return tuple(f(((c >> s) & 255) / 255) for s in (16, 8, 0)) + (1.0,)


def material(name, rough=.6, metal=0.0, image=None, vcol=True, alpha=1.0, color=(1, 1, 1, 1), emit=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value, b.inputs['Metallic'].default_value = rough, metal
    b.inputs['Base Color'].default_value = color
    m.diffuse_color = color
    if image:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = image
        nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    elif vcol:
        v = nt.nodes.new('ShaderNodeVertexColor')
        v.layer_name = 'Col'
        nt.links.new(v.outputs['Color'], b.inputs['Base Color'])
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
        m.surface_render_method = 'BLENDED'
    return m


class Mesh:
    """Collects primitives of one material into one object."""

    def __init__(self, name, mat, smooth=38):
        self.name, self.mat, self.smooth, self.bm = name, mat, smooth, bmesh.new()
        self.T = None                      # optional matrix applied to everything added next
        self.col = self.bm.loops.layers.float_color.new('Col')
        self.uv = self.bm.loops.layers.uv.new('UVMap')

    def _paint(self, faces, c):
        c = lin(c) if isinstance(c, int) else c
        for f in faces:
            for l in f.loops:
                l[self.col] = c

    def raw(self, verts, faces, c=0xffffff, M=None, uvs=None):
        if self.T is not None:
            M = self.T @ M if M else self.T
        vs = [self.bm.verts.new(M @ Vector(v) if M else Vector(v)) for v in verts]
        out = []
        for i, f in enumerate(faces):
            if len(set(f)) < 3:
                continue
            q = self.bm.faces.new([vs[k] for k in dict.fromkeys(f)])
            if uvs:
                for l, t in zip(q.loops, uvs[i]):
                    l[self.uv].uv = t
            out.append(q)
        self._paint(out, c)
        return out

    def box(self, size, at, c, rot=(0, 0, 0), bevel=0.0, taper=1.0):
        w, d, h = (v / 2 for v in size)
        M = Matrix.Translation(Vector(at)) @ Euler(rot)
        if bevel:
            b = min(bevel, w * .9, d * .9, h * .9)
            t = bmesh.new()
            bmesh.ops.create_cube(t, size=1, matrix=Matrix.Diagonal((size[0], size[1], size[2], 1)))
            bmesh.ops.bevel(t, geom=list(t.edges), offset=b, segments=2, affect='EDGES', profile=.7)
            t.verts.index_update()
            V, F = [v.co.copy() for v in t.verts], [[v.index for v in f.verts] for f in t.faces]
            t.free()
        else:
            V = [(x * (taper if z > 0 else 1), y * (taper if z > 0 else 1), z) for x in (-w, w) for y in (-d, d) for z in (-h, h)]
            F = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
        return self.raw(V, F, c, M)

    def cyl(self, a, b, r, c, r2=None, n=14, caps=True):
        a, b = Vector(a), Vector(b)
        r2 = r if r2 is None else r2
        z = (b - a).normalized()
        x = z.orthogonal().normalized()
        y = z.cross(x)
        V = [a + (x * math.cos(t) + y * math.sin(t)) * r for t in (i * math.tau / n for i in range(n))]
        V += [b + (x * math.cos(t) + y * math.sin(t)) * r2 for t in (i * math.tau / n for i in range(n))]
        F = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
        if caps:
            F += [tuple(range(n))[::-1], tuple(range(n, 2 * n))]
        return self.raw(V, F, c)

    def tube(self, pts, r, c, n=8, closed=False, flat=1.0, up=None):
        """Round (or flattened) bar along a smooth path."""
        P = [Vector(p) for p in pts]
        R = list(r) if isinstance(r, (list, tuple)) else [r] * len(P)
        if 2 < len(P) < 14:                  # round the corners of a coarse path
            Q, W = [], []
            for i in range(len(P) - 1):
                a, b, c0, e = P[max(i - 1, 0)], P[i], P[i + 1], P[min(i + 2, len(P) - 1)]
                for k in range(4):
                    t = k / 4
                    Q.append(.5 * (2 * b + (c0 - a) * t + (2 * a - 5 * b + 4 * c0 - e) * t * t + (3 * b - a - 3 * c0 + e) * t ** 3))
                    W.append(R[i] + (R[i + 1] - R[i]) * t)
            P, R = Q + [P[-1]], W + [R[-1]]
        V, F = [], []
        prev = None
        for i, p in enumerate(P):
            t = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
            x = (Vector(up).cross(t) if up else (prev - t * prev.dot(t) if prev else t.orthogonal())).normalized()
            prev = x
            y = t.cross(x)
            V += [p + x * math.cos(a) * R[i] + y * math.sin(a) * R[i] * flat for a in (k * math.tau / n for k in range(n))]
        for i in range(len(P) - 1):
            F += [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for k in range(n)]
        F += [tuple(range(n))[::-1], tuple(range((len(P) - 1) * n, len(P) * n))]
        return self.raw(V, F, c)

    def ball(self, at, r, c, n=14, M=None):
        r = (r, r, r) if isinstance(r, (int, float)) else r
        V, F, m = [], [], n // 2 + 1
        for i in range(m + 1):
            for k in range(n):
                a, b = math.pi * i / m, math.tau * k / n
                q = Vector((math.sin(a) * math.cos(b) * r[0], math.sin(a) * math.sin(b) * r[1], math.cos(a) * r[2]))
                V.append(Vector(at) + (M @ q if M else q))
        for i in range(m):
            for k in range(n):
                k2 = (k + 1) % n
                F.append((i * n + k, (i + 1) * n + k, (i + 1) * n + k2, i * n + k2))
        fs = self.raw(V, F, c)
        bmesh.ops.remove_doubles(self.bm, verts=list({v for f in fs if f.is_valid for v in f.verts}), dist=1e-6)

    def loft(self, rings, c, close=True, cap0=False, cap1=False, uvs=None):
        n = len(rings[0])
        V = [p for r in rings for p in r]
        F = []
        for i in range(len(rings) - 1):
            for k in range(n if close else n - 1):
                k2 = (k + 1) % n
                F.append((i * n + k, i * n + k2, (i + 1) * n + k2, (i + 1) * n + k))
        if cap0:
            F.append(tuple(range(n))[::-1])
        if cap1:
            F.append(tuple(range((len(rings) - 1) * n, len(rings) * n)))
        return self.raw(V, F, c)

    def quad(self, p, u, v, uv, c=0xffffff):
        """Flat panel at corner p with edge vectors u (texture right) and v (texture up); uv = (u0, v0, u1, v1)."""
        p, u, v = Vector(p), Vector(u), Vector(v)
        a, b, x, y = uv
        return self.raw([p, p + u, p + u + v, p + v], [(0, 1, 2, 3)], c, uvs=[[(a, b), (x, b), (x, y), (a, y)]])

    def done(self, col=None, normals=True):
        if normals:
            bmesh.ops.recalc_face_normals(self.bm, faces=list(self.bm.faces))
        me = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        me.materials.append(self.mat)
        for p in me.polygons:
            p.use_smooth = True
        me.set_sharp_from_angle(angle=math.radians(self.smooth))
        o = bpy.data.objects.new(self.name, me)
        (col or bpy.context.scene.collection).objects.link(o)
        return o


def Euler(r):
    from mathutils import Euler as E
    return E(r).to_matrix().to_4x4()


def split_long(o, edge):
    """Cuts long edges so that baked shading has vertices to live on."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    for _ in range(6):
        es = [e for e in bm.edges if e.calc_length() > edge]
        if not es:
            break
        bmesh.ops.subdivide_edges(bm, edges=es, cuts=1, use_grid_fill=True)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bm.to_mesh(o.data)
    bm.free()


def bake_ao(objs, blockers, dist=.55, rays=40, floor=.16, power=1.15):
    """Multiplies vertex colours by ambient occlusion, traced on the CPU."""
    V, F, base = [], [], 0
    for o in blockers:
        M = o.matrix_world
        V += [M @ v.co for v in o.data.vertices]
        F += [[base + i for i in p.vertices] for p in o.data.polygons]
        base += len(o.data.vertices)
    tree = BVHTree.FromPolygons(V, F)
    rnd = random.Random(1)
    dirs = []
    for i in range(rays):
        a, z = i * 2.399963, math.sqrt((i + .5) / rays)
        r = math.sqrt(1 - z * z)
        dirs.append(Vector((r * math.cos(a), r * math.sin(a), z)))
    # Everything is read and written in bulk: touching the mesh per corner makes Blender recompute its normals each time.
    for o in objs:
        me, M = o.data, o.matrix_world
        R, n = M.to_3x3(), len(me.loops)
        nor, col, vi, co = np.empty(n * 3, 'f'), np.empty(n * 4, 'f'), np.empty(n, 'i'), np.empty(len(me.vertices) * 3, 'f')
        me.corner_normals.foreach_get('vector', nor)
        data = me.color_attributes['Col'].data
        data.foreach_get('color', col)
        me.loops.foreach_get('vertex_index', vi)
        me.vertices.foreach_get('co', co)
        nor, col, co = nor.reshape(-1, 3), col.reshape(-1, 4), co.reshape(-1, 3)
        cache = {}
        for p in me.polygons:
            mid = M @ p.center
            for li in p.loop_indices:
                v = int(vi[li])
                m = R @ Vector(nor[li])
                k = (v, round(m.x, 1), round(m.y, 1), round(m.z, 1))
                a = cache.get(k)
                if a is None:
                    q = m.normalized().to_track_quat('Z', 'Y').to_matrix()
                    w = M @ Vector(co[v]) + m * .004
                    w += (mid - w) * .02
                    s = 0
                    for d in dirs:
                        h = tree.ray_cast(w, q @ d, dist)
                        s += 1 if h[0] is None else (h[3] / dist) ** 1.5 * .8
                    a = cache[k] = floor + (1 - floor) * (s / rays) ** power
                col[li, :3] *= a
        data.foreach_set('color', col.ravel())


def export(path, quality=88):
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True, export_cameras=False, export_lights=False,
                              export_image_format='JPEG', export_image_quality=quality, export_animations=False, export_vertex_color='MATERIAL')


def tris(o): return sum(len(p.vertices) - 2 for p in o.data.polygons)


def studio(cam, target, out, res=(1400, 900), lens=50, samples=24, sun=(50, 0, 130)):
    """Quick EEVEE picture for checking the work."""
    s = bpy.context.scene
    if not s.world:
        s.world = bpy.data.worlds.new('w')
    s.world.use_nodes = True
    s.world.node_tree.nodes['Background'].inputs[0].default_value = (.62, .70, .80, 1)
    s.world.node_tree.nodes['Background'].inputs[1].default_value = .8
    if 'sun_' not in bpy.data.objects:
        l = bpy.data.lights.new('sun_', 'SUN')
        l.energy, l.angle = 3.4, .05
        o = bpy.data.objects.new('sun_', l)
        s.collection.objects.link(o)
        c = bpy.data.objects.new('cam_', bpy.data.cameras.new('cam_'))
        s.collection.objects.link(c)
        s.camera = c
    bpy.data.objects['sun_'].rotation_euler = [math.radians(a) for a in sun]
    c = bpy.data.objects['cam_']
    d = (Vector(target) - Vector(cam)).length
    c.data.lens, c.data.clip_start, c.data.clip_end = lens, max(.01, d * .004), max(100, d * 20)      # works for a bolt and for a ship
    c.location = cam
    c.rotation_euler = (Vector(target) - Vector(cam)).to_track_quat('-Z', 'Y').to_euler()
    s.render.engine = 'BLENDER_EEVEE'
    s.eevee.taa_render_samples = samples
    s.render.resolution_x, s.render.resolution_y = res
    s.view_settings.view_transform = 'AgX'
    s.render.filepath = out
    bpy.ops.render.render(write_still=True)


# --- markings: laid a few millimetres above the skin of the part they belong to
def surface(mesh):
    """The skin of a Mesh, for placing decals. Call before done()."""
    mesh.bm.normal_update()                 # without this the normals are zero and the decals sink into the skin
    return BVHTree.FromBMesh(mesh.bm)


def on_side(tree, sg, off=.005, far=10):
    """Placement for decals on a side face. sg is +1 (left) or -1 (right); coordinates are (x, z)."""
    def f(x, z):
        h = tree.ray_cast(Vector((x, sg * far, z)), Vector((0, -sg, 0)))
        return h[0] + h[1] * (off if h[1].y * sg > 0 else -off) if h[0] else None
    f.flip = sg > 0                 # anticlockwise in (x, z) faces -y
    return f


def on_top(tree, off=.005, far=10):
    """Placement for decals on an upper face; coordinates are (x, y)."""
    def f(x, y):
        h = tree.ray_cast(Vector((x, y, far)), Vector((0, 0, -1)))
        return h[0] + h[1] * (off if h[1].z > 0 else -off) if h[0] else None
    f.flip = False
    return f


def decal(mesh, poly, place, c, size=.07, holes=None):
    """Cuts a flat outline into small triangles and lays them on a surface, so that it follows the curve.
    Finish a mesh of decals with done(normals=False): recalculating normals flips loose pieces at random."""
    rings = [poly] + (holes or [])
    V = [Vector((*p, 0)) for r in rings for p in r]
    todo = [(V[i], V[j], V[k]) for i, j, k in tessellate_polygon([[Vector((*p, 0)) for p in r] for r in rings])]
    while todo:
        q = todo.pop()
        e = [(q[(i + 1) % 3] - q[i]).length for i in range(3)]
        if max(e) > size:
            i = e.index(max(e))
            h = (q[i] + q[(i + 1) % 3]) / 2
            todo += [(q[i], h, q[(i + 2) % 3]), (h, q[(i + 1) % 3], q[(i + 2) % 3])]
        else:
            if ((q[1] - q[0]).cross(q[2] - q[0]).z < 0) != place.flip:      # make every piece face outwards
                q = q[::-1]
            w = [place(p.x, p.y) for p in q]
            if all(w):
                mesh.raw(w, [(0, 1, 2)], c)


def words(mesh, text, place, x, y, h, c, mirror=1, size=.04):
    """Lettering centred on x, y. Set mirror=-1 on the side where it would otherwise read backwards."""
    cu = bpy.data.curves.new('t', 'FONT')
    cu.body, cu.size, cu.align_x, cu.align_y, cu.offset, cu.resolution_u = text, h, 'CENTER', 'CENTER', .012 * h, 4
    o = bpy.data.objects.new('t', cu)
    bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.update()
    me = o.to_mesh()
    for p in me.polygons:
        decal(mesh, [(x + mirror * me.vertices[i].co.x, y + me.vertices[i].co.y) for i in p.vertices], place, c, size)
    bpy.data.objects.remove(o)


# --- finishing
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
    """Moves the object's origin (its pivot in the app) to p without moving the geometry."""
    M = Matrix.Translation(p) @ (rot or Matrix.Identity(4))
    o.data.transform(M.inverted())
    o.matrix_world = M


def bounds(objs):
    """Lowest and highest corner of the objects, to check against the spec."""
    bpy.context.view_layer.update()
    P = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    return (Vector([min(p[i] for p in P) for i in range(3)]), Vector([max(p[i] for p in P) for i in range(3)]))
