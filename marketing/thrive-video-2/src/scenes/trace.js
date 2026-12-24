// 🔦 Follow the money: a pulse of light runs a glass fibre from account to account
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {CUE, SHOT, back, clamp, mix, outCubic, outExpo, prog, rand, seg, smooth, track} from '../clock.js';
import {makeEnv, makeFloor} from '../engine.js';
import {canvasTex, requestPage} from '../materials.js';
import {glowPlane, makeAir} from './air.js';

const CARDS = [
  {x: 0, z: 0, ry: .30, title: 'Joint checking', num: '2210', lines: [['Payroll deposit', '$4,180'], ['Transfer to 7304', '−$18,500']]},
  {x: 5.2, z: 0, ry: .16, title: 'Business account', num: '7304', lines: [['Transfer from 2210', '$18,500'], ['Transfer to 4471', '−$18,500']]},
  {x: 10.8, z: .1, ry: .20, title: 'Unlisted account', num: '4471', lines: [['Transfer from 7304', '$18,500'], ['Not in the disclosures', '']]},
];
const headX = (t) => track([[SHOT.trace - .2, -7], [16.62, 0], [17.3, 5.2], [CUE.nobody - .02, 10.8], [CUE.nobody + .5, 10.8]], t)[0];
const path = (x) => new THREE.Vector3(x, 1.16 + .36 * Math.sin(x * .72 + .4), -.62 + .16 * Math.sin(x * .62));

const face = (c) => canvasTex(1408, 864, (x, w, h) => {
  const s = (str, px, py, size, col, weight = 400, a = 'left', f = 'Outfit') => { x.font = `${weight} ${size}px ${f}`; x.textAlign = a; x.fillStyle = col; x.fillText(str, px, py); };
  x.clearRect(0, 0, w, h); s(c.title, 90, 170, 92, '#fff', 600, 'left', 'Cormorant'); s(`ending ${c.num}`, 90, 236, 44, 'rgba(255,255,255,.72)');
  x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(90, 420, w - 180, 2); c.lines.forEach(([a, b], i) => { const gold = a.startsWith('Not'); s(a, 90, 530 + i * 120, gold ? 64 : 52, gold ? '#ffcf7a' : '#fff', gold ? 600 : 400); s(b, w - 90, 530 + i * 120, 58, '#fff', 600, 'right'); });
});

export const buildTrace = async (gl) => {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x030108); scene.fog = new THREE.FogExp2(0x030108, .05);
  scene.environment = makeEnv(gl, [{p: [0, 8, 2], s: [10, 1.2], c: 0xcdb8ff, i: 3}, {p: [-7, 3, 5], s: [1, 6], c: 0xffe1b8, i: 5}, {p: [8, 3, 3], s: [1.4, 7], c: 0x8a4dff, i: 5}, {p: [2, 4, 9], s: [6, .5], c: 0xffffff, i: 3}, {p: [0, 3, -9], s: [12, .8], c: 0x6a34c8, i: 2}]);
  const floor = makeFloor({color: 0x05020c, rough: .012, strength: 1.1, material: {envMapIntensity: .05}}); scene.add(floor.mesh);

  // 🪟 cards of smoked glass
  const slab = new RoundedBoxGeometry(2.6, 1.6, .07, 4, .034);
  const cards = CARDS.map((c, i) => {
    const g = new THREE.Group(); g.position.set(c.x, 1.02, c.z); g.rotation.y = c.ry;
    const glass = new THREE.MeshPhysicalMaterial({color: 0x110722, metalness: 0, roughness: .34, clearcoat: 1, clearcoatRoughness: .16, envMapIntensity: 1.5, emissive: 0xb070ff, emissiveIntensity: 0});
    const ink = new THREE.MeshBasicMaterial({map: face(c), transparent: true, depthWrite: false, opacity: 0, fog: false}); const f = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.6), ink); f.position.z = .037;
    const body = new THREE.Mesh(slab, glass); body.castShadow = true; g.add(body, f); scene.add(g); return {g, glass, ink, c, i};
  });

  // 🧵 fibres. The hero strand carries the pulse; the others are the rest of the bank traffic.
  const strand = (fn, x0, x1, r, hero, seed) => {
    const pts = Array.from({length: 90}, (_, i) => fn(mix(x0, x1, i / 89))), curve = new THREE.CatmullRomCurve3(pts);
    const uniforms = {head: {value: 0}, on: {value: 1}, hot: {value: new THREE.Color(...(hero ? [16, 8.2, 2.4] : [1.0, .4, 2.3]))}, base: {value: new THREE.Color(...(hero ? [.16, .07, .30] : [.014, .006, .04]))}, L: {value: hero ? 3.4 : 1.4}, thin: {value: hero ? 1 : 0}};
    const m = new THREE.Mesh(new THREE.TubeGeometry(curve, hero ? 700 : 220, r, hero ? 12 : 6), new THREE.ShaderMaterial({uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying float x; varying vec3 n, e; void main(){ vec4 w = modelMatrix * vec4(position, 1.); x = w.x; vec4 v = viewMatrix * w; n = normalize(normalMatrix * normal); e = normalize(-v.xyz); gl_Position = projectionMatrix * v; }',
      fragmentShader: 'varying float x; varying vec3 n, e; uniform float head, L, on; uniform vec3 hot, base; void main(){ float d = head - x, tail = d > 0. ? exp(-d / L) : exp(d * 9.); float f = abs(dot(normalize(n), e)), rim = pow(1. - f, 2.); float core = pow(f, 3.); vec3 c = base * (1. + 5. * rim) + hot * on * (tail * tail * .75 + .10 * step(0., d)) * (.35 + core); gl_FragColor = vec4(c, 1.); }'}));
    m.userData = {uniforms, seed}; scene.add(m); return m;
  };
  const hero = strand(path, -9, 10.8, .022, true, 0);
  const web = Array.from({length: 30}, (_, i) => { const y0 = .25 + 4.2 * rand(i, 1), z0 = -1.6 - 7.5 * rand(i, 2), a = .3 + .7 * rand(i, 3), w = .25 + .45 * rand(i, 4), ph = 6.28 * rand(i, 5); return strand((x) => new THREE.Vector3(x, Math.max(.08, y0 + a * Math.sin(x * w + ph)), z0 + a * Math.cos(x * w * .8 + ph)), -11, 21, .007 + .006 * rand(i, 6), false, i); });
  const bead = new THREE.Mesh(new THREE.SphereGeometry(.05, 20, 16), new THREE.MeshBasicMaterial({color: new THREE.Color(22, 13, 5)})), halo = glowPlane([0, 0, 0], [1.7, 1.3], 0xffa040, .9), lamp = new THREE.PointLight(0xffb45a, 16, 0, 2); scene.add(bead, halo, lamp);

  // ✍️ the discovery request writes itself
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 1328; const ctx = cv.getContext('2d'), tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; let shown = -1;
  const pg = new THREE.PlaneGeometry(1.75, 2.27, 1, 40), pp = pg.attributes.position; for (let i = 0; i < pp.count; i++) { const y = pp.getY(i); pp.setZ(i, .055 * (y - .2) ** 2 * (y > .2 ? -1 : 1)); } pg.computeVertexNormals();
  const page = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({map: tex, roughness: .8, side: THREE.DoubleSide, envMapIntensity: .5})); page.castShadow = page.receiveShadow = true; scene.add(page);
  const key = new THREE.SpotLight(0xfff0dc, 0, 0, .42, .9, 2); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -.0008; key.shadow.camera.near = 2; key.shadow.camera.far = 16; key.target.position.set(13.1, 1.1, .4); scene.add(key, key.target);
  const rim = new THREE.PointLight(0x8a4dff, 40, 0, 2); rim.position.set(12, 3, -3); scene.add(rim);
  const air = makeAir({glow: [12, 2, -10], size: [15, 7], color: 0x6b2a8f, k: .26, motes: 420, box: [22, 5, 9], at: [6, 2, -1], tint: 0xc9a8ff, scale: 1.1}); scene.add(air.group);

  const update = (t) => {
    const x = headX(t), p = path(x); hero.userData.uniforms.head.value = x; bead.position.copy(p); halo.position.copy(p).add(new THREE.Vector3(0, 0, .06)); lamp.position.copy(p).add(new THREE.Vector3(0, .1, .12));
    const landed = prog(t, CUE.nobody, CUE.nobody + .5); lamp.intensity = mix(15, 11, landed) * (1 + 1.6 * Math.exp(-Math.max(0, t - CUE.nobody) * 5) * (t > CUE.nobody ? 1 : 0)); bead.scale.setScalar(1 - .6 * landed); halo.material.uniforms.k.value = .9 * (1 - .35 * landed);
    cards.forEach(({g, glass, ink, c, i}) => { const near = seg(x, c.x - (i === 2 ? .5 : 2.6), c.x + .1); ink.opacity = i === 2 ? (t > CUE.nobody - .06 ? smooth(prog(t, CUE.nobody - .06, CUE.nobody + .3)) : 0) : .10 + .9 * near; glass.emissiveIntensity = (i === 2 ? .022 : .016) * near; g.position.y = 1.02 + .025 * Math.sin(t * 1.3 + i * 2); });
    web.forEach((m) => { const s = m.userData.seed; m.userData.uniforms.head.value = -12 + ((t * (9 + 8 * rand(s, 8)) + 40 * rand(s, 9)) % 40); });
    const u = outCubic(prog(t, CUE.drafts - .45, CUE.drafts + .4)); page.visible = u > 0; page.position.set(13.35, mix(-1.3, 1.24, u), .55); page.rotation.set(mix(-1.2, -.05, u), mix(.9, -.12, u), 0);
    const reveal = prog(t, CUE.drafts + .1, CUE.request + .55), n = Math.floor(reveal * 90); if (n !== shown) { shown = n; requestPage(reveal)(ctx, 1024, 1328); tex.needsUpdate = true; }
    key.intensity = 105 * seg(t, CUE.drafts - .4, CUE.drafts + .3); air.update(t);
  };
  const at = (t) => { update(t);
    const hop = 5.2 * smooth(prog(t, 16.86, 17.26)) + 5.6 * smooth(prog(t, 17.62, 18.1)), wide = smooth(prog(t, CUE.nobody + .5, CUE.drafts + .2)), arrive = 1 - outCubic(prog(t, SHOT.trace - .1, 16.9));
    const x = -.35 + hop + .22 * (t - 16.6) * (1 - wide) - 2.2 * arrive + 1.0 * wide, y = 1.34 + .2 * arrive, z = 4.75 - 1.0 * arrive + 1.5 * wide - .1 * prog(t, 19.4, 20.7), lx = .15 + hop - .9 * arrive + 1.15 * wide, ly = mix(1.02, .74, wide), f = z - .12;
    return {pos: [x, y, z], look: [lx, ly, 0], fov: 34, focus: f, aperture: .045, spp: 20, exposure: 1.1, bloom: .13, streaks: .12, vig: .6, white: .8 * (1 - outExpo(prog(t, SHOT.trace, SHOT.trace + .45))), roll: .05 * Math.sin((t - 16.3) * 3.6) * (1 - seg(t, 17.6, 18.3)), shutter: .55}; };
  return {scene, floor, at, light: ([a, b]) => key.position.set(10.5 + a * .5, 6 + b * .3, 5 + b * .5)};
};
