import * as THREE from 'three';
import { fairing } from '../../engine/fairing';
import { mergeStatic } from '../../engine/merge';
import type { DashSkin } from '../../ui/instruments';

/**
 * 🏍️ One cockpit per cycle. The yoke, grips, gloves and display are shared, so the hands always land on the bars; the
 * bodywork, screen or canopy, front wheel, paint, light lines and dials around them come from the machine being ridden.
 *
 * Cockpit space: metres, +z forward, eye at (0, 1.27, -0.2). Bodywork stays under a line that falls about 8 degrees
 * ahead of the eye, so the road is always in view, and anything taller is a thin frame out at the sides or overhead.
 */
type P3 = readonly [number, number, number];
type Mat = 'shell' | 'dark' | 'light' | 'accent' | 'metal';
export type DialStyle = 'arc' | 'needle' | 'bars' | 'rays';
interface Kit {
  /** Body paint, and the machine's own second light colour. The main light colour is always the rider's. */
  paint: number; accent: number; metalness?: number; roughness?: number;
  /** Dial bezels: number of sides (round when high), radius, and how the reading is drawn. */
  dial: { sides: number; r: number; style: DialStyle };
  /** Scale of the turning front wheel seen over the nose; 0 hides it. */ wheel: number;
  build: (b: Bench) => void;
  /** Overhead structure, hinged behind the rider: it closes over them at the start. */ roof?: (b: Bench) => void;
}

const WEAVE = `vec3 weave(vec3 p, vec3 n) { vec2 q = (abs(n.y) > .55 ? p.xz : abs(n.x) > .55 ? p.zy : p.xy) * 210.; float fade = 1. - smoothstep(.35, 1.1, max(fwidth(q.x), fwidth(q.y))); vec2 g = floor(q), f = fract(q) - .5; float over = mod(g.x + g.y, 2.); float tow = over > .5 ? f.x : f.y; return vec3((1. - 3.2 * tow * tow) * (over > .5 ? 1. : .62), over, fade); }`;
type Patch = { color?: string; rough?: string; glow?: string };
/** Adds object-space surface detail to a standard material. Works after parts are merged, and costs no extra draw. */
function detail<T extends THREE.MeshStandardMaterial>(m: T, key: string, head: string, { color = '', rough = '', glow = '' }: Patch, uniforms: Record<string, THREE.IUniform> = {}): T {
  m.onBeforeCompile = (sh: any) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCP, vCN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCP = position; vCN = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCP, vCN;\n' + head).replace('#include <color_fragment>', '#include <color_fragment>\n' + color)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + rough).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + glow);
  };
  m.customProgramCacheKey = () => 'cockpit-' + key; return m;
}
/** 🧵 Woven carbon, sealed under lacquer. */
const carbon = <T extends THREE.MeshStandardMaterial>(m: T) => detail(m, 'carbon', WEAVE, {
  color: 'vec3 wv = weave(vCP, normalize(vCN)); diffuseColor.rgb *= mix(1., .45 + 1.5 * wv.x, wv.z);',
  rough: 'roughnessFactor = mix(roughnessFactor, .26 + .3 * (1. - wv.x), wv.z);',
  glow: 'float rimC = pow(1. - abs(dot(normalize(vViewPosition), normal)), 4.); totalEmissiveRadiance += vec3(.05, .075, .1) * rimC;',
});
/** 🎨 Lacquered bodywork: metal flake, shut lines with fasteners, and a carbon skirt under a pinstripe. `lite` drops the flake, which is finer than a headset pixel and would only shimmer there. */
const paintwork = <T extends THREE.MeshStandardMaterial>(m: T, accent: number, lite = false) => detail(m, lite ? 'paint-lite' : 'paint', `${lite ? '#define LITE' : ''}
  uniform vec3 uPin; ${WEAVE}
  float h3(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.55); }
  float shut(vec3 p, out float bolt) { float ax = abs(p.x); vec4 d = vec4(p.z - .55 + .32 * ax, p.z - 1.02 + .22 * ax, p.z - .06 - .3 * ax, (ax - .235 - .05 * sin(p.z * 3.4)) * step(.0, p.z)); vec4 a = abs(d); float l = min(min(a.x, a.y), min(a.z, d.w == 0. ? 1. : a.w));
    float run = a.w < min(a.x, min(a.y, a.z)) ? p.z : p.x; bolt = 1. - smoothstep(.0021, .0032, length(vec2(l - .0085, (fract(run / .052) - .5) * .052))); return l; }`, {
  color: `float bolt, line = shut(vCP, bolt), fw = fwidth(line) + .0004, seam = 1. - smoothstep(.0011, .0011 + fw, line), lip = (1. - smoothstep(.0011, .0042, line)) * (1. - seam);
    float skirt = vCP.y - (.835 + .09 * vCP.z), low = smoothstep(.0012, -.0012, skirt), pin = 1. - smoothstep(.0016, .0028, abs(skirt - .004)); vec3 wv = weave(vCP, normalize(vCN));
    vec3 paint = diffuseColor.rgb;
    #ifndef LITE
    float flakeFade = 1. - smoothstep(.4, 1.2, fwidth(vCP.x * 620.) + fwidth(vCP.z * 620.)), flake = h3(floor(vCP * 620.));
    paint = diffuseColor.rgb * (1. + flakeFade * (flake - .5) * .5) + diffuseColor.rgb * step(.965, flake) * flakeFade * 2.2;
    #endif
    paint = mix(paint, vec3(.012, .016, .022) * (.5 + 1.4 * mix(.6, wv.x, wv.z)), low);
    diffuseColor.rgb = mix(paint * (1. + lip * 1.3) + lip * .012, vec3(.002), seam); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .48, .54), bolt * .8);`,
  rough: 'roughnessFactor = mix(mix(roughnessFactor * .82, .4, low), .9, seam); roughnessFactor = mix(roughnessFactor, .3, bolt);',
  glow: 'float rimP = pow(1. - abs(dot(normalize(vViewPosition), normal)), 3.); totalEmissiveRadiance *= 1. - .85 * max(seam, low); totalEmissiveRadiance += diffuseColor.rgb * rimP * 1.3 + uPin * pin * .55;',
}, { uPin: { value: new THREE.Color(accent) } });

/** The tools every design is made with. All parts of one finish are merged into a single draw afterwards. */
function bench(color: number, kit: Kit, lite = false) {
  const root = new THREE.Group(), glassy: THREE.Mesh[] = [];
  const mats: Record<Mat, THREE.Material> = {
    shell: paintwork(new THREE.MeshStandardMaterial({ color: kit.paint, metalness: kit.metalness ?? .55, roughness: kit.roughness ?? .34, envMapIntensity: 1.35, emissive: kit.paint, emissiveIntensity: .16 }), kit.accent, lite),
    dark: carbon(new THREE.MeshStandardMaterial({ color: 0x0a0f16, metalness: .55, roughness: .4, envMapIntensity: 1 })),
    metal: new THREE.MeshStandardMaterial({ color: 0x8b98a6, metalness: 1, roughness: .26, envMapIntensity: 1.1 }),
    light: new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.25) }),
    accent: new THREE.MeshBasicMaterial({ color: new THREE.Color(kit.accent).multiplyScalar(1.05) }),
  };
  const add = (mat: Mat, g: THREE.BufferGeometry, at: P3 = [0, 0, 0], turn: P3 = [0, 0, 0]) => { const m = new THREE.Mesh(g, mats[mat]); m.position.set(...at); m.rotation.set(...turn); m.castShadow = m.receiveShadow = false; m.frustumCulled = false; root.add(m); return m; };
  const curve = (pts: readonly P3[], closed = false) => new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed, 'catmullrom', .4);
  return {
    color, add, /** Builds in a frame of its own, then moves the result into place. */ inside: (at: P3, turn: P3, f: () => void) => {
      const from = root.children.length; f(); const m = new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(1, 1, 1));
      for (const o of root.children.slice(from)) o.applyMatrix4(m);
    },
    /** Runs a design step for each side: s is +1 and -1. */ both: (f: (s: 1 | -1) => void) => { f(1); f(-1); },
    /** Lofted shell through [z, x, y, half width, half height] sections. */ loft: (mat: Mat, ...s: Parameters<typeof fairing>) => add(mat, fairing(...s)),
    tube: (mat: Mat, pts: readonly P3[], w = .006, sides = 6) => add(mat, new THREE.TubeGeometry(curve(pts), Math.max(8, (pts.length - 1) * 8), w, sides)),
    /** Straight-edged run, for faceted machines. */ rod: (mat: Mat, a: P3, b: P3, w: number, h = w) => {
      const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), m = add(mat, new THREE.BoxGeometry(w, h, A.distanceTo(B))); m.position.copy(A).lerp(B, .5); m.lookAt(B); return m;
    },
    ring: (mat: Mat, at: P3, r: number, w: number, turn: P3 = [0, 0, 0], span = 1, seg = 48, sides = 6) => add(mat, new THREE.TorusGeometry(r, w, sides, Math.max(3, Math.round(seg * span)), Math.PI * 2 * span), at, turn),
    /** Flat plate from an outline in the x/y plane, extruded along z. */ plate: (mat: Mat, pts: readonly (readonly [number, number])[], depth: number, at: P3, turn: P3 = [0, 0, 0]) => {
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), { depth, bevelEnabled: true, bevelSize: .006, bevelThickness: .006, bevelSegments: 1 });
      return add(mat, g, at, turn);
    },
    /** Curved windscreen: a clear sheet swept round the nose, with a lit rim along its top edge. */
    screen: (o: { w0: number; w1: number; y0: number; y1: number; z0: number; z1: number; wrap: number; dip?: number; rim?: Mat; rimW?: number }) => {
      const N = 18, at = (u: number, v: number): P3 => { const x = u * (o.w0 + (o.w1 - o.w0) * v); return [x, o.y0 + (o.y1 - o.y0 - (o.dip ?? 0) * u * u) * v, o.z0 + (o.z1 - o.z0) * v - o.wrap * u * u]; };
      const pos: number[] = [], idx: number[] = [];
      for (let j = 0; j <= 4; j++) for (let i = 0; i <= N; i++) { pos.push(...at((i / N) * 2 - 1, j / 4)); if (i < N && j < 4) { const k = j * (N + 1) + i; idx.push(k, k + 1, k + N + 1, k + 1, k + N + 2, k + N + 1); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: new THREE.Color(color).lerp(new THREE.Color(0xffffff), .6), metalness: 0, roughness: .06, transparent: true, opacity: .07, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 2.4 }));
      m.renderOrder = 6; m.frustumCulled = false; m.name = 'Screenglass'; glassy.push(m);
      add(o.rim ?? 'light', new THREE.TubeGeometry(curve(Array.from({ length: 13 }, (_, i) => at((i / 12) * 2 - 1, 1))), 40, o.rimW ?? .0035, 5));
    },
    /** Leaves a part out of the merge, in the frame it was made in. */ keep: (m: THREE.Mesh) => { root.add(m); return m; },
    finish: () => { mergeStatic(root); for (const g of glassy) root.add(g); return root; },
  };
}
type Bench = ReturnType<typeof bench>;

type Console = 'spine' | 'keys' | 'vents' | 'stripe' | 'chevrons';
/** What every design needs under the display: a tank between the knees, side shells, and the painted console the screen rises from. */
function core(b: Bench, deck: Console, o: { tank?: Mat; wide?: number; knees?: Mat | null } = {}) {
  const { tank = 'shell', wide = 1, knees = 'shell' } = o, w = .15 * wide, top = (z: number) => .915 + (z - .1) * .16;
  b.loft(tank, [-.62, 0, .6, .15 * wide, .12], [-.3, 0, .68, .2 * wide, .16], [.02, 0, .74, .185 * wide, .15], [.2, 0, .76, .13 * wide, .12]);
  b.loft(tank, [.06, 0, .82, w * .8, .07], [.12, 0, .85, w, .075], [.4, 0, .89, w * 1.15, .08], [.62, 0, .92, w * 1.1, .08], [.8, 0, .88, w * .7, .06]);
  b.loft('dark', [.1, 0, .853, w * .62, .076], [.4, 0, .895, w * .74, .08], [.6, 0, .92, w * .7, .08]); // the inset instrument deck
  b.both((s) => { b.rod('light', [s * w * .66, top(.12) + .012, .12], [s * w * .8, top(.4) + .012, .4], .0035); if (knees) b.loft(knees, [-.5, s * .33, .5, .09, .1], [0, s * .34, .72, .11, .1], [.34, s * .33, .82, .12, .09], [.62, s * .3, .87, .1, .07]); });
  b.both((s) => b.loft('dark', [-.6, s * .4, .3, .12, .06], [.2, s * .4, .34, .14, .07], [.7, s * .3, .5, .08, .07]));
  const y = (z: number) => top(z) + .016, bar = (m: Mat, x: number, z: number, sx: number, sz: number, turn = 0) => b.add(m, new THREE.BoxGeometry(sx, .005, sz), [x, y(z), z], [-.16, turn, 0]);
  if (deck === 'spine') { bar('accent', 0, .25, .008, .26); for (let i = 0; i < 5; i++) b.both((s) => bar('light', s * .035, .16 + i * .045, .03, .006)); }
  if (deck === 'keys') for (let r = 0; r < 4; r++) for (let c = -1; c <= 1; c++) bar((r + c) % 3 === 0 ? 'accent' : 'light', c * .046, .16 + r * .05, .032, .024);
  if (deck === 'vents') for (let i = 0; i < 7; i++) bar(i === 6 ? 'accent' : 'metal', 0, .14 + i * .034, .13 - i * .008, .011);
  if (deck === 'stripe') { bar('accent', 0, .25, .06, .3); b.both((s) => bar('accent', s * .048, .25, .008, .3)); }
  if (deck === 'chevrons') for (let i = 0; i < 4; i++) b.both((s) => bar(i === 3 ? 'accent' : 'light', s * .026, .16 + i * .055, .062, .011, s * .62));
}
const vents = (b: Bench, mat: Mat, at: P3, n: number, step: P3, size: P3, turn: P3 = [0, 0, 0]) => { for (let i = 0; i < n; i++) b.add(mat, new THREE.BoxGeometry(...size), [at[0] + step[0] * i, at[1] + step[1] * i, at[2] + step[2] * i], turn); };

/** Where the gauges stand either side of the display. */ export const GAUGE_X = .249;
const SCREEN = { at: [0, 1.089, .335], tilt: .41, w: .169, h: .085 } as const;
const octagon = (w: number, h: number, k: number): (readonly [number, number])[] => [[w, h - k], [w - k, h], [-w + k, h], [-w, h - k], [-w, -h + k], [-w + k, -h], [w - k, -h], [w, -h + k]];
const LEGENDS: Readonly<Record<DialStyle, readonly string[]>> = {
  arc: ['IGN', 'GRID', 'WALL', 'COOL', 'TRIM', 'COMMS'], needle: ['MAIN', 'FUEL', 'WALL', 'GRIP', 'TRACE', 'ARM'], bars: ['PWR A', 'PWR B', 'WALL', 'RAM', 'SEAL', 'LOCK'], rays: ['LUMEN', 'PHASE', 'WALL', 'DRIFT', 'VEIL', 'SYNC'],
};
/** 🔘 Back-lit legends on the switch panel, printed once per cockpit. */
function legends(style: DialStyle, color: number, accent: number) {
  if (typeof document === 'undefined') return null; const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 160; const c = cv.getContext('2d')!; if (!c) return null;
  const css = (n: number) => '#' + new THREE.Color(n).getHexString(), names = LEGENDS[style]; c.fillStyle = '#04070b'; c.fillRect(0, 0, 1024, 160); c.textAlign = 'center'; c.textBaseline = 'middle';
  names.forEach((t, i) => { const x = 85 + i * 170.6, hot = i === 2, col = css(hot ? accent : color); c.strokeStyle = col; c.globalAlpha = .55; c.lineWidth = 3; c.strokeRect(x - 70, 10, 140, 140); c.globalAlpha = 1; c.fillStyle = col; c.font = '700 34px "Saira Condensed", sans-serif'; c.fillText(t, x, 128); });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
/**
 * 🖥️ The housing the live display sits in: a machined bezel with a lit gasket, a hood against glare, a finned back, arms
 * out to both gauges, and a switch panel with real caps, rockers and knurled knobs under a stitched pad.
 */
function cluster(b: Bench, style: DialStyle, color: number, accent: number) {
  const { at, tilt, w, h } = SCREEN;
  b.inside(at, [tilt, 0, 0], () => {
    const rim = new THREE.Shape(octagon(w + .017, h + .017, .026).map(([x, y]) => new THREE.Vector2(x, y))); rim.holes.push(new THREE.Path(octagon(w - .002, h - .002, .012).map(([x, y]) => new THREE.Vector2(x, y))));
    b.add('dark', new THREE.ExtrudeGeometry(rim, { depth: .02, bevelEnabled: true, bevelSize: .003, bevelThickness: .004, bevelSegments: 2 }), [0, 0, -.011]);
    const loop = octagon(w + .0015, h + .0015, .013); loop.forEach(([x, y], i) => { const [u, v] = loop[(i + 1) % 8]; b.rod('light', [x, y, -.0165], [u, v, -.0165], .0022); });
    const edge = octagon(w + .0145, h + .0145, .025); for (const i of [0, 3, 4, 7]) { const [x, y] = edge[i], [u, v] = edge[(i + 1) % 8]; b.rod('metal', [x, y, -.0155], [u, v, -.0155], .0035); }
    // hood, brow light and back
    b.plate('shell', [[-w - .012, 0], [w + .012, 0], [w - .03, .013], [-w + .03, .013]], .052, [0, h + .017, -.043]); b.rod('light', [-w * .62, h + .0195, -.0505], [w * .62, h + .0195, -.0505], .0022); b.both((s) => b.rod('accent', [s * w * .7, h + .0195, -.0505], [s * w * .9, h + .0195, -.0505], .0022));
    b.add('dark', new THREE.BoxGeometry(w * 1.7, h * 1.5, .03), [0, -.004, .03]); for (let i = -5; i <= 5; i++) b.add('metal', new THREE.BoxGeometry(.004, h * 1.4, .02), [i * .025, 0, .052]);
    b.both((s) => {
      for (const y of [-h * .52, h * .52]) { b.add('metal', new THREE.CylinderGeometry(.0052, .0052, .005, 6), [s * (w + .0085), y, -.0155], [Math.PI / 2, 0, 0]); b.add('dark', new THREE.CylinderGeometry(.0025, .0025, .0055, 6), [s * (w + .0085), y, -.0162], [Math.PI / 2, 0, 0]); }
      b.rod('metal', [s * (w + .01), 0, .006], [s * (GAUGE_X - .02), -.024, .01], .014, .02); b.rod('accent', [s * (w + .0085), -.02, -.0165], [s * (w + .0085), .02, -.0165], .0026);
    });
  });
  // switch panel, tipped up at the rider's eye just below the display
  b.inside([0, .984, .262], [.62, 0, 0], () => {
    const tex = legends(style, color, accent), cap = (x: number, hot: boolean, i: number) => {
      if (i % 3 === 1) { b.add('metal', new THREE.CylinderGeometry(.0088, .0098, .012, 18), [x, .004, -.011], [Math.PI / 2, 0, 0]); for (let k = 0; k < 10; k++) { const a = k * TAU / 10; b.add('dark', new THREE.BoxGeometry(.0014, .0014, .011), [x + Math.cos(a) * .0094, .004 + Math.sin(a) * .0094, -.011]); } b.rod(hot ? 'accent' : 'light', [x, .005, -.0175], [x + .0035, .011, -.0175], .0018); }
      else if (i % 3 === 0) { b.add('dark', new THREE.BoxGeometry(.0215, .017, .009), [x, .004, -.0085], [i % 2 ? .22 : -.22, 0, 0]); b.rod('light', [x - .006, .008, -.0142], [x + .006, .008, -.0142], .0016); }
      else { b.add('dark', new THREE.BoxGeometry(.0225, .0185, .007), [x, .004, -.0075]); b.add(hot ? 'accent' : 'light', new THREE.BoxGeometry(.0135, .0095, .0012), [x, .004, -.0114]); }
    };
    b.plate('dark', octagon(.151, .0285, .01), .01, [0, 0, -.003]); for (let i = 0; i < 6; i++) cap((i - 2.5) * .0466, i === 2, i);
    if (tex) { const m = new THREE.Mesh(new THREE.PlaneGeometry(.28, .046), new THREE.MeshBasicMaterial({ map: tex })); m.name = 'Legends'; m.rotation.y = Math.PI; m.position.z = -.0097; m.frustumCulled = false; b.keep(m); }
    b.both((s) => b.add('metal', new THREE.CylinderGeometry(.004, .004, .004, 6), [s * .144, -.018, -.0095], [Math.PI / 2, 0, 0]));
  });
  // padded roll between the grips, with a run of stitching
  const roll = [[-.31, .985, .262], [-.2, .962, .222], [0, .945, .2], [.2, .962, .222], [.31, .985, .262]] as const satisfies readonly P3[]; b.tube('dark', roll, .0165, 10);
  const path = new THREE.CatmullRomCurve3(roll.map((q) => new THREE.Vector3(...q)), false, 'catmullrom', .4); for (let i = 1; i < 30; i++) { const q = path.getPoint(i / 30), t = path.getTangent(i / 30).multiplyScalar(.0052); b.rod('accent', [q.x - t.x, q.y + .0158 - t.y, q.z - .0062 - t.z], [q.x + t.x, q.y + .0158 + t.y, q.z - .0062 + t.z], .0016); }
}
const TAU = Math.PI * 2;

const KITS: Readonly<Record<string, Kit>> = {
  // 💧 azure: the first light cycle's rounded shell, one unbroken sweep with a low wrap screen and a spine light
  azure: { paint: 0x0b4a5c, accent: 0xd8fbff, metalness: .35, roughness: .22, dial: { sides: 48, r: .05, style: 'arc' }, wheel: 1, build: (b) => {
    core(b, 'spine');
    b.loft('shell', [.42, 0, .92, .46, .09], [.62, 0, .97, .43, .1], [.95, 0, .93, .34, .11], [1.35, 0, .82, .22, .1], [1.62, 0, .7, .1, .06]);
    b.both((s) => {
      b.loft('shell', [-.2, s * .5, .62, .07, .13], [.2, s * .53, .76, .09, .16], [.55, s * .47, .86, .1, .13], [.95, s * .34, .8, .08, .1]);
      b.tube('light', [[s * .52, .8, -.2], [s * .56, .95, .2], [s * .5, 1.02, .55], [s * .36, 1.04, .95], [s * .14, .92, 1.45]], .006);
    });
    b.tube('light', [[0, 1.075, .6], [0, 1.055, .95], [0, .935, 1.35], [0, .77, 1.62]], .009); b.screen({ w0: .42, w1: .36, y0: 1.0, y1: 1.19, z0: .74, z1: .6, wrap: .22, dip: .05 });
  } },
  // 🗡️ jade: a lancer. Everything runs to one long point, with a pair of rails to aim it by
  jade: { paint: 0x06391d, accent: 0xe4ffd0, metalness: .5, roughness: .25, dial: { sides: 6, r: .054, style: 'bars' }, wheel: .8, build: (b) => {
    core(b, 'chevrons', { wide: .85, knees: null });
    b.loft('shell', [.44, 0, .92, .3, .09], [.8, 0, .95, .2, .09], [1.5, 0, .9, .1, .06], [2.3, 0, .84, .03, .025], [2.75, 0, .81, .006, .008]);
    b.both((s) => {
      b.tube('light', [[s * .21, 1.02, .46], [s * .14, 1.04, .85], [s * .07, .965, 1.55], [s * .015, .865, 2.5]], .006);
      b.loft('shell', [-.1, s * .47, .74, .05, .09], [.35, s * .5, .9, .04, .1], [.8, s * .43, .95, .03, .06], [1.25, s * .33, .9, .008, .015]);
      b.rod('light', [s * .5, .99, .05], [s * .35, .93, 1.2], .007); b.rod('metal', [s * .47, 1.0, .42], [s * .61, 1.17, .4], .014); // mirror stalks
      b.plate('dark', [[-.07, -.035], [.06, -.045], [.075, .03], [-.05, .045]], .012, [s * .64, 1.19, .39], [0, s * -.35, 0]); b.rod('light', [s * .59, 1.225, .38], [s * .7, 1.222, .345], .004);
    });
  } },
  // 🔥 ember: a red superbike. Two scooped cheeks split by a V, with a short smoked screen
  ember: { paint: 0x5a0a06, accent: 0xffc27a, metalness: .45, roughness: .28, dial: { sides: 4, r: .058, style: 'needle' }, wheel: 1, build: (b) => {
    core(b, 'chevrons', { wide: 1.1 });
    b.both((s) => {
      b.loft('shell', [.46, s * .37, .9, .13, .06], [.66, s * .31, .98, .15, .08], [1.0, s * .22, .94, .11, .09], [1.5, s * .1, .8, .05, .06]);
      b.loft('dark', [.98, s * .27, .9, .07, .045], [1.06, s * .25, .89, .07, .04], [1.12, s * .24, .88, .05, .03]);
      b.rod('light', [s * .03, 1.0, .58], [s * .16, 1.045, 1.0], .009, .006); b.rod('light', [s * .16, 1.045, 1.0], [s * .07, .87, 1.5], .009, .006);
      for (let i = 0; i < 3; i++) { b.rod('accent', [s * (.34 + i * .035), 1.055 - i * .012, .5 + i * .07], [s * (.45 + i * .02), 1.02 - i * .02, .4 + i * .07], .012, .006); }
      b.loft('shell', [-.3, s * .47, .6, .06, .1], [.1, s * .52, .74, .07, .12], [.4, s * .49, .86, .05, .07]); b.rod('light', [s * .57, .72, -.25], [s * .535, .92, .38], .008);
    });
    b.screen({ w0: .3, w1: .24, y0: 1.04, y1: 1.2, z0: .78, z1: .62, wrap: .16, dip: .09, rim: 'accent' });
  } },
  // 🔮 violet: rides under a glass dome, ribbed like a lens
  violet: { paint: 0x240a48, accent: 0xff9cf2, metalness: .4, roughness: .24, dial: { sides: 48, r: .054, style: 'rays' }, wheel: 1, build: (b) => {
    core(b, 'spine');
    b.loft('shell', [.42, 0, .92, .44, .08], [.7, 0, .97, .4, .1], [1.1, 0, .9, .3, .12], [1.5, 0, .76, .16, .1]);
    b.both((s) => {
      b.loft('shell', [-.5, s * .56, .72, .06, .14], [.1, s * .62, .86, .06, .14], [.6, s * .5, .92, .08, .1], [1.05, s * .3, .88, .06, .08]);
      b.tube('light', [[s * .62, .95, -.5], [s * .67, 1.02, .05], [s * .56, 1.045, .58], [s * .32, 1.0, 1.05]], .007); b.ring('accent', [s * .3, .995, .8], .07, .005, [-1.35, 0, 0]);
    });
    b.tube('accent', [[0, 1.075, .72], [0, 1.03, 1.1], [0, .87, 1.5]], .006);
  }, roof: (b) => {
    const rib = (r: number, z: number, w: number, m: Mat) => b.tube(m, Array.from({ length: 11 }, (_, i): P3 => { const a = Math.PI * i / 10; return [Math.cos(a) * r, -.58 + Math.sin(a) * r * 1.25, z - Math.sin(a) * .12]; }), w);
    rib(.67, .62, .02, 'dark'); rib(.655, .605, .0045, 'light'); rib(.72, .2, .012, 'dark'); rib(.71, .19, .003, 'accent');
    b.both((s) => b.tube('dark', [[s * .3, .17, .53], [s * .32, .24, .15], [s * .28, .2, -.3]], .009));
  } },
  // 🧱 monolith: a slab with a flat black desk, a bar light and its two great wheel hoops standing either side
  monolith: { paint: 0x2a2013, accent: 0xffd23c, metalness: .7, roughness: .4, dial: { sides: 4, r: .05, style: 'bars' }, wheel: 0, build: (b) => {
    core(b, 'keys', { wide: 1.25 });
    b.loft('shell', [.42, 0, .9, .6, .08], [.6, 0, .97, .6, .07], [1.05, 0, .95, .56, .08], [1.2, 0, .84, .5, .04]);
    b.rod('light', [-.5, 1.03, .66], [.5, 1.03, .66], .012, .005); b.rod('accent', [-.46, .985, 1.13], [.46, .985, 1.13], .02, .03);
    vents(b, 'light', [-.42, 1.036, .82], 13, [.07, 0, 0], [.03, .004, .09]);
    b.both((s) => {
      b.ring('shell', [s * .8, .62, 1.15], .62, .085, [0, Math.PI / 2, 0], 1, 56, 8); b.ring('accent', [s * .72, .62, 1.15], .62, .013, [0, Math.PI / 2, 0]); b.ring('light', [s * .74, .62, 1.15], .44, .007, [0, Math.PI / 2, 0]);
      b.loft('shell', [-.6, s * .6, .7, .1, .16], [.42, s * .62, .8, .1, .16], [.6, s * .62, .84, .08, .1]); b.rod('light', [s * .515, .87, -.6], [s * .53, .97, .42], .01);
    });
  } },
  // 🕶️ wraith: folded stealth plates under a knife-thin A-frame
  wraith: { paint: 0x1b1d2a, accent: 0xb9a4ff, metalness: .5, roughness: .5, dial: { sides: 3, r: .062, style: 'needle' }, wheel: .8, build: (b) => {
    core(b, 'spine', { wide: .9, knees: null });
    b.both((s) => {
      b.plate('shell', [[0, 0], [s * .5, -.02], [s * .34, .5], [0, .78]], .012, [0, .985, .5], [Math.PI / 2 + .1, 0, 0]);
      b.plate('shell', [[0, 0], [s * .22, -.1], [s * .16, .6], [s * -.04, .66]], .012, [s * .43, .95, .3], [Math.PI / 2 - .12, s * -.45, 0]);
      b.rod('light', [s * .5, 1.0, .52], [s * .34, 1.045, 1.0], .005); b.rod('light', [s * .34, 1.045, 1.0], [0, 1.06, 1.28], .005); b.rod('accent', [s * .02, 1.012, .56], [s * .02, 1.06, 1.18], .005);
      b.rod('dark', [s * .55, .72, -.5], [s * .6, .96, .35], .05, .12); b.rod('light', [s * .575, .86, -.3], [s * .605, 1.03, .35], .005);
    });
  }, roof: (b) => { b.both((s) => {
    b.rod('dark', [s * .6, -.55, .42], [s * .5, .1, .7], .03, .05); b.rod('dark', [s * .5, .1, .7], [0, .42, .55], .03, .05); b.rod('light', [s * .58, -.53, .4], [s * .48, .09, .67], .005); b.rod('light', [s * .48, .09, .67], [0, .4, .52], .005);
    b.rod('dark', [0, .42, .55], [s * .4, .26, -.4], .022, .03); b.rod('accent', [s * .3, -.24, .77 - .16], [s * .5, -.2, .55], .004);
  }); } },
  // 🛡️ bulwark: the rider sits inside the wheel. The hoop runs right round the seat, with ram plates ahead
  bulwark: { paint: 0x2a0d22, accent: 0xffd0ee, metalness: .6, roughness: .36, dial: { sides: 8, r: .054, style: 'bars' }, wheel: 0, build: (b) => {
    core(b, 'keys', { wide: 1.15 });
    b.plate('shell', [[-.62, -.12], [-.5, .1], [-.16, .16], [.16, .16], [.5, .1], [.62, -.12], [.3, -.26], [-.3, -.26]], .05, [0, .9, .86], [-.5, 0, 0]);
    b.both((s) => {
      b.loft('shell', [.9, s * .3, .86, .2, .05], [1.5, s * .34, .74, .16, .05], [2.2, s * .38, .6, .1, .035], [2.6, s * .4, .52, .03, .012]); // ram blades
      b.rod('light', [s * .16, .925, .95], [s * .3, .655, 2.2], .009); b.rod('accent', [s * .46, .925, .98], [s * .46, .645, 2.2], .007);
      for (let i = 0; i < 4; i++) b.rod('light', [s * (.12 + i * .1), 1.035 - i * .014, .8], [s * (.19 + i * .1), 1.025 - i * .014, .8], .012, .01);
    });
  }, roof: (b) => { b.both((s) => {
    const hoop = (x: number, r: number, w: number, m: Mat, sides = 8) => b.ring(m, [s * x, -.52, .1], r, w, [0, Math.PI / 2, 0], 1, 64, sides);
    hoop(.74, 1.02, .075, 'shell'); hoop(.655, 1.0, .008, 'light', 5); hoop(.665, .9, .005, 'accent', 5);
    for (let i = 0; i < 7; i++) { const a = .35 + i * .3; b.rod('light', [s * .655, -.52 + Math.sin(a) * .93, .1 + Math.cos(a) * .93], [s * .655, -.52 + Math.sin(a) * .985, .1 + Math.cos(a) * .985], .03, .006); }
  });
    for (const a of [1.15, 1.75]) b.rod('dark', [-.72, -.52 + Math.sin(a) * 1.02, .1 + Math.cos(a) * 1.02], [.72, -.52 + Math.sin(a) * 1.02, .1 + Math.cos(a) * 1.02], .03, .02);
  } },
  // 🥇 argon: a sports runner on gold forks, with the gold front wheel standing clear of the nose
  argon: { paint: 0x07403a, accent: 0xffb648, metalness: .5, roughness: .3, dial: { sides: 48, r: .06, style: 'needle' }, wheel: 1.1, build: (b) => {
    core(b, 'vents', { knees: null });
    b.loft('shell', [.42, 0, .92, .32, .08], [.66, 0, .98, .29, .08], [.95, 0, .93, .2, .08], [1.12, 0, .87, .1, .05]);
    b.both((s) => {
      b.tube('metal', [[s * .3, .93, .46], [s * .27, .9, .8], [s * .24, .7, 1.45]], .032, 8); b.tube('accent', [[s * .3, .966, .46], [s * .27, .936, .8], [s * .24, .74, 1.42]], .006);
      b.ring('accent', [s * .19, .6, 1.6], .56, .022, [0, Math.PI / 2, 0]); b.ring('dark', [s * .17, .6, 1.6], .5, .05, [0, Math.PI / 2, 0]);
      b.loft('shell', [-.4, s * .42, .55, .08, .1], [.05, s * .48, .7, .08, .14], [.5, s * .42, .84, .05, .06]); b.tube('light', [[s * .5, .62, -.4], [s * .56, .8, .05], [s * .46, .91, .5], [s * .27, 1.03, .7], [s * .1, .94, 1.05]], .006);
    });
    b.screen({ w0: .28, w1: .27, y0: 1.03, y1: 1.21, z0: .82, z1: .58, wrap: .2, dip: .04 });
  } },
  // 🚜 moto: all tyre. A fat drum of rubber ahead under a yellow-lit guard, and blocks where others have blades
  moto: { paint: 0x4a1c06, accent: 0xffe04a, metalness: .4, roughness: .45, dial: { sides: 8, r: .056, style: 'arc' }, wheel: 0, build: (b) => {
    core(b, 'vents', { wide: 1.35 });
    b.add('dark', new THREE.CylinderGeometry(.6, .6, .74, 40, 1), [0, .42, 1.5], [0, 0, Math.PI / 2]);
    for (const x of [-.36, -.13, .13, .36]) b.ring('accent', [x, .42, 1.5], .605, .012, [0, Math.PI / 2, 0]);
    for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; b.add('dark', new THREE.BoxGeometry(.7, .05, .09), [0, .42 + Math.sin(a) * .61, 1.5 + Math.cos(a) * .61], [-a + Math.PI / 2, 0, 0]); }
    b.loft('shell', [.42, 0, .92, .5, .08], [.7, 0, .98, .48, .07], [.95, 0, .96, .44, .05]); b.rod('light', [-.4, 1.03, .92], [.4, 1.03, .92], .014, .01);
    b.both((s) => {
      b.loft('shell', [-.3, s * .5, .66, .12, .16], [.2, s * .56, .8, .12, .18], [.6, s * .52, .86, .1, .14], [1.0, s * .5, .8, .07, .1]); b.tube('dark', [[s * .3, 1.0, .54], [s * .52, 1.09, .52], [s * .62, 1.0, .3], [s * .6, .85, .1]], .026, 8);
      for (let i = 0; i < 4; i++) b.add('accent', new THREE.BoxGeometry(.05, .01, .055), [s * .55, .985 + i * .006, .24 + i * .1]); b.tube('light', [[s * .3, 1.03, .49], [s * .52, 1.12, .51], [s * .62, 1.03, .29]], .005);
    });
  } },
  // 🪶 agile: white composite and lilac pinstripes, thin and open, nothing it does not need
  agile: { paint: 0xaab2bd, accent: 0xd49bff, metalness: .15, roughness: .4, dial: { sides: 48, r: .046, style: 'rays' }, wheel: .9, build: (b) => {
    core(b, 'spine', { wide: .8, knees: null });
    b.both((s) => {
      b.loft('shell', [.4, s * .19, .9, .1, .05], [.7, s * .17, .97, .1, .055], [1.15, s * .1, .92, .07, .05], [1.6, s * .05, .8, .02, .02]);
      b.tube('accent', [[s * .24, .955, .4], [s * .23, 1.03, .7], [s * .14, .975, 1.15], [s * .055, .825, 1.58]], .006); b.tube('light', [[s * .085, .955, .42], [s * .07, 1.02, .7], [s * .035, .965, 1.15]], .005);
      b.loft('shell', [-.45, s * .3, .62, .035, .08], [.0, s * .4, .74, .03, .1], [.42, s * .5, .9, .02, .06], [.6, s * .56, 1.0, .006, .02]); b.tube('light', [[s * .33, .71, -.42], [s * .425, .85, 0], [s * .515, .97, .42]], .005);
      b.plate('shell', [[0, 0], [.16, .03], [.2, .1], [.02, .05]].map(([x, y]): [number, number] => [s * x, y]), .008, [s * .32, 1.03, .8], [.2, s * .5, 0]); // winglets
    });
  } },
  // 🏁 flynn: white tank, red band and a clear round screen, with analogue dials in chrome cups
  flynn: { paint: 0xb7bcc2, accent: 0xff2a20, metalness: .1, roughness: .32, dial: { sides: 48, r: .062, style: 'needle' }, wheel: 1, build: (b) => {
    core(b, 'stripe', { wide: 1.15 });
    b.loft('shell', [.42, 0, .91, .4, .07], [.68, 0, .97, .36, .08], [1.05, 0, .9, .24, .1], [1.38, 0, .78, .12, .07]);
    b.tube('accent', [[0, .9, -.3], [0, .892, 0], [0, .87, .16]], .03, 6); b.tube('accent', [[0, 1.035, .62], [0, .99, 1.0], [0, .84, 1.36]], .024, 6);
    b.both((s) => {
      b.loft('shell', [-.4, s * .44, .52, .07, .12], [.05, s * .5, .68, .08, .15], [.5, s * .45, .84, .06, .08]); b.plate('dark', [[-.12, -.05], [.13, -.03], [.1, .06], [-.08, .06]], .01, [s * .575, .74, .04], [0, s * Math.PI / 2, 0]);
      b.tube('light', [[s * .4, .985, .44], [s * .36, 1.05, .68], [s * .23, 1.0, 1.05], [s * .1, .85, 1.38]], .005);
      b.tube('metal', [[s * .33, .93, .5], [s * .28, .86, .85], [s * .22, .68, 1.4]], .022, 8);
    });
    b.screen({ w0: .33, w1: .3, y0: 1.03, y1: 1.215, z0: .8, z1: .56, wrap: .24, dip: .12, rimW: .0045 });
  } },
  // ⚔️ halberd: the nose is split into two axe heads that arch up and over the front wheel
  halberd: { paint: 0x4a2009, accent: 0xff7a1c, metalness: .65, roughness: .3, dial: { sides: 6, r: .056, style: 'needle' }, wheel: 1, build: (b) => {
    core(b, 'chevrons', { knees: null });
    b.loft('dark', [.42, 0, .9, .2, .07], [.8, 0, .94, .12, .06], [1.2, 0, .84, .05, .05]);
    b.both((s) => {
      b.loft('shell', [.2, s * .5, .82, .06, .1], [.6, s * .43, .97, .05, .12], [1.1, s * .36, 1.0, .035, .14], [1.7, s * .31, .92, .03, .17], [2.25, s * .28, .66, .022, .19], [2.6, s * .27, .3, .006, .12]);
      b.tube('light', [[s * .52, .93, .2], [s * .44, 1.095, .6], [s * .365, 1.145, 1.1], [s * .31, 1.095, 1.7], [s * .28, .86, 2.25], [s * .27, .42, 2.6]], .0075);
      b.tube('accent', [[s * .43, .84, .5], [s * .34, .86, 1.1], [s * .29, .76, 1.7]], .006); vents(b, 'accent', [s * .385, .95, .7], 4, [s * -.013, .003, .1], [.006, .07, .018], [.35, 0, 0]);
      b.loft('shell', [-.5, s * .5, .62, .05, .1], [-.1, s * .56, .78, .045, .12], [.25, s * .52, .86, .04, .06]); b.tube('light', [[s * .53, .73, -.5], [s * .6, .9, -.1], [s * .555, .92, .25]], .006);
    });
  } },
  // ☀️ solstice: a sun crescent. Two gold horns sweep forward and a corona stands behind the seat
  solstice: { paint: 0x4d3f16, accent: 0xffe9ae, metalness: .8, roughness: .26, dial: { sides: 48, r: .058, style: 'rays' }, wheel: .8, build: (b) => {
    core(b, 'spine');
    b.loft('shell', [.42, 0, .91, .3, .07], [.7, 0, .97, .26, .07], [1.0, 0, .92, .14, .06], [1.25, 0, .84, .04, .02]);
    b.both((s) => {
      b.loft('shell', [-.5, s * .46, .66, .06, .08], [.1, s * .6, .8, .07, .08], [.8, s * .66, .87, .06, .06], [1.6, s * .5, .82, .045, .045], [2.3, s * .2, .72, .012, .015]);
      b.tube('light', [[s * .48, .755, -.5], [s * .62, .89, .1], [s * .68, .94, .8], [s * .51, .875, 1.6], [s * .21, .745, 2.3]], .007); b.tube('accent', [[s * .53, .82, .15], [s * .59, .885, .8], [s * .45, .825, 1.58]], .005);
    });
    for (let i = -4; i <= 4; i++) { const a = i * .2; b.rod(i % 2 ? 'accent' : 'light', [Math.sin(a) * .1, 1.047 - Math.abs(i) * .003, .62 + Math.cos(a) * .1], [Math.sin(a) * .24, 1.04 - Math.abs(i) * .008, .62 + Math.cos(a) * .24], .006, .004); }
  }, roof: (b) => { const arc = (r: number, w: number, m: Mat, z: number) => b.ring(m, [0, -.35, z], r, w, [-.18, 0, .32], .4, 60); arc(.98, .03, 'shell', .28); arc(.945, .006, 'light', .26); arc(1.02, .005, 'accent', .27); } },
  // ⏱️ chronos: a watch with the back off. Brass plates, meshing wheels at each side and hour marks round the nose
  chronos: { paint: 0x4a3217, accent: 0x59f0dc, metalness: .85, roughness: .28, dial: { sides: 48, r: .06, style: 'needle' }, wheel: 1, build: (b) => {
    core(b, 'spine', { knees: 'metal' });
    b.loft('shell', [.42, 0, .9, .28, .06], [.72, 0, .95, .24, .07], [1.05, 0, .9, .15, .06], [1.5, 0, .76, .06, .04]);
    for (let i = -5; i <= 5; i++) { const a = i * .24, long = i % 5 === 0; b.rod(long ? 'accent' : 'light', [Math.sin(a) * .3, .985 - Math.abs(i) * .004, .62 + Math.cos(a) * .3], [Math.sin(a) * (long ? .375 : .35), .98 - Math.abs(i) * .005, .62 + Math.cos(a) * (long ? .375 : .35)], long ? .009 : .005, .004); }
    const wheel = (s: 1 | -1, x: number, y: number, z: number, r: number, teeth: number, mat: Mat) => b.inside([s * x, y, z], [-1.25, s * -.3, 0], () => {
      b.ring(mat, [0, 0, 0], r * .86, r * .1, [0, 0, 0], 1, 36); b.ring('light', [0, 0, -r * .11], r * .74, .003, [0, 0, 0], 1, 36, 5); b.ring('metal', [0, 0, 0], r * .2, r * .07, [0, 0, 0], 1, 20);
      for (let i = 0; i < teeth; i++) { const a = i / teeth * Math.PI * 2; b.add(mat, new THREE.BoxGeometry(r * .12, r * .14, r * .17), [Math.cos(a) * r, Math.sin(a) * r, 0], [0, 0, a]); }
      for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; b.rod('metal', [Math.cos(a) * r * .2, Math.sin(a) * r * .2, 0], [Math.cos(a) * r * .8, Math.sin(a) * r * .8, 0], r * .08); }
    });
    b.both((s) => {
      wheel(s, .5, .87, .62, .145, 20, 'metal'); wheel(s, .37, .9, .87, .085, 13, 'shell'); wheel(s, .56, .72, .3, .1, 15, 'shell');
      b.loft('shell', [-.5, s * .46, .58, .06, .1], [.05, s * .58, .66, .05, .1], [.7, s * .6, .76, .045, .07], [1.4, s * .36, .72, .03, .05], [1.9, s * .16, .66, .01, .02]);
      b.tube('light', [[s * .49, .69, -.5], [s * .615, .77, .05], [s * .635, .835, .7], [s * .385, .78, 1.4], [s * .17, .69, 1.9]], .006); b.tube('metal', [[s * .3, .86, .4], [s * .28, .86, .95], [s * .16, .8, 1.45]], .016, 8);
    });
  } },
  // 🎠 carousel: painted scrollwork, a string of bulbs down each side and a striped awning overhead
  carousel: { paint: 0x5a1238, accent: 0xffc83c, metalness: .45, roughness: .24, dial: { sides: 8, r: .058, style: 'arc' }, wheel: .9, build: (b) => {
    core(b, 'keys');
    b.loft('shell', [.42, 0, .91, .3, .07], [.7, 0, .965, .27, .075], [1.0, 0, .92, .18, .07], [1.3, 0, .82, .08, .05]);
    const bulbs = (pts: readonly P3[], n: number, r: number) => new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))).getSpacedPoints(n).forEach((p, i) => b.add(i % 2 ? 'accent' : 'light', new THREE.IcosahedronGeometry(r, 1), [p.x, p.y, p.z]));
    b.both((s) => {
      const rail: P3[] = [[s * .46, .72, -.4], [s * .6, .86, .1], [s * .58, .97, .65], [s * .4, .96, 1.15], [s * .3, .8, 1.6], [s * .38, .66, 1.95]];
      b.tube('shell', rail, .032, 10); bulbs(rail.map(([x, y, z]) => [x, y + .036, z] as P3), 22, .0095);
      b.ring('accent', [s * .47, .87, .9], .085, .008, [-1.2, s * -.35, 0], .8, 36); b.ring('light', [s * .47, .872, .9], .05, .005, [-1.2, s * -.35, 1], .8, 30);
      b.tube('accent', [[s * .24, 1.0, .5], [s * .22, 1.02, .75], [s * .13, .97, 1.05], [s * .05, .86, 1.3]], .006);
    });
  }, roof: (b) => {
    const n = 14; for (let i = 0; i <= n; i++) { const a = -.95 + (i / n) * 1.9; b.rod(i % 2 ? 'accent' : 'shell', [Math.sin(a) * .3, Math.cos(a) * .22 + .02, -.5], [Math.sin(a) * .95, Math.cos(a) * .62 - .36, .3], i % 2 ? .01 : .035, .008); }
    for (let i = 0; i < n; i++) { const a = -.95 + ((i + .5) / n) * 1.9; b.add('accent', new THREE.IcosahedronGeometry(.013, 1), [Math.sin(a) * .97, Math.cos(a) * .63 - .385, .31]); }
  } },
};

export const hasKit = (model: string) => model in KITS;
export const KIT_MODELS = Object.keys(KITS);

/** The bodywork, dials and roof for a model, or null for the blade, whose sculpted cockpit is already its own. */
export function cockpitKit(model: string, color: number, lite = false) {
  const kit = KITS[model]; if (!kit) return null;
  const b = bench(color, kit, lite); kit.build(b); cluster(b, kit.dial.style, color, kit.accent);
  // dial cups, in the machine's own shape
  const { sides, r } = kit.dial, turn = sides === 4 ? Math.PI / 4 : sides === 3 ? Math.PI / 2 : sides === 8 ? Math.PI / 8 : 0;
  b.both((s) => { const face = b.add('dark', new THREE.CircleGeometry(r + .012, Math.max(sides, 3), turn), [s * GAUGE_X, 1.058, .31]); face.lookAt(0, 1.27, -.2); face.translateZ(-.012);
    for (const [m, rr, w, out] of [['dark', r + .012, .011, 0], ['light', r + .003, .0022, .008]] as const) { const o = b.ring(m, [s * GAUGE_X, 1.058, .31], rr, w, [0, 0, 0], 1, sides, 5); o.lookAt(0, 1.27, -.2); o.translateZ(out); o.rotateZ(turn); } });
  let roof: THREE.Group | null = null;
  if (kit.roof) { const t = bench(color, kit, lite); kit.roof(t); roof = t.finish(); roof.name = 'Canopy'; roof.position.set(0, 1.57, 0); }
  return { body: b.finish(), roof, dial: kit.dial, wheel: kit.wheel };
}
/** 🗡️ The Blade keeps its sculpted body and gets the same housing and switchgear round its display. */
export function bladeCluster(color: number, lite = false) {
  const b = bench(color, { paint: 0x0c1a26, accent: 0xd8fbff, dial: { sides: 48, r: .05, style: 'arc' }, wheel: 1, build: () => {} }, lite); cluster(b, 'arc', color, 0xd8fbff); return b.finish();
}
const hex = (c: number) => '#' + new THREE.Color(c).getHexString();
/** 🎛️ How the live display is dressed for a machine. */
export function dashSkin(model: string, color: number): DashSkin {
  const k = KITS[model]; return { style: k?.dial.style ?? 'arc', tint: hex(color), accent: hex(k?.accent ?? 0xd8fbff) };
}
