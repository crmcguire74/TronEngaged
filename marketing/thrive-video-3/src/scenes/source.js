// 🔗 A finding, and the records it came from. Threads of light run from the number to the exact line on each page.
import * as THREE from 'three';
import {CUE, SHOT, mix, outCubic, prog, rand, seg, smooth, track} from '../clock.js';
import {makeEnv, makeFloor} from '../engine.js';
import {hue, makeLights} from '../lights.js';
import {GOLD, pageTex, scratches} from '../materials.js';
import {loadFont3d, text3d} from '../text.js';
import {glowPlane, makeAir} from './air.js';

const PW = 1.9, PH = PW * 1328 / 1024;
// [page, highlighted pixel row, x, y, z, yaw, light lands at]
const DOCS = [
  {k: 'bank', row: 1184, x: .82, y: 2.02, z: .30, ry: -.20, t: CUE.record - .10},
  {k: 'tax', row: 678, x: 2.86, y: 2.14, z: -.10, ry: -.26, t: CUE.record + .18},
  {k: 'affidavit', row: 329, x: 4.88, y: 2.02, z: -.50, ry: -.32, t: CUE.record + .46},
];
const NX = -2.55, NY = 2.05;
export const buildSource = async (gl, url) => {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x05020c); scene.fog = new THREE.FogExp2(0x05020c, .02);
  scene.environment = makeEnv(gl, [{p: [0, 9, 4], s: [12, 2.2], c: 0xfff1dc, i: 7}, {p: [-9, 4, 4], s: [1.6, 9], c: 0xffe0b4, i: 11}, {p: [9, 4, 2], s: [2.6, 9], c: 0x8a4dff, i: 7}, {p: [-4, 3, 12], s: [9, 4], c: 0xffd9ac, i: 3.6}, {p: [5, 2, 12], s: [5, 6], c: 0xffc48a, i: 1.4}, {p: [2, 7, 10], s: [7, .7], c: 0xffffff, i: 5}, {p: [0, 2, -10], s: [14, 1.3], c: 0x6a34c8, i: 3}]);
  const floor = makeFloor({color: 0x07040f, rough: .014, strength: .85, material: {envMapIntensity: .05, specularIntensity: 0}}); scene.add(floor.mesh);
  const scr = scratches(21, 0, 116); scr.repeat.set(1.2, 1.2);
  const gold = new THREE.MeshPhysicalMaterial({color: GOLD, metalness: 1, roughness: .32, roughnessMap: scr, clearcoat: .3, clearcoatRoughness: .1, emissive: 0xff9a30, emissiveIntensity: .02});
  const font = await loadFont3d(url, 'Outfit-SemiBold'), {letters, width} = text3d(font, '$60,000', .80, .23, {track: .02, bevel: .018}), num = new THREE.Group(); letters.forEach(({g, x}) => { const m = new THREE.Mesh(g, gold); m.position.x = x - width / 2; m.castShadow = m.receiveShadow = true; num.add(m); }); num.position.set(NX, NY, .2); scene.add(num);

  const bend = (x, y) => .05 * Math.sin(x * 1.5 + .5) + .035 * y * y;
  const docs = DOCS.map((d) => { const U = {uRow: {value: 1 - d.row / 1328}, uGo: {value: 0}}, g = new THREE.PlaneGeometry(PW, PH, 24, 32), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, bend(p.getX(i), p.getY(i))); g.computeVertexNormals();
    const m = new THREE.MeshPhysicalMaterial({map: pageTex(d.k), roughness: .72, side: THREE.DoubleSide, envMapIntensity: .14, color: 0xc6bfce});
    m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uRow, uGo; float hl;').replace('#include <map_fragment>', `#include <map_fragment>
      vec2 hp = vMapUv; float hb = smoothstep(.0225, .0205, abs(hp.y - uRow)) * step(.045, hp.x) * step(hp.x, .045 + .91 * uGo); hl = hb; diffuseColor.rgb = mix(diffuseColor.rgb * mix(1., .62, uGo * (1. - hb)), diffuseColor.rgb * vec3(1., .74, .26) * 1.25 * mix(.05, 1., smoothstep(.35, .92, sampledDiffuseColor.g)), hb);`)
      .replace('#include <opaque_fragment>', 'outgoingLight += hl * diffuseColor.rgb * .75;\n#include <opaque_fragment>'); };
    const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; o.rotation.order = 'YXZ'; o.position.set(d.x, d.y, d.z); o.rotation.set(-.05, d.ry, 0); scene.add(o); return {d, o, U}; });

  // 🧵 threads: from the foot of the number to the left end of the highlighted line
  const threads = docs.map(({d}, i) => { const e = new THREE.Vector3(-PW / 2 + .06, PH / 2 - d.row / 1328 * PH, 0); e.z = bend(e.x, e.y) + .012; e.applyEuler(new THREE.Euler(-.05, d.ry, 0, 'YXZ')).add(new THREE.Vector3(d.x, d.y, d.z));
    const V3 = (...p) => new THREE.Vector3(...p), up = i > 0, a = V3(NX + width * [.30, .10, -.12][i], up ? NY + .72 : NY - .12, .2), top = DOCS[1].y + PH / 2 + [0, .16, .40][i]; // one thread runs under, two run over the pages, so none crosses the print
    const c = new THREE.CatmullRomCurve3(up ? [a, V3(a.x + .22, a.y + .42, .3), V3(mix(a.x, e.x, .42), top + .10, .42), V3(e.x - .62, top - .02, e.z + .32), V3(e.x - .17, mix(top, e.y, .45), e.z + .14), e] : [a, V3(a.x + .06, mix(a.y, e.y, .55), .36), V3(mix(a.x, e.x, .42), e.y - .14, .5), e], false, 'centripetal');
    const u = {head: {value: 0}, power: {value: 1}}, m = new THREE.Mesh(new THREE.TubeGeometry(c, 260, .0085, 8), new THREE.ShaderMaterial({uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying float s; void main(){ s = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying float s; uniform float head, power; void main(){ if (s > head) discard; float d = head - s; gl_FragColor = vec4(vec3(5.2, 2.5, .72) * (.34 + 2.6 * exp(-d * 9.) * power), 1.); }'})); scene.add(m); return {m, u, c, t: d.t}; });
  const key = new THREE.SpotLight(0xffeedb, 620, 0, .62, .9, 2); key.castShadow = true; key.shadow.mapSize.set(1536, 1536); key.shadow.camera.near = 4; key.shadow.camera.far = 24; key.shadow.bias = -.0008; key.shadow.normalBias = .02; key.target.position.set(1.4, 1.8, 0);
  const rim = new THREE.PointLight(0x8a4dff, 60, 0, 2); rim.position.set(-4, 4, -4); scene.add(key, key.target, rim, glowPlane([1, 3, -11], [26, 9], 0x6b2a8f, .34)); const air = makeAir({motes: 240, box: [14, 5, 8], at: [1, 2.4, 0], scale: 1.1}); scene.add(air.group);
  const NL = 150, SP = 18, lights = makeLights(NL + SP, {mirror: true}); for (let i = 0; i < NL; i++) lights.tint(i, ...hue(rand(i, 1))); for (let i = 0; i < SP; i++) lights.tint(NL + i, 1, .66, .26);
  const start = (d) => CUE.links - .12 + (d.t - DOCS[0].t) * .7, P = new THREE.Vector3();
  const update = (t) => {
    docs.forEach(({d, o, U}, i) => { U.uGo.value = outCubic(prog(t, d.t, d.t + .42)); o.position.y = d.y + .025 * Math.sin(t * 1.2 + i * 1.7); });
    threads.forEach(({u, c, t: tl}, i) => { const h = smooth(prog(t, start(DOCS[i]), tl + .02)); u.head.value = h * 1.001; u.power.value = mix(1, .22, prog(t, tl, tl + .8)); c.getPoint(h, P); const live = h > 0 ? mix(1, .28, prog(t, tl, tl + .5)) : 0; lights.put(NL + i, P.x, P.y, P.z + .02, .022, 34 * live);
      for (let j = 0; j < 5; j++) { const run = (((t - tl) * .42 + j / 5 + i * .13) % 1 + 1) % 1; c.getPoint(run, P); lights.put(NL + 3 + i * 5 + j, P.x, P.y, P.z + .015, .009, t > tl ? 7 * Math.sin(Math.PI * run) : 0); } });
    num.rotation.y = .16 + .06 * Math.sin((t - SHOT.source) * .7); gold.emissiveIntensity = .03 + .12 * Math.exp(-(((t - CUE.finding) / .35) ** 2));
    for (let i = 0; i < NL; i++) lights.put(i, (rand(i, 2) - .5) * 42, .3 + 7.5 * rand(i, 3) ** 1.5, -7 - 15 * rand(i, 4), .03, (.6 + 10 * rand(i, 5) ** 5) * (.8 + .2 * Math.sin(t * 1.5 + i)) * mix(1, .4, seg(t, CUE.behind, CUE.behind + .8)));
    lights.flush(); air.update(t); scene.environmentRotation.set(0, mix(-.5, .45, prog(t, SHOT.source, SHOT.balance)), 0);
  };
  const at = (t) => { update(t); const s = SHOT.source;
    const [x, y, z, lx, ly, f] = track([[s - .1, -3.8, 1.75, 4.8, -2.3, 2.3, 4.7], [CUE.links - .1, -2.7, 1.9, 5.5, -1.7, 2.25, 5.4], [CUE.record - .15, .1, 2.0, 6.6, .3, 2.0, 6.2], [CUE.record + .55, 1.9, 2.05, 7.6, 2.1, 1.85, 7.7], [CUE.behind + .72, .42, 1.95, 11.9, .56, 1.32, 11.7], [SHOT.balance + .1, .27, 1.95, 11.6, .56, 1.32, 11.4]], t);
    return {pos: [x, y, z], look: [lx, ly, 0], fov: 32, focus: f, aperture: .05, lightAperture: .28, spp: 22, exposure: 1.04, bloom: .10, streaks: .08, vig: .5}; };
  return {scene, floor, lights, at, anchors: () => ({num: [NX - width / 2, NY - .28, .3], docs: DOCS.map((d) => [d.x, d.y + PH / 2 + .1, d.z])}), light: ([a, b]) => key.position.set(-3.4 + a, 8.6 + b * .5, 8 + b)};
};
