// 🔭 A blur of lights pulls into focus and becomes the title. Half of it first, then all of it.
import * as THREE from 'three';
import {CUE, HIT, SHOT, mix, outCubic, outExpo, prog, rand, seg, smooth, track} from '../clock.js';
import {makeEnv, makeFloor} from '../engine.js';
import {hue, makeLights} from '../lights.js';
import {loadFont3d, text3d} from '../text.js';
import {glowPlane} from './air.js';

const LOCK = HIT.title;
export const buildTitle = async (gl, url) => {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x040109); scene.fog = new THREE.FogExp2(0x040109, .03);
  scene.environment = makeEnv(gl, [{p: [0, 8, 4], s: [11, 1.8], c: 0xfff1dc, i: 7}, {p: [-9, 3, 4], s: [1.5, 8], c: 0xffd9a0, i: 10}, {p: [9, 3, 2], s: [3, 8], c: 0x8a4dff, i: 7}, {p: [2, 2.4, 11], s: [10, .5], c: 0xffffff, i: 4}, {p: [0, 2, -9], s: [14, 1.2], c: 0x6a34c8, i: 2.5}]);
  const floor = makeFloor({color: 0x05020c, rough: .014, strength: .9, material: {envMapIntensity: .05, specularIntensity: 0}}); scene.add(floor.mesh);

  // 🔤 two lines, hinged on their left edge so the first half meets the focal plane before the second
  const font = await loadFont3d(url, 'Cormorant-SemiBold'), hinge = new THREE.Group(); scene.add(hinge);
  const base = new THREE.MeshPhysicalMaterial({color: 0xf6f0ff, roughness: .2, clearcoat: 1, clearcoatRoughness: .05, emissive: 0xffe0b8, emissiveIntensity: .1});
  const lines = [['See the', 2.12], ['whole picture', .74]].map(([s, y]) => ({...text3d(font, s, 1.22, .16, {track: .012, bevel: .016}), y})), wide = Math.max(...lines.map((l) => l.width));
  const X0 = -wide / 2, outline = [];
  hinge.position.set(X0, 0, 0);
  lines.forEach(({letters, y}) => letters.forEach(({g, x, outline: o}) => { const m = new THREE.Mesh(g, base); m.position.set(x, y, 0); m.castShadow = true; hinge.add(m); o.forEach(([a, b]) => outline.push([x + a, y + b, .1])); }));

  // ✨ lights: some trace the letters, the rest hang in the room
  const M = outline.length, FREE = 760, lights = makeLights(M + FREE, {mirror: true});
  for (let i = 0; i < M + FREE; i++) lights.tint(i, ...hue(i < M ? rand(i, 1) * .66 + (rand(i, 2) > .86 ? .3 : 0) : rand(i, 1)));
  const key = new THREE.SpotLight(0xffecd6, 330, 0, .6, .9, 2); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.camera.near = 3; key.shadow.camera.far = 20; key.shadow.bias = -.0008; key.shadow.normalBias = .01; key.target.position.set(0, 1.4, 0);
  const rim = new THREE.PointLight(0x8a4dff, 70, 0, 2); rim.position.set(3, 3.5, -4); scene.add(key, key.target, rim, glowPlane([0, 1.8, -13], [22, 9], 0x6b2a8f, .34));

  const update = (t) => {
    const yaw = mix(.92, 0, seg(t, LOCK - .95, LOCK)) + .02 * Math.sin(t * .8) * (1 - seg(t, LOCK - .3, LOCK)); hinge.rotation.y = -yaw * -1;
    const c = Math.cos(yaw), s = Math.sin(yaw), wake = outCubic(prog(t, 0, 1.6)), lock = t > LOCK ? Math.exp(-(t - LOCK) * 2.6) : 0, sweep = (t - LOCK) * 9 - 1;
    for (let i = 0; i < M; i++) {
      const [x, y, z] = outline[i], hero = rand(i, 3) ** 9, on = smooth(prog(t, .1 + 2.4 * rand(i, 4), .7 + 2.6 * rand(i, 4))), tw = .7 + .3 * Math.sin(t * (2 + 3 * rand(i, 5)) + i);
      const crisp = seg(t, LOCK - .35, LOCK), settle = mix(1, .03, seg(t, LOCK - .15, LOCK + .8)), glint = t > LOCK ? .55 * Math.exp(-(((x - sweep) / .5) ** 2)) : 0;
      lights.put(i, X0 + x * c + z * s, y, z * c - x * s, .009, (mix(.007, 2.2, crisp) + mix(5, 40, crisp) * hero) * on * tw * (settle + glint + lock * 1.2));
    }
    for (let i = 0; i < FREE; i++) {
      const k = M + i, near = rand(i, 11) < .26, x = (rand(i, 12) - .5) * (near ? 9 : 26), y = near ? .2 + 4 * rand(i, 13) : .15 + 7.5 * rand(i, 13) ** 1.5, z = near ? 1.5 + 5 * rand(i, 14) : -1.5 - 15 * rand(i, 14), late = rand(i, 17) > .3 ? 1.7 + 1.5 * rand(i, 18) : 0, on = smooth(prog(t, .9 * rand(i, 15) * !late + late, .6 + rand(i, 15) * !late + late)); // few lights while the discs are huge, more as they shrink
      lights.put(k, x + .25 * Math.sin(t * .3 + i), y + .12 * Math.sin(t * .4 + i * 2), z, near ? .006 : .02, (near ? 1.6 : 6 + 34 * rand(i, 16) ** 6) * on * (.75 + .25 * Math.sin(t * 1.6 + i)) * mix(1, near ? .5 : .55, seg(t, LOCK - .3, LOCK + .6)));
    }
    lights.flush(); const lit = seg(t, LOCK - .3, LOCK); base.emissiveIntensity = .05 * lit + .9 * lock; key.intensity = mix(40, mix(110, 330, lit), wake) * (1 + .5 * lock); scene.environmentRotation.set(0, mix(-.9, .5, prog(t, 0, 6)), 0);
  };
  const at = (t) => { update(t);
    const [x, y, d] = track([[0, -1.7, 1.2, 9.6], [2.6, -1.0, 1.35, 9.9], [LOCK, 0, 1.55, 11.9], [6.1, 0, 1.62, 11.2]], t);
    const [f] = track([[0, 3.0], [1.4, 3.7], [CUE.half - .15, d + .55], [LOCK - .55, d + .75], [LOCK, d - .1], [7, d - .1]], t);
    return {pos: [x, y, d], look: [x * .55, mix(1.62, 1.80, prog(t, 0, LOCK)), 0], fov: 32, focus: f, aperture: mix(.42, .07, seg(t, LOCK - .35, LOCK + .05)), spp: t < LOCK ? 48 : 26, exposure: 1.02 + .5 * lockFlash(t), bloom: .12, streaks: .10, vig: .6, fade: seg(t, 0, .5)}; };
  const lockFlash = (t) => (t > LOCK ? Math.exp(-(t - LOCK) * 6) : 0);
  return {scene, floor, lights, at, light: ([a, b]) => key.position.set(-4 + a, 8 + b * .5, 7 + b)};
};
