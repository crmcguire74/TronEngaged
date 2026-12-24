// 🌄 Gold dust gathers into the mark as the light comes up
import * as THREE from 'three';
import {SVGLoader} from 'three/examples/jsm/loaders/SVGLoader.js';
import {CUE, SHOT, mix, outCubic, outExpo, prog, rand, seg, smooth, track} from '../clock.js';
import {makeEnv, makeFloor} from '../engine.js';
import {GOLD} from '../materials.js';
import {glowPlane, makeAir} from './air.js';

const T0 = SHOT.dawn, MX = -2.82, MY = 2.62, SIZE = 3.3;
const solidify = (mat, U) => { mat.onBeforeCompile = (s) => { Object.assign(s.uniforms, U);
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO, vN0;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position; vN0 = normal;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vO, vN0; uniform float uCut; uniform mat3 normalMatrixF; float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float ns(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
    .replace('#include <color_fragment>', '#include <color_fragment>\nfloat cutD = uCut - (vO.y + vO.x * .35) - (ns(vO * 9.) - .5) * .75 - (ns(vO * 34.) - .5) * .25; if (cutD < 0.) discard;')
    .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
      if (vN0.z > .5) { // 💎 the face is cut like stone, so the light breaks across it
        vec2 g = (vO.xy + vec2(.35 * vO.y, 0.)) * vec2(3.4, 2.3), ip = floor(g), best = vec2(0.); float bd = 9.;
        for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { vec2 cc = ip + vec2(i, j), o = vec2(h3(vec3(cc, 1.)), h3(vec3(cc, 7.))); float dd = length(cc + o - g); if (dd < bd) { bd = dd; best = cc; } }
        vec2 tilt = vec2(h3(vec3(best, 3.)), h3(vec3(best, 5.))) - .5; tilt.x += tilt.x > 0. ? .22 : -.22;
        normal = normalize(normal + normalMatrixF * vec3(tilt * 1.05, 0.));
      }`).replace('#include <opaque_fragment>', 'outgoingLight += vec3(9., 4.6, 1.3) * exp(-cutD * 15.);\n#include <opaque_fragment>'); }; return mat; };

export const buildDawn = async (gl, url) => {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0b0518); scene.fog = new THREE.FogExp2(0x1a0c2c, .02);
  scene.environment = makeEnv(gl, [{p: [0, 8, 3], s: [10, 2.4], c: 0xfff0dc, i: 5}, {p: [-8, 3, 4], s: [2, 8], c: 0xffd9a8, i: 8}, {p: [8, 3, 3], s: [3, 8], c: 0x9a62ff, i: 5}, {p: [1, 4, 9], s: [7, .8], c: 0xffffff, i: 5}, {p: [0, 1, -9], s: [16, 2], c: 0xff9a50, i: 5}], 0x0c0618);
  const floor = makeFloor({color: 0x0a0514, rough: .014, strength: 1, material: {envMapIntensity: .1, roughness: .45, specularIntensity: 0}}); scene.add(floor.mesh);

  const svg = new SVGLoader().parse(await (await fetch(url('mark.svg'))).text()), U = {uCut: {value: -9}, normalMatrixF: {value: new THREE.Matrix3()}};
  const picks = svg.paths.filter((p) => p.userData.node.closest('mask,clipPath,defs') === null), shapes = picks.map((p) => SVGLoader.createShapes(p)), box = new THREE.Box2(); shapes.flat().forEach((s) => s.getPoints(20).forEach((q) => box.expandByPoint(q)));
  const c = box.getCenter(new THREE.Vector2()), k = SIZE / Math.max(box.max.x - box.min.x, box.max.y - box.min.y);
  const pearl = solidify(new THREE.MeshPhysicalMaterial({color: 0xf4effc, roughness: .30, metalness: .35, clearcoat: 1, clearcoatRoughness: .06, emissive: 0xb9a2e0, emissiveIntensity: .03, side: THREE.DoubleSide}), U);
  const violet = solidify(new THREE.MeshPhysicalMaterial({color: 0x7a3cf0, roughness: .24, metalness: .15, clearcoat: 1, clearcoatRoughness: .05, emissive: 0x6a2ce0, emissiveIntensity: .30, side: THREE.DoubleSide}), U);
  const mark = new THREE.Group(); mark.position.set(MX, MY, 0); scene.add(mark);
  const flatTris = []; shapes.forEach((ss, i) => { const bird = picks[i].color.getHSL({}).s > .3; const g = new THREE.ExtrudeGeometry(ss, {depth: .3 / k, curveSegments: 18, bevelEnabled: true, bevelThickness: .028 / k, bevelSize: .012 / k, bevelOffset: -.012 / k, bevelSegments: 4});
    g.translate(-c.x, -c.y, 0); g.scale(k, -k, k); const a = g.attributes.position.array; for (let j = 0; j < a.length; j += 9) for (let n = 0; n < 3; n++) [a[j + 3 + n], a[j + 6 + n]] = [a[j + 6 + n], a[j + 3 + n]]; g.computeVertexNormals(); const m = new THREE.Mesh(g, bird ? violet : pearl); m.position.z = bird ? .12 : 0; m.castShadow = true; m.frustumCulled = false; mark.add(m);
    const f = new THREE.ShapeGeometry(ss, 10).toNonIndexed().attributes.position; for (let j = 0; j < f.count; j += 3) { const v = [0, 1, 2].map((n) => new THREE.Vector2((f.getX(j + n) - c.x) * k, -(f.getY(j + n) - c.y) * k)); flatTris.push({v, a: Math.abs((v[1].x - v[0].x) * (v[2].y - v[0].y) - (v[2].x - v[0].x) * (v[1].y - v[0].y)) / 2, z: bird ? .5 : .35}); } });
  const total = flatTris.reduce((s, x) => s + x.a, 0), cum = flatTris.reduce((a, x) => [...a, (a.at(-1) ?? 0) + x.a / total], []);
  // ✨ flakes
  const N = 3400, home = Array.from({length: N}, (_, i) => { const tr = flatTris[Math.max(0, cum.findIndex((q) => q >= rand(i, 1)))], a = Math.sqrt(rand(i, 2)), b = rand(i, 3), [A, B, C] = tr.v; return [A.x * (1 - a) + B.x * a * (1 - b) + C.x * a * b, A.y * (1 - a) + B.y * a * (1 - b) + C.y * a * b, tr.z]; });
  const flakes = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshStandardMaterial({color: GOLD, metalness: 1, roughness: .22, emissive: 0xff9a30, emissiveIntensity: .35}), N); flakes.frustumCulled = false; scene.add(flakes);

  const key = new THREE.SpotLight(0xfff0de, 300, 0, .5, .9, 2); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.camera.near = 3; key.shadow.camera.far = 18; key.shadow.bias = -.0008; key.shadow.normalBias = .01; key.target.position.set(MX, MY, 0);
  const sunL = new THREE.PointLight(0xff9a50, 60, 0, 2); sunL.position.set(MX + .4, 1.0, -2.6); scene.add(key, key.target, sunL);
  const sun = glowPlane([MX + .3, .9, -9], [19, 3.4], 0xff7a58, 0), sky = glowPlane([0, 3.5, -14], [32, 15], 0x7a34b0, 0), core = glowPlane([MX + .3, .5, -8.6], [8, 1.1], 0xffc890, 0); scene.add(sky, sun, core);
  const air = makeAir({motes: 420, box: [15, 6, 9], at: [0, 2.6, 0], tint: 0xffd08a, scale: 1.7, seed: 40}); scene.add(air.group);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3();
  const update = (t) => {
    const s = t - T0; U.uCut.value = mix(-2.5, 3.1, seg(t, T0 + .75, T0 + 2.05));
    for (let i = 0; i < N; i++) {
      const [hx, hy, hz] = home[i], land = .55 + 1.1 * ((hy + hx * .35 + 2) / 4) + .25 * rand(i, 4), u = smooth(prog(s, land - .95, land)), a = rand(i, 5) * 6.283 + s * 2.1 + 3 * (1 - u), R = (1.2 + 5.5 * rand(i, 6)) * (1 - u) * (1 - .25 * outCubic(prog(s, 0, .8)));
      p.set(MX + hx * u + Math.cos(a) * R * 1.35, MY + hy * u + (rand(i, 7) - .42) * 3.4 * (1 - u) + Math.sin(a * .7) * .5 * (1 - u), hz * u + Math.sin(a) * R * .8); if (p.y < .02) p.y = .02;
      const gone = 1 - prog(s, land + .12, land + .5), sz = (.008 + .016 * rand(i, 8) ** 2) * gone; q.setFromEuler(e.set(i + s * 4 * (1 - u), i * 1.7 + s * 5 * (1 - u), 0)); M.compose(p, q, new THREE.Vector3(sz, sz, sz * .25)); flakes.setMatrixAt(i, M);
    }
    flakes.instanceMatrix.needsUpdate = true;
    const d = seg(t, T0, T0 + 3.2); sun.material.uniforms.k.value = mix(.06, .34, d); core.material.uniforms.k.value = mix(.05, .5, d); sky.material.uniforms.k.value = mix(.05, .22, d); sunL.intensity = 34 * d; key.intensity = mix(120, 230, d);
    mark.rotation.y = mix(-.7, .34, outCubic(prog(t, T0 + .3, 30))); mark.position.y = MY + .02 * Math.sin(t * 1.4); scene.environmentRotation.set(0, mix(-.7, .5, prog(t, T0, 30)), 0); air.update(t);
  };
  const at = (t) => { update(t); const u = outCubic(prog(t, T0, T0 + 3.4)), z = mix(8.0, 10.6, u) - .35 * prog(t, T0 + 3, 30);
    return {pos: [mix(-2.4, 0, u), mix(1.5, 1.9, u), z], look: [mix(-2.4, 0, u), mix(2.5, 2.1, u), 0], fov: 32, focus: z + .1, aperture: .05, spp: t < T0 + 1.3 ? 44 : 20, exposure: 1.05, bloom: .11, streaks: .08, vig: .5, white: .95 * (1 - outExpo(prog(t, T0 - .02, T0 + .42)))}; };
  const nm = new THREE.Matrix4(); mark.traverse((m) => { if (m.isMesh) m.onBeforeRender = (_, __, cam) => U.normalMatrixF.value.getNormalMatrix(nm.multiplyMatrices(cam.matrixWorldInverse, m.matrixWorld)); });
  return {scene, floor, at, anchors: () => ({base: [MX, .74, 0]}), light: ([a, b]) => key.position.set(-5 + a * .8, 7 + b * .5, 7 + b * .6)};
};
