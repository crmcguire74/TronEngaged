# Street props and hand weapons. Every solid thing on a Disc street is one of these, so cover always reads as an object.
# Run: python build_props.py <out dir>   (needs the `bpy` wheel, or Blender with --background --python)
# Props are authored to the footprint the simulation collides with; see src/games/discs/streetKit.ts.
import bpy, math, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
out = sys.argv[-1]; os.makedirs(out, exist_ok=True)
PI = math.pi

def palette():
    return dict(
        BODY=mat('Body', (.035, .05, .075), .8, .32), DARK=mat('Dark', (.009, .012, .018), .6, .42), STEEL=mat('Steel', (.17, .21, .26), .95, .24),
        GLASS=mat('Glass', (.012, .03, .05), .3, .06), LIGHT=mat('Light', (1, 1, 1), 0, .4, (1, 1, 1), 1.0), HOT=mat('Hot', (1, .5, .16), 0, .4, (1, .42, .1), 1.0))

def cyl(name, r, h, loc, m, seg=24, rot=(0, 0, 0), r2=None, bevel=0):
    bpy.ops.mesh.primitive_cone_add(radius1=r, radius2=r if r2 is None else r2, depth=h, vertices=seg, location=loc, rotation=rot)
    o = bpy.context.active_object; o.name = name; o.data.materials.append(m)
    for p in o.data.polygons: p.use_smooth = len(p.vertices) == 4
    if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 2; b.limit_method = 'ANGLE'
    o.select_set(False); return o

def finish(name):
    apply_all()
    for o in bpy.context.collection.objects: o.select_set(True)
    bpy.context.view_layer.objects.active = bpy.context.collection.objects[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); bpy.ops.object.select_all(action='DESELECT')
    export(os.path.join(out, name + '.glb'), name)

def start(): reset(); return palette()

# --- cargo pod: a shipping container on skids with doors, ribs, corner castings and a coolant unit. 4.2 x 3.2 x 3.0
p = start(); L, W, H = 4.2, 3.2, 3.0
box('hull', (L - .2, W - .2, H - .4), (0, 0, H / 2 + .1), p['BODY'], bevel=.06)
for s in (-1, 1):
    for i in range(9): box('rib', (.16, .1, H - .75), (-L / 2 + .5 + i * .4, s * (W / 2 - .06), H / 2 + .1), p['STEEL'], bevel=.03)
    box('rail', (L, .16, .2), (0, s * (W / 2 - .08), .34), p['STEEL'], bevel=.03); box('rail', (L, .16, .2), (0, s * (W / 2 - .08), H - .12), p['STEEL'], bevel=.03)
    box('seam', (L - .7, .05, .06), (0, s * (W / 2 + .005), H - .34), p['LIGHT']); box('skid', (L - .3, .34, .2), (0, s * 1.05, .1), p['DARK'], bevel=.04)
    for e in (-1, 1):
        for z in (.34, H - .12): box('cast', (.34, .34, .34), (e * (L / 2 - .15), s * (W / 2 - .15), z), p['STEEL'], bevel=.05)
for s in (-1, 1): # doors on the +X end
    box('door', (.1, W / 2 - .22, H - .8), (L / 2 - .02, s * (W / 4 - .04), H / 2 + .1), p['DARK'], bevel=.03)
    for k in (.3, .95): cyl('bar', .035, H - .9, (L / 2 + .07, s * k, H / 2 + .1), p['STEEL'], 10)
    box('latch', (.1, .32, .08), (L / 2 + .1, s * .45, 1.35), p['HOT'], bevel=.02)
box('cooler', (.16, 1.9, 1.3), (-L / 2, 0, 1.9), p['DARK'], bevel=.04); torus('fan', .42, .05, (-L / 2 - .1, 0, 1.9), p['LIGHT'], seg=30, ring=6)
for i in range(6): box('blade', (.03, .1, .72), (-L / 2 - .09, 0, 1.9), p['STEEL'], rot=(i * PI / 6, 0, 0))
finish('cargo-pod')

# --- light flyer parked on a maintenance cradle. 4.2 x 3.2 footprint, nose to -Y
p = start()
loft('fuselage', [(-1.85, .1, 1.32, 1.2), (-1.2, .36, 1.6, 1.0), (-.2, .56, 1.86, .86), (.8, .5, 1.7, .92), (1.55, .24, 1.5, 1.1)], p['BODY'], n=16)
loft('canopy', [(-1.05, .1, 1.62, 1.5), (-.55, .3, 1.96, 1.55), (.1, .34, 2.06, 1.6), (.7, .12, 1.78, 1.6)], p['GLASS'], n=14)
for s in (-1, 1):
    prism('wing', [(-.5, 1.34), (.95, 1.42), (1.25, 1.32), (.95, 1.24), (-.5, 1.26)], s * .45, s * 2.05, p['BODY'], bevel=.02)
    box('edge', (1.6, .04, .05), (s * 1.25, -.52, 1.3), p['LIGHT']); box('tip', (.06, 1.4, .3), (s * 2.05, .4, 1.36), p['STEEL'], bevel=.02); box('tipl', (.03, 1.2, .04), (s * 2.1, .4, 1.36), p['LIGHT'])
    cyl('engine', .24, .9, (s * .62, 1.25, 1.36), p['STEEL'], 20, (PI / 2, 0, 0), bevel=.03); cyl('jet', .17, .06, (s * .62, 1.72, 1.36), p['HOT'], 20, (PI / 2, 0, 0))
    prism('fin', [(.9, 1.5), (1.65, 2.25), (1.85, 2.25), (1.6, 1.45)], s * .36, s * .42, p['BODY'])
    tube('line', [(s * .2, -1.7, 1.42), (s * .5, -.7, 1.7), (s * .55, .3, 1.72), (s * .4, 1.3, 1.6)], .022, p['LIGHT'])
    box('leg', (.18, .18, 1.0), (s * .85, -.4, .5), p['STEEL'], rot=(0, s * .3, 0), bevel=.03); box('leg', (.18, .18, 1.0), (s * .85, .7, .5), p['STEEL'], rot=(0, s * .3, 0), bevel=.03)
    box('foot', (.3, 2.4, .12), (s * 1.02, .15, .06), p['DARK'], bevel=.03); box('footl', (.05, 2.2, .03), (s * 1.02, .15, .13), p['HOT'])
box('beam', (2.0, .2, .16), (0, .7, .92), p['STEEL'], bevel=.03); box('beam', (2.0, .2, .16), (0, -.4, .92), p['STEEL'], bevel=.03)
box('cart', (.7, .5, .8), (-1.6, -1.2, .42), p['BODY'], bevel=.05); box('screen', (.5, .03, .3), (-1.6, -1.47, .62), p['LIGHT']); tube('hose', [(-1.4, -1, .7), (-1, -.7, .3), (-.6, -.4, 1.0)], .035, p['HOT'])
finish('parked-flyer')

# --- food kiosk: counter, stools, awning, hanging lamps, steaming pots, back shelves. 6 x 3
p = start()
box('floor', (6, 3, .12), (0, 0, .06), p['DARK'], bevel=.03); box('back', (5.6, .2, 2.9), (0, 1.3, 1.5), p['BODY'], bevel=.04)
box('counter', (5.4, .6, 1.0), (0, -.55, .6), p['BODY'], bevel=.05); box('top', (5.7, .8, .09), (0, -.6, 1.14), p['STEEL'], bevel=.03); box('glow', (5.3, .03, .05), (0, -.87, .92), p['LIGHT'])
for i in range(9): box('slat', (.36, .04, .55), (-2.4 + i * .6, -.87, .5), p['DARK'], bevel=.02)
for s in (-1, 1): box('post', (.16, .16, 2.95), (s * 2.7, -1.2, 1.55), p['STEEL'], bevel=.03); box('side', (.14, 1.1, 2.7), (s * 2.7, .75, 1.45), p['BODY'], bevel=.03)
prism('awning', [(-1.75, 2.62), (1.45, 3.12), (1.45, 3.0), (-1.75, 2.5)], -3, 3, p['BODY'], bevel=.02)
for i in range(7): prism('stripe', [(-1.77, 2.645), (1.4, 3.14), (1.4, 3.12), (-1.77, 2.62)], -2.85 + i * .9, -2.6 + i * .9, p['HOT'])
box('lip', (6, .05, .08), (0, -1.77, 2.55), p['LIGHT'])
for i in range(5): cyl('stool', .2, .08, (-2.2 + i * 1.1, -1.25, .78), p['HOT'], 18, bevel=.02); cyl('stem', .04, .7, (-2.2 + i * 1.1, -1.25, .42), p['STEEL'], 8); cyl('base', .2, .05, (-2.2 + i * 1.1, -1.25, .14), p['STEEL'], 16)
for i in range(4): cyl('lamp', .15, .3, (-1.95 + i * 1.3, -.7, 2.12), p['LIGHT'], 14, r2=.1); cyl('cord', .012, .45, (-1.95 + i * 1.3, -.7, 2.48), p['STEEL'], 6)
for i in range(3): cyl('pot', .24, .32, (-1.6 + i * .75, .1, 1.1), p['STEEL'], 18, bevel=.03); cyl('soup', .2, .03, (-1.6 + i * .75, .1, 1.27), p['HOT'], 18)
box('hob', (2.6, .7, .9), (-.85, .1, .5), p['DARK'], bevel=.03)
for r in range(2):
    box('shelf', (5.2, .35, .05), (0, 1.05, 1.6 + r * .55), p['STEEL'])
    for i in range(13): cyl('jar', .08, .28, (-2.4 + i * .4, 1.05, 1.77 + r * .55), p['GLASS' if i % 3 else 'LIGHT'], 10)
finish('kiosk')

# --- vending wall: three machines, stocked and lit. 3.2 x 1.4 x 2.7
p = start()
for i in range(3):
    x = -1.06 + i * 1.06
    box('case', (1.02, 1.2, 2.5), (x, 0, 1.3), p['BODY'], bevel=.06); box('well', (.66, .06, 1.5), (x - .1, -.58, 1.62), p['GLASS']); box('coin', (.14, .05, .9), (x + .36, -.61, 1.5), p['DARK']); box('pad', (.1, .03, .16), (x + .36, -.64, 1.75), p['HOT'])
    for r in range(4):
        box('row', (.62, .05, .03), (x - .1, -.62, 1.02 + r * .36), p['LIGHT'])
        for k in range(4): cyl('can', .055, .2, (x - .34 + k * .16, -.64, 1.14 + r * .36), p[['HOT', 'STEEL', 'LIGHT'][(k + r + i) % 3]], 10)
    box('tray', (.62, .08, .22), (x - .1, -.6, .5), p['DARK'], bevel=.03); box('crown', (1.0, .2, .28), (x, -.5, 2.62), p['LIGHT' if i % 2 else 'HOT'], bevel=.04)
box('plinth', (3.3, 1.3, .1), (0, 0, .05), p['STEEL'], bevel=.03)
finish('vending')

# --- tram car: rounded shell, window band, doors, bogies, headlights. 2.2 wide, 8.6 long, 3.2 high; runs along Y
p = start()
loft('shell', [(-4.3, .72, 2.5, .75), (-3.95, 1.0, 3.0, .5), (-3.2, 1.08, 3.15, .45), (3.2, 1.08, 3.15, .45), (3.95, 1.0, 3.0, .5), (4.3, .72, 2.5, .75)], p['BODY'], n=20, power=4.5)
for s in (-1, 1):
    box('band', (.04, 6.6, .95), (s * 1.09, 0, 2.05), p['GLASS'], bevel=.01); box('line', (.04, 7.2, .05), (s * 1.1, 0, 1.42), p['LIGHT']); box('line', (.04, 7.2, .04), (s * 1.09, 0, 2.66), p['LIGHT'])
    for y in (-1.8, 1.8):
        box('door', (.06, 1.1, 2.05), (s * 1.1, y, 1.58), p['DARK'], bevel=.02); box('split', (.04, .03, 1.9), (s * 1.14, y, 1.58), p['STEEL']); box('halo', (.03, 1.2, .05), (s * 1.13, y, 2.66), p['HOT'])
        for d in (-1, 1): box('pane', (.03, .38, .9), (s * 1.14, y + d * .27, 1.95), p['LIGHT' if d > 0 else 'GLASS'])
    for i in range(6): box('seat', (.03, .26, .5), (s * 1.115, -2.9 + i * 1.16, 1.98), p['LIGHT' if i % 2 else 'STEEL'])
for e in (-1, 1):
    box('screen', (1.25, .1, .8), (0, e * 4.05, 2.2), p['GLASS'], rot=(e * -.32, 0, 0), bevel=.03)
    for s in (-1, 1): box('lamp', (.34, .06, .09), (s * .5, e * 4.28, 1.25), p['LIGHT'], bevel=.02)
    box('bogie', (1.8, 1.7, .36), (0, e * 2.6, .24), p['DARK'], bevel=.05)
    for s in (-1, 1):
        for k in (-.5, .5): torus('wheel', .22, .06, (s * .88, e * 2.6 + k, .28), p['STEEL'], seg=20, ring=6)
box('roof', (1.1, 4.4, .2), (0, 0, 3.2), p['STEEL'], bevel=.05)
finish('tram')

# --- reactor column: caged core with coolant loops. radius 1.5, 4.6 high
p = start()
cyl('base', 1.5, .5, (0, 0, .25), p['BODY'], 12, bevel=.08); cyl('step', 1.25, .3, (0, 0, .62), p['STEEL'], 12, bevel=.05); cyl('cap', 1.25, .5, (0, 0, 4.2), p['BODY'], 12, bevel=.08); cyl('core', .42, 3.4, (0, 0, 2.4), p['HOT'], 20)
for i in range(6):
    a = i * PI / 3; c, s = math.cos(a), math.sin(a)
    tube('cage', [(c * 1.15, s * 1.15, .7), (c * .8, s * .8, 1.6), (c * .8, s * .8, 3.2), (c * 1.1, s * 1.1, 4.05)], .085, p['STEEL']); box('clamp', (.3, .3, .3), (c * 1.35, s * 1.35, .62), p['DARK'], rot=(0, 0, a), bevel=.05); box('lamp', (.05, .2, .08), (c * 1.51, s * 1.51, .3), p['LIGHT'], rot=(0, 0, a))
for z in (1.3, 1.9, 2.5, 3.1, 3.6): torus('coil', .74, .05, (0, 0, z), p['LIGHT' if z in (1.9, 3.1) else 'STEEL'], seg=30, ring=6, flat=True)
for s in (-1, 1): tube('pipe', [(s * 1.0, .5, .1), (s * 1.55, .5, .8), (s * 1.5, .3, 3.2), (s * .9, .2, 4.3)], .11, p['BODY'])
cyl('vent', .7, .3, (0, 0, 4.6), p['DARK'], 12, r2=.5, bevel=.04)
finish('reactor')

# --- light tree: faceted trunk, forked limbs, crystal leaves. radius 1.2, ~6 high, in a planter with a bench rim
p = start(); import random; random.seed(7)
cyl('planter', 1.5, .5, (0, 0, .25), p['BODY'], 8, bevel=.06); cyl('soil', 1.2, .06, (0, 0, .52), p['DARK'], 8); torus('rim', 1.36, .04, (0, 0, .53), p['LIGHT'], seg=8, ring=5, flat=True)
def limb(a, b, r, m): tube('limb', [a, tuple((a[i] + b[i]) / 2 + random.uniform(-.12, .12) for i in range(3)), b], r, m, 3, 1)
tips = []
limb((0, 0, .5), (.1, 0, 2.6), .2, p['STEEL'])
for i in range(6):
    a = i * PI / 3 + random.uniform(-.2, .2); m1 = (math.cos(a) * 1.0, math.sin(a) * 1.0, 3.5 + random.uniform(-.3, .5)); limb((.1, 0, 2.5), m1, .09, p['STEEL'])
    for d in (-.45, 0, .45): t = (math.cos(a + d) * random.uniform(1.5, 2.1), math.sin(a + d) * random.uniform(1.5, 2.1), m1[2] + random.uniform(.3, 1.5)); limb(m1, t, .035, p['LIGHT']); tips.append(t)
for t in tips:
    for k in range(4):
        bpy.ops.mesh.primitive_cone_add(radius1=.17, radius2=0, depth=.5, vertices=4, location=[t[i] + random.uniform(-.38, .38) for i in range(3)], rotation=[random.uniform(-1, 1) for _ in range(3)]); o = bpy.context.active_object; o.name = 'leaf'; o.data.materials.append(p['LIGHT' if k % 2 else 'GLASS']); o.select_set(False)
finish('light-tree')

# --- monument: a runner braced behind a raised ring. radius 2.4, 7.5 high
p = start()
for i, (r, z, h) in enumerate([(2.4, .2, .4), (2.0, .55, .3), (1.6, .95, .5)]): cyl('step', r, h, (0, 0, z), p['BODY' if i % 2 else 'STEEL'], 8, bevel=.05)
torus('steplight', 2.14, .035, (0, 0, .44), p['LIGHT'], seg=8, ring=5, flat=True)
S = p['STEEL']
def seg(a, b, r1, r2):
    v = [b[i] - a[i] for i in range(3)]; l = math.sqrt(sum(x * x for x in v)); o = cyl('limb', r1, l, [(a[i] + b[i]) / 2 for i in range(3)], S, 10, (0, math.acos(v[2] / l), math.atan2(v[1], v[0])), r2, .03); return o
seg((-.75, .5, 1.2), (-.45, .1, 2.35), .2, .26); seg((-.45, .1, 2.35), (-.2, .1, 3.35), .26, .3); seg((.7, -.7, 1.2), (.65, -.55, 2.3), .2, .25); seg((.65, -.55, 2.3), (.2, 0, 3.35), .25, .3)
seg((0, .05, 3.2), (0, -.1, 4.0), .38, .42); seg((0, -.1, 3.95), (0, -.18, 4.95), .42, .62); seg((.55, -.2, 4.75), (1.0, -.5, 5.5), .19, .17); seg((1.0, -.5, 5.5), (.7, -.8, 6.35), .17, .13); seg((-.55, -.2, 4.75), (-1.1, -.3, 4.1), .19, .17); seg((-1.1, -.3, 4.1), (-.95, -1.0, 4.0), .17, .12)
loft('helm', [(-.62, .16, 5.6, 5.3), (-.4, .31, 5.85, 5.15), (-.1, .33, 5.9, 5.15), (.16, .2, 5.75, 5.3)], S, n=14); box('visor', (.46, .05, .13), (0, -.6, 5.5), p['LIGHT'], rot=(.25, 0, 0))
o = torus('ring', .85, .1, (.7, -.85, 6.9), p['LIGHT'], seg=48, ring=8); o.rotation_euler = (0, 0, PI / 2)
o = torus('ring2', .62, .05, (.7, -.85, 6.9), p['STEEL'], seg=40, ring=6); o.rotation_euler = (0, 0, PI / 2)
box('chest', (.05, .05, .7), (0, -.78, 4.5), p['LIGHT']); torus('chestring', .22, .03, (0, .42, 4.6), p['LIGHT'], seg=24, ring=5).rotation_euler = (0, 0, PI / 2)
finish('monument')

# --- club booth: DJ deck with speaker stacks and a ring screen. 6 x 2.6 x 4
p = start()
box('riser', (6, 2.6, .35), (0, 0, .18), p['BODY'], bevel=.05); box('riserl', (5.8, .03, .06), (0, -1.31, .2), p['HOT'])
for s in (-1, 1):
    for z in (.95, 2.1, 3.15):
        box('cab', (1.3, 1.1, 1.05), (s * 2.25, .2, z), p['DARK'], bevel=.06); torus_o = torus('cone', .34, .06, (s * 2.25, -.38, z), p['LIGHT'], seg=28, ring=6); torus_o.rotation_euler = (0, 0, PI / 2); cyl('dust', .2, .1, (s * 2.25, -.36, z), p['STEEL'], 18, (PI / 2, 0, 0), .1)
prism('desk', [(-1.0, .35), (-.75, 1.4), (.2, 1.4), (.2, .35)], -1.45, 1.45, p['BODY'], bevel=.04); box('deskl', (2.7, .04, .7), (0, -.89, .9), p['GLASS'], rot=(-.235, 0, 0))
for i in range(12): box('eq', (.14, .03, .12 + .5 * abs(math.sin(i * 1.7))), (-1.2 + i * .218, -.93, .75 + .2 * abs(math.sin(i * 1.7))), p['LIGHT' if i % 3 else 'HOT'], rot=(-.235, 0, 0))
for s in (-1, 1): cyl('platter', .32, .05, (s * .8, -.25, 1.44), p['STEEL'], 28); torus('pl', .3, .018, (s * .8, -.25, 1.47), p['LIGHT'], seg=28, ring=5, flat=True)
o = torus('halo', 1.05, .07, (0, .9, 2.9), p['HOT'], seg=48, ring=8); o.rotation_euler = (0, 0, PI / 2)
o = torus('halo2', .8, .03, (0, .9, 2.9), p['LIGHT'], seg=48, ring=6); o.rotation_euler = (0, 0, PI / 2); box('mast', (.16, .16, 1.6), (0, 1.0, 1.1), p['STEEL'])
finish('dj-booth')

# --- low barrier the player vaults: a crash rail with padded top. 6 x .96 x .88
p = start()
box('foot', (6, .9, .14), (0, 0, .07), p['DARK'], bevel=.04); prism('wall', [(-.36, .1), (-.2, .74), (.2, .74), (.36, .1)], -2.95, 2.95, p['BODY'], bevel=.03); box('pad', (5.9, .5, .13), (0, 0, .8), p['STEEL'], bevel=.05)
for s in (-1, 1):
    box('line', (5.6, .03, .05), (0, s * .29, .62), p['LIGHT'])
    for i in range(7): prism('chev', [(0, 0), (.02, 0), (.02, .02), (0, .02)], 0, .01, p['DARK']); box('hazard', (.34, .03, .12), (-2.4 + i * .8, s * .345, .32), p['HOT'], rot=(s * -.24, .5, 0))
finish('crash-rail')

# --- weapons: authored along +Z from the grip at the origin, metres
p = start() # staff
cyl('grip', .021, .36, (0, 0, 0), p['DARK'], 14, bevel=.004)
for z in (-.19, .19): cyl('collar', .032, .05, (0, 0, z), p['STEEL'], 14, bevel=.006)
for i in range(5): torus('wrap', .022, .0035, (0, 0, -.12 + i * .06), p['STEEL'], seg=14, ring=5, flat=True)
for s in (-1, 1):
    cyl('blade', .015, .62, (0, 0, s * .54), p['LIGHT'], 12); cyl('sheath', .026, .16, (0, 0, s * .29), p['BODY'], 12, bevel=.005); cyl('tip', .024, .06, (0, 0, s * .87), p['STEEL'], 12, r2=.012 if s > 0 else .024)
    for a in (0, PI / 2, PI, -PI / 2): box('fin', (.006, .02, .12), (math.cos(a) * .028, math.sin(a) * .028, s * .3), p['STEEL'], rot=(0, 0, a))
finish('staff')
p = start() # lance: long narrow head, counterweight
cyl('shaft', .018, 1.5, (0, 0, .1), p['BODY'], 12); cyl('grip', .025, .3, (0, 0, 0), p['DARK'], 12); prism('head', [(-.09, .82), (0, 1.4), (.09, .82), (0, .74)], -.012, .012, p['LIGHT'], bevel=.004); prism('head2', [(-.05, .8), (0, 1.3), (.05, .8)], -.022, .022, p['STEEL'], bevel=.004); cyl('butt', .035, .1, (0, 0, -.68), p['STEEL'], 10, bevel=.01)
for z in (.35, .5, .65): torus('r', .024, .006, (0, 0, z), p['LIGHT'], seg=14, ring=5, flat=True)
finish('lance')
p = start() # arc cleaver: a broad crescent blade
import mathutils
def crescent(r0, r1, th, m, n=22):
    bm = bmesh.new(); f = []; 
    for sx in (-th, th):
        row = []
        for i in range(n + 1):
            a = -1.25 + 2.5 * i / n; w = r0 + (r1 - r0) * math.cos(a * 1.2) ** 2 if abs(a * 1.2) < PI / 2 else r0
            row.append((bm.verts.new((sx, -math.cos(a) * r0 + .3, .55 + math.sin(a) * r0)), bm.verts.new((sx * .15, -math.cos(a) * w + .3, .55 + math.sin(a) * w))))
        f.append(row)
    for row in f:
        for i in range(n): bm.faces.new((row[i][0], row[i][1], row[i + 1][1], row[i + 1][0]))
    for i in range(n): bm.faces.new((f[0][i][0], f[1][i][0], f[1][i + 1][0], f[0][i + 1][0])); bm.faces.new((f[0][i][1], f[1][i][1], f[1][i + 1][1], f[0][i + 1][1]))
    return _link('crescent', bm, m)
from kit import _link
crescent(.42, .62, .014, p['BODY']); crescent(.6, .635, .01, p['HOT']); cyl('haft', .024, .85, (0, 0, .25), p['DARK'], 12, bevel=.004); cyl('pommel', .04, .08, (0, 0, -.2), p['STEEL'], 10, bevel=.01); box('neck', (.05, .16, .22), (0, -.06, .55), p['STEEL'], bevel=.015)
finish('cleaver')
p = start() # launcher: shoulder tube with a drum and sight
cyl('tube', .085, .95, (0, 0, .15), p['BODY'], 18, bevel=.012); cyl('muzzle', .11, .16, (0, 0, .64), p['STEEL'], 18, bevel=.015); cyl('bore', .075, .02, (0, 0, .722), p['HOT'], 18); cyl('rear', .1, .1, (0, 0, -.34), p['STEEL'], 18, bevel=.01); cyl('drum', .13, .2, (0, .14, .1), p['DARK'], 10, bevel=.02)
box('sight', (.03, .1, .16), (0, -.12, .3), p['STEEL'], bevel=.01); box('hud', (.09, .01, .07), (0, -.17, .32), p['LIGHT']); box('grip', (.04, .16, .06), (0, -.13, -.02), p['DARK'], bevel=.012)
for i in range(3): torus('ring', .09, .008, (0, 0, .36 + i * .07), p['LIGHT'], seg=20, ring=5, flat=True)
finish('launcher')

# --- weapon rack pod: the capsule a drop lands in. radius .75
p = start()
cyl('base', .72, .18, (0, 0, .09), p['BODY'], 6, bevel=.04); torus('halo', .62, .03, (0, 0, .2), p['LIGHT'], seg=36, ring=6, flat=True); cyl('well', .3, .1, (0, 0, .2), p['STEEL'], 16, bevel=.02)
for i in range(3):
    a = i * 2 * PI / 3 + .5; c, s = math.cos(a), math.sin(a); tube('claw', [(c * .6, s * .6, .15), (c * .72, s * .72, .55), (c * .5, s * .5, .95)], .045, p['STEEL']); box('claw_l', (.05, .05, .25), (c * .75, s * .75, .55), p['HOT'], rot=(0, 0, a))
finish('weapon-pod')

# --- gunship: heavy strafing craft, original silhouette (split hull, slung cannons). nose to -Y, 13 m span
p = start()
loft('spine', [(-5.2, .25, .5, .1), (-3.6, .9, 1.05, -.35), (-1, 1.3, 1.5, -.6), (2.2, 1.1, 1.35, -.45), (4.4, .5, .9, 0)], p['BODY'], n=18, power=3.4)
loft('bridge', [(-3.9, .2, 1.05, .85), (-3.1, .55, 1.5, .8), (-2, .6, 1.75, .9), (-.9, .3, 1.6, 1.2)], p['GLASS'], n=14)
for s in (-1, 1):
    prism('wing', [(-1.6, .25), (1.9, .6), (2.8, .35), (1.9, .05), (-1.6, -.05)], s * 1.0, s * 4.4, p['BODY'], bevel=.05)
    loft('nacelle', [(-2.9, .3, .55, -.5), (-1.9, .72, 1.0, -.9), (1.4, .78, 1.05, -.95), (3.1, .5, .75, -.55)], p['BODY'], n=14, power=3); 
    n = bpy.context.collection.objects[-1]; n.location.x = s * 5.0
    for y in (-1.2, 0, 1.2): box('gill', (.1, .7, .5), (s * 5.78, y, .05), p['HOT'], bevel=.02)
    cyl('jet', .55, .3, (s * 5.0, 3.2, .08), p['HOT'], 24, (PI / 2, 0, 0)); cyl('jetr', .68, .5, (s * 5.0, 3.0, .08), p['STEEL'], 24, (PI / 2, 0, 0), bevel=.05)
    cyl('barrel', .16, 3.4, (s * 2.4, -2.1, -.75), p['STEEL'], 16, (PI / 2, 0, 0), bevel=.02); cyl('muzzle', .24, .5, (s * 2.4, -3.7, -.75), p['DARK'], 16, (PI / 2, 0, 0), bevel=.03); cyl('hot', .13, .06, (s * 2.4, -3.97, -.75), p['HOT'], 16, (PI / 2, 0, 0)); box('mount', (.7, 1.5, .7), (s * 2.4, -.4, -.55), p['BODY'], bevel=.08)
    tube('vein', [(s * .3, -5, .5), (s * .95, -3.2, .8), (s * 1.3, -.6, 1.0), (s * 1.0, 2.4, .95), (s * .4, 4.3, .75)], .05, p['LIGHT']); box('wl', (3.2, .07, .07), (s * 2.7, -1.62, .12), p['LIGHT']); prism('tail', [(2.4, .9), (4.4, 2.7), (5.0, 2.7), (4.3, .8)], s * .7, s * .85, p['BODY'], bevel=.02); box('taill', (.04, .9, .06), (s * .78, 4.6, 2.72), p['HOT'])
cyl('eye', .5, .25, (0, -2.6, -.55), p['STEEL'], 24, bevel=.04); cyl('eyel', .32, .08, (0, -2.6, -.7), p['HOT'], 24)
finish('gunship')

# --- trident: a throwing fork, three light prongs on a short haft. Along +Z from the grip
p = start()
cyl('haft', .02, 1.1, (0, 0, .1), p['BODY'], 14); cyl('grip', .027, .3, (0, 0, 0), p['DARK'], 14, bevel=.004); cyl('pommel', .036, .09, (0, 0, -.47), p['HOT'], 12, r2=.02)
for z in (-.17, .17, .42): torus('r', .027, .007, (0, 0, z), p['LIGHT'], seg=16, ring=6, flat=True)
box('yoke', (.4, .05, .06), (0, 0, .67), p['STEEL'], bevel=.018); box('hub', (.11, .085, .15), (0, 0, .67), p['STEEL'], bevel=.02); cyl('eye', .03, .1, (0, 0, .67), p['HOT'], 16, (PI / 2, 0, 0))
for x, h in ((-.18, 1.12), (0, 1.32), (.18, 1.12)):
    prism('prong', [(-.034, .69), (-.026, h - .16), (0, h), (.026, h - .16), (.034, .69)], x - .011, x + .011, p['LIGHT'], bevel=.004)
    if x: tube('horn', [(x * .4, 0, .66), (x * 1.18, 0, .7), (x * 1.1, 0, .86)], .017, p['STEEL'])
    box('sock', (.05, .05, .1), (x, 0, .73), p['DARK'], bevel=.012)
finish('trident')
