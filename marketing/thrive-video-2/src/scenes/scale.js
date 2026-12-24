// ⚖️ Same assets on both sides. Then the debts come off.
import * as THREE from 'three';
import {CUE, SHOT, mix, outCubic, prog, rand, seg, smooth, track} from '../clock.js';
import {makeFloor} from '../engine.js';
import {makeAir} from './air.js';
import {metals, plateGeo, studio, TH} from './stacks.js';

export const S = 1.75, H1 = TH * S, NP = 45; // one plate = $10,000
export const SIDES = Object.freeze([{x: .15, debt: 20}, {x: 2.75, debt: 6}]);
export const DROP = CUE.same + .38;
export const buildScale = async (gl) => {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x05020c); scene.fog = new THREE.FogExp2(0x05020c, .022); scene.environment = studio(gl);
  const floor = makeFloor({color: 0x07040f, rough: .012, strength: 1, material: {envMapIntensity: .07, roughness: .5}}); scene.add(floor.mesh);
  const mat = metals(), geo = plateGeo(); geo.scale(1, S, 1);
  const sets = SIDES.map((s, k) => { const mk = (n, m) => { const im = new THREE.InstancedMesh(geo, m, n); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; scene.add(im); return im; }; return {...s, k, keep: mk(NP - s.debt, mat.gold), debtG: mk(s.debt, mat.gold.clone()), debtI: mk(s.debt, mat.iron)}; });
  const key = new THREE.SpotLight(0xffe8cb, 640, 0, .5, .8, 2); key.castShadow = true; key.shadow.mapSize.set(1536, 1536); key.shadow.camera.near = 4; key.shadow.camera.far = 22; key.shadow.bias = -.0006; key.shadow.normalBias = .012; key.target.position.set(1.3, 1.2, 0);
  const rim = new THREE.PointLight(0x8a4dff, 80, 0, 2); rim.position.set(5.5, 4, -4.5); scene.add(key, key.target, rim);
  const air = makeAir({glow: [1.4, 3, -11], size: [18, 10], color: 0x6b2a8f, k: .34, motes: 260, box: [13, 7, 10], at: [1, 3, 0], scale: 1.4}); scene.add(air.group);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), zero = new THREE.Vector3(0, 0, 0), p = new THREE.Vector3();
  const update = (t) => {
    sets.forEach(({x, debt, k, keep, debtG, debtI}) => { for (let i = 0; i < NP; i++) {
      const ti = mix(CUE.then - .3, CUE.split - .1, (i / NP) ** .9), w = t - ti, f = prog(w, -.24, 0), isDebt = i >= NP - debt, j = i - (NP - debt), sd = i + 100 * k;
      const jx = (rand(sd, 1) - .5) * .034, jz = (rand(sd, 2) - .5) * .034, rest = (i + .5) * H1; let vis = w > -.24 ? one : zero, iron = false;
      p.set(x + jx, rest + (1 - f * f) * 2.4, jz); e.set(0, (rand(sd, 3) - .5) * .045 + (1 - f) * (rand(sd, 4) - .5), 0);
      if (isDebt) { const t0 = DROP + (debt - 1 - j) / debt * .3, d = t - t0; iron = t > DROP - .38 + .2 * (debt - j) / debt; if (d > 0) { const dur = .62 + .12 * rand(sd, 5), u = Math.min(1, d / dur), a = (k ? -.2 : Math.PI + .2) + (rand(sd, 6) - .5) * 1.7, R = 1.0 + 1.0 * rand(sd, 7), y1 = H1 * (.5 + Math.floor(rand(sd, 8) * 2.2));
        p.x += Math.cos(a) * R * u; p.z += (.15 + .95 * rand(sd, 9)) * u; p.y = rest + (y1 - rest) * u * u + .7 * Math.sin(Math.PI * u) * (1 - u); const spin = Math.sin(Math.PI * u); e.set(spin * (rand(sd, 10) - .5) * 1.7, (rand(sd, 11) - .5) * 4 * u, spin * (k ? -1 : 1) * .9); } }
      M.compose(p, q.setFromEuler(e), vis);
      if (!isDebt) keep.setMatrixAt(i, M); else { debtI.setMatrixAt(j, M); debtG.setMatrixAt(j, M); if (iron) debtG.setMatrixAt(j, new THREE.Matrix4().makeScale(0, 0, 0)); else debtI.setMatrixAt(j, new THREE.Matrix4().makeScale(0, 0, 0)); }
    } [keep, debtG, debtI].forEach((im) => { im.instanceMatrix.needsUpdate = true; }); });
    scene.environmentRotation.set(0, mix(-.4, .5, prog(t, SHOT.scale, SHOT.dawn)), 0); air.update(t);
  };
  const at = (t) => { update(t); const [x, y, z, lx, ly, f] = track([[SHOT.scale, -2.4, .6, 6.4, .5, .9, 6.3], [CUE.split, -.9, 1.5, 9.0, .1, 1.6, 8.8], [CUE.different, -.4, 2.0, 9.7, -.25, 1.62, 9.6], [SHOT.dawn + .1, -.2, 2.25, 9.5, -.3, 1.6, 9.4]], t);
    return {pos: [x, y, z], look: [lx, ly, 0], fov: 32, focus: f, aperture: .055, spp: 18, exposure: 1.05, bloom: .1, streaks: .08, vig: .6}; };
  const top = (k, t) => { const n = NP - SIDES[k].debt * seg(t, DROP + .1, DROP + .6, smooth); return [SIDES[k].x, n * H1, .53]; };
  return {scene, floor, at, anchors: (t) => ({a: top(0, t), b: top(1, t)}), light: ([a, b]) => key.position.set(-3.5 + a, 9 + b * .5, 7 + b)};
};
