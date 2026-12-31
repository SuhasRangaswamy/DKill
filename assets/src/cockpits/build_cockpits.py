"""Builds one cockpit interior, in the same metres and axes as its aircraft, and exports it for the game.

    python assets/src/cockpits/labels.py assets/src/cockpits/labels.png
    blender --background assets/src/viper/viper.blend --python assets/src/cockpits/build_cockpits.py -- viper assets/models/viper_cockpit.glb [PICTURE.png]
    blender --background assets/src/venom/venom.blend --python assets/src/cockpits/build_cockpits.py -- venom assets/models/venom_cockpit.glb [PICTURE.png]
    blender --background assets/src/as350/as350.blend --python assets/src/cockpits/build_cockpits.py -- as350 assets/models/as350_cockpit.glb [PICTURE.png]
    blender --background --factory-startup --python assets/src/cockpits/build_cockpits.py -- mustang assets/models/mustang_cockpit.glb [PICTURE.png]
    (the same with a10 and a10_cockpit.glb)
    blender --background assets/src/mi17/mi17.blend --python assets/src/cockpits/build_cockpits.py -- mi17 assets/models/mi17_cockpit.glb [PICTURE.png]

The helicopters reuse the window frames and nose of the outside model, so the view out is the real one.
Nodes the game moves or draws on: stick, collective/throttle, pedal_L, pedal_R, scr_* (live displays, UV 0..1).
"""
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.dirname(HERE)]
from kit import Euler, Mesh, bake_ao, export, lin, material, split_long, studio, tris
from areas import AREA

a = sys.argv[sys.argv.index('--') + 1:]
KIND, OUT, PIC = a[0], os.path.abspath(a[1]), os.path.abspath(a[2]) if len(a) > 2 else None
SKIN = material('skin', .5, 0, vcol=False, color=(.33, .36, .38, 1))
PARTS = material('parts', .62, 0)
GLOSS = material('gloss', .28, .1)
LABEL = material('labels', .6, 0, image=bpy.data.images.load(os.path.join(HERE, 'labels.png')))
SCREEN = material('screen', .3, 0, vcol=False, color=(.02, .05, .04, 1))
GLASSM = material('sightglass', .05, 0, vcol=False, alpha=.14, color=(.7, .85, .85, 1))
BLK, PAN, GRY, KNOB, PAD, RED, YEL = 0x16181a, 0x202325, 0x7f888c, 0x0d0e0f, 0x1b1c1e, 0xa3201a, 0xc99a16
rnd = random.Random(4)
P, S, L = Mesh('interior', PARTS), Mesh('gloss', GLOSS), Mesh('labels', LABEL)
nodes = []


def uvs(n):
    x, y, w, h = AREA[n]
    return (x / 1024, 1 - (y + h) / 1024, (x + w) / 1024, 1 - y / 1024)


def plane(at, right, up):
    """Working surface: x to the reader's right, y up the panel, z towards the reader."""
    r, u = Vector(right).normalized(), Vector(up).normalized()
    n = r.cross(u).normalized()
    u = n.cross(r)
    M = Matrix((r, u, n)).transposed().to_4x4()
    M.translation = Vector(at)
    return M


def on(M):
    for m in (P, S, L):
        m.T = M


def toggle(x, y, z=0, c=0xb9bec0):
    P.cyl((x, y, z), (x, y, z + .004), .006, 0x4b5053, n=8)
    t = rnd.choice((-.4, .4))
    S.cyl((x, y, z + .003), (x, y + .009 * t * 2, z + .017), .0016, c, .0026, 6)


def knob(x, y, z=0, r=.009, h=.013, c=KNOB):
    P.cyl((x, y, z), (x, y, z + h), r, c, r * .86, 12)
    t = rnd.uniform(-1, 1)
    P.box((.0016, r * .9, .001), (x + math.sin(t) * r * .4, y + math.cos(t) * r * .4, z + h + .0004), 0xe0e0d8, (0, 0, -t))


def guard(x, y, z=0, c=RED): P.box((.013, .024, .014), (x, y, z + .007), c, bevel=.003)


def controls(w, h, cols, rows, mix='ttk', inset=.012):
    for i in range(cols):
        for j in range(rows):
            x, y = -w / 2 + (i + .5) * w / cols, -h / 2 + (j + .5) * h / rows
            k = mix[rnd.randrange(len(mix))]
            (toggle if k == 't' else knob if k == 'k' else guard if k == 'g' else lambda *q: P.box((.014, .011, .005), (x, y, .0025), 0x2e3234, bevel=.0015))(x, y)


def label(name, w, h, x=0, y=0, z=.0012):
    L.quad((x - w / 2, y - h / 2, z), (w, 0, 0), (0, h, 0), uvs(name))


def screen(name, w, h, x=0, y=0, bezel=.020, keys=6, z=.004):
    """Display with its ring of keys, in the current plane."""
    M = P.T
    b = bezel
    for sx, sy, px, py in ((w + 2 * b, b, 0, h / 2 + b / 2), (w + 2 * b, b, 0, -h / 2 - b / 2), (b, h, w / 2 + b / 2, 0), (b, h, -w / 2 - b / 2, 0)):
        P.box((sx, sy, .016), (x + px, y + py, .008), 0x1b1e20, bevel=.0025)
    for i in range(keys):
        q = (i + .5) / keys - .5
        for s in (-1, 1):
            P.box((w / keys * .52, b * .5, .005), (x + q * w, y + s * (h / 2 + b * .5), .017), 0x3c4143, bevel=.0012)
            P.box((.0012, b * .22, .0008), (x + q * w, y + s * (h / 2 + b * .5), .0198), 0xd8dcd6)
            P.box((b * .5, h / keys * .52, .005), (x + s * (w / 2 + b * .5), y + q * h, .017), 0x3c4143, bevel=.0012)
    for sx in (-1, 1):
        for sy in (-1, 1):
            knob(x + sx * (w / 2 + b * .5), y + sy * (h / 2 + b * .5), .015, .0062, .008)
    m = Mesh('scr_' + name, SCREEN)
    m.T = M
    m.quad((x - w / 2, y - h / 2, z), (w, 0, 0), (0, h, 0), (0, 0, 1, 1))
    nodes.append(m.done(normals=False))


def gauge(name, d, x, y, n=36):
    """Round live instrument with a raised rim, in the current plane."""
    m = Mesh('scr_' + name, SCREEN)
    m.T = P.T
    c = [(math.cos(math.tau * i / n), math.sin(math.tau * i / n)) for i in range(n)]
    m.raw([(x + u * d / 2, y + v * d / 2, .006) for u, v in c], [tuple(range(n))], uvs=[[(.5 + u * .5, .5 + v * .5) for u, v in c]])
    nodes.append(m.done(normals=False))
    P.tube([(x + u * d * .515, y + v * d * .515, .007) for u, v in c + c[:1]], d * .035 + .001, 0x0c0d0e, 6)


def moving(name, at, build):
    m = Mesh(name, PARTS)
    build(m)
    o = m.done()
    o.location = at
    nodes.append(o)


def rivets(pts, n, r=.0032, c=0x6f777b):
    pts = [Vector(p) for p in pts]
    for i in range(n):
        t = (i + .5) / n * (len(pts) - 1)
        k = int(t)
        P.ball(pts[k].lerp(pts[min(k + 1, len(pts) - 1)], t - k), r, c, 6)


def arch(w, top, bot, r, n=7, foot=0):
    """Half outline of a moulded hood, from the left foot over the top to the right foot (y, z)."""
    p = [(w + foot, bot)]
    for i in range(n + 1):
        t = math.pi / 2 * i / n
        p.append((w - r + r * math.cos(t), top - r + r * math.sin(t)))
    return p + [(-y, z) for y, z in reversed(p)]


def hood(m, stations, thick, c):
    """stations: (x, half width, top, bottom, corner radius)."""
    outer = [[Vector((x, y, z)) for y, z in arch(w, t, b, r)] for x, w, t, b, r in stations]
    inner = [[Vector((x, y, z)) for y, z in arch(w - thick, t - thick, b, max(.004, r - thick))] for x, w, t, b, r in stations]
    m.loft(outer, c, close=False); m.loft(inner, c, close=False)
    for o, i in ((outer[0], inner[0]), (outer[-1], inner[-1])):
        m.loft([o, i], c, close=False)
    for k in (0, -1):
        m.loft([[r[k] for r in outer], [r[k] for r in inner]], c, close=False)


def helmet(at, fwd=1, c=0x6d7270):
    x, y, z = at
    P.ball((x, y, z), (.135, .115, .13), c, 22)
    P.ball((x - .01, y, z - .055), (.115, .10, .10), c, 16)
    S.ball((x + .045, y, z + .012), (.10, .102, .062), 0x0a0c0d, 18)
    for s in (1, -1):
        P.ball((x - .01, y + s * .098, z - .045), (.045, .028, .052), 0x3a3e3e, 12)
    P.box((.05, .075, .035), (x + .115, y, z + .062), 0x24282a, bevel=.01)
    P.box((.05, .02, .17), (x - .125, y, z - .02), 0x4c514e, bevel=.006)


def torso(at, c=0x555a40, vest=0x3c4130):
    x, y, z = at                                            # base of the neck
    P.ball((x, y, z - .02), (.075, .075, .08), c, 12)
    P.ball((x + .0, y, z - .21), (.125, .215, .215), vest, 20)
    P.ball((x + .0, y, z - .40), (.13, .185, .20), c, 16)
    for s in (1, -1):
        P.ball((x, y + s * .185, z - .105), (.075, .075, .075), c, 12)


def seat(x, y, z, cush, w=.46, back=.70, tilt=-.14, shell=PAD):
    P.box((.44, w, .09), (x + .24, y, z), cush, (0, -.06, 0), .03)
    P.box((.085, w * .92, back), (x - .02, y, z + back / 2 + .03), cush, (0, tilt, 0), .03)
    P.box((.03, w + .05, back + .06), (x - .08, y, z + back / 2), shell, (0, tilt, 0), .01)
    for s in (1, -1):
        P.box((.36, .022, .40), (x + .05, y + s * (w / 2 + .03), z + .24), shell, (0, tilt, 0), .01)
        P.tube([(x + .05, y + s * .07, z + back), (x + .06, y + s * .08, z + back * .7), (x + .12, y + s * .07, z + .12)], .018, 0x3c4034, 6, flat=.25)
    P.box((.075, .25, .18), (x - .10, y, z + back + .11), cush, (0, tilt, 0), .03)


def shell(names, keep, inner=None):
    """Copies the cockpit end of the outside model: frames, sills and nose."""
    out = []
    for n in names:
        o = bpy.data.objects.get(n)
        if not o:
            continue
        me = o.data.copy()
        me.transform(o.matrix_world)
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep(f.calc_center_median())], context='FACES')
        bm.to_mesh(me)
        bm.free()
        mats = [m.name if m else '' for m in o.data.materials] or ['']
        dark = [p.material_index < len(mats) and mats[p.material_index] == 'cockpit' for p in me.polygons]
        me.materials.clear()
        painted = mats[0] == 'paint'
        me.materials.append(SKIN if painted else PARTS)
        me.materials.append(PARTS)
        for at in list(me.color_attributes):
            me.color_attributes.remove(at)
        col = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER').data
        for p, k in zip(me.polygons, dark):
            p.material_index = 1 if (k and painted) else 0
            c = lin(inner(p.center)) if k and inner else (1, 1, 1, 1) if painted else lin(0x15181a if 'wiper' in n else 0x757d80)
            for li in p.loop_indices:
                col[li].color = c
        for u in me.uv_layers[1:]:
            me.uv_layers.remove(u)
        if me.uv_layers:
            me.uv_layers[0].name = 'UVMap'
        else:
            me.uv_layers.new(name='UVMap')
        q = bpy.data.objects.new('shell_' + n, me)
        bpy.context.scene.collection.objects.link(q)
        out.append(q)
    return out


def viper():
    hull = shell(['fuselage', 'tss_hood', 'air_data_mast', 'air_data_cross', 'air_data_head', 'air_data_probe'], lambda c: c.x > .85 and c.z > 1.15)
    CX = 2.18                                             # display plane
    # floor, tub walls
    P.box((2.95, .84, .03), (2.52, 0, 1.40), 0x191b1c)
    for s in (1, -1):
        P.box((2.9, .02, .52), (2.5, s * .425, 1.66), 0x1d2021, bevel=.004)
    P.box((.04, .84, 1.10), (1.12, 0, 1.95), 0x1a1c1d)
    # instrument housing with its deep moulded hood
    P.box((.24, .66, .46), (CX + .14, 0, 1.98), BLK, bevel=.02)
    hood(P, [(CX + .36, .29, 2.262, 1.90, .10), (CX + .22, .335, 2.285, 1.93, .11), (CX + .02, .345, 2.278, 1.97, .105), (CX - .10, .345, 2.262, 2.03, .10), (CX - .135, .335, 2.250, 2.06, .095)], .014, 0x141617)
    for y in (-.31, .31):
        for z in (2.02, 2.12):
            P.cyl((CX - .02, y * 1.13, z), (CX - .02, y * 1.145, z), .007, 0x3c4143, n=8)
    M = plane((CX, 0, 2.115), (0, -1, 0), (.10, 0, 1))
    on(M)
    P.box((.64, .30, .02), (0, -.02, -.011), PAN, bevel=.004)
    screen('flight', .190, .150, -.128, .015)
    screen('map', .190, .150, .128, .015)
    label('caution', .46, .026, 0, .117); P.box((.47, .003, .006), (0, .102, .002), 0x34393b)
    on(plane((CX - .012, 0, 1.915), (0, -1, 0), (.30, 0, 1)))
    P.box((.40, .19, .03), (0, 0, -.016), PAN, bevel=.006)
    screen('weapons', .107, .107, 0, .012, .016, 4)
    label('annun', .11, .055, -.135, .03); label('annun', .11, .055, .135, .03)
    for x in (-.165, -.135, -.105, .105, .135, .165):
        toggle(x, -.035)
    knob(-.135, -.065); knob(.135, -.065)
    # side consoles
    for s, n in ((1, 'side_l'), (-1, 'side_l')):
        on(None)
        P.box((1.02, .15, .34), (1.80, s * .345, 1.75), 0x1c1f20, bevel=.008)
        on(plane((1.86, s * .345, 1.921), (0, -1, 0), (1, 0, 0)))
        label(n, .135, .62)
        controls(.115, .58, 3, 13, 'ttkbtg')
    on(None)
    # collective on the left, cyclic side stick on the right
    def grip(m, c=0x121314):
        m.cyl((0, 0, -.10), (0, 0, .03), .024, 0x1c1e20, .022)
        m.tube([(0, 0, .02), (.006, 0, .07), (.018, 0, .115), (.034, 0, .15)], [.021, .023, .024, .026], c, 12)
        m.box((.055, .058, .04), (.045, 0, .172), c, (0, .35, 0), .012)
        m.cyl((.030, .014, .188), (.026, .014, .202), .008, 0x8c1b14, n=10)
        m.cyl((.038, -.014, .188), (.034, -.014, .200), .007, 0x565c5e, n=10)
        m.cyl((.060, 0, .180), (.058, 0, .192), .008, 0x2f3335, n=10)
        for k in range(3):
            m.cyl((0, 0, -.085 + k * .018), (0, 0, -.077 + k * .018), .0255, 0x9aa1a4, n=14)
        m.box((.02, .012, .03), (.046, 0, .10), 0x2f3335, bevel=.004)
    moving('stick', (1.93, -.335, 1.99), grip)
    def coll(m):
        m.tube([(-.10, 0, -.06), (.02, 0, 0), (.09, 0, .025)], .017, 0x1c1e20, 10)
        m.box((.13, .055, .05), (.14, 0, .045), 0x121314, (0, -.25, 0), .014)
        for i in range(3):
            m.cyl((.11 + i * .028, .010, .066 + i * .007), (.11 + i * .028, .010, .078 + i * .007), .007, (0x565c5e, 0x8c1b14, 0x565c5e)[i], n=10)
    moving('collective', (1.80, .335, 1.99), coll)
    # mission grips under the displays
    for s in (1, -1):
        P.cyl((CX - .03, s * .24, 1.86), (CX - .13, s * .235, 1.93), .017, 0x1c1e20)
        P.box((.05, .05, .10), (CX - .145, s * .234, 1.955), 0x121314, (0, -.5, 0), .014)
        P.cyl((CX - .175, s * .234, 1.995), (CX - .183, s * .234, 2.008), .008, 0x8c1b14 if s > 0 else 0x565c5e, n=10)
    for s, n in ((.12, 'pedal_L'), (-.12, 'pedal_R')):
        moving(n, (2.42, s, 1.60), lambda m: (m.box((.02, .11, .15), (0, 0, 0), 0x3e4446, (0, .5, 0), .006), m.cyl((.0, 0, -.06), (.10, 0, -.16), .012, 0x2b2f31)))
    seat(1.36, 0, 1.80, 0x1f2123, .42, .56)
    # co-pilot/gunner ahead, with seat, armour and hood
    seat(2.62, 0, 1.52, 0x1f2123, .42, .58)
    torso((2.72, 0, 2.10)); helmet((2.735, 0, 2.235))
    P.box((.16, .30, .20), (2.50, 0, 2.02), 0x1a1c1e, bevel=.02)
    P.box((.05, .10, .10), (2.50, .0, 2.17), 0x24282a, bevel=.012)
    hood(P, [(3.74, .25, 2.02, 1.72, .09), (3.62, .32, 2.045, 1.74, .10), (3.42, .325, 2.035, 1.80, .10), (3.38, .32, 2.02, 1.86, .09)], .014, 0x141617)
    P.box((.03, .60, .32), (3.56, 0, 1.86), BLK)
    for s in (1, -1):
        P.box((.80, .13, .28), (3.10, s * .335, 1.60), 0x1c1f20, bevel=.008)
    # canopy furniture: release box with red handles, cables, grab handles, compass
    P.box((.15, .030, .07), (2.22, .392, 2.185), 0x141617, bevel=.008)
    for x in (2.18, 2.26):
        P.box((.030, .022, .030), (x, .372, 2.19), RED, bevel=.006)
    P.box((.05, .055, .05), (2.95, -.0, 2.555), 0x141617, bevel=.012)
    on(None)
    return hull, (1.50, 0, 2.455), (1, 0, -.17)


def venom():
    pale = lambda c: 0x8b9497 if c.z > 1.28 and c.x > 1.6 else 0x24282a
    hull = shell(['fuselage', 'door_divider_L', 'door_divider_R', 'wiper_L', 'wiper_R', 'wiper_arm_L', 'wiper_arm_R', 'nose_aerial'], lambda c: c.x > .9 and c.z > .60, pale)
    EY = -.55
    P.box((2.6, 2.0, .03), (2.2, 0, .74), 0x1b1d1e)
    P.box((.03, 1.9, .55), (3.42, 0, 1.0), 0x141617)
    CX = 3.10
    # panel body, stepped as in the real one, with the caution strip in the coaming
    P.box((.22, 1.02, .42), (CX + .13, 0, 1.42), BLK, bevel=.012)
    for s in (1, -1):
        P.box((.22, .34, .30), (CX + .13, s * .62, 1.48), BLK, bevel=.012)
        P.box((.20, .10, .20), (CX + .13, s * .80, 1.47), BLK, bevel=.03)
    P.box((.34, 1.36, .035), (CX + .11, 0, 1.655), 0x121415, bevel=.012)
    P.box((.32, 1.56, .025), (CX + .14, 0, 1.632), 0x121415, bevel=.010)
    P.box((.16, .22, .05), (CX + .01, 0, 1.675), 0x181a1c, bevel=.018)
    M = plane((CX, 0, 1.44), (0, -1, 0), (.12, 0, 1))
    on(M)
    P.box((1.42, .36, .02), (0, .02, -.011), PAN, bevel=.004)
    for x, n in ((-.60, 'engine'), (-.36, 'map2'), (.36, 'flight'), (.60, 'map')):
        screen(n, .196, .168, x, .030, .019, 6)
    P.box((1.36, .042, .020), (0, .168, .010), 0x26292b, bevel=.004)
    label('caution', .60, .034, -.36, .168, .0212); label('caution', .60, .034, .36, .168, .0212)
    label('annun', .20, .080, 0, .090)
    for i in range(18):
        P.box((.026, .019, .006), (-.0833 + i % 6 * .0333, .090 + .0267 - i // 6 * .0267, .004), 0x2e3234, bevel=.002)
    screen('horizon', .107, .107, -.078, -.040, .016, 4); screen('weapons', .107, .107, .078, -.040, .016, 4)
    for sx in (-1, 1):
        for k in (-1, 1):
            knob(sx * .235 , .02 + k * .05, 0, .007)
    on(None)
    for s in (1, -1):                       # eyeball air vents
        for y, z, x in ((.80, 1.47, CX + .02), (.47, 1.235, CX - .005)):
            P.cyl((x + .06, s * y, z), (x - .015, s * y, z), .044, 0x141617, .040, 20)
            P.ball((x - .012, s * y, z), .031, 0x08090a, 14)
    # twin keyboards, sloping down to the pedestal
    on(plane((2.985, 0, 1.165), (0, -1, 0), (.80, 0, .62)))
    P.box((.42, .19, .05), (0, 0, -.026), 0x1c1f20, bevel=.008)
    label('cdu', .195, .135, -.102, -.018); label('cdu', .195, .135, .102, -.018)
    for sx in (-.102, .102):
        for i in range(7):
            for j in range(8):
                P.box((.0165, .0115, .004), (sx - .0835 + j * .0239, .0376 - i * .0184, .0008), 0x25282a, bevel=.0012)
    for x in (-.13, -.07, .07, .13):
        toggle(x, .072)
    on(None)
    # pedestal
    P.box((.80, .40, .28), (2.55, 0, .89), 0x1b1e1f, bevel=.01)
    for y in (-.095, .095):                 # padded hand rests
        P.box((.10, .165, .055), (2.865, y, 1.055), 0x26292b, (0, .25, 0), .024)
    on(plane((2.50, 0, 1.032), (0, -1, 0), (1, 0, .0)))
    label('pedestal', .36, .60)
    for i in range(13):
        S.cyl((-.155 + i * .0258, .275, 0), (-.155 + i * .0258, .283, .022), .0062, 0x15171a, .0078, 10)
    controls(.32, .46, 8, 9, 'ttkbb')
    for x, y in ((-.045, -.02), (.10, .06), (.045, .06)):
        P.box((.020, .046, .022), (x, y, .012), RED, bevel=.004)
    L.quad((-.075, -.052, .0022), (.060, 0, 0), (0, .064, 0), uvs('stripes'))
    on(None)
    # seats, controls and pedals for both pilots
    for y in (EY, -EY):
        seat(2.09, y, 1.06, 0x2c7a58, .47, .66)
        for s in (.13, -.13):
            if y > 0:
                P.box((.02, .12, .13), (3.22, y + s, .98), 0x33383a, (0, .5, 0), .006)
        P.tube([(3.30, y, .90), (3.05, y, .82), (2.9, y, .80)], .018, 0x222527, 8)
    def cyc(m, g=0x1f8f5c):
        m.tube([(.02, 0, 0), (.03, 0, .16), (.07, 0, .30), (.05, 0, .42), (0, 0, .47)], .019, 0x222527, 10)
        m.tube([(0, 0, .46), (-.006, 0, .52), (.004, 0, .575)], [.022, .025, .026], g, 12)
        m.box((.055, .06, .045), (.012, 0, .60), g, (0, .3, 0), .012)
        m.cyl((-.012, .012, .612), (-.022, .012, .628), .008, 0xa3201a, n=10)
        m.cyl((-.006, -.015, .614), (-.016, -.015, .628), .007, 0x5b6163, n=10)
        m.cyl((.016, 0, .622), (.010, 0, .640), .008, 0xa3201a, n=10)
        for k in range(3):
            m.cyl((-.001, 0, .452 + k * .012), (-.001, 0, .457 + k * .012), .0245, 0x9aa1a4, n=14)
    moving('stick', (2.62, EY, .78), cyc)
    moving('stick2', (2.62, -EY, .78), cyc)
    def coll(m, g=0x1f8f5c):
        m.tube([(0, 0, 0), (.22, 0, .05), (.42, 0, .13)], .020, 0x1c1e20, 12)
        m.cyl((.28, 0, .073), (.40, 0, .121), .025, 0x101112, n=16)
        m.box((.085, .085, .05), (.45, 0, .150), g, (0, -.3, 0), .014)
        for i, (dx, dy, c) in enumerate(((-.02, .02, 0x15181a), (.012, .02, 0xa3201a), (-.02, -.018, 0x5b6163), (.012, -.018, 0x15181a))):
            m.cyl((.447 + dx, dy, .172 + dx * .3), (.440 + dx, dy, .190 + dx * .3), .009, c, n=10)
    moving('collective', (2.12, EY + .30, .98), coll)
    P.T = Matrix.Translation((2.12, -EY + .30, .98)); coll(P); on(None)
    for s, n in ((.13, 'pedal_L'), (-.13, 'pedal_R')):
        moving(n, (3.20, EY + s, .98), lambda m: (m.box((.02, .12, .13), (0, 0, 0), 0x33383a, (0, .5, 0), .006), m.cyl((0, 0, -.05), (.06, 0, -.17), .012, 0x2b2f31)))
    torso((2.20, -EY, 1.72)); helmet((2.225, -EY, 1.86))
    for s in (1, -1):
        P.tube([(2.20, -EY + s * .19, 1.60), (2.30, -EY + s * .25, 1.40), (2.56, -EY + s * (.10 if s < 0 else .20), 1.33 - (.0 if s < 0 else .12))], [.058, .050, .036], 0x555a40, 10)
        P.tube([(2.25, -EY + s * .10, 1.17), (2.66, -EY + s * .14, 1.22), (2.90, -EY + s * .13, .92)], [.085, .070, .055], 0x555a40, 10)
    # overhead console
    P.box((.95, .56, .05), (2.20, 0, 2.31), 0x3a3e3e, (0, .03, 0), .012)
    on(plane((2.40, 0, 2.283), (0, -1, 0), (-1, 0, -.03)))
    label('overhead', .46, .33)
    controls(.42, .28, 11, 6, 'tttkg')
    on(None)
    P.box((.04, .50, .06), (2.70, 0, 2.27), 0x2c3032, bevel=.01)
    for s in (1, -1):
        P.cyl((2.66, s * .30, 2.24), (2.72, s * .30, 2.22), .030, 0x141617, .034, 16)
        P.tube([(3.02, s * .955, 1.50), (2.985, s * .985, 1.58), (2.95, s * .985, 1.70), (2.94, s * .965, 1.77)], .009, YEL if s < 0 else 0x24282a, 8)
    P.box((.05, .10, .05), (3.14, 0, 1.735), 0x141617, bevel=.014)         # standby compass
    return hull, (2.28, EY, 1.875), (1, 0, -.18)


def as350():
    # After photographs of a police AS350 B3: wide black panel under a curved hood, big map display on the left, two engine displays
    # and a radio in the middle, round dials and two flight displays in front of the pilot on the right, radio console, green roof windows.
    SKIN.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.115, .122, .128, 1)
    hull = shell(['fuselage', 'frame'], lambda c: c.x > .05)
    hull[0].data.flip_normals()             # only the inside is seen; facing inwards it takes clean shadows
    EY, LIN, TRIM = -.40, 0x4b5154, 0x25282a
    P.box((2.0, 1.12, .03), (1.15, 0, .765), 0x3c4143); P.box((.60, .74, .03), (2.42, 0, .83), 0x3c4143)
    P.box((.04, 1.50, 1.30), (.12, 0, 1.45), LIN)
    # panel: P (panel plane) is tilted back a little; the shape is wide at the top and cut in below
    CX = 2.45
    HW = .53
    face = [(-HW + .13, .185), (HW - .13, .185), (HW - .03, .145), (HW, .08), (HW - .015, -.10), (HW - .10, -.185), (-HW + .10, -.185), (-HW + .015, -.10), (-HW, .08), (-HW + .03, .145)]
    M = plane((CX, 0, 1.245), (0, -1, 0), (.17, 0, 1))
    on(M)
    n = len(face)
    P.raw([(x, y, z) for z in (0, -.10) for x, y in face], [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)], 0x1a1c1e)
    hoodrim = [(-HW - .035, -.12), (-HW - .045, .06), (-HW + .01, .165), (-HW + .16, .205), (-.18, .222), (.18, .222), (HW - .16, .205), (HW - .01, .165), (HW + .045, .06), (HW + .035, -.12)]
    fine = []
    for a_, b, c_, d in zip([hoodrim[0]] + hoodrim, hoodrim, hoodrim[1:], hoodrim[2:] + [hoodrim[-1]]):
        for k in range(5):
            t = k / 5
            fine.append(tuple(.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - v) * t * t + (3 * q - p - 3 * r + v) * t ** 3) for p, q, r, v in zip(a_, b, c_, d)))
    fine.append(hoodrim[-1])
    ring = lambda z, k, dy=0: [Vector((x * k, (y + .12) * k - .12 + dy, z)) for x, y in fine]
    P.loft([ring(-.06, .965), ring(.075, .965, -.004), ring(.085, .985), ring(.075, 1.0), ring(-.02, 1.012), ring(-.24, .93, -.03)], 0x111314, close=False)
    # left: large mission display with its row of knobs
    screen('map2', .235, .190, -.315, .000, .016, 0)
    for k in range(6):
        knob(-.40 + k * .034, -.128, .002, .0075, .012)
    P.box((.27, .002, .012), (-.315, .121, .001), 0x6d7376)
    P.cyl((-.315, .143, 0), (-.315, .143, .006), .017, 0x0b0c0d, n=20); guard(-.255, .143)
    # middle: two engine displays, then the green radio-navigation set
    P.box((.155, .325, .006), (-.075, -.010, -.0015), 0x121415, bevel=.002)
    screen('fli', .092, .078, -.085, .088, .010, 0); screen('engine', .092, .078, -.085, -.012, .010, 0); screen('gps', .100, .052, -.082, -.104, .012, 0)
    for k in range(5):
        P.box((.013, .016, .005), (-.018, .118 - k * .034, .008), 0x2e3234, bevel=.0015)
    # right: airspeed, altimeter and climb dials, warning lights, then map and flight display side by side
    screen('asi', .066, .066, .055, .098, .006, 0); screen('alt', .066, .066, .138, .098, .006, 0); screen('vsi', .050, .050, .048, .020, .006, 0)
    screen('map', .115, .135, .175, -.045, .012, 5); screen('flight', .135, .135, .318, -.045, .012, 5)
    for k in range(4):
        for m_, col in ((0, 0xd49a1e), (1, 0xb3261c)):
            P.box((.017, .008, .003), (.235 + k * .023 + m_ * .112 * (k < 2), .108 - (k % 2) * .014, .002), col if k < 3 else 0x3a2f18)
    S.cyl((.40, .055, 0), (.40, .055, .010), .008, 0xc4241a, n=12)
    for k in range(9):
        toggle(.115 + k * .030, -.150)
    for x, y in ((-HW + .035, .115), (HW - .035, .115), (-HW + .05, -.09), (HW - .05, -.09), (0.0, -.170), (-.16, -.170)):
        P.cyl((x, y, 0), (x, y, .003), .006, 0x5b6163, n=8)
    on(None)
    # console under the panel: warning and switch rows, two green radios, intercom; then flat between the seats
    P.box((.16, .215, .34), (CX - .02, .078 - .078, .93), 0x17191b, bevel=.012)
    on(plane((CX - .105, 0, .955), (0, -1, 0), (.42, 0, 1)))
    P.box((.205, .30, .03), (0, 0, -.018), 0x1d2022, bevel=.004)
    for k in range(6):
        P.box((.022, .012, .004), (-.070 + k * .028, .128, .002), 0xa3201a if k == 0 else 0x3a3f41, bevel=.001)
    for k in range(8):
        toggle(-.075 + k * .0215, .092)
    for k in range(4):
        knob(-.066 + k * .044, .056, 0, .010, .014)
    screen('com', .098, .026, .0, .008, .010, 0); screen('nav', .098, .026, .0, -.046, .010, 0)
    for y in (.008, -.046):
        for s in (-1, 1):
            knob(s * .080, y, 0, .011, .016)
    label('radio', .17, .055, 0, -.108)
    on(None)
    P.box((.74, .20, .10), (1.92, 0, .83), 0x1b1e1f, bevel=.015)
    on(plane((1.86, 0, .881), (0, -1, 0), (1, 0, 0)))
    label('cdu', .13, .10, 0, .20); controls(.15, .10, 4, 2, 'tk')
    for x in (-.05, .05):
        guard(x, -.16)
    on(None)
    # seats with a grey hard back, as in the cabin photograph
    for y in (EY, -EY):
        seat(1.36, y, .99, 0x1f2224, .46, .62, shell=0x55595b)
    P.box((.44, 1.42, .10), (.52, 0, .99), 0x1f2224, bevel=.03)
    def cyc(m, s=1):                        # the stick comes up beside the seat and curves over the knees
        m.tube([(.10, 0, 0), (.13, 0, .12), (.10, 0, .24), (.02, 0, .315), (-.03, 0, .36)], .016, 0x101213, 12)
        m.tube([(-.03, 0, .35), (-.045, 0, .41), (-.035, 0, .465)], [.021, .024, .025], 0x0c0d0e, 14)
        m.box((.052, .062, .040), (-.030, 0, .488), 0x0c0d0e, (0, .3, 0), .012)
        for dx, dy, c in ((-.056, .018, 0xc4243a), (-.056, -.018, 0xc4243a), (-.046, 0, 0x9aa0a2), (-.052, .0, 0x33383b)):
            m.cyl((dx + .012, dy, .497 + (.014 if dy == 0 else 0)), (dx - .004, dy, .507 + (.014 if dy == 0 else 0)), .0075, c, n=10)
    moving('stick', (1.92, EY, .78), cyc)
    P.T = Matrix.Translation((1.92, -EY, .78)); cyc(P); on(None)
    def coll(m):
        m.tube([(0, 0, 0), (.24, 0, .06), (.44, 0, .14)], .017, 0x1c1e20, 12); m.cyl((.32, 0, .092), (.43, 0, .136), .023, 0x101112, n=16)
        m.box((.075, .07, .045), (.475, 0, .158), 0x121314, (0, -.3, 0), .012)
        for i, (dx, dy, c) in enumerate(((-.016, .016, 0x5b6163), (.012, .016, 0xa3201a), (-.016, -.016, 0x5b6163))):
            m.cyl((.470 + dx, dy, .178 + dx * .3), (.464 + dx, dy, .194 + dx * .3), .008, c, n=10)
    moving('collective', (1.30, EY + .28, .90), coll)
    for y in (EY + .08, -EY - .08):
        for s, nme in ((.085, 'pedal_L'), (-.085, 'pedal_R')):
            def ped(m):                     # hanging tube with a round foot bar
                m.tube([(.03, 0, .14), (.02, 0, .04), (-.015, 0, -.02)], .013, 0x8d9396, 10); m.cyl((-.02, -.05, -.03), (-.02, .05, -.03), .015, 0x1b1d1e, n=12); m.box((.05, .075, .012), (0, 0, -.045), 0x5d6366, bevel=.004)
            if y == EY + .08:
                moving(nme, (2.46, y + s, .93), ped)
            else:
                P.T = Matrix.Translation((2.46, y + s, .93)); ped(P); on(None)
    # roof: green windows, breaker panel in the middle, levers, headset leads, compass on the windscreen post
    ow = bpy.data.objects.get('skylight_glass')
    if ow:
        me = ow.data.copy(); me.materials.clear(); me.materials.append(material('sightglass_green', .1, 0, vcol=False, alpha=.42, color=(.0, .30, .22, 1)))
        sky = bpy.data.objects.new('sky_glass', me); bpy.context.scene.collection.objects.link(sky); nodes.append(sky)
    P.box((.40, .25, .055), (1.62, 0, 2.205), 0x17191a, (0, .06, 0), .012)
    on(plane((1.60, 0, 2.172), (0, -1, 0), (1, 0, -.06)))
    P.T = P.T @ Matrix.Rotation(math.pi, 4, 'Y'); S.T = P.T
    for i in range(7):
        for k in range(6):
            P.cyl((-.096 + i * .032, -.13 + k * .046, -.002), (-.096 + i * .032, -.13 + k * .046, .010), .0085, 0x4c5255, .007, 10)
    on(None)
    for y, c in ((-.045, 0xa3201a), (0, 0xc99a16), (.045, 0x0d0e0f)):
        P.tube([(1.84, y, 2.165), (1.90, y, 2.09)], .006, 0x9aa0a2, 6); P.ball((1.905, y, 2.082), .013, c, 10)
    for sg in (1, -1):
        P.tube([(1.46, sg * .16, 2.20), (1.42, sg * .20, 2.02), (1.36, sg * .24, 1.90), (1.32, sg * .27, 2.02)], .006, 0x0c0d0e, 6)
    P.box((.05, .075, .065), (2.16, 0, 1.955), 0x0d0e0f, bevel=.012); P.cyl((2.13, 0, 1.955), (2.132, 0, 1.955), .024, 0x2d3336, n=16)
    # door sills, arm rests and handles
    for s in (1, -1):
        P.box((.42, .035, .055), (1.78, s * .815, 1.395), TRIM, bevel=.012); P.box((.60, .035, .055), (.98, s * .845, 1.395), TRIM, bevel=.012)
        P.tube([(1.90, s * .79, 1.40), (1.86, s * .765, 1.37), (1.72, s * .765, 1.37), (1.68, s * .79, 1.40)], .010, 0x0e0f10, 8)
    return hull, (1.60, EY, 1.80), (1, .12, -.26)


FIT = Vector((.38, 0, -.17))                # Mi-17: everything inside is built round the old nose, then moved to the new windscreen


def mi17_fit(parts):
    """Moves the inside forward and trims whatever would stick out through the hull."""
    from mathutils.bvhtree import BVHTree
    h = next(o for o in hull if o.name == 'shell_fuselage')
    tree = BVHTree.FromPolygons([h.matrix_world @ v.co for v in h.data.vertices], [tuple(q.vertices) for q in h.data.polygons])
    for o in list(parts) + list(nodes):
        if o.location.length > 1e-6:
            o.location += FIT; continue
        o.data.transform(Matrix.Translation(FIT))
        if o not in parts:
            continue
        n = 0
        for v in o.data.vertices:
            p = v.co; s = 1 if p.y > 0 else -1
            if p.z > 1.45 or abs(p.y) < .05:
                continue
            q = tree.ray_cast(Vector((p.x, 0, p.z)), Vector((0, s, 0)), 1.6)[0]
            if q and abs(q.y) - .025 < abs(p.y):
                p.y = s * (abs(q.y) - .025); n += 1
        print('trimmed', o.name, n)
    bpy.context.view_layer.update()


def mi17():
    # After two photographs of the flight deck: turquoise panels of round dials left and right, each with a black side hood, a frame
    # with a view down between them, a sloping console in the middle, and a wide turquoise roof panel. The pilot sits on the left.
    SKIN.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.155, .18, .19, 1)
    for n, q in (('fuselage', 'fuselage_old'), ('fuselage_seat', 'fuselage')):        # the version of the nose with panes below
        bpy.data.objects[n].name = q
    hull = shell(['fuselage', 'frame_seat'], lambda c: c.x > 2.40)
    hull[0].data.flip_normals()
    TEAL, TEAL2, FLOOR, WALL, HOOD, EY = 0x2aa396, 0x1c7d73, 0x6f7a86, 0x707b80, 0x141617, .56
    for k in range(19):                     # in strips, so that each can be cut to the width of the hull
        P.box((.1, 2.05, .03), (2.50 + k * .1, 0, .985), FLOOR)
    P.box((.05, 2.3, 2.0), (2.46, 0, 1.80), WALL)
    P.box((.03, .70, 1.62), (2.50, 0, 1.80), 0x59646a, bevel=.01)
    for k in range(9):
        P.box((.012, 1.5, .004), (3.0 + k * .13, 0, 1.002), 0x616b76)
    PX, ZC = 4.20, 1.585
    def face(s):                            # outline of one panel; s = 1: left panel. x grows to the reader's right, away from the middle for s = -1
        o = [(-.245, .225), (.225, .225), (.245, .205), (.245, -.215), (.225, -.235), (-.10, -.235), (-.245, -.06)]
        return o if s > 0 else [(-x, y) for x, y in reversed(o)]
    for s in (1, -1):
        M = plane((PX, s * EY, ZC), (0, -1, 0), (.16, 0, 1))
        on(M)
        o = face(s); n = len(o)
        P.raw([(x, y, z) for z in (0, -.09) for x, y in o], [tuple(range(n)), tuple(range(n, 2 * n))[::-1]] + [(k, n + k, n + (k + 1) % n, (k + 1) % n) for k in range(n)], TEAL)
        # hood: a black band over the top that drops down the outer side
        h = [(.250, .236), (.24, .262), (-.27, .262), (-.44, .235), (-.475, .19), (-.40, -.12), (-.27, -.20)]
        h = [(s * x, y) for x, y in h]
        P.loft([[Vector((x * k, y * k + dy, z)) for x, y in h] for z, k, dy in ((-.12, .97, 0), (.10, 1.0, 0), (.125, 1.012, 0), (.125, .985, 0), (.09, .97, 0), (-.05, .955, 0))], HOOD, close=False)
        P.raw([(s * x, y, -.02) for x, y in ((-.245, .235), (-.44, .225), (-.462, .185), (-.39, -.12), (-.27, -.19), (-.10, -.235), (-.245, -.06))], [(0, 1, 2, 3, 4, 6), (4, 5, 6)], HOOD)
        # six live dials round the big horizon; smaller fixed ones between
        t = '' if s > 0 else '2'
        for name, x, y, d in (('asi', -.165, .150, .088), ('vsi', -.055, .150, .088), ('alt', .165, .150, .098), ('mihor', .035, .005, .150), ('hsi', .035, -.155, .112), ('nr', .175, .010, .092)):
            x *= s if name in ('asi', 'alt', 'vsi', 'nr') else 1
            gauge(name + t, d, x if name not in ('mihor', 'hsi') else s * .035, y)
        for x, y, r_ in ((-.185, .035, .032), (-.115, .055, .028), (.060, .150, .034), (-.105, -.025, .030), (-.085, -.120, .034), (.150, -.090, .030), (.205, -.150, .026), (.140, -.175, .028)):
            x *= s
            S.cyl((x, y, 0), (x, y, .010), r_, 0x0d0f10, r_ * .96, 22); P.cyl((x, y, .010), (x, y, .011), r_ * .84, 0x1b1e1f, n=20)
            q = rnd.uniform(-2.2, 2.2)
            P.box((.003, r_ * .74, .001), (x + math.sin(q) * r_ * .3, y + math.cos(q) * r_ * .3, .012), 0xf0f0e6, (0, 0, -q))
            for i in range(9):
                q = -2.3 + i * .575
                P.box((.0022, r_ * .18, .001), (x + math.sin(q) * r_ * .70, y + math.cos(q) * r_ * .70, .0115), 0xe6e6dc, (0, 0, -q))
        for x, y in ((-.225, .207), (.225, .207), (.225, -.215), (-.09, -.218), (0, .207)):
            P.cyl((s * x, y, 0), (s * x, y, .003), .006, 0x59696a, n=8)
        for k in range(4):
            toggle(s * (-.02 + k * .028) + s * .16, -.218)
        on(None)
        P.tube([(PX + .05, s * (EY - .02), 1.36), (PX + .02, s * (EY + .02), 1.18), (PX - .02, s * (EY + .06), 1.0)], .022, 0x23282a, 8)       # foot of the panel
    # frame between the panels, with a curved top bar, and the two black posts down to the console
    P.tube([(PX + .04, .275, 1.79), (PX + .04, .22, 1.815), (PX + .04, 0, 1.835), (PX + .04, -.22, 1.815), (PX + .04, -.275, 1.79)], .017, 0xc9cbc0, 10)
    for s in (1, -1):
        P.tube([(PX + .02, s * .285, 1.80), (PX + .01, s * .285, 1.42), (PX - .06, s * .235, 1.30), (PX - .12, s * .225, 1.0)], .017, 0x1a1d1f, 8)
    P.box((.02, .50, .016), (PX + .04, 0, 1.545), 0x3c4448, bevel=.004)
    P.box((.03, .13, .10), (PX - .02, 0, 1.445), 0x101213, (0, -.25, 0), .008); on(plane((PX - .038, 0, 1.445), (0, -1, 0), (.25, 0, 1))); label('placard', .10, .05); on(None)
    # middle console: gauges on the upright part, radios on the slope
    P.box((.30, .40, .40), (PX - .10, 0, 1.17), TEAL2, bevel=.015)
    M = plane((PX - .295, 0, 1.30), (0, -1, 0), (.35, 0, 1))
    on(M)
    P.box((.41, .17, .03), (0, .01, -.016), TEAL, bevel=.006)
    for k, nme in enumerate(('ng', 'egt', 'trq', 'fuel')):
        gauge(nme, .078, -.144 + k * .096, .025)
    for k in range(8):
        P.box((.030, .012, .005), (-.145 + k * .041, -.050, .003), (0xb3261c, 0xd49a1e, 0x2f9a4a, 0x3a3f41)[k % 4], bevel=.0015)
    M = plane((PX - .43, 0, 1.165), (0, -1, 0), (1, 0, .42))
    on(M)
    P.box((.41, .40, .10), (0, 0, -.052), TEAL, bevel=.01)
    for x, y, w, h, m_ in ((-.105, .135, .17, .085, 'kt'), (.075, .135, .11, .085, 'tb'), (.160, .06, .06, .22, 'gt'), (-.105, .03, .17, .09, 'kk'), (.065, .03, .09, .09, 'kt'), (-.03, -.085, .30, .085, 'ktb'), (.02, -.170, .32, .035, 't')):
        P.box((w, h, .008), (x, y, .002), 0x151819, bevel=.002)
        P.T = M @ Matrix.Translation((x, y, .006)); S.T = L.T = P.T
        controls(w * .92, h * .9, max(2, int(w / .032)), max(1, int(h / .036)), m_)
        on(M)
    screen('com', .10, .026, -.11, .183, .006, 0)
    on(None)
    # roof: three turquoise panels full of black switch plates, tilted towards the pilots
    def roofpanel(at, ru, up, w, h, blocks):
        M = plane(at, ru, up)
        on(M)
        P.box((w, h, .05), (0, 0, -.026), TEAL, bevel=.010)
        for x, y, bw, bh, m_ in blocks:
            P.box((bw, bh, .008), (x, y, .002), 0x141718, bevel=.002)
            P.T = M @ Matrix.Translation((x, y, .006)); S.T = L.T = P.T
            controls(bw * .93, bh * .92, max(2, int(bw / .030)), max(1, int(bh / .036)), m_)
            on(M)
        for i in range(7):
            for e in (-1, 1):
                P.cyl((-w / 2 + w * (i + .5) / 7, e * (h / 2 - .012), 0), (-w / 2 + w * (i + .5) / 7, e * (h / 2 - .012), .003), .005, 0x0e5a52, n=6)
        on(None)
    # seen from the seats: right is -y, "up" the panel is backwards and up
    roofpanel((3.63, 0, 2.565), (0, -1, 0), (-1, 0, .42), 1.02, .36, ((-.36, .07, .20, .13, 'tb'), (-.40, -.10, .11, .10, 'kt'), (-.27, -.08, .08, .16, 'gb'), (-.09, .10, .19, .10, 'b'), (-.09, -.03, .19, .10, 'gb'), (-.09, -.125, .19, .05, 't'), (.10, .08, .15, .13, 'tk'), (.10, -.075, .15, .14, 'gtg'), (.30, .07, .19, .15, 'kt'), (.28, -.10, .13, .10, 'tb'), (.42, -.09, .10, .13, 'kt')))
    roofpanel((3.24, 0, 2.70), (0, -1, 0), (-1, 0, .10), 1.05, .40, ((-.32, 0, .28, .28, 'tb'), (.03, .0, .36, .30, 'bbbt'), (.36, 0, .26, .28, 'kt')))
    for s in (1, -1):
        roofpanel((3.42, s * .70, 2.55), (.12, -1, .55 * s), (-1, 0, .30), .34, .50, ((-.07 * s, .10, .15, .18, 'tb'), (.08 * s, .10, .12, .16, 'kt'), (0, -.13, .27, .13, 'tk')))
    # fans, compass and lamps under the roof
    for y in (.20, -.20):
        P.tube([(3.98, y, 2.48), (3.97, y, 2.40)], .008, 0x15181a, 6); P.cyl((3.99, y, 2.36), (3.93, y, 2.35), .034, 0x1d2022, .026, 14)
        P.tube([(3.945 , y + .062 * math.cos(t), 2.355 + .062 * math.sin(t)) for t in (math.tau * i / 20 for i in range(21))], .0035, 0x32383a, 5)
        for k in range(3):
            t = k * math.tau / 3; P.box((.004, .024, .050), (3.945, y + .032 * math.sin(t), 2.355 + .032 * math.cos(t)), 0x474e50, (-t, .0, 0))
    P.box((.06, .085, .075), (4.22, 0, 2.30), 0x101213, bevel=.014); P.cyl((4.186, 0, 2.30), (4.188, 0, 2.30), .028, 0x2d3336, n=16); P.tube([(4.22, 0, 2.33), (4.16, 0, 2.46)], .007, 0x23282a, 6)
    for s in (1, -1):                       # padded posts beside the windscreen, sun visors
        P.box((.10, .34, .018), (3.82, s * .56, 2.545), 0x6b5a3a, (0, .35, 0), .006)
        P.box((.50, .05, .05), (3.35, s * 1.13, 1.80), 0x5d676c, bevel=.015); P.tube([(3.50, s * 1.10, 1.83), (3.45, s * 1.05, 1.90), (3.25, s * 1.05, 1.90), (3.20, s * 1.10, 1.83)], .011, 0x1a1d1f, 8)
        P.box((1.25, .09, .55), (3.15, s * 1.10, 1.25), WALL, (s * -.12, 0, 0), .02); P.box((.30, .05, .20), (3.65, s * 1.03, 1.35), 0x3a4246, bevel=.012)
        P.tube([(3.95, s * 1.05, 1.05), (3.60, s * 1.02, 1.08), (3.0, s * 1.02, 1.10)], .018, 0x353c40, 8)
        rivets([(2.7, s * 1.055, 1.50), (3.7, s * 1.055, 1.50)], 18)
    # seats: grey shells with the patterned yellow cushion
    for y in (EY, -EY):
        seat(3.14, y, 1.40, 0xa89343, .46, .66, shell=0x6d797e)
        P.box((.42, .40, .34), (3.34, y, 1.16), 0x4a5256, bevel=.02)
        for i in range(26):
            P.ball((3.17 + rnd.random() * .38, y + rnd.uniform(-.2, .2), 1.446 - .06 * 0), (.022, .016, .004), rnd.choice((0x7a6a28, 0xc9b56a, 0x8a7a36)), 7)
    P.box((.34, .32, .06), (2.95, 0, 1.34), 0x7a4a2e, bevel=.02)                                                          # flight engineer's folding seat
    # stick on a bent column, collective on the left of each seat, wide pedals
    def cyc(m):
        m.tube([(0, 0, 0), (-.01, 0, .18), (-.06, 0, .34), (-.10, 0, .44)], .017, 0x2a2f31, 12); m.tube([(-.098, 0, .43), (-.118, 0, .50), (-.112, 0, .565)], [.021, .025, .026], 0x0c0d0e, 14)
        m.box((.055, .066, .042), (-.106, 0, .588), 0x0c0d0e, (0, .3, 0), .012); m.box((.012, .014, .045), (-.080, 0, .535), 0x33383b, bevel=.004)
        for dx, dy, c in ((-.128, .018, 0xc4243a), (-.128, -.018, 0xd49a1e), (-.120, 0, 0x9aa0a2)):
            m.cyl((dx + .010, dy, .598), (dx - .004, dy, .612), .0078, c, n=10)
    moving('stick', (3.80, EY, 1.0), cyc); moving('stick2', (3.80, -EY, 1.0), cyc)
    def coll(m):
        m.tube([(0, 0, 0), (.20, 0, .08), (.40, 0, .19)], .018, 0x2a2f31, 12); m.cyl((.30, 0, .135), (.40, 0, .19), .027, 0x101112, n=16)
        m.box((.085, .075, .05), (.435, 0, .212), 0x16191a, (0, -.45, 0), .012)
        for dx, dy, c in ((-.014, .018, 0x5b6163), (.014, .018, 0xa3201a), (0, -.018, 0xd49a1e)):
            m.cyl((.430 + dx, dy, .232 + dx * .4), (.424 + dx, dy, .250 + dx * .4), .008, c, n=10)
    moving('collective', (3.08, EY + .33, 1.24), coll)
    P.T = Matrix.Translation((3.08, -EY + .33, 1.24)); coll(P); on(None)
    def ped(m):
        m.tube([(.03, 0, -.06), (.01, 0, .02), (0, 0, .08)], .014, 0x33393c, 8); m.box((.025, .11, .15), (0, 0, .10), 0x2b3033, (0, .45, 0), .008)
        for k in range(4):
            m.box((.006, .10, .010), (-.022 + k * .015 - .006, 0, .055 + k * .030), 0x6d7679, (0, .45, 0))
    for y in (EY, -EY):
        for s, nme in ((.12, 'pedal_L'), (-.12, 'pedal_R')):
            if y > 0:
                moving(nme, (4.16, y + s, 1.06), ped)
            else:
                P.T = Matrix.Translation((4.16, y + s, 1.06)); ped(P); on(None)
    return hull, (3.36 + FIT.x, EY, 2.16 + FIT.z), (1, -.16, -.24)


def mustang():
    X = lambda s: 3.4 - s
    GRN, DGR = 0x55683c, 0x3e4d2e
    sill = .455
    hw = lambda z: .445 * max(.2, 1 - abs((z + .05) / .66) ** 2.4) ** (1 / 2.4)       # fuselage half width here
    # side walls with stringers and rivets, floor, firewall, armour
    for s in (1, -1):
        rows = [[Vector((X(q), s * (hw(z) - .020), z)) for z in (-.40, -.25, -.1, .05, .2, .32, .40, sill)] for q in (3.12, 3.4, 3.7, 4.0, 4.4, 4.8, 5.25)]
        P.loft(rows, GRN, close=False)
        for z in (-.14, .06, .24):
            P.tube([(X(q), s * (hw(z) - .026), z) for q in (3.2, 4.2, 5.2)], .009, DGR, 6)
            rivets([(X(3.25), s * (hw(z + .03) - .024), z + .03), (X(5.1), s * (hw(z + .03) - .024), z + .03)], 40, .0035, 0x4a5b34)
        for q in (3.62, 4.05, 4.5, 4.95):
            P.tube([(X(q), s * (hw(z) - .026), z) for z in (-.3, -.1, .1, .3, .42)], .010, DGR, 6)
        P.box((2.1, .035, .022), (X(4.2), s * (hw(sill) - .012), sill + .012), 0x8d9296, bevel=.005)            # canopy rail
        P.tube([(X(3.72), s * (hw(sill) - .045), sill + .012), (X(5.2), s * (hw(sill) - .045), sill + .012)], .010, 0x15171a, 6)
    P.box((2.15, .835, .025), (X(4.2), 0, -.275), 0x6b4a2a)                                                      # plywood floor
    P.box((.02, .56, .86), (X(3.14), 0, .02), 0x1a1d17)
    P.box((.02, .74, .86), (X(5.22), 0, .04), GRN)
    # instrument panel: shape and positions from photographs. The faces are drawn live by the game.
    PX = X(3.50)
    PW, PH = .60, .385
    M = plane((PX, 0, .325), (0, -1, 0), (.10, 0, 1))
    on(M)
    out = [(-.30, -.13), (-.262, -.19), (.262, -.19), (.30, -.13), (.298, .035), (.225, .150), (.175, .19), (-.175, .19), (-.225, .150), (-.298, .035)]
    n = len(out)
    P.raw([(x * 1.02, y * 1.02, -.012) for x, y in out] + [(x * 1.02, y * 1.02, -.001) for x, y in out], [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], 0x141516)
    m = Mesh('scr_p51', SCREEN)
    m.T = M
    m.raw([(x, y, .0008) for x, y in out], [tuple(range(n))], uvs=[[(x / PW + .5, y / PH + .5) for x, y in out]])
    nodes.append(m.done(normals=False))
    G = {(-.168, .120): .046, (-.089, .121): .031, (.083, .121): .033, (.162, .121): .046, (-.232, .001): .045, (-.108, .004): .043, (.018, .000): .051, (.146, .034): .031,
         (.234, .001): .045, (.146, -.047): .031, (-.233, -.106): .045, (-.111, -.137): .043, (.017, -.137): .043, (.131, -.137): .040, (.230, -.107): .045}
    for (x, y), r in G.items():                 # raised rims
        pts = [(x + r * math.cos(t), y + r * math.sin(t), .004) for t in (i * math.tau / 28 for i in range(29))]
        P.tube(pts, .0042, 0x0b0c0d, 6)
        for sx in (-1, 1):
            for sy in (-1, 1):
                P.cyl((x + sx * r * .84, y + sy * r * .84, 0), (x + sx * r * .84, y + sy * r * .84, .003), .0035, 0x9a8a4a if r > .042 else 0x55595b, n=8)
    for x, y in ((-.108, -.052), (.074, -.056), (-.205, .082), (-.27, -.135)):
        knob(x, y, .002, .008, .014)
    # white-edged centre panel and lower switch panel
    for a_, b_ in (((-.168, .066), (.112, .066)), ((.112, .066), (.112, -.088))):
        P.box((abs(b_[0] - a_[0]) + .002, abs(b_[1] - a_[1]) + .002, .0012), ((a_[0] + b_[0]) / 2, (a_[1] + b_[1]) / 2, .0012), 0xb9bab4)
    on(plane((X(3.55), 0, .060), (0, -1, 0), (.06, 0, 1)))
    P.box((.36, .135, .02), (0, 0, -.011), 0x121314, bevel=.006)
    label('p51_switch', .34, .125)
    knob(-.120, .005, .001, .020, .020); P.box((.008, .034, .010), (-.120, .005, .026), 0x111213, (0, 0, .5), .002)
    for x, y in ((-.028, .036), (.028, .036), (-.028, -.022), (.028, -.022), (.092, -.022), (.142, -.022)):
        toggle(x, y)
    S.cyl((.092, .036, 0), (.092, .036, .010), .0085, 0x1f9a4a, .007, 12); S.cyl((.142, .036, 0), (.142, .036, .010), .0085, 0xa3201a, .007, 12)
    on(None)
    # coaming and the padded rail that frames the panel
    P.box((.36, .52, .012), (X(3.32), 0, .522), 0x101112, (0, -.03, 0), .004)
    P.tube([(X(3.86), .392, .12), (X(3.78), .372, .22), (X(3.66), .325, .36), (X(3.56), .245, .482), (X(3.52), .15, .548), (X(3.51), .05, .562), (X(3.51), -.05, .562), (X(3.52), -.15, .548), (X(3.56), -.245, .482), (X(3.66), -.325, .36), (X(3.78), -.372, .22), (X(3.86), -.392, .12)],
           .021, 0x17191a, 14)
    # K-14 gyro gunsight
    gx = X(3.46)
    P.box((.13, .125, .10), (gx, 0, .612), 0x1b1d1f, bevel=.018)
    P.ball((gx - .062, 0, .648), (.050, .074, .042), 0x1d1f21, 22)
    P.box((.02, .098, .036), (gx - .070, 0, .606), 0x24272a, bevel=.012)
    S.cyl((gx - .079, .026, .607), (gx - .083, .026, .607), .006, 0x9fa4a6, n=8); S.cyl((gx - .079, -.026, .607), (gx - .083, -.026, .607), .006, 0x9fa4a6, n=8)
    P.cyl((gx - .01, 0, .572), (gx - .01, 0, .545), .040, 0x8f9496, n=20)
    P.cyl((gx, .063, .612), (gx, .080, .612), .028, 0x101112, n=20)
    for s in (1, -1):
        P.box((.012, .006, .125), (gx - .006, s * .060, .718), 0x2a2d2f, (0, .0, 0), .002)
        P.cyl((gx - .006, s * .060, .665), (gx - .006, s * .072, .665), .008, 0x6c7274, n=10)
    gl = Mesh('sightglass', GLASSM)
    q = [(gx + .045, .056, .672), (gx + .045, -.056, .672), (gx - .035, -.056, .785), (gx - .035, .056, .785)]
    gl.raw(q, [(0, 1, 2, 3)])
    nodes.append(gl.done(normals=False))
    P.tube([q[2], q[3]], .0016, 0x9fb8b4, 5)
    # fluorescent lamps either side of the panel
    for s in (1, -1):
        A0, A1 = Vector((X(3.70), s * .300, .30)), Vector((X(3.80), s * .245, .235))
        P.cyl(A0, A1, .027, 0x17191a, n=18); P.cyl(A1, A1 + (A1 - A0).normalized() * .012, .031, 0x4a4e50, n=18)
        P.tube([A0, A0 + Vector((.05, s * .03, .03)), A0 + Vector((.10, s * .035, -.02)), (X(3.52), s * .33, .20)], .006, 0x0d0e0f, 6)
    # left side: throttle quadrant, trim wheels, flap lever
    P.box((.30, .085, .20), (X(4.02), .345, .15), 0x181a1b, bevel=.012)
    P.box((.24, .006, .16), (X(4.02), .300, .16), 0x212426, bevel=.002)
    for i, (dx, c, r) in enumerate(((.02, 0x8c1b14, .013), (-.03, 0x121314, .013))):       # mixture and propeller levers
        P.tube([(X(4.02) + dx, .315 + i * .018, .20), (X(4.02) + dx + .05, .312 + i * .018, .315)], .005, 0x8d9296, 6); P.ball((X(4.02) + dx + .052, .312 + i * .018, .325), r, c, 12)
    def thr(m):
        m.box((.012, .008, .16), (0, 0, .07), 0x8d9296, bevel=.002)
        m.cyl((0, .012, .155), (0, -.085, .155), .020, 0x111213, n=16)
        for k in range(7):
            m.cyl((0, -.008 - k * .011, .155), (0, -.012 - k * .011, .155), .0218, 0x1d1f21, n=16)
        m.cyl((0, -.085, .155), (0, -.092, .155), .012, 0xa3201a, n=12)
    moving('collective', (X(4.02), .298, .18), thr)
    P.box((.42, .13, .16), (X(4.30), .325, -.06), 0x1c1f1c, bevel=.01)
    P.cyl((X(4.22), .262, -.01), (X(4.22), .236, -.01), .078, 0x111213, n=30)                      # elevator trim wheel
    for i in range(15):
        t = i * math.tau / 15
        P.cyl((X(4.22) + .078 * math.cos(t), .262, -.01 + .078 * math.sin(t)), (X(4.22) + .078 * math.cos(t), .236, -.01 + .078 * math.sin(t)), .007, 0x111213, n=6)
    P.cyl((X(4.22), .236, -.01), (X(4.22), .232, -.01), .03, 0x8d9296, n=16)
    P.cyl((X(4.40), .33, .02), (X(4.40), .33, .045), .034, 0x111213, n=20); P.cyl((X(4.16), .355, .02), (X(4.16), .355, .04), .026, 0x111213, n=20)
    P.tube([(X(4.50), .285, -.02), (X(4.42), .272, .075)], .006, 0x8d9296, 6); P.box((.055, .016, .022), (X(4.41), .272, .085), 0x111213, (0, -.4, 0), .006)
    # right side: canopy crank, oxygen regulator and hose, electrical panel, radio
    P.cyl((X(4.10), -.372, .345), (X(4.10), -.332, .345), .050, 0x9aa0a2, n=26)
    P.cyl((X(4.10), -.332, .345), (X(4.10), -.318, .345), .030, 0x72806a, n=18)
    P.tube([(X(4.10), -.316, .345), (X(4.05), -.300, .385), (X(3.98), -.296, .425)], [.022, .017, .019], 0x72806a, 12, flat=.7)
    S.tube([(X(3.98), -.300, .428), (X(3.98), -.262, .430), (X(3.98), -.200, .428)], [.015, .020, .017], 0x0c0d0e, 14)
    P.cyl((X(3.78), -.355, .16), (X(3.80), -.285, .165), .060, 0x141617, .056, 24); S.cyl((X(3.80), -.285, .165), (X(3.802), -.280, .165), .042, 0x2b2f31, n=24)
    S.cyl((X(3.72), -.29, .235), (X(3.735), -.262, .238), .013, 0xa3201a, n=12)
    hose = [(X(3.84), -.29, .11), (X(3.90), -.255, .02), (X(4.05), -.245, -.10), (X(4.30), -.25, -.20), (X(4.62), -.25, -.24)]
    C = []
    for i in range(121):
        t = i / 120 * (len(hose) - 1); k = min(int(t), len(hose) - 2)
        C.append(Vector(hose[k]).lerp(Vector(hose[k + 1]), t - k))
    P.tube(C, [.017 + (.0025 if i % 2 else 0) for i in range(121)], 0x3f5a3c, 10)
    P.box((.42, .13, .20), (X(4.22), -.325, .03), 0x23291c, bevel=.01)
    on(plane((X(4.16), -.300, .150), (.0, -.80, .60), (1, 0, 0)))
    P.box((.17, .26, .02), (0, 0, -.011), 0x151718, bevel=.005)
    label('p51_elec', .16, .245)
    controls(.12, .10, 4, 3, 't'); toggle(-.04, -.085); toggle(.04, -.085); guard(0, -.09)
    S.cyl((.0, .085, 0), (0, .085, .006), .022, 0x2b2f31, n=22)
    on(plane((X(4.52), -.31, .115), (.0, -.8, .60), (1, 0, 0)))
    P.box((.16, .17, .03), (0, 0, -.016), 0x151718, bevel=.006); label('radio', .15, .072, 0, .03)
    for i in range(5):
        P.cyl((-.056 + i * .028, .034, 0), (-.056 + i * .028, .034, .008), .0075, 0xa3201a if i == 0 else 0x5b6163, n=10)
    knob(0, -.04, 0, .014, .016)
    on(None)
    L.quad((X(4.86), -(hw(.35) - .034), .335), (.24, 0, 0), (0, 0, .055), uvs('placard'))
    # control column and rudder pedals
    def stick(m):
        m.tube([(0, 0, 0), (.0, 0, .20), (-.03, 0, .30)], [.019, .017, .016], 0x6c7560, 12)
        m.tube([(-.03, 0, .29), (-.040, 0, .34), (-.034, 0, .39), (-.022, 0, .425)], [.018, .022, .020, .024], 0x101112, 14)
        m.ball((-.018, 0, .432), (.026, .026, .017), 0x101112, 14)
        m.box((.014, .010, .034), (-.010, 0, .385), 0x8c1b14, (0, .2, 0), .004)
        m.cyl((-.024, .012, .440), (-.026, .012, .450), .006, 0xa3201a, n=10)
    moving('stick', (X(3.98), 0, -.36), stick)
    for s, n in ((.16, 'pedal_L'), (-.16, 'pedal_R')):
        moving(n, (X(3.42), s, -.16), lambda m: (m.box((.018, .11, .17), (0, 0, 0), 0x7c8386, (0, .35, 0), .006), m.box((.004, .07, .02), (-.012, 0, .03), 0x33383a, (0, .35, 0)), m.cyl((0, 0, .06), (.03, 0, .20), .012, 0x4c5254)))
    # seat and head armour, seen when looking round
    P.box((.40, .42, .06), (X(4.52), 0, -.16), 0x4a5636, bevel=.02); P.box((.05, .40, .62), (X(4.78), 0, .16), 0x4a5636, (0, -.15, 0), .02)
    P.box((.012, .37, .36), (X(4.88), 0, .60), 0x4d5a3a, (0, -.10, 0), .004); P.box((.06, .21, .18), (X(4.845), 0, .72), 0x2a211a, bevel=.025)
    for s in (1, -1):
        P.tube([(X(4.74), s * .09, .50), (X(4.72), s * .10, .20), (X(4.56), s * .12, -.12)], .020, 0x8a8058, 6, flat=.2)
    return [], (X(4.27), 0, .775), (1, 0, -.12)


def words(t, x, y, h, c, z=.002):
    """Raised lettering, centred on x, y of the current plane."""
    cu = bpy.data.curves.new('t', 'FONT'); cu.body, cu.size, cu.align_x, cu.align_y, cu.offset, cu.resolution_u = t, h, 'CENTER', 'CENTER', .012 * h, 2
    o = bpy.data.objects.new('t', cu); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.update(); me = o.to_mesh()
    for q in me.polygons:
        P.raw([(x + me.vertices[k].co.x, y + me.vertices[k].co.y, z) for k in q.vertices], [tuple(range(len(q.vertices)))], c)
    bpy.data.objects.remove(o)


def pull(x, y, t, w=.112, h=.034):
    """Fire handle: pale plate in a yellow and black striped frame."""
    P.box((w, h, .014), (x, y, .010), 0xd9b51e, bevel=.002); n = 13
    for i in range(n):
        q = x - w / 2 + (i + .5) * w / n
        for v in (-1, 1):
            a, b, d = w / n * .28, y + v * h / 2, h * .20
            P.raw([(q - a - d * .4, b - v * d, .0176), (q + a - d * .4, b - v * d, .0176), (q + a + d * .4, b, .0176), (q - a + d * .4, b, .0176)], [(0, 1, 2, 3) if v < 0 else (3, 2, 1, 0)], 0x0b0b0b)
    P.box((w * .90, h * .58, .004), (x, y, .0175), 0xb4b5b0, bevel=.001); words(f'FIRE({t})PULL', x, y, .0135, 0x222222, .0200)


def a10():
    # After pictures of the A-10A/C cockpit: a thick bolted canopy frame, sight between two instruments, three fire handles, round dials, one display on the right
    X = lambda s: 7.85 - s
    LIN, PAN_, CON, FR, BLK_ = 0x43484a, 0x26292a, 0x1c1f20, 0x101213, 0x0a0b0b
    P.box((2.2, .92, .03), (X(3.95), 0, -.33), 0x2b2f31); P.box((.04, .94, .84), (X(4.99), 0, .06), LIN)
    for sg in (1, -1):
        P.loft([[Vector((X(s), sg * (.500 - .02 * abs(z - .1)), z)) for z in (-.34, -.1, .15, .34, .47)] for s in (2.95, 3.4, 4.0, 4.5, 5.0)], LIN, close=False)
        P.box((1.70, .07, .04), (X(4.20), sg * .487, .485), 0x1d2022, (0, -.06, 0), .012)
        P.box((1.35, .20, .36), (X(4.22), sg * .385, .0), CON, bevel=.015)
        on(plane((X(3.80), sg * .385, .181), (0, -1, 0), (1, 0, 0)))
        label('cdu' if sg < 0 else 'radio', .17, .12 if sg < 0 else .08); controls(.17, .10, 4, 2, 'tk')
        on(plane((X(4.12), sg * .385, .181), (0, -1, 0), (1, 0, 0)))
        P.box((.18, .24, .006), (0, 0, -.001), PAN_, bevel=.002); controls(.16, .20, 4, 4, 'ttk')
        on(plane((X(4.42), sg * .385, .181), (0, -1, 0), (1, 0, 0)))
        P.box((.18, .22, .006), (0, 0, -.001), PAN_, bevel=.002); controls(.16, .18, 3, 3, 'tkk'); guard(.05, .08)
        on(None)
    # canopy frame: broad black band, bolts along its rear edge
    half = [(.520, .38), (.500, .56), (.462, .76), (.400, .94), (.300, 1.085), (.185, 1.158), (0, 1.182)]
    out = half + [(-y, z) for y, z in half[-2::-1]]
    def inset(k):
        r = []
        for i, (y, z) in enumerate(out):
            a, b = Vector(out[max(0, i - 1)]), Vector(out[min(len(out) - 1, i + 1)]); t = (b - a).normalized(); r.append((y - t.y * k, z + t.x * k))
        return r
    w0, w1 = inset(.030), inset(.088)
    P.loft([[Vector((X(s), y, z)) for y, z in ring] for s, ring in ((3.34, out), (3.42, out), (3.425, w0), (3.40, w1), (3.30, w1), (3.29, w0), (3.34, out))], BLK_, close=False)
    m_ = inset(.014)
    for i in range(27):
        q = (i + .5) / 27 * (len(m_) - 1); k = int(q); f = q - k; y, z = (m_[k][0] + (m_[k + 1][0] - m_[k][0]) * f, m_[k][1] + (m_[k + 1][1] - m_[k][1]) * f)
        P.cyl((X(3.420), y, z), (X(3.428), y, z), .0135, 0x33383a, .011, 12); P.box((.002, .013, .003), (X(3.4285), y, z), 0x111313, (i * .7, 0, 0))
    P.box((.012, .10, .014), (X(3.408), -.02, 1.135), 0x6d7173, bevel=.003)
    # instrument panel
    M = plane((X(3.36), 0, .235), (0, -1, 0), (.10, 0, 1)); on(M)
    o2 = [(-.445, .10), (-.40, .20), (.40, .20), (.445, .10), (.445, -.16), (.36, -.27), (.20, -.27), (.16, -.38), (-.16, -.38), (-.20, -.27), (-.36, -.27), (-.445, -.16)]; n = len(o2)
    P.raw([(x, y, z) for z in (0, -.05) for x, y in o2], [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], 0x181b1c)
    def inst(name, x, y, d, f=1.0, screws=True):
        w = d + .022; P.box((w, w * f, .012), (x, y, .004), 0x2e3233, bevel=.004)
        P.cyl((x, y, .008), (x, y, .014), d * .52, 0x15181a, d * .50, 30, False)
        if screws:
            for a in (-1, 1):
                for b in (-1, 1):
                    P.cyl((x + a * (w / 2 - .008), y + b * (w * f / 2 - .008), .009), (x + a * (w / 2 - .008), y + b * (w * f / 2 - .008), .012), .0052, 0x85898a, .0042, 8)
        m = Mesh('scr_' + name, SCREEN); m.T = M; m.quad((x - d / 2, y - d * f / 2, .0125), (d, 0, 0), (0, d * f, 0), (0, 0, 1, 1)); nodes.append(m.done(normals=False))
    inst('rwr', -.150, .062, .092); inst('a10asi', -.150, -.055, .092); inst('adi', 0, -.045, .150); inst('hsi', 0, -.235, .140)
    inst('vvi', .142, .062, .092); inst('a10alt', .142, -.055, .092)
    inst('horizon', -.243, .020, .062); inst('clock', -.243, -.070, .062); inst('flaps', -.333, -.070, .062); inst('aoa', -.333, -.150, .062); inst('hyd', -.243, -.150, .062)
    screen('map', .142, .188, .285, -.055, .021, 5)
    screen('weapons', .150, .105, -.135, -.235, .010, 0); screen('eng4', .105, .105, .142, -.205, .010, 0)
    # caution keys above the horizon ball
    P.box((.176, .078, .012), (0, .088, .003), 0x303435, bevel=.003)
    for k in range(5):
        for q in (0, 1):
            x, y = -.066 + k * .027, .105 - q * .034
            P.box((.022, .022, .010), (x, y, .012), 0xa6a8a4 if (k + q) % 3 else 0x3d4143, bevel=.002); P.box((.014, .004, .001), (x, y, .0175), 0x202324)
    knob(.074, .105, .009, .009, .010); knob(.074, .071, .009, .009, .010)
    for x in (-.150, .142):
        P.box((.070, .018, .008), (x, .134, .004), 0x4a4f4c, bevel=.002); P.box((.058, .008, .002), (x, .134, .009), 0x101213)
    # sight and weapons switches on the left
    P.box((.112, .090, .010), (-.345, .030, .002), 0x1a1d1e, bevel=.003)
    for x, y, d, t in ((-.325, .055, .015, 'DLVRY'), (-.345, .008, .021, 'MODE')):
        P.cyl((x, y, .006), (x, y, .010), d * 1.35, 0x8f9391, n=24); P.cyl((x, y, .010), (x, y, .020), d, 0x33383a, d * .9, 20); P.box((d * 1.5, d * .35, .010), (x, y, .023), 0xa9adab, (0, 0, .8), .001); words(t, x, y + d + .010, .008, 0xc9cdc8, .0078)
    words('HUD', -.385, -.006, .012, 0xc9cdc8, .0078); toggle(-.385, .030, .006); toggle(-.300, .012, .006)
    P.box((.050, .016, .006), (-.243, .078, .004), 0x6d6a4c, bevel=.002)
    pull(.255, .085, 'R')
    P.cyl((-.405, -.03, 0), (-.405, -.03, .05), .008, 0x9aa0a2, n=10); P.cyl((-.405, -.03, .05), (-.405, -.03, .072), .020, 0xd8d8d2, n=20)      # landing gear lever
    for i in range(4):
        toggle(.225 + i * .032, -.215); knob(-.33 + i * .03, -.225, 0, .008, .012)
    # upper strip with the fire handles, between two angled wings
    U_ = plane((X(3.375), 0, .455), (0, -1, 0), (.05, 0, 1)); on(U_)
    P.box((.50, .070, .03), (0, 0, -.013), 0x1b1e1f, bevel=.004)
    pull(-.178, .008, 'L'); pull(0, .008, 'APU'); pull(.178, .008, 'R')
    for x in (-.089, .089):
        P.box((.056, .058, .030), (x, .010, .010), 0x2b2f31, bevel=.004)
    for sg in (1, -1):
        on(plane((X(3.40), sg * .322, .435), (.28 * sg, -1, 0), (.05, 0, 1)))
        pts = [(-.088, -.036), (.088, -.036), (.088, .042), (-.02, .036), (-.088, -.005)] if sg > 0 else [(-.088, -.036), (.088, -.036), (.088, -.005), (.02, .036), (-.088, .042)]
        P.raw([(x, y, z) for z in (.004, -.03) for x, y in pts], [(4, 3, 2, 1, 0), (5, 6, 7, 8, 9)] + [(i, (i + 1) % 5, 5 + (i + 1) % 5, 5 + i) for i in range(5)], 0x15191b)
        if sg > 0:
            P.cyl((.045, .002, .004), (.045, .002, .018), .024, 0xc3c7c4, .021, 28, False); P.cyl((.045, .002, .004), (.045, .002, .012), .013, 0xa8221a, .011, 20)
            for k, t in enumerate(('EXT', 'STORES', 'JETT')):
                words(t, -.022, .012 - k * .013, .0105, 0xb9bdb8, .0052)
        else:
            P.cyl((-.030, .002, .004), (-.030, .002, .010), .013, 0x7d8280, n=16); P.box((.030, .012, .016), (-.018, .006, .014), 0xc8564c, (0, 0, .5), .003)
            for k, t in enumerate(('FIRE', 'EXTING', 'DISCH')):
                words(t, .030, .014 - k * .013, .0105, 0xb9bdb8, .0052)
    on(None)
    # padded edge of the glare shield, sweeping round and down to the sides
    for sg in (1, -1):
        P.tube([(X(3.36), sg * .255, .512), (X(3.38), sg * .345, .497), (X(3.41), sg * .425, .455), (X(3.47), sg * .462, .365), (X(3.56), sg * .472, .20), (X(3.66), sg * .472, .02)], [.022, .026, .030, .032, .030, .026], 0x1c1f20, 12, flat=.75)
    top = [[Vector((X(s), w * q, z - drop * abs(q) ** 3)) for q in [-1 + 2 * i / 14 for i in range(15)]] for s, w, z, drop in ((3.375, .40, .492, .05), (3.33, .42, .512, .08), (3.12, .41, .520, .12), (2.80, .34, .470, .08))]
    P.loft(top, 0x141617, close=False)
    # sight: two black side plates with arms up to the canopy frame, an instrument on each, glass between
    for s in (1, -1):
        P.loft([[Vector((X(3.300 + d), s * (.128 + e), z)) for d, e in ((0, 0), (0, .016), (-.075, .016), (-.075, 0))] for z in (.50, .70, .88, 1.03)], FR, cap0=True, cap1=True)
        P.loft([[Vector((X(3.315 + d), s * (y + e), z)) for d, e in ((0, 0), (0, w), (-.035, w), (-.035, 0))] for z, y, w in ((.86, .134, .070), (.965, .134, .074), (1.010, .146, .060), (1.070, .180, .038), (1.112, .200, .034))], FR, cap0=True, cap1=True)
        P.box((.060, .080, .060), (X(3.285), s * .182, .825), 0x1c2022, bevel=.006)
        q = plane((X(3.318), s * .176, .922), (0, -1, 0), (.03, 0, 1)); on(q); P.box((.088, .088, .030), (0, 0, -.010), 0x15191a, bevel=.006)
        P.cyl((0, 0, .005), (0, 0, .011), .039, 0x2e3335, .037, 28, False); m = Mesh('scr_' + ('gmeter' if s > 0 else 'whisky'), SCREEN); m.T = q; m.quad((-.036, -.036, .0075), (.072, 0, 0), (0, .072, 0), (0, 0, 1, 1)); nodes.append(m.done(normals=False))
        if s > 0:
            P.cyl((-.034, -.036, .005), (-.034, -.036, .018), .008, 0xc9cdca, .007, 14)
        on(None)
    P.box((.012, .256, .012), (X(3.262), 0, 1.033), BLK_, bevel=.002)
    P.box((.14, .20, .06), (X(3.24), 0, .525), 0x15181a, bevel=.012)
    gl = Mesh('sightglass', GLASSM); gl.raw([(X(3.262), .128, .55), (X(3.262), -.128, .55), (X(3.262), -.128, 1.03), (X(3.262), .128, 1.03)], [(0, 1, 2, 3)]); nodes.append(gl.done(normals=False))
    m = Mesh('scr_hud', SCREEN); m.quad((X(3.265), .125, .60), (0, -.25, 0), (0, 0, .43), (0, 0, 1, 1)); nodes.append(m.done(normals=False))
    # stick, throttles, pedals
    def stick(m):
        m.tube([(0, 0, 0), (0, 0, .16), (-.02, 0, .24)], [.024, .021, .019], 0x2b2f31, 12); m.tube([(-.02, 0, .23), (-.035, 0, .29), (-.03, 0, .34), (-.012, 0, .385)], [.020, .025, .024, .030], 0x101213, 14)
        m.ball((-.008, 0, .395), (.034, .034, .024), 0x101213, 14)
        for y, z, c in ((.014, .412, 0x6d7376), (-.014, .412, 0xa3201a), (0, .418, 0x3a4042)):
            m.cyl((-.018, y, z - .012), (-.022, y, z), .0075, c, n=10)
        m.box((.012, .012, .035), (.018, 0, .345), 0x8c1b14, (0, .2, 0), .004)
    moving('stick', (X(3.72), 0, -.17), stick)
    P.box((.16, .16, .05), (X(3.72), 0, -.29), 0x15181a, bevel=.02); P.tube([(X(3.72), 0, -.28), (X(3.72), 0, -.15)], [.05, .028], 0x0f1112, 12)
    def thr(m):
        for y in (.026, -.026):
            m.box((.018, .012, .13), (0, y, .06), 0x8d9296, bevel=.003); m.tube([(-.02, y, .125), (.02, y, .145), (.05, y, .135)], [.020, .022, .018], 0x101213, 12)
        m.cyl((.01, .045, .150), (.01, .052, .150), .008, 0xa3201a, n=10)
    moving('collective', (X(4.00), .335, .185), thr)
    for s, nme in ((.15, 'pedal_L'), (-.15, 'pedal_R')):
        moving(nme, (X(3.02), s, -.15), lambda m: (m.box((.02, .11, .15), (0, 0, 0), 0x5d6366, (0, .35, 0), .006), m.cyl((0, 0, .06), (.04, 0, .16), .012, 0x3b4043)))
    # ejection seat, seen when looking round
    P.box((.42, .42, .10), (X(4.34), 0, -.10), 0x3f4738, bevel=.03); P.box((.09, .40, .70), (X(4.62), 0, .26), 0x3f4738, (0, -.20, 0), .03); P.box((.10, .48, 1.05), (X(4.74), 0, .28), 0x2b3033, (0, -.20, 0), .02)
    P.box((.14, .30, .22), (X(4.80), 0, .92), 0x23282a, (0, -.15, 0), .04)
    for s in (1, -1):
        P.tube([(X(4.56), s * .09, .56), (X(4.52), s * .10, .25), (X(4.36), s * .12, -.03)], .022, 0x5a6250, 6, flat=.2); P.tube([(X(4.10), s * .20, -.04), (X(4.06), s * .20, .03), (X(4.12), s * .20, .05)], .012, 0xc9a51c, 8)
    return [], (X(4.26), 0, .98), (1, 0, -.22)


hull, eye, look = {'a10': a10, 'viper': viper, 'venom': venom, 'as350': as350, 'mi17': mi17, 'mustang': mustang}[KIND]()
parts = [P.done(), S.done(), L.done(normals=False)]
if KIND == 'mi17':
    mi17_fit(parts)
keep = set(hull) | set(parts) | set(nodes)
for o in list(bpy.data.objects):
    if o not in keep:
        bpy.data.objects.remove(o)
bpy.context.view_layer.update()
big = [o for o in parts[:2]] + [o for o in hull if o.name == 'shell_fuselage' and KIND in ('venom', 'as350', 'mi17')]
for o in big:
    split_long(o, {'venom': .11, 'mi17': .22}.get(KIND, .08) if o.name == 'interior' else .14)
blk = [o for o in keep if 'glass' not in o.name and not o.name.startswith('scr_')]
bake_ao([o for o in big] + [o for o in nodes if o.data.materials[0] == PARTS], blk, .32, 24, .22)
print('triangles', sum(tris(o) for o in keep), {o.name: tris(o) for o in keep if tris(o) > 1500})
# join the fixed pieces so they draw in few calls
bpy.ops.object.select_all(action='DESELECT')
for o in parts + hull:
    o.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
bpy.context.view_layer.objects.active.name = 'fixed'
for o in bpy.data.objects:
    o.select_set(True)
export(OUT, 85)
if PIC:
    for o in bpy.data.objects:
        if 'glass' in o.name:
            o.hide_render = True
    studio(eye, Vector(eye) + Vector(look), PIC, (1280, 800), 21, 12, (48, 0, 150))
    if KIND == 'mi17':                      # from between the seats, as in the photograph
        studio((3.18, 0, 2.01), (4.58, 0, 1.68), PIC.replace('.png', '_back.png'), (1000, 680), 17, 12, (48, 0, 150))
print('eye', eye)
