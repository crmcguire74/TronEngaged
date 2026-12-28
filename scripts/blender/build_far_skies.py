"""Paints the four far-region skies: Monsoon Quarter, the Canopy, Chronoworks and the Midnight Carnival.

    blender -b -P scripts/blender/build_far_skies.py -- <venue> <out.png> [samples] [width]

Each is a real scene seen through a 180 x 69 degree panoramic camera (-17 to +52 degrees), the same band every other
region sky covers. Distance is carried by a haze mixed into each material, so there is no volume to render.
"""
import math
import random
import sys

import bpy
from mathutils import Matrix, Vector

venue, out, *rest = sys.argv[sys.argv.index('--') + 1:]
samples, width = int(rest[0]) if rest else 96, int(rest[1]) if len(rest) > 1 else 2048
R = random.Random(venue)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def rgb(h, k=1.0):
    c = [((h >> s) & 255) / 255 for s in (16, 8, 0)]
    return (*[(v ** 2.2) * k for v in c], 1)


LOOK = {
    # low haze, high haze, sky top, distance at which half the light is haze
    'monsoon': (0x8a3f8e, 0x33407e, 0x0a0a1e, 420),
    'canopy': (0x2c8478, 0x2c4a74, 0x050d18, 300),
    'chrono': (0x94683f, 0x4c4048, 0x120e10, 460),
    'carnival': (0x86407e, 0x38306e, 0x07071a, 480),
}[venue]


GLOW = .34


class Nodes:
    def __init__(self, tree):
        self.t = tree

    def add(self, kind, **inputs):
        n = self.t.nodes.new(kind)
        for k, v in inputs.items():
            if hasattr(n, k) and k not in n.inputs:
                setattr(n, k, v)
        return n

    def math(self, op, a, b=None, clamp=False):
        n = self.t.nodes.new('ShaderNodeMath')
        n.operation, n.use_clamp = op, clamp
        for i, v in enumerate((a, b)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                self.t.links.new(v, n.inputs[i])
        return n.outputs[0]

    def mix(self, f, a, b):
        n = self.t.nodes.new('ShaderNodeMix')
        n.data_type = 'RGBA'
        for sock, v in ((n.inputs[0], f), (n.inputs[6], a), (n.inputs[7], b)):
            if isinstance(v, (int, float, tuple)):
                sock.default_value = v
            else:
                self.t.links.new(v, sock)
        return n.outputs[2]


def haze(n):
    """Colour of the air: warm and thick at the ground, cooler above."""
    geo = n.add('ShaderNodeNewGeometry')
    sep = n.add('ShaderNodeSeparateXYZ')
    n.t.links.new(geo.outputs['Position'], sep.inputs[0])
    h = n.math('DIVIDE', sep.outputs[2], 260, True)
    return n.mix(h, rgb(LOOK[0], .55), rgb(LOOK[1], .4)), geo, sep


def material(name, base=0x0a0e18, glow=None, k=1.0, metal=.6, rough=.4, windows=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    n = Nodes(t)
    air, geo, sep = haze(n)
    cam = n.add('ShaderNodeCameraData')
    fog = n.math('SUBTRACT', 1, n.math('EXPONENT', n.math('DIVIDE', cam.outputs['View Distance'], -LOOK[3] / .69)))
    low = n.math('MULTIPLY', n.math('EXPONENT', n.math('DIVIDE', sep.outputs[2], -26)), .38)
    fog = n.math('MINIMUM', n.math('ADD', fog, low), .965)
    p = n.add('ShaderNodeBsdfPrincipled')
    p.inputs['Base Color'].default_value = rgb(base)
    p.inputs['Metallic'].default_value, p.inputs['Roughness'].default_value = metal, rough
    if glow is not None:
        p.inputs['Emission Color'].default_value, p.inputs['Emission Strength'].default_value = rgb(glow), k * GLOW
    if windows:
        # lit panes: cells in height and along the wall, most of them dark, with whole floors alight now and then
        c = [n.math('FLOOR', n.math('DIVIDE', n.math('ADD', sep.outputs[0], n.math('MULTIPLY', sep.outputs[1], .73)), .95)), n.math('FLOOR', n.math('DIVIDE', sep.outputs[2], 1.7))]
        v = n.add('ShaderNodeCombineXYZ')
        t.links.new(c[0], v.inputs[0]), t.links.new(c[1], v.inputs[1])
        w = n.add('ShaderNodeTexWhiteNoise')
        t.links.new(v.outputs[0], w.inputs['Vector'])
        # some storeys are busy and some are asleep
        v2, patch = n.add('ShaderNodeCombineXYZ'), n.add('ShaderNodeTexWhiteNoise')
        t.links.new(n.math('FLOOR', n.math('DIVIDE', n.math('ADD', sep.outputs[0], n.math('MULTIPLY', sep.outputs[1], .73)), 13)), v2.inputs[0]), t.links.new(n.math('FLOOR', n.math('DIVIDE', sep.outputs[2], 15.3)), v2.inputs[1])
        t.links.new(v2.outputs[0], patch.inputs['Vector'])
        pane = n.math('MULTIPLY', n.math('GREATER_THAN', w.outputs['Value'], n.math('SUBTRACT', .96, n.math('MULTIPLY', patch.outputs['Value'], .42))), n.math('GREATER_THAN', n.math('FRACT', n.math('DIVIDE', sep.outputs[2], 1.7)), .45))
        side = n.add('ShaderNodeSeparateXYZ')
        t.links.new(geo.outputs['Normal'], side.inputs[0])
        pane = n.math('MULTIPLY', pane, n.math('LESS_THAN', n.math('ABSOLUTE', side.outputs[2]), .5))
        hue = n.mix(w.outputs['Value'], rgb(windows[0]), rgb(windows[1]))
        ramp = n.math('FRACT', n.math('MULTIPLY', w.outputs['Value'], 37))
        hue = n.mix(ramp, rgb(windows[0]), rgb(windows[1]))
        t.links.new(hue, p.inputs['Emission Color'])
        t.links.new(n.math('MULTIPLY', n.math('MULTIPLY', pane, windows[2] * .2), n.math('ADD', .25, ramp)), p.inputs['Emission Strength'])
    e = n.add('ShaderNodeEmission')
    t.links.new(air, e.inputs[0])
    mix, o = n.add('ShaderNodeMixShader'), n.add('ShaderNodeOutputMaterial')
    t.links.new(fog, mix.inputs[0]), t.links.new(p.outputs[0], mix.inputs[1]), t.links.new(e.outputs[0], mix.inputs[2]), t.links.new(mix.outputs[0], o.inputs[0])
    return m


class Build:
    """Collects raw faces so thousands of parts become one object per material."""
    def __init__(self):
        self.parts = {}

    def mesh(self, mat, verts, faces, m=None):
        v, f = self.parts.setdefault(mat.name, ([], []))
        o = len(v)
        v.extend((m @ Vector(p)) if m else Vector(p) for p in verts)
        f.extend([o + i for i in q] for q in faces)

    def box(self, mat, at, size, m=None):
        x, y, z = (s / 2 for s in size)
        vs = [(at[0] + a * x, at[1] + b * y, at[2] + c * z) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]
        self.mesh(mat, vs, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], m)

    def tube(self, mat, pts, r, sides=8, m=None):
        pts = [Vector(p) for p in pts]
        vs, fs = [], []
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            a = d.cross(Vector((0, 0, 1)) if abs(d.z) < .95 else Vector((1, 0, 0))).normalized()
            b = d.cross(a)
            q = r(i / (len(pts) - 1)) if callable(r) else r
            vs += [p + (a * math.cos(s / sides * math.tau) + b * math.sin(s / sides * math.tau)) * q for s in range(sides)]
            if i:
                fs += [((i - 1) * sides + s, (i - 1) * sides + (s + 1) % sides, i * sides + (s + 1) % sides, i * sides + s) for s in range(sides)]
        self.mesh(mat, vs, fs, m)

    def ring(self, mat, c, rad, r, m=None, seg=64, a0=0, a1=math.tau):
        self.tube(mat, [(c[0] + math.cos(a0 + (a1 - a0) * i / seg) * rad, c[1], c[2] + math.sin(a0 + (a1 - a0) * i / seg) * rad) for i in range(seg + 1)], r, 6, m)

    def lathe(self, mat, at, prof, sides=24):
        vs = [(at[0] + math.cos(s / sides * math.tau) * r, at[1] + math.sin(s / sides * math.tau) * r, at[2] + z) for r, z in prof for s in range(sides)]
        self.mesh(mat, vs, [((i - 1) * sides + s, (i - 1) * sides + (s + 1) % sides, i * sides + (s + 1) % sides, i * sides + s) for i in range(1, len(prof)) for s in range(sides)])

    def done(self):
        for name, (v, f) in self.parts.items():
            me = bpy.data.meshes.new(name)
            me.from_pydata([tuple(p) for p in v], [], f)
            me.materials.append(bpy.data.materials[name])
            scene.collection.objects.link(bpy.data.objects.new(name, me))


B = Build()


def polar(a, r, z=0):
    return Vector((math.cos(a) * r, math.sin(a) * r, z))


def face(a, r, z=0):
    """Frame standing at a bearing with its front (+y) turned to the viewer."""
    return Matrix.Translation(polar(a, r, z)) @ Matrix.Rotation(a + math.pi / 2, 4, 'Z')


def ground(color=0x05070c, rough=.12):
    B.mesh(material('ground', color, metal=.2, rough=rough), [(-3000, -3000, -6), (3000, -3000, -6), (3000, 3000, -6), (-3000, 3000, -6)], [(0, 1, 2, 3)])


def lamp(at, color, watts, size=8):
    li = bpy.data.lights.new('l', 'POINT')
    li.color, li.energy, li.shadow_soft_size = rgb(color)[:3], watts, size
    o = bpy.data.objects.new('l', li)
    o.location = at
    o.visible_camera = o.visible_glossy = False
    scene.collection.objects.link(o)


def gear(m, r, teeth, body, rim, depth=4):
    """Cut wheel in the x-z plane with webbed spokes."""
    n, th = teeth * 4, 2.7 / teeth
    outer = [r * (1 + th * (.55 if i % 4 in (1, 2) else -.55)) for i in range(n)]
    ang = [(i + (.25 if i % 4 in (1, 3) else -.25) * (1 if i % 4 < 2 else -1)) / n * math.tau for i in range(n)]
    vs = [(math.cos(a) * q, y, math.sin(a) * q) for y in (0, depth) for q_, a in zip(outer, ang) for q in (q_, r * .78)]
    fs = []
    for i in range(n):
        j = (i + 1) % n
        a, b, c, d = 2 * i, 2 * j, 2 * i + 1, 2 * j + 1
        o = 2 * n
        fs += [(a, b, d, c), (a + o, c + o, d + o, b + o), (a, a + o, b + o, b), (c, d, d + o, c + o)]
    B.mesh(body, vs, fs, m)
    B.ring(rim, (0, depth + .3, 0), r * .86, r * .009, m)
    B.ring(rim, (0, depth + .3, 0), r * .2, r * .012, m)
    for k in range(6):
        a = k * math.tau / 6
        B.tube(body, [(math.cos(a) * r * .18, depth / 2, math.sin(a) * r * .18), (math.cos(a) * r * .8, depth / 2, math.sin(a) * r * .8)], lambda t: r * (.07 - .03 * t), 6, m)
    B.ring(body, (0, depth / 2, 0), r * .19, r * .06, m)


def monsoon():
    ground(0x0a0814, .06)
    city = [material(f'city{i}', 0x0a0c18, rough=.3, windows=w) for i, w in enumerate([(0xffb0e4, 0x6fdcff, 5), (0xffd9a0, 0xff6fc0, 4.5), (0x8fd8ff, 0xc09cff, 5)])]
    neon = [material(f'neon{i}', 0x000000, c, k) for i, (c, k) in enumerate([(0xff3fae, 7), (0x2fd0ff, 6), (0xffb23c, 6), (0x9a5cff, 7)])]
    for i in range(900):
        a, r = R.uniform(-.08, math.pi + .08), 120 + 780 * R.random() ** .8
        h = R.uniform(26, 90) * (1 + 2.1 * R.random() ** 4) * (.7 + r / 700)
        w, d = R.uniform(9, 26), R.uniform(9, 26)
        m, c = face(a + R.uniform(-.02, .02), r), R.choice(city)
        B.box(c, (0, 0, h / 2 - 6), (w, d, h), m)
        for k in range(R.randint(0, 3)):
            B.box(c, (R.uniform(-3, 3), 0, h - 6 + 5 * k), (w * (.75 - .2 * k), d * .7, 12), m)
        if R.random() < .55:
            B.tube(city[0], [(0, 0, h), (0, 0, h + R.uniform(8, 34))], .35, 4, m)
        if R.random() < .42 and r < 560:  # signs stacked down the front
            n = R.choice(neon)
            if R.random() < .6:
                sw, sh = R.uniform(2, 4), R.uniform(12, 34)
                B.box(n, (R.choice((-1, 1)) * w * .42, d / 2 + 1, h * .55), (sw * .18, .3, sh), m)
                for q in range(int(sh / 4)):
                    B.box(R.choice(neon), (R.choice((-1, 1)) * w * .42 + R.uniform(-1, 1), d / 2 + 1.2, h * .55 - sh / 2 + q * 4 + 2), (R.uniform(1.4, 3.2), .3, .5), m)
            else:
                B.ring(n, (0, d / 2 + 1, h * .72), R.uniform(3, 7), .35, m, 28)
        if R.random() < .5:
            B.box(R.choice(neon), (0, d / 2 + .2, h - 7), (w * .96, .3, .5), m)
    for y, r0 in ((34, 210), (58, 330)):  # elevated lines threading the blocks
        pts = [polar(t / 60 * (math.pi + .4) - .2, r0 + 26 * math.sin(t * .21), y + 7 * math.sin(t * .13)) for t in range(61)]
        B.tube(city[0], pts, 2.4, 6), B.tube(neon[1], [p + Vector((0, 0, -2.6)) for p in pts], .35, 4), B.tube(neon[0], [p * .992 + Vector((0, 0, 1.6)) for p in pts], .3, 4)
    for i in range(14):
        lamp(polar(R.uniform(.1, 3.04), R.uniform(130, 420), R.uniform(8, 40)), R.choice((0xff3fae, 0x2fd0ff, 0xffb23c)), 90000)


def canopy():
    ground(0x03100e, .1)
    bark, leaf = material('bark', 0x0a1c1c, metal=.1, rough=.55), [material(f'leaf{i}', c, c, k * .13, metal=0, rough=.5) for i, (c, k) in enumerate([(0x3dffa6, 1.5), (0x49e0ff, 1.3), (0x7f8cff, 1.2), (0x8dffcf, 2.4)])]
    vein = [material(f'vein{i}', 0, c, 5) for i, c in enumerate((0x5dffc0, 0xc79cff, 0x6fe6ff))]
    for i in range(120):
        a, r = R.uniform(-.1, math.pi + .1), 110 + 760 * R.random() ** .75
        h = R.uniform(70, 150) * (.75 + r / 620)
        base, lean, tw = polar(a, r, -8), R.uniform(-.1, .1), R.uniform(0, 6)
        spine = [base + Vector((math.sin(t * 5 + tw) * h * .035 + lean * h * t, math.cos(t * 4 + tw) * h * .035, h * t)) for t in (j / 14 for j in range(15))]
        B.tube(bark, spine, lambda t: h * (.034 + .075 * (1 - t) ** 6) * (1 - .55 * t), 10)
        B.tube(R.choice(vein), [p * .992 + Vector((math.cos(j) * h * .02, math.sin(j) * h * .02, 0)) for j, p in enumerate(spine)], .28, 4)
        for q in range(6):
            b = q * 1.047 + tw
            B.tube(bark, [base + Vector((math.cos(b) * h * (.03 + .16 * t), math.sin(b) * h * (.03 + .16 * t), h * .13 * (1 - t) ** 2 + 2)) for t in (0, .25, .5, .75, 1)], lambda t: h * .022 * (1 - t) + .1, 6)
        c = R.choice(leaf)
        for tier in range(4):
            z, rad = h * (.62 + tier * .13), h * (.34 - .06 * tier)
            top = spine[min(14, int((.62 + tier * .13) * 14))]
            top = Vector((top.x, top.y, base.z + z))
            n = 11
            for q in range(n):  # broad drooping fronds, thin as paper
                b = q / n * math.tau + tier * .4 + tw
                f, s = Vector((math.cos(b), math.sin(b), 0)), Vector((-math.sin(b), math.cos(b), 0))
                vs = []
                for j in range(8):
                    t = j / 7
                    p, w = top + f * rad * t + Vector((0, 0, h * (.1 * math.sin(t * 2.6) - .1 * t * t))), rad * .17 * math.sin(min(1, t * 1.05 + .06) * 3.05) + .05
                    vs += [p - s * w, p + s * w]
                B.mesh(c, vs, [(2 * j, 2 * j + 1, 2 * j + 3, 2 * j + 2) for j in range(7)])
            for q in range(7):
                b, k = R.uniform(0, 6.28), R.uniform(.4, .95)
                p = top + Vector((math.cos(b) * rad * k, math.sin(b) * rad * k, h * .02))
                d = R.uniform(.05, .16) * h
                B.tube(vein[0], [p, p - Vector((0, 0, d))], .1, 3), B.lathe(vein[R.randint(0, 2)], p - Vector((0, 0, d)), [(.02, 1.2), (.8, .5), (.9, 0), (.02, -.8)], 6)
    for i in range(420):  # mushrooms and reeds at the water's edge
        a, r = R.uniform(-.05, 3.2), R.uniform(80, 460)
        p, k = polar(a, r, -6), R.uniform(2, 9)
        B.tube(bark, [p, p + Vector((0, 0, k))], k * .07, 5), B.lathe(R.choice(leaf), p + Vector((0, 0, k)), [(k * .55, -.05 * k), (k * .5, .1 * k), (k * .3, .26 * k), (.02, .32 * k)], 12)
    for i in range(700):
        p = polar(R.uniform(0, math.pi), R.uniform(70, 420), R.uniform(-2, 130))
        B.lathe(R.choice(vein), p, [(.02, .35), (.34, 0), (.02, -.35)], 4)
    for i in range(12):
        lamp(polar(R.uniform(.1, 3), R.uniform(130, 380), R.uniform(20, 80)), R.choice((0x3dffa6, 0x6a8cff, 0xb07cff)), 120000)


def chrono():
    ground(0x100a06, .14)
    brass, iron, dark = material('brass', 0xb07a38, metal=.95, rough=.3), material('iron', 0x3a2c22, metal=.9, rough=.42), material('dark', 0x17110d, metal=.7, rough=.5, windows=(0xffc87a, 0xffa040, 4))
    gold, teal = material('gold', 0, 0xffb85a, 5), material('teal', 0, 0x4ff0da, 5)
    for i in range(34):
        r = R.uniform(150, 640)
        k = R.uniform(18, 46) * (.7 + r / 520)
        m = face(R.uniform(0, math.pi), r, R.uniform(-.2, 1.5) * k) @ Matrix.Rotation(R.uniform(-.25, .25), 4, 'Z') @ Matrix.Rotation(R.uniform(0, 1), 4, 'Y')
        gear(m, k, R.choice((18, 24, 32)), R.choice((brass, iron, brass)), R.choice((gold, teal)), k * .1)
        gear(m @ Matrix.Translation((k * 1.52, k * .02, k * .28)), k * .5, 14, R.choice((brass, iron)), teal, k * .08)
    for i in range(190):
        r = R.uniform(170, 860)
        a, h, w = R.uniform(-.05, 3.2), R.uniform(50, 130) * (.75 + r / 600), R.uniform(6, 13)
        p = polar(a, r, -6)
        B.lathe(dark, p, [(w * 1.25, 0), (w * 1.2, 5), (w, 6), (w * .92, h * .7), (w * 1.12, h * .71), (w * 1.12, h * .74), (w * .8, h * .76), (w * .76, h * .9), (w * .95, h * .91), (w * .5, h * .97), (w * .12, h * 1.08), (.05, h * 1.25)], 12)
        for z in (.36, .705, .905):
            B.lathe(brass, p + Vector((0, 0, h * z)), [(w * 1.02, 0), (w * 1.16, .6), (w * 1.16, 1.6), (w * 1.02, 2.2)], 16)
        if i % 4 == 0:  # clock face turned to the viewer
            m, q = face(a, r - w * 1.2, h * .8), w * .95
            vs = [(0, 0, 0)] + [(math.cos(s / 32 * math.tau) * q, 0, math.sin(s / 32 * math.tau) * q) for s in range(32)]
            B.mesh(iron, vs, [(0, 1 + s, 1 + (s + 1) % 32) for s in range(32)], m)
            B.ring(gold, (0, .4, 0), q, q * .05, m, 40)
            for s in range(12):
                B.box(gold, (0, .5, q * .8), (q * .06, .2, q * (.22 if s % 3 == 0 else .12)), m @ Matrix.Rotation(s / 12 * math.tau, 4, 'Y'))
            for ang, le in ((R.uniform(0, 6), .52), (R.uniform(0, 6), .74)):
                B.box(teal, (0, .7, q * le / 2), (q * .05, .2, q * le), m @ Matrix.Rotation(ang, 4, 'Y'))
    for i in range(46):  # pipe runs and walkways
        a, r, z = R.uniform(0, 3), R.uniform(180, 520), R.uniform(8, 90)
        s = R.uniform(.12, .4)
        B.tube(R.choice((brass, iron)), [polar(a + s * t / 8, r, z + (0 if 2 <= t <= 6 else -14)) for t in range(9)], R.uniform(.9, 2.4), 8)
    for i in range(14):
        lamp(polar(R.uniform(.1, 3), R.uniform(120, 420), R.uniform(10, 90)), R.choice((0xffa84a, 0xffc070, 0x59f0dc)), 160000)


def carnival():
    ground(0x0b0714, .08)
    frame, cloth = material('frame', 0x2a2438, metal=.8, rough=.35), [material(f'cloth{i}', c, c, .22, metal=0, rough=.7) for i, c in enumerate((0xb02a5c, 0xe8d8c0, 0x3a2a80, 0xd88a20))]
    glow = [material(f'glow{i}', 0, c, 6) for i, c in enumerate((0xff4fa0, 0xffc83c, 0x35d0ff, 0x9a60ff, 0xff7a3a))]
    for a, r, k in ((.62, 300, 74), (1.35, 520, 105), (2.42, 260, 62), (2.95, 480, 92), (.12, 430, 80)):
        m, c = face(a, r, k * 1.12 - 6) @ Matrix.Rotation(R.uniform(-.5, .5), 4, 'Z'), R.sample(glow, 3)
        for y in (-3, 3):
            B.ring(frame, (0, y, 0), k, .9, m, 72), B.ring(c[0], (0, y * 1.2, 0), k * .97, .5, m, 72), B.ring(c[1], (0, y * 1.2, 0), k * .6, .4, m, 60)
        for s in range(20):
            q = Matrix.Rotation(s / 20 * math.tau, 4, 'Y')
            B.box(frame, (0, 0, k / 2), (.6, .6, k), m @ q), B.box(c[s % 3], (0, 3.8, k * .66), (.5, .3, k * .56), m @ q)
            B.lathe(c[(s + 1) % 3], m @ q @ Vector((0, 0, k + 2)), [(.1, 2), (2.6, 1), (2.6, -1.6), (.1, -2.4)], 10)
        for x in (-1, 1):
            B.tube(frame, [(x * k * .45, 0, -k * 1.12), (0, 0, 0)], 1.5, 8, m)
    for i in range(80):
        p, k = polar(R.uniform(-.05, 3.2), R.uniform(110, 520), -6), R.uniform(9, 24)
        n, c = 16, R.sample(cloth, 2)
        prof = [(k, 0), (k, k * .42), (k * 1.08, k * .4), (k * .5, k * .82), (k * .09, k * 1.35)]
        for s in range(n):  # striped big tops
            vs = [(p.x + math.cos(q) * r, p.y + math.sin(q) * r, p.z + z) for r, z in prof for q in (s / n * math.tau, (s + 1) / n * math.tau)]
            B.mesh(c[s % 2], vs, [(2 * j, 2 * j + 1, 2 * j + 3, 2 * j + 2) for j in range(4)])
        g = R.choice(glow)
        B.ring(g, (0, 0, 0), k * 1.08, .3, Matrix.Translation(p + Vector((0, 0, k * .4))) @ Matrix.Rotation(math.pi / 2, 4, 'X'), 40)
        B.tube(frame, [p + Vector((0, 0, k * 1.3)), p + Vector((0, 0, k * 1.8))], .25, 4), B.box(g, p + Vector((1.6, 0, k * 1.72)), (3, .1, 1.6))
    for r0, z0, amp, s0 in ((210, 34, 24, 0), (380, 56, 40, 2)):  # coaster
        pts = [polar(t / 160 * 3.5 - .15, r0 + 34 * math.sin(t * .11 + s0), z0 + amp * math.sin(t * .19 + s0) + amp * .5 * math.sin(t * .47)) for t in range(161)]
        for off, mat, w in ((-1.6, frame, .5), (1.6, frame, .5), (0, glow[2] if s0 else glow[0], .38)):
            B.tube(mat, [p * (1 + off / p.length) for p in pts], w, 5)
        for t in range(0, 161, 4):
            B.tube(frame, [Vector((pts[t].x, pts[t].y, -6)), pts[t]], .4, 4)
    for i in range(60):  # festoons
        a, r = R.uniform(0, 3.1), R.uniform(90, 330)
        p, q, z = polar(a, r), polar(a + R.uniform(.08, .2), r + R.uniform(-20, 20)), R.uniform(10, 26)
        for j in range(17):
            t = j / 16
            at = p.lerp(q, t) + Vector((0, 0, z - 5 * math.sin(t * math.pi)))
            B.lathe(glow[(i + j) % 5], at, [(.05, .5), (.45, 0), (.05, -.5)], 5)
    for i in range(110):
        r = R.uniform(480, 900)
        h = R.uniform(30, 120)
        B.box(material_city, (0, 0, h / 2 - 6), (R.uniform(12, 30), 16, h), face(R.uniform(-.05, 3.2), r))
    for i in range(12):  # shells bursting over the park
        c, k, g = polar(R.uniform(.15, 3), R.uniform(560, 800), R.uniform(270, 520)), R.uniform(34, 80), R.choice(glow)
        for j in range(70):
            d = Vector((R.gauss(0, 1), R.gauss(0, 1), R.gauss(0, 1))).normalized()
            B.tube(g, [c + d * k * t - Vector((0, 0, k * .3 * t * t)) for t in (.35, .6, .8, 1)], lambda t: .22 + .5 * t, 3)
    for i in range(14):
        lamp(polar(R.uniform(.1, 3), R.uniform(110, 380), R.uniform(10, 50)), R.choice((0xff4fa0, 0xffc83c, 0x35d0ff)), 110000)


material_city = material('farcity', 0x0a0a16, windows=(0xffd9a0, 0xff9ad0, 3.5)) if venue == 'carnival' else None
{'monsoon': monsoon, 'canopy': canopy, 'chrono': chrono, 'carnival': carnival}[venue]()
B.done()

# the air itself: glow at the horizon, drifting cloud lit from below, stars where it thins
w = bpy.data.worlds.new('sky')
scene.world = w
w.use_nodes = True
t = w.node_tree
t.nodes.clear()
n = Nodes(t)
co, sep = n.add('ShaderNodeTexCoord'), n.add('ShaderNodeSeparateXYZ')
t.links.new(co.outputs['Generated'], sep.inputs[0])
h = n.math('MAXIMUM', sep.outputs[2], 0)
base = n.mix(n.math('POWER', n.math('DIVIDE', h, .75, True), .55), rgb(LOOK[0], .55), rgb(LOOK[2]))
mp = n.add('ShaderNodeMapping')
mp.inputs['Scale'].default_value = (1.4, 1.4, 5.5)
t.links.new(co.outputs['Generated'], mp.inputs[0])
cl = n.add('ShaderNodeTexNoise')
cl.inputs['Scale'].default_value, cl.inputs['Detail'].default_value, cl.inputs['Roughness'].default_value, cl.inputs['Distortion'].default_value = 1.9, 9, .58, .7
t.links.new(mp.outputs[0], cl.inputs['Vector'])
cover = n.math('MULTIPLY', n.math('SUBTRACT', cl.outputs[0], .46), 3.4, True)
lit = n.mix(n.math('DIVIDE', h, .6, True), rgb(LOOK[0], .5), rgb(LOOK[1], .32))
star = n.add('ShaderNodeTexVoronoi')
star.inputs['Scale'].default_value = 210
t.links.new(co.outputs['Generated'], star.inputs['Vector'])
s = n.math('MULTIPLY', n.math('LESS_THAN', star.outputs['Distance'], .055), n.math('MULTIPLY', h, 1.3))
sky = n.mix(s, base, (1, 1, 1, 1))
sky = n.mix(n.math('MULTIPLY', cover, .85), sky, lit)
bg, o = n.add('ShaderNodeBackground'), n.add('ShaderNodeOutputWorld')
t.links.new(sky, bg.inputs[0]), t.links.new(bg.outputs[0], o.inputs[0])

cam = bpy.data.cameras.new('pano')
cam.type, cam.clip_end = 'PANO', 6000
cam.panorama_type = 'EQUIRECTANGULAR'
cam.latitude_min, cam.latitude_max, cam.longitude_min, cam.longitude_max = math.radians(-17), math.radians(52), -math.pi / 2, math.pi / 2
eye = bpy.data.objects.new('pano', cam)
eye.location, eye.rotation_euler = (0, 0, 14), (math.pi / 2, 0, 0)
scene.collection.objects.link(eye)
scene.camera = eye
scene.render.engine = 'CYCLES'
c = scene.cycles
c.samples, c.use_denoising, c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.sample_clamp_indirect = samples, True, 4, 1, 3, 6
prefs = bpy.context.preferences.addons['cycles'].preferences
try:
    prefs.compute_device_type = 'METAL'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == 'METAL'
    c.device = 'GPU' if any(d.type == 'METAL' for d in prefs.devices) else 'CPU'
except TypeError:
    c.device = 'CPU'
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.view_settings.exposure = .35
scene.render.resolution_x, scene.render.resolution_y = width, round(width * 69 / 161)
scene.render.filepath, scene.render.image_settings.file_format = out, 'PNG'
bpy.ops.render.render(write_still=True)

# light spills into the damp air: a soft halo screened over the finished picture
import numpy as np
im = bpy.data.images.load(out)
w0, h0 = im.size
px = np.array(im.pixels[:], np.float32).reshape(h0, w0, 4)
col = px[..., :3]
bright = np.clip(col - .42, 0, None)
halo = np.zeros_like(col)
for sigma, k in ((w0 / 700, .5), (w0 / 200, .42), (w0 / 55, .34)):
    q = np.arange(-int(sigma * 3) - 1, int(sigma * 3) + 2)
    g = np.exp(-q * q / (2 * sigma * sigma))
    g /= g.sum()
    b = np.pad(bright, ((len(q) // 2,) * 2, (len(q) // 2,) * 2, (0, 0)), 'reflect')
    b = np.apply_along_axis(np.convolve, 0, b, g, 'valid')
    halo += np.apply_along_axis(np.convolve, 1, b, g, 'valid') * k * 1.6
px[..., :3] = 1 - (1 - np.clip(col, 0, 1)) * (1 - np.clip(halo, 0, 1))
im.pixels = px.ravel().tolist()
im.filepath_raw, im.file_format = out, 'PNG'
im.save()
