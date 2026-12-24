// ⚖️ Each coin is ten thousand dollars. 25 against 39. Seven coins cross over, and the beam comes level at 32 each.
import * as THREE from 'three';
import {CUE, SHOT, damp, mix, outCubic, prog, rand, seg, smooth, track} from '../clock.js';
import {makeEnv, makeFloor} from '../engine.js';
import {hue, makeLights} from '../lights.js';
import {GOLD, scratches} from '../materials.js';
import {glowPlane, makeAir} from './air.js';

const lathe = (pts, n = 96) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n);
const arc = (cx, cy, r, a, b, n = 10) => Array.from({length: n}, (_, i) => { const u = mix(a, b, i / (n - 1)); return [cx + r * Math.cos(u), cy + r * Math.sin(u)]; });
const CX = 1.95, PIVOT = 4.02, ARM = 1.92, DROP = 2.62, PAN = .98, CR = .36, CT = .062, TILT = .19;
const L0 = 25, R0 = 39, MOVE = 7;
const SPOT = Array.from({length: 3}, (_, i) => { const a = i * 2.0944 + .52; return [.45 * Math.cos(a), .45 * Math.sin(a)]; });
const slot = (n) => [...SPOT[n % 3], Math.floor(n / 3)];
export const GO = CUE.keeps - .42, LAND = GO + .62, STEP = .10, LEVEL = LAND + STEP * (MOVE - 1);
export const moved = (t) => Array.from({length: MOVE}, (_, i) => (t >= LAND + i * STEP ? 1 : 0)).reduce((a, b) => a + b, 0);

export const buildBalance = async (gl) => {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x05020c); scene.fog = new THREE.FogExp2(0x05020c, .022);
  scene.environment = makeEnv(gl, [{p: [0, 10, 3], s: [10, 2.2], c: 0xfff1dc, i: 7}, {p: [-9, 4, 4], s: [1.5, 10], c: 0xffe3bd, i: 11}, {p: [9, 4, 1], s: [2.8, 9], c: 0x8a4dff, i: 7}, {p: [4, 3, 10], s: [.8, 8], c: 0xffffff, i: 5}, {p: [-4, 4, 12], s: [6, 6], c: 0xffd8aa, i: 1.6}, {p: [6, 3, 12], s: [4, 6], c: 0xb79aff, i: .9}, {p: [0, 2, -10], s: [14, 1.3], c: 0x6a34c8, i: 3}, {p: [-2, -3.5, 11], s: [16, 5], c: 0xffcf9c, i: 1.5}]);
  const floor = makeFloor({color: 0x07040f, rough: .012, strength: .95, material: {envMapIntensity: .06, specularIntensity: 0}}); scene.add(floor.mesh);
  const scr = scratches(31, 0, 112); scr.repeat.set(1.3, 1.3);
  const metal = (color, roughness, o = {}) => new THREE.MeshPhysicalMaterial({color, metalness: 1, roughness, roughnessMap: scr, clearcoat: .35, clearcoatRoughness: .1, side: THREE.DoubleSide, ...o});
  const gold = metal(GOLD, .32), dark = metal(0x6d6386, .4), pearl = metal(0xe2dbf0, .36), violet = metal(0x9a70f5, .34), hot = metal(0xffd07a, .3, {emissive: 0xff9428, emissiveIntensity: .1});
  const M = (g, m, x = 0, y = 0, z = 0, p = scene) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
  // 🏛️ column
  M(lathe([[0, 0], [.98, 0], ...arc(.98, .06, .06, -Math.PI / 2, Math.PI / 2, 9), [.92, .14], ...arc(.82, .20, .06, -Math.PI / 2, Math.PI / 2, 8), [.62, .28], [.36, .34], [.22, .44], [.15, .60], ...arc(.13, .70, .07, -1.2, 1.2, 9), [.095, .82], [.075, 1.6], [.066, 2.9], [.075, 3.3], ...arc(.09, 3.40, .07, -1.2, 1.2, 9), [.07, 3.52], [.085, 3.66], [.06, 3.8], [.05, 4.0], [0, 4.02]], 128), gold, CX);
  M(lathe([[0, 0], [.05, .0], [.075, .05], ...arc(0, .19, .115, -1.0, 1.25, 14), [.03, .33], [.012, .46], [0, .5]]), gold, CX, PIVOT + .02);
  const beam = new THREE.Group(); beam.position.set(CX, PIVOT, 0); scene.add(beam);
  const half = (s) => { const top = Array.from({length: 40}, (_, i) => { const u = i / 39; return [s * u * ARM, .115 * (1 - u) ** .8 + .028 + .05 * Math.sin(Math.PI * u) * (1 - u)]; }), bot = [...top].reverse().map(([x, y]) => [x, -y * .62 - .012]); return [...top, ...bot]; };
  [1, -1].forEach((s) => { const g = new THREE.ExtrudeGeometry(new THREE.Shape(half(s).map((p) => new THREE.Vector2(...p))), {depth: .07, bevelEnabled: true, bevelThickness: .016, bevelSize: .012, bevelSegments: 3}); g.translate(0, 0, -.035); M(g, gold, 0, 0, 0, beam); M(new THREE.SphereGeometry(.06, 32, 24), gold, s * ARM, 0, 0, beam); });
  M(new THREE.CylinderGeometry(.13, .13, .2, 48).rotateX(Math.PI / 2), gold, 0, 0, 0, beam); M(new THREE.CylinderGeometry(.075, .075, .225, 48).rotateX(Math.PI / 2), violet, 0, 0, 0, beam); M(new THREE.CylinderGeometry(.004, .014, 1.05, 10), hot, 0, -.6, .1, beam);
  // 🍽️ pans on three chains, links and all
  const panG = lathe([[0, 0], [.5, .012], [PAN - .1, .05], [PAN, .11], ...arc(PAN, .125, .018, -.8, 2.6, 8), [PAN - .1, .075], [.5, .036], [0, .026]], 128), LINKS = 40, linkG = new THREE.TorusGeometry(.026, .0062, 8, 14).scale(.72, 1.15, 1);
  const pans = [-1, 1].map((s) => { const g = new THREE.Group(); scene.add(g); M(panG, gold, 0, 0, 0, g); M(new THREE.TorusGeometry(.07, .013, 12, 32), gold, 0, DROP - .08, 0, g); M(new THREE.SphereGeometry(.034, 24, 16), gold, 0, DROP - .18, 0, g);
    const im = new THREE.InstancedMesh(linkG, gold, LINKS * 3), o = new THREE.Object3D(), A = new THREE.Vector3(0, DROP - .2, 0); im.castShadow = true; for (let c = 0; c < 3; c++) { const a = c * 2.0944 + 1.5708 + .2, B = new THREE.Vector3((PAN - .01) * Math.cos(a), .125, (PAN - .01) * Math.sin(a)); for (let i = 0; i < LINKS; i++) { o.position.lerpVectors(A, B, (i + .5) / LINKS); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()); o.rotateY(i % 2 ? 1.5708 : 0); o.updateMatrix(); im.setMatrixAt(c * LINKS + i, o.matrix); } } g.add(im); return {g, s}; });
  // 🪙 coins
  const reed = (g) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z); if (r > CR - .004) { const a = Math.atan2(z, x), k = 1 - .012 * (.5 + .5 * Math.sin(a * 64)); p.setX(i, x * k); p.setZ(i, z * k); } } g.computeVertexNormals(); return g; };
  const coinG = reed(lathe([[0, .01], [CR - .06, .01], [CR - .05, 0], [CR - .01, 0], [CR, .010], [CR, CT - .012], [CR - .01, CT - .002], [CR - .05, CT - .002], [CR - .06, CT - .012], [0, CT - .012]], 192));
  const inst = (m, n) => { const o = new THREE.InstancedMesh(coinG, m, n); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; scene.add(o); return o; };
  const left = inst(pearl, L0), right = inst(violet, R0 - MOVE), over = inst(hot, MOVE);
  const key = new THREE.SpotLight(0xffe8cb, 900, 0, .6, .85, 2); key.castShadow = true; key.shadow.mapSize.set(1536, 1536); key.shadow.camera.near = 4; key.shadow.camera.far = 24; key.shadow.bias = -.0006; key.shadow.normalBias = .012; key.target.position.set(CX, 2, 0);
  const rim = new THREE.PointLight(0x8a4dff, 60, 0, 2); rim.position.set(CX + 3, 4.5, -4.5); scene.add(key, key.target, rim, glowPlane([1, 3, -11], [24, 10], 0x6b2a8f, .34)); const air = makeAir({motes: 240, box: [13, 6, 8], at: [1, 2.6, 0], scale: 1.1}); scene.add(air.group);
  const NL = 150, lights = makeLights(NL, {mirror: true}); for (let i = 0; i < NL; i++) lights.tint(i, ...hue(rand(i, 1)));

  const O = new THREE.Object3D(), base = [new THREE.Vector3(), new THREE.Vector3()], V = new THREE.Vector3(), W = new THREE.Vector3();
  // 🎯 the beam follows the weight, then rings down
  const angle = (t) => { const k = smooth(prog(t, LAND - .02, LEVEL + .3)); return -TILT * (1 - k) + .035 * damp(t - LEVEL - .15, 1.1, 2.0) + .006 * Math.sin(t * 2.1) * (1 - k); };
  const coinAt = (o, side, n, i) => { const [x, z, h] = slot(n); return o.set(base[side].x + x + (rand(i, 40 + side) - .5) * .022, base[side].y + .036 + h * CT, base[side].z + z + (rand(i, 42 + side) - .5) * .022); };
  const update = (t) => {
    const a = angle(t); beam.rotation.z = a; pans.forEach(({g, s}, i) => { base[i].set(CX + s * ARM * Math.cos(a), PIVOT + s * ARM * Math.sin(a) - DROP - .05, 0); const sw = .012 * Math.sin(t * 1.7 + i * 2); g.position.copy(base[i]); g.rotation.y = .2 * s + sw; });
    const lay = (im, i, p, rx = 0, rz = 0) => { O.position.copy(p); O.rotation.set(rx, rand(i, 44) * 6, rz); O.updateMatrix(); im.setMatrixAt(i, O.matrix); im.instanceMatrix.needsUpdate = true; };
    for (let i = 0; i < L0; i++) lay(left, i, coinAt(V, 0, i, i)); for (let i = 0; i < R0 - MOVE; i++) lay(right, i, coinAt(V, 1, i, i));
    for (let i = 0; i < MOVE; i++) { const u = smooth(prog(t, LAND + i * STEP - .62, LAND + i * STEP)); coinAt(V, 1, R0 - 1 - i, 60 + i); coinAt(W, 0, L0 + i, 60 + i); V.lerp(W, u); V.y += 1.25 * Math.sin(Math.PI * u); V.z += .95 * Math.sin(Math.PI * u); lay(over, i, V, Math.PI * 2 * u, .5 * Math.sin(Math.PI * u)); }
    hot.emissiveIntensity = .03 + .10 * Math.sin(Math.PI * prog(t, GO, LEVEL + .5));
    for (let i = 0; i < NL; i++) lights.put(i, (rand(i, 2) - .5) * 42, .3 + 7.5 * rand(i, 3) ** 1.5, -7 - 15 * rand(i, 4), .03, (.6 + 10 * rand(i, 5) ** 5) * (.8 + .2 * Math.sin(t * 1.5 + i)) * mix(1, .4, seg(t, GO, GO + .8)));
    lights.flush(); air.update(t); scene.environmentRotation.set(0, mix(-.55, .5, prog(t, SHOT.balance, SHOT.close)), 0);
  };
  const at = (t) => { update(t); const s = SHOT.balance;
    const [x, y, z, lx, ly, f] = track([[s - .1, 5.6, 1.5, 3.0, 3.6, 1.35, 3.4], [s + .75, 4.6, 1.9, 4.6, 3.0, 1.8, 4.9], [GO + .35, 1.6, 2.6, 10.6, .55, 2.25, 10.6], [SHOT.close + .1, .9, 2.5, 10.1, .55, 2.22, 10.1]], t);
    return {pos: [x, y, z], look: [lx, ly, 0], fov: 32, focus: f, aperture: .05, lightAperture: .28, spp: 22, exposure: 1.04, bloom: .10, streaks: .08, vig: .5, fade: 1 - .97 * seg(t, SHOT.close - .55, SHOT.close - .06)}; };
  return {scene, floor, lights, at, anchors: (t) => { angle(t); return {a: [base[0].x, base[0].y - .02, .9], b: [base[1].x, base[1].y - .02, .9]}; }, light: ([a, b]) => key.position.set(CX - 5 + a, 9 + b * .5, 7 + b)};
};
