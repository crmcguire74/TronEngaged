// 🏠 One place. Everything the couple owns and owes glides in from the dark and settles on one lit stage.
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {CUE, SHOT, damp, mix, outCubic, outExpo, prog, rand, seg, smooth, track} from '../clock.js';
import {makeEnv, makeFloor} from '../engine.js';
import {hue, makeLights} from '../lights.js';
import {GOLD, scratches} from '../materials.js';
import {loadFont3d, text3d} from '../text.js';
import {glowPlane, makeAir} from './air.js';

const lathe = (pts, n = 96) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n);
const arc = (cx, cy, r, a, b, n = 10) => Array.from({length: n}, (_, i) => { const u = mix(a, b, i / (n - 1)); return [cx + r * Math.cos(u), cy + r * Math.sin(u)]; });
// ♟️ the turned foot every piece stands on, like a chess set
const FOOT = [[0, 0], [.50, 0], ...arc(.50, .05, .05, -Math.PI / 2, Math.PI / 2, 9), [.46, .115], [.455, .13], ...arc(.44, .16, .03, -Math.PI / 2, Math.PI / 2, 8), [.40, .20], [0, .20]];
const TOP = .2;

// [key, label, value, x, start x, start z, delay]
export const PIECES = Object.freeze([
  {k: 'home', label: 'Home', value: '$480,000', x: -3.55, from: [-7.4, 2.6], d: .00},
  {k: 'retire', label: 'Retirement', value: '$240,000', x: -2.13, from: [-4.4, -8.5], d: .14},
  {k: 'firm', label: 'Business', value: '$120,000', x: -.71, from: [2.2, 6.4], d: .24},
  {k: 'cash', label: 'Accounts', value: '$60,000', x: .71, from: [5.2, -6.5], d: .34},
  {k: 'loan', label: 'Mortgage', value: '−$200,000', x: 2.13, from: [10.5, 3.6], d: .46, debt: 1},
  {k: 'cards', label: 'Loans and cards', value: '−$60,000', x: 3.55, from: [8.6, -5.4], d: .56, debt: 1},
]);
const Z = (x) => .055 * x * x - .35;
const T0 = CUE.brings - .28;
export const landAt = (p) => T0 + p.d + 1.42;

export const buildPlace = async (gl, url) => {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x05020c); scene.fog = new THREE.FogExp2(0x05020c, .028);
  scene.environment = makeEnv(gl, [{p: [0, 9, 3], s: [9, 2.2], c: 0xfff1dc, i: 7}, {p: [-9, 4, 4], s: [1.5, 9], c: 0xffe6c4, i: 11}, {p: [9, 4, 1], s: [2.6, 9], c: 0x8a4dff, i: 7}, {p: [3.5, 3, 10], s: [.7, 7], c: 0xffffff, i: 5}, {p: [-3, 6, 9], s: [5, .6], c: 0xffd3a0, i: 6}, {p: [0, 3, -10], s: [12, 1.2], c: 0x6a34c8, i: 3}, {p: [-6, 2.6, 12], s: [11, 6], c: 0xffe0bc, i: 2.1}, {p: [7, 2.2, 12], s: [7, 7], c: 0xc4adff, i: 2.0}, {p: [-3, -3.5, 11], s: [16, 5], c: 0xffcf9c, i: 1.3}]);
  const floor = makeFloor({color: 0x07040f, rough: .012, strength: .95, material: {envMapIntensity: .06, roughness: .5, specularIntensity: 0}}); scene.add(floor.mesh);
  const s = scratches(8, 0, 112); s.repeat.set(1.4, 1.4);
  const metal = (color, roughness, o = {}) => new THREE.MeshPhysicalMaterial({color, metalness: 1, roughness, roughnessMap: s, clearcoat: .35, clearcoatRoughness: .12, ...o});
  const gold = metal(GOLD, .34), iron = metal(0x857c9e, .44), pearl = new THREE.MeshPhysicalMaterial({color: 0xf3edf9, roughness: .16, clearcoat: 1, clearcoatRoughness: .04, sheen: .4, sheenColor: new THREE.Color(0xbfa2ff)}), violet = metal(0x8b5cf0, .36);
  const lit = new THREE.MeshBasicMaterial({color: new THREE.Color(3.4, 1.9, .75)}), dark = new THREE.MeshPhysicalMaterial({color: 0x120a1e, roughness: .3, clearcoat: 1});
  const M = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o; };
  const foot = lathe(FOOT), font = await loadFont3d(url, 'Cormorant-SemiBold');

  const house = () => { const g = new THREE.Group(), w = .37, h = .46, r = .36, sh = new THREE.Shape([[-w, 0], [w, 0], [w, h], [0, h + r], [-w, h]].map((p) => new THREE.Vector2(...p)));
    const body = new THREE.ExtrudeGeometry(sh, {depth: .52, bevelEnabled: true, bevelThickness: .012, bevelSize: .012, bevelSegments: 3}); body.translate(0, 0, -.26); g.add(M(body, gold, 0, TOP));
    const L = Math.hypot(w, r) + .15, a = Math.atan2(r, w), roof = new RoundedBoxGeometry(L, .055, .70, 3, .018); [-1, 1].forEach((d) => { const m = M(roof, gold, d * (w / 2 + .035), TOP + h + r / 2 + .022, 0); m.rotation.z = -d * a; g.add(m); });
    g.add(M(new RoundedBoxGeometry(.12, .34, .12, 2, .012), gold, .2, TOP + h + .30, -.08), M(new RoundedBoxGeometry(.155, .29, .03, 2, .01), dark, 0, TOP + .15, .274));
    [-.225, .225].forEach((x) => g.add(M(new RoundedBoxGeometry(.13, .15, .02, 2, .006), lit, x, TOP + .27, .272))); g.add(M(new THREE.CylinderGeometry(.058, .058, .02, 32).rotateX(Math.PI / 2), lit, 0, TOP + .535, .272)); return g; };
  const egg = () => { const g = new THREE.Group(), pts = Array.from({length: 60}, (_, i) => { const a = Math.PI * i / 59 - Math.PI / 2, y = Math.sin(a), r = Math.cos(a) * (1 - .16 * y); return [.355 * r, .47 * (y + 1)]; });
    g.add(M(lathe([[0, 0], [.13, 0], [.09, .05], [.08, .09], ...arc(0, .42, .335, -1.15, -.42, 14), ...arc(0, .42, .30, -.42, -1.2, 14)]), gold, 0, TOP - .01), M(lathe(pts), pearl, 0, TOP + .115)); return g; };
  const tower = () => { const g = new THREE.Group(); g.add(M(new RoundedBoxGeometry(.52, 1.0, .46, 3, .018), violet, 0, TOP + .5), M(new RoundedBoxGeometry(.36, .24, .32, 3, .014), violet, 0, TOP + 1.1), M(new THREE.CylinderGeometry(.008, .012, .26, 12), gold, 0, TOP + 1.34), M(new RoundedBoxGeometry(.58, .035, .52, 2, .01), gold, 0, TOP + 1.0));
    const win = new RoundedBoxGeometry(.066, .095, .012, 1, .003); for (let r = 0; r < 6; r++) for (let c = 0; c < 4; c++) { const on = rand(r * 4 + c, 77) > .28; g.add(M(win, on ? lit : dark, (c - 1.5) * .108, TOP + .17 + r * .137, .232)); } return g; };
  const coin = () => { const g = new THREE.Group(), R = .44, T = .062, c = lathe([[0, -T + .016], [R - .075, -T + .016], [R - .062, -T], [R - .012, -T], [R, -T + .012], [R, T - .012], [R - .012, T], [R - .062, T], [R - .075, T - .016], [0, T - .016]], 128); c.rotateX(Math.PI / 2);
    const o = new THREE.Group(); o.position.set(0, TOP + R + .045, 0); o.add(M(c, gold)); const {letters, width} = text3d(font, '$', .62, .02, {bevel: .008}); const d = M(letters[0].g, gold, -width / 2, -.2, .052); o.add(d); o.rotation.y = .28; g.add(o, M(new RoundedBoxGeometry(.34, .09, .2, 3, .03), gold, 0, TOP + .035)); return g; };
  const weight = (k) => () => { const g = new THREE.Group(); g.add(M(lathe([[0, 0], [.34 * k, 0], ...arc(.34 * k, .03, .03, -Math.PI / 2, 0, 6), [.37 * k, .52 * k], ...arc(.32 * k, .52 * k, .05 * k, 0, Math.PI / 2, 8), [.17 * k, .60 * k], [.12 * k, .63 * k], [.10 * k, .68 * k], ...arc(0, .80 * k, .145 * k, -.85, Math.PI / 2, 16)]), iron, 0, TOP), M(lathe([[.372 * k, .1 * k], [.38 * k, .11 * k], [.38 * k, .13 * k], [.372 * k, .14 * k]]), gold, 0, TOP)); return g; };
  const BODY = {home: house, retire: egg, firm: tower, cash: coin, loan: weight(1.12), cards: weight(.74)}, SKIN = {home: gold, retire: gold, firm: violet, cash: gold, loan: iron, cards: iron};
  const pieces = PIECES.map((p) => { const g = BODY[p.k](); g.add(M(foot, SKIN[p.k])); scene.add(g); return {p, g}; });

  // ⭕ the stage: a low disc with a line of light around its edge
  const RS = 5.0, stage = new THREE.Group(), slab = M(lathe([[0, 0], [RS, 0], [RS, .05], [RS - .03, .08], [0, .08]], 200), new THREE.MeshPhysicalMaterial({color: 0x0d0719, roughness: .62, metalness: .2, clearcoat: .5, clearcoatRoughness: .45, envMapIntensity: .5}));
  slab.castShadow = false; const ringM = new THREE.MeshBasicMaterial({color: 0x000000}), ring = new THREE.Mesh(new THREE.TorusGeometry(RS + .012, .014, 10, 260).rotateX(Math.PI / 2), ringM); ring.position.y = .05; stage.add(slab, ring); stage.position.set(0, 0, .2); stage.scale.set(1, 1, .52); scene.add(stage);
  const key = new THREE.SpotLight(0xffe8cb, 700, 0, .62, .8, 2); key.castShadow = true; key.shadow.mapSize.set(1536, 1536); key.shadow.camera.near = 4; key.shadow.camera.far = 24; key.shadow.bias = -.0006; key.shadow.normalBias = .012; key.target.position.set(0, .3, 0);
  const rim = new THREE.PointLight(0x8a4dff, 46, 0, 2); rim.position.set(4, 4.5, -5); const warm = new THREE.PointLight(0xffa850, 0, 0, 2); warm.position.set(0, .5, 3.4); scene.add(key, key.target, rim, warm);
  scene.add(glowPlane([0, 3, -12], [22, 9], 0x6b2a8f, .34)); const air = makeAir({motes: 240, box: [14, 5, 10], at: [0, 2.4, 0], scale: 1.2}); scene.add(air.group);
  const NL = 150, lights = makeLights(NL, {mirror: true}); for (let i = 0; i < NL; i++) lights.tint(i, ...hue(rand(i, 1)));

  const update = (t) => {
    pieces.forEach(({p, g}, i) => { const a = T0 + p.d, u = prog(t, SHOT.place - .35 + p.d * .8, landAt(p)), e = 1 - (1 - u) ** 2.7, w = t - landAt(p) + .12; const x = mix(p.from[0], p.x, e), z = mix(p.from[1], Z(p.x), e), ph = rand(i, 5) * 6;
      const near = Math.min(1, (1 - e) * 6); g.position.set(x + .16 * Math.sin(t * .5 + ph) * near, .08, z); g.rotation.set(0, (p.k === 'home' ? .32 : 0) + (1 - e) * (i % 2 ? 2.4 : -2.4) + .02 * damp(w, 2.2, 5), .018 * damp(w, 3, 6)); });
    const on = seg(t, T0 + 1.25, T0 + 2.2); ringM.color.setRGB(5.2 * on, 2.9 * on, .95 * on); warm.intensity = 10 * on; key.intensity = mix(420, 860, on);
    for (let i = 0; i < NL; i++) lights.put(i, (rand(i, 2) - .5) * 44, .2 + 7 * rand(i, 3) ** 1.7, -9 - 16 * rand(i, 4), .03, (.5 + 9 * rand(i, 5) ** 5) * (.8 + .2 * Math.sin(t * 1.5 + i)) * mix(1, .42, on));
    lights.flush(); air.update(t); scene.environmentRotation.set(0, mix(-.6, .5, prog(t, SHOT.place, SHOT.missing)), 0);
  };
  const at = (t) => { update(t);
    const [x, y, z, lx, ly, f] = track([[SHOT.place - .1, -3.3, .80, 6.2, -1.7, .72, 7.0], [T0 + .3, -1.7, 1.10, 8.2, -.9, .82, 8.4], [T0 + 1.9, 0, 2.15, 10.9, 0, .52, 10.8], [SHOT.missing + .1, .5, 2.0, 10.2, 0, .50, 10.1]], t);
    return {pos: [x, y, z], look: [lx, ly, 0], fov: 32, focus: f, aperture: .07, lightAperture: .30, spp: 24, exposure: 1.06, bloom: .10, streaks: .07, vig: .55}; };
  const H0 = {home: 1.42, retire: 1.42, firm: 1.62, cash: 1.42, loan: 1.42, cards: 1.42};
  return {scene, floor, lights, at, anchors: () => PIECES.map((p) => [p.x, H0[p.k] + .08, Z(p.x)]), light: ([a, b]) => key.position.set(-4 + a, 9 + b * .5, 6.5 + b)};
};
