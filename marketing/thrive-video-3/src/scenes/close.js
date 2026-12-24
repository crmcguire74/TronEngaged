// 🌅 The lights come back, find their places, and set into the mark
import * as THREE from 'three';
import {SVGLoader} from 'three/examples/jsm/loaders/SVGLoader.js';
import {HIT, SHOT, mix, outCubic, outExpo, prog, rand, seg, smooth} from '../clock.js';
import {makeEnv} from '../engine.js';
import {hue, makeLights} from '../lights.js';
import {glowPlane} from './air.js';
import {solidify} from './solidify.js';

const T0 = SHOT.close, MY = 4.22, SIZE = 3.7;
export const buildClose = async (gl, url) => {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0c061c); scene.fog = new THREE.FogExp2(0x160a28, .018);
  scene.environment = makeEnv(gl, [{p: [0, 8, 3], s: [10, 2.4], c: 0xfff0dc, i: 6}, {p: [-8, 3, 4], s: [2, 8], c: 0xffd9a8, i: 9}, {p: [8, 3, 3], s: [3, 8], c: 0x9a62ff, i: 6}, {p: [1, 4, 10], s: [8, 1], c: 0xffffff, i: 5}, {p: [-3, 3, 12], s: [6, 5], c: 0xffe6cc, i: 1.2}, {p: [0, 1, -9], s: [16, 2], c: 0xff9a50, i: 5}], 0x0d0719);
  const svg = new SVGLoader().parse(await (await fetch(url('mark.svg'))).text()), U = {uCut: {value: -9}, normalMatrixF: {value: new THREE.Matrix3()}};
  const picks = svg.paths.filter((p) => p.userData.node.closest('mask,clipPath,defs') === null), shapes = picks.map((p) => SVGLoader.createShapes(p)), box = new THREE.Box2(); shapes.flat().forEach((s) => s.getPoints(20).forEach((q) => box.expandByPoint(q)));
  const c = box.getCenter(new THREE.Vector2()), k = SIZE / Math.max(box.max.x - box.min.x, box.max.y - box.min.y);
  const pearl = solidify(new THREE.MeshPhysicalMaterial({color: 0xf6f1fd, roughness: .28, metalness: .3, clearcoat: 1, clearcoatRoughness: .06, emissive: 0xc3b0ea, emissiveIntensity: .05, side: THREE.DoubleSide}), U, 3.3 / SIZE);
  const violet = solidify(new THREE.MeshPhysicalMaterial({color: 0x7a3cf0, roughness: .24, metalness: .15, clearcoat: 1, clearcoatRoughness: .05, emissive: 0x6a2ce0, emissiveIntensity: .34, side: THREE.DoubleSide}), U, 3.3 / SIZE);
  const mark = new THREE.Group(); mark.position.set(0, MY, 0); scene.add(mark);
  const tris = []; shapes.forEach((ss, i) => { const bird = picks[i].color.getHSL({}).s > .3, g = new THREE.ExtrudeGeometry(ss, {depth: .24 / k, curveSegments: 18, bevelEnabled: true, bevelThickness: .024 / k, bevelSize: .010 / k, bevelOffset: -.010 / k, bevelSegments: 4});
    g.translate(-c.x, -c.y, 0); g.scale(k, -k, k); const a = g.attributes.position.array; for (let j = 0; j < a.length; j += 9) for (let n = 0; n < 3; n++) [a[j + 3 + n], a[j + 6 + n]] = [a[j + 6 + n], a[j + 3 + n]]; g.computeVertexNormals();
    const m = new THREE.Mesh(g, bird ? violet : pearl); m.position.z = bird ? .10 : 0; m.castShadow = true; m.frustumCulled = false; mark.add(m);
    const f = new THREE.ShapeGeometry(ss, 10).toNonIndexed().attributes.position; for (let j = 0; j < f.count; j += 3) { const v = [0, 1, 2].map((n) => [(f.getX(j + n) - c.x) * k, -(f.getY(j + n) - c.y) * k]); tris.push({v, a: Math.abs((v[1][0] - v[0][0]) * (v[2][1] - v[0][1]) - (v[2][0] - v[0][0]) * (v[1][1] - v[0][1])) / 2, z: bird ? .40 : .29, bird}); } });
  const total = tris.reduce((s, x) => s + x.a, 0), cum = tris.reduce((a, x) => [...a, (a.at(-1) ?? 0) + x.a / total], []);
  const N = 1500, FREE = 260, home = Array.from({length: N}, (_, i) => { const tr = tris[Math.max(0, cum.findIndex((q) => q >= rand(i, 1)))], a = Math.sqrt(rand(i, 2)), b = rand(i, 3), [A, B, C] = tr.v; return [A[0] * (1 - a) + B[0] * a * (1 - b) + C[0] * a * b, A[1] * (1 - a) + B[1] * a * (1 - b) + C[1] * a * b, tr.z, tr.bird]; });
  const lights = makeLights(N + FREE); for (let i = 0; i < N + FREE; i++) lights.tint(i, ...(i < N && home[i][3] ? [.62, .32, 1] : hue(rand(i, 9) * (i < N ? .66 : 1))));
  const key = new THREE.SpotLight(0xfff0de, 340, 0, .5, .9, 2); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.camera.near = 3; key.shadow.camera.far = 18; key.shadow.bias = -.0008; key.shadow.normalBias = .01; key.target.position.set(0, MY, 0);
  const sunL = new THREE.PointLight(0xff9a50, 0, 0, 2); sunL.position.set(.4, 2.0, -2.6); const sky = glowPlane([0, 3.4, -14], [36, 21], 0x7a34b0, 0), sun = glowPlane([0, -3.5, -12], [34, 9], 0xff9a70, 0), halo = glowPlane([0, MY, -3], [9, 6], 0xffb070, 0); scene.add(key, key.target, sunL, sky, sun, halo);
  const update = (t) => {
    const s = t - T0; U.uCut.value = mix(-2.4, 3.0, seg(t, T0 + .7, T0 + 1.75));
    for (let i = 0; i < N; i++) { const [hx, hy, hz] = home[i], land = .55 + .85 * ((hy + hx * .35 + 1.6) / 3.2) + .2 * rand(i, 4), u = smooth(prog(s, land - 1.15, land)), a = rand(i, 5) * 6.283 + 1.6 * (1 - u) + s * .6, R = (1.5 + 7 * rand(i, 6)) * (1 - u);
      const gone = 1 - prog(s, land + .05, land + .45); lights.put(i, hx * u + Math.cos(a) * R * 1.5, (MY + hy * u + Math.sin(a) * R * .62), hz * u + (rand(i, 7) - .35) * 9 * (1 - u) + .03, .010, (1.0 + 26 * rand(i, 8) ** 8) * gone * mix(.45, 1, u) * smooth(prog(s, 0, .12))); }
    for (let i = 0; i < FREE; i++) lights.put(N + i, (rand(i, 12) - .5) * 34, -4.5 + 14 * rand(i, 13), -3 - 15 * rand(i, 14), .022, (.5 + 12 * rand(i, 16) ** 6) * mix(1, .3, prog(s, .9, 1.8)) * (.75 + .25 * Math.sin(t * 1.6 + i)) * smooth(prog(s, 0, .3)));
    lights.flush(); const d = seg(t, T0, T0 + 2.6); sky.material.uniforms.k.value = mix(.08, .30, d); sun.material.uniforms.k.value = mix(.03, .16, d); halo.material.uniforms.k.value = .09 * d; sunL.intensity = 12 * d; key.intensity = mix(160, 340, d);
    mark.rotation.y = mix(-.75, .20, outCubic(prog(t, T0 + .3, 30))); mark.position.y = MY + .015 * Math.sin(t * 1.4); scene.environmentRotation.set(0, mix(-.7, .5, prog(t, T0, 30)), 0);
  };
  const at = (t) => { update(t); const u = outCubic(prog(t, T0, T0 + 2.6)), z = mix(8.6, 11.4, u) - .4 * prog(t, T0 + 2.2, 30), f = mix(z * .42, z - .25, outCubic(prog(t, T0, T0 + 1.15)));
    return {pos: [0, mix(3.4, 2.7, u), z], look: [0, mix(4.1, 2.62, u), 0], fov: 32, focus: f, aperture: .05, lightAperture: mix(.40, .16, prog(t, T0 + .4, T0 + 1.6)), spp: 24, exposure: 1.05, bloom: .11, streaks: .09, vig: .45, white: .85 * (1 - outExpo(prog(t, HIT.logo - .03, HIT.logo + .42)))}; };
  const nm = new THREE.Matrix4(); mark.traverse((m) => { if (m.isMesh) m.onBeforeRender = (_, __, cam) => U.normalMatrixF.value.getNormalMatrix(nm.multiplyMatrices(cam.matrixWorldInverse, m.matrixWorld)); });
  return {scene, lights, at, light: ([a, b]) => key.position.set(-5 + a * .8, 8 + b * .5, 7 + b * .6)};
};
