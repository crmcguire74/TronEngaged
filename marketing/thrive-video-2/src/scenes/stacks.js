// 🧱 One plate is one thousand dollars. 100 reported, 160 deposited, 60 left over.
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {CUE, SHOT, clamp, inCubic, mix, outCubic, outExpo, prog, rand, seg, smooth, track} from '../clock.js';
import {makeEnv, makeFloor} from '../engine.js';
import {GOLD, scratches} from '../materials.js';
import {makeAir} from './air.js';

export const TH = .037;
export const plateGeo = () => new RoundedBoxGeometry(1.7, TH * .93, 1.06, 2, .012);
export const metals = () => { const s = scratches(5, 1, 112); s.repeat.set(1, 1); const m = (color, roughness, o = {}) => new THREE.MeshPhysicalMaterial({color, metalness: 1, roughness, roughnessMap: s, clearcoat: .3, clearcoatRoughness: .15, ...o});
  return {gold: m(GOLD, .42, {emissive: 0xff9a30, emissiveIntensity: 0}), pearl: m(0xd9d3e8, .5), violet: m(0x8b5cf0, .46), iron: m(0x77708f, .52)}; };
export const studio = (gl) => makeEnv(gl, [
  {p: [0, 9, 3], s: [9, 2.4], c: 0xfff1dc, i: 7}, {p: [-9, 4, 4], s: [1.6, 9], c: 0xffe6c4, i: 11}, {p: [9, 4, 1], s: [3, 9], c: 0x8a4dff, i: 6}, {p: [3.5, 3, 10], s: [.8, 7], c: 0xffffff, i: 5}, {p: [-3, 6, 9], s: [5, .7], c: 0xffd3a0, i: 6}, {p: [0, 3, -10], s: [12, 1.4], c: 0x6a34c8, i: 2.5}]);

export const LEFT = -1.35, RIGHT = 1.35;
export const buildStacks = async (gl) => {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x05020c); scene.fog = new THREE.FogExp2(0x05020c, .022); scene.environment = studio(gl);
  const floor = makeFloor({color: 0x07040f, rough: .012, strength: 1, material: {envMapIntensity: .07, roughness: .5}}); scene.add(floor.mesh);
  const mat = metals(), geo = plateGeo();
  const sets = [{n: 100, from: 0, x: LEFT, mat: mat.pearl, t0: CUE.reported - .02, t1: CUE.hundred + .45}, {n: 100, from: 0, x: RIGHT, mat: mat.violet, t0: CUE.deposits - .12, t1: CUE.sixtyK + .02}, {n: 60, from: 100, x: RIGHT, mat: mat.gold, t0: CUE.sixtyK - .02, t1: CUE.sixtyK + .72}]
    .map((s) => { const im = new THREE.InstancedMesh(geo, s.mat, s.n); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; scene.add(im); return {...s, im}; });
  const key = new THREE.SpotLight(0xffe8cb, 900, 0, .5, .8, 2); key.castShadow = true; key.shadow.mapSize.set(1536, 1536); key.shadow.camera.near = 5; key.shadow.camera.far = 26; key.shadow.bias = -.0006; key.shadow.normalBias = .012; key.target.position.set(0, 2.2, 0);
  const seam = new THREE.PointLight(0xffb050, 0, 0, 2); const rim = new THREE.PointLight(0x8a4dff, 90, 0, 2); rim.position.set(5, 5, -5); scene.add(key, key.target, seam, rim);
  const line = new THREE.Mesh(new THREE.BoxGeometry(1, .012, .012), new THREE.MeshBasicMaterial({color: new THREE.Color(6, 3.3, 1)})); scene.add(line);
  const slab = new THREE.Mesh(new THREE.BoxGeometry(1.62, .02, .98), new THREE.MeshBasicMaterial({color: new THREE.Color(7, 3.8, 1.1)})); scene.add(slab);
  const air = makeAir({glow: [0, 4, -11], size: [20, 12], color: 0x6b2a8f, k: .34, motes: 320, box: [14, 8, 12], at: [0, 4, 0], scale: 1.5}); scene.add(air.group);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  const lift = (t) => .62 * seg(t, CUE.sixty - .05, CUE.sixty + .55, (u) => outCubic(u));
  const update = (t) => {
    const L = lift(t), glow = seg(t, CUE.sixty - .05, CUE.sixty + .4);
    sets.forEach(({n, from, x, t0, t1, im}, k) => {
      for (let i = 0; i < n; i++) {
        const ti = mix(t0, t1, (i / n) ** .9), w = t - ti, f = prog(w, -.26, 0), y = (from + i + .5) * TH + (1 - f * f) * 2.6 - (w > 0 ? .012 * Math.exp(-w * 26) * Math.sin(w * 60) : 0);
        const o = k === 2 ? L * (1 + .05 * i / 60) : 0, tw = (rand(i + from, 20 + k) - .5) * .045 + (1 - f) * (rand(i, 30) - .5) * .9;
        p.set(x + (rand(i + from, 21 + k) - .5) * .034, y + o, (rand(i + from, 22 + k) - .5) * .034); q.setFromEuler(e.set((1 - f) * .25 * (rand(i, 31) - .5), tw, (1 - f) * .3 * (rand(i, 32) - .5)));
        M.compose(p, q, w > -.26 ? one : new THREE.Vector3(0, 0, 0)); im.setMatrixAt(i, M);
      }
      im.instanceMatrix.needsUpdate = true;
    });
    mat.gold.emissiveIntensity = .06 * glow; seam.position.set(RIGHT, 100 * TH + L * .5, .3); seam.intensity = 34 * glow; slab.visible = glow > 0; slab.position.set(RIGHT, 100 * TH + .012, 0); slab.material.color.setRGB(7 * glow, 3.8 * glow, 1.1 * glow);
    const ln = seg(t, CUE.sixty - .45, CUE.sixty + .05); line.visible = ln > 0; line.scale.x = 1.0 * ln + .001; line.position.set(LEFT + .87 + .5 * ln, 100 * TH, .3);
    scene.environmentRotation.set(0, mix(-.5, .6, prog(t, SHOT.stacks, SHOT.trace)), 0); air.update(t);
  };
  const at = (t) => { update(t);
    const [x, y, z, lx, ly, f] = track([[SHOT.stacks, -2.9, .55, 6.6, -1.25, 1.15, 6.1], [10.7, -2.1, 1.35, 9.9, -.6, 2.3, 9.5], [CUE.deposits + .05, -.4, 1.9, 11.0, .85, 2.6, 10.4], [13.1, 1.5, 3.4, 14.7, 1.95, 3.4, 14.1], [CUE.sixty + .3, 2.1, 4.1, 15.3, 2.6, 3.72, 14.7], [SHOT.trace + .1, 1.3, 4.6, 14.9, 2.65, 3.78, 14.3]], t);
    return {pos: [x, y, z], look: [lx, ly, 0], fov: 32, focus: f, aperture: .06, spp: 18, exposure: 1.05, bloom: .10, streaks: .08, vig: .6}; };
  const landed = (t) => [1, 2].reduce((s, k) => { const {n, t0, t1} = sets[k]; return s + n * clamp((t - t0) / (t1 - t0)) ** (1 / .9); }, 0);
  const anchors = (t) => ({grow: [RIGHT + .98, Math.max(6, landed(t)) * TH, .53], count: landed(t) * 1000, reported: [LEFT, 100 * TH, .53], deposits: [RIGHT, 160 * TH + lift(t) * 1.05, .53], reportedBase: [LEFT, 0, 1], depositsBase: [RIGHT, 0, 1]});
  return {scene, floor, at, anchors, light: ([a, b]) => key.position.set(-5 + a, 10 + b * .5, 7 + b)};
};
