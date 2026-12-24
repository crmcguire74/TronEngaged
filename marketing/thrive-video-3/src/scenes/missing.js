// 🗓️ Thirty-six months of statements. Tiles turn to gold as they arrive. Three stay dark.
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {CUE, SHOT, back, damp, mix, outCubic, prog, rand, seg, smooth, track} from '../clock.js';
import {makeEnv, makeFloor} from '../engine.js';
import {hue, makeLights} from '../lights.js';
import {GOLD, canvasTex, scratches} from '../materials.js';
import {glowPlane, makeAir} from './air.js';

const COLS = 12, ROWS = 3, P = 1.0, MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' '), YEARS = ['2023', '2024', '2025'], Y0 = 1.02;
const GAPS = [[2, 0], [7, 1], [10, 2]], isGap = (c, r) => GAPS.some(([a, b]) => a === c && b === r);
const HITT = CUE.missing;
const sheet = (ink, draw) => canvasTex(4096, 1024, (x, w, h) => { x.clearRect(0, 0, w, h); const s = w / COLS, hh = h / ROWS; for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { x.save(); x.translate(c * s + s / 2, r * hh + hh / 2); x.textAlign = 'center'; x.fillStyle = ink; draw(x, MONTHS[c], YEARS[r], isGap(c, r)); x.restore(); } }, {aniso: 8});
export const buildMissing = async (gl) => {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x05020c); scene.fog = new THREE.FogExp2(0x05020c, .02);
  scene.environment = makeEnv(gl, [{p: [0, 9, 5], s: [16, 2], c: 0xfff1dc, i: 6}, {p: [-10, 3, 5], s: [2, 9], c: 0xffdcae, i: 9}, {p: [10, 4, 4], s: [2.4, 9], c: 0x8a4dff, i: 6}, {p: [-2, 2.6, 12], s: [14, .5], c: 0xffe2bd, i: 2.6}, {p: [3, 6, 11], s: [8, .8], c: 0xffffff, i: 3}, {p: [0, -3, 9], s: [14, 1.5], c: 0x4a2690, i: 1.6}, {p: [-7, 2.2, 13], s: [12, 7], c: 0xffe0b4, i: 1.7}, {p: [9, 2.2, 12], s: [14, 8], c: 0xffd3a0, i: 1.8}, {p: [0, 2.4, 14.5], s: [44, 11], c: 0xffd09a, i: .95}]);
  const floor = makeFloor({color: 0x07040f, rough: .016, strength: .7, material: {envMapIntensity: .05, specularIntensity: 0}}); scene.add(floor.mesh);
  const scr = scratches(12, 1, 122); scr.repeat.set(1, 1);
  const N = COLS * ROWS, body = new RoundedBoxGeometry(.93, .93, .15, 4, .04), plate = new RoundedBoxGeometry(.85, .85, .03, 3, .014);
  const iron = new THREE.MeshPhysicalMaterial({color: 0x2c2440, metalness: 1, roughness: .42, roughnessMap: scr, clearcoat: .5, clearcoatRoughness: .2}), gold = new THREE.MeshPhysicalMaterial({color: GOLD, metalness: 1, roughness: .40, roughnessMap: scr, clearcoat: .3, clearcoatRoughness: .1});
  const inst = (g, m, n = N) => { const o = new THREE.InstancedMesh(g, m, n); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; scene.add(o); return o; };
  const bodies = inst(body, iron), faces = inst(plate, gold);
  // 🔡 printed faces: one atlas for received, one for requested
  const quad = new THREE.PlaneGeometry(.85, .85), cell = new Float32Array(N * 2); for (let i = 0; i < N; i++) { cell[i * 2] = i % COLS; cell[i * 2 + 1] = Math.floor(i / COLS); }
  const ink = (map, o = {}) => { const g = quad.clone(); g.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 2)); const m = new THREE.MeshBasicMaterial({map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, ...o});
    m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aCell;').replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = vec2((aCell.x + .5 + (uv.x - .5) * .92) / ${COLS}., 1. - (aCell.y + .5 - (uv.y - .5) * .92) / ${ROWS}.);`); };
    const o2 = new THREE.InstancedMesh(g, m, N); o2.frustumCulled = false; scene.add(o2); return o2; };
  const front = ink(sheet('#2a1408', (x, m, y) => { x.font = '600 142px Cormorant'; x.fillText(m, 0, 26); x.font = '500 46px Outfit'; x.fillText(y, 0, 92); }));
  const rear = ink(sheet('rgba(214,200,245,.62)', (x, m, y, gap) => { if (gap) return; x.font = '600 142px Cormorant'; x.fillText(m, 0, 26); x.font = '500 46px Outfit'; x.fillText(y, 0, 92); }));
  const gapInk = ink(sheet('#ffcf86', (x, m, y, gap) => { if (!gap) return; x.font = '600 142px Cormorant'; x.fillText(m, 0, 18); x.font = '500 50px Outfit'; x.fillText('Missing', 0, 92); }));
  // 🔶 a thin frame of light around each gap
  const f = new THREE.Shape(); const q = .435, q2 = .418; f.moveTo(-q, -q).lineTo(q, -q).lineTo(q, q).lineTo(-q, q).lineTo(-q, -q); const ho = new THREE.Path(); ho.moveTo(-q2, -q2).lineTo(-q2, q2).lineTo(q2, q2).lineTo(q2, -q2).lineTo(-q2, -q2); f.holes.push(ho);
  const frameM = new THREE.MeshBasicMaterial({color: 0x000000}), frames = GAPS.map(() => { const m = new THREE.Mesh(new THREE.ExtrudeGeometry(f, {depth: .012, bevelEnabled: false}), frameM); scene.add(m); return m; });
  const key = new THREE.SpotLight(0xffe8cb, 900, 0, .62, .9, 2); key.castShadow = true; key.shadow.mapSize.set(1536, 1536); key.shadow.camera.near = 5; key.shadow.camera.far = 30; key.shadow.bias = -.0006; key.shadow.normalBias = .015; key.target.position.set(0, 2, 0);
  const rim = new THREE.PointLight(0x8a4dff, 14, 0, 2); rim.position.set(6, 5.6, 3); scene.add(key, key.target, rim, glowPlane([0, 3, -10], [26, 9], 0x6b2a8f, .4)); const air = makeAir({motes: 220, box: [16, 6, 6], at: [0, 2.5, 2], scale: 1.1}); scene.add(air.group);
  const NL = 150, lights = makeLights(NL, {mirror: true}); for (let i = 0; i < NL; i++) lights.tint(i, ...hue(rand(i, 1)));

  const O = new THREE.Object3D(), A = new THREE.Object3D(), S = new THREE.Object3D(); O.rotation.order = 'YXZ';
  const flipAt = (c, r) => mix(SHOT.missing + .12, SHOT.missing + 1.78, (c + r * .55 + .5 * rand(c * 3 + r, 4)) / 13.4);
  const set = (im, i, z, turn) => { A.position.set(0, 0, z); A.rotation.set(0, turn, 0); A.updateMatrix(); O.updateMatrix(); im.setMatrixAt(i, S.matrix.multiplyMatrices(O.matrix, A.matrix)); };
  const update = (t) => {
    const w = t - HITT, pop = w > 0 ? back(prog(w, 0, .5), 1.6) : 0, hot = w > 0 ? 1 + 2.4 * Math.exp(-w * 4) : 0;
    for (let i = 0; i < N; i++) { const c = i % COLS, r = Math.floor(i / COLS), gap = isGap(c, r), a = flipAt(c, r), u = gap ? 0 : prog(t, a, a + .52), k = gap ? 0 : u < 1 ? smooth(u) : 1, arch = Math.sin(Math.PI * k);
      const tilt = (j) => (rand(i, j) - .5) * .06, settle = gap ? 0 : .07 * damp(t - a - .5, 2.6, 7);
      O.position.set((c - (COLS - 1) / 2) * P, Y0 + (ROWS - 1 - r) * P, arch * .5 + (gap ? .42 * pop : 0)); O.rotation.set(tilt(6), Math.PI * (1 - k) + tilt(7) + settle, 0);
      set(bodies, i, 0, 0); set(faces, i, .068, 0); set(front, i, .0845, 0); set(rear, i, -.0765, Math.PI); set(gapInk, i, -.0775, Math.PI);
      if (gap) { const j = GAPS.findIndex(([x, y]) => x === c && y === r); frames[j].position.set(O.position.x, O.position.y, O.position.z + .076); } }
    [bodies, faces, front, rear, gapInk].forEach((m) => { m.instanceMatrix.needsUpdate = true; }); frameM.color.setRGB(5.6 * hot, 2.9 * hot, .8 * hot); gapInk.material.opacity = seg(t, HITT - .02, HITT + .2); frames.forEach((m) => { m.visible = hot > 0; });
    for (let i = 0; i < NL; i++) lights.put(i, (rand(i, 2) - .5) * 40, .3 + 8 * rand(i, 3) ** 1.4, -6 - 14 * rand(i, 4), .03, (.6 + 10 * rand(i, 5) ** 5) * (.8 + .2 * Math.sin(t * 1.5 + i)));
    lights.flush(); air.update(t); scene.environmentRotation.set(0, mix(-.42, .30, prog(t, SHOT.missing, SHOT.source)), 0); key.intensity = mix(900, 640, prog(w, 0, .4));
  };
  const at = (t) => { update(t); const s = SHOT.missing;
    const [x, y, z, lx, ly, f] = track([[s - .1, -8.3, 1.55, 2.3, -4.6, 1.95, 3.3], [s + 1.05, -3.6, 1.7, 3.2, -.2, 1.95, 3.9], [HITT - .9, 1.2, 1.9, 6.0, 2.0, 1.9, 6.0], [HITT + .12, .25, 1.75, 13.7, 0, 1.12, 13.5], [SHOT.source + .1, -.1, 1.8, 13.0, 0, 1.12, 12.8]], t);
    return {pos: [x, y, z], look: [lx, ly, 0], fov: 32, focus: f, aperture: .055, lightAperture: .28, spp: t < HITT - .3 ? 40 : 22, exposure: 1.02, bloom: .10, streaks: .07, vig: .5}; };
  return {scene, floor, lights, at, light: ([a, b]) => key.position.set(-6 + a, 9 + b * .5, 10 + b)};
};
