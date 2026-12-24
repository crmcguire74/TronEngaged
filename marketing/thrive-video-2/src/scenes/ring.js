// 💍 "Half of what?"  A wedding band, engraved, cut in two.
import * as THREE from 'three';
import {TTFLoader} from 'three/examples/jsm/loaders/TTFLoader.js';
import {Font} from 'three/examples/jsm/loaders/FontLoader.js';
import {CUE, SHOT, T, back, clamp, damp, mix, outCubic, outExpo, prog, rand, seg, smooth, track} from '../clock.js';
import {makeEnv, makeFloor} from '../engine.js';
import {GOLD, canvasTex, scratches} from '../materials.js';
import {makeAir} from './air.js';

const R = 1, r = .9, HW = .235;             // outer radius, inner radius, half width
const CUT = CUE.half - .04;

// ✂️ Cross-section of a comfort-fit band: domed outside, bevels, gently curved inside
const profile = () => {
  const pts = [], arc = (n, f) => { for (let i = 0; i < n; i++) pts.push(f(i / (n - 1))); };
  arc(28, (u) => { const x = mix(-1, 1, u); return [R - .028 * x ** 2 - .012 * Math.abs(x) ** 9, x * (HW - .018)]; });
  arc(7, (u) => { const a = u * Math.PI / 2; return [R - .04 - .02 * (1 - Math.cos(a)), HW - .018 + .018 * Math.sin(a)]; });
  arc(7, (u) => { const a = u * Math.PI / 2; return [r + .022 - .014 * Math.sin(a), HW - .018 * (1 - Math.cos(a))]; });
  arc(24, (u) => { const x = mix(1, -1, u); return [r + .006 * x ** 2, x * (HW - .02)]; });
  arc(7, (u) => { const a = u * Math.PI / 2; return [r + .008 + .014 * (1 - Math.cos(a)), -(HW - .018) - .018 * Math.sin(a)]; });
  arc(7, (u) => { const a = u * Math.PI / 2; return [R - .06 + .02 * Math.sin(a), -(HW - .018 * (1 - Math.cos(a)))]; });
  return pts.filter((p, i) => !i || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 1e-5);
};

const halfRing = (P, from) => {
  const N = 220, m = P.length, L = [0]; for (let i = 1; i < m; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const tot = L[m - 1] + Math.hypot(P[0][0] - P[m - 1][0], P[0][1] - P[m - 1][1]);
  const pos = [], uv = [], idx = [], nor = [], Q = [...P, P[0]], LL = [...L, tot];
  const n2 = Q.map((_, i) => { const a = Q[(i - 1 + m) % m], b = Q[(i + 1) % m]; const d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d); return [d[1] / l, -d[0] / l]; });
  for (let j = 0; j <= N; j++) { const a = from + Math.PI * j / N, s = Math.sin(a), c = Math.cos(a); Q.forEach(([q, z], i) => { pos.push(q * s, q * c, z); nor.push(n2[i][0] * s, n2[i][0] * c, n2[i][1]); uv.push(a / (2 * Math.PI), LL[i] / tot); }); }
  const k = m + 1; for (let j = 0; j < N; j++) for (let i = 0; i < m; i++) { const a = j * k + i, b = a + k; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  // 🔪 the two cut faces
  const cp = [], cn = [], cu = [], tri = THREE.ShapeUtils.triangulateShape(P.map((p) => new THREE.Vector2(...p)), []), side = from === 0 ? -1 : 1;
  [1, -1].forEach((sg) => tri.forEach((t) => t.forEach((i) => { cp.push(0, P[i][0] * sg, P[i][1]); cn.push(side, 0, 0); cu.push(P[i][1] * 3, P[i][0] * 3); })));
  const cap = new THREE.BufferGeometry(); cap.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3)); cap.setAttribute('normal', new THREE.Float32BufferAttribute(cn, 3)); cap.setAttribute('uv', new THREE.Float32BufferAttribute(cu, 2));
  return {g, cap};
};

export const text3d = (font, s, size, depth, {track: tr = 0, bevel = .012} = {}) => {
  // letters are separate meshes, so each one can move on its own
  const scale = size / font.data.resolution; let x = 0;
  const out = [...s].map((ch) => { const gl = font.data.glyphs[ch] ?? font.data.glyphs['?']; const adv = gl.ha * scale + tr; const at = x; x += adv;
    if (ch === ' ') return null;
    const g = new THREE.ExtrudeGeometry(font.generateShapes(ch, size), {depth, curveSegments: 14, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * .7, bevelSegments: 4}); g.translate(0, 0, -depth / 2); return {g, x: at, ch}; }).filter(Boolean);
  return {letters: out, width: x - tr};
};
export const loadFont3d = async (url, name) => new Font(new TTFLoader().parse(await (await fetch(url(`fonts/${name}.ttf`))).arrayBuffer()));

export const buildRing = async (gl, url) => {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x030108); scene.fog = new THREE.FogExp2(0x030108, .055);
  scene.environment = makeEnv(gl, [
    {p: [0, 7, 2], s: [7, 1.6], c: 0xfff1dc, i: 9}, {p: [-7, 2.5, 1], s: [1.1, 7], c: 0xffe3bd, i: 11}, {p: [7, 2, -2], s: [2.4, 6], c: 0x8a4dff, i: 6}, {p: [0, 5.2, -5.5], s: [6, 1.5], c: 0xffe9cc, i: 7},
    {p: [3, 1.2, 8], s: [.5, 5], c: 0xffffff, i: 8}, {p: [-3.4, 3.4, 7], s: [3, .5], c: 0xffc98a, i: 9}, {p: [0, 1, -8], s: [9, 1.1], c: 0x6a34c8, i: 2.4}, {p: [0, -5, 0], s: [8, 8], c: 0x1b0d38, i: .6},
  ]);
  const floor = makeFloor({color: 0x04020a, rough: .010, strength: 1, material: {envMapIntensity: .07, roughness: .5}}); scene.add(floor.mesh);

  const scr = scratches(3); scr.repeat.set(5, 1.4);
  const P = profile(); const inner = (x, w, h) => { // engraving sits on the inner face of the band
    x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.fillStyle = '#000'; x.font = '600 190px Cormorant'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.save(); x.translate(w * .5, h * .283); x.scale(-1, 1); x.fillText('forever, 2009', 0, 0); x.restore(); };
  const engr = canvasTex(8192, 1024, inner, {srgb: false}), dark = canvasTex(8192, 1024, (x, w, h) => { inner(x, w, h); x.globalCompositeOperation = 'lighten'; x.fillStyle = '#4a2a12'; x.fillRect(0, 0, w, h); }, {});
  const gold = new THREE.MeshPhysicalMaterial({color: GOLD, metalness: 1, roughness: .34, roughnessMap: scr, map: dark, bumpMap: engr, bumpScale: 5, clearcoat: .25, clearcoatRoughness: .08});
  const cutMat = new THREE.MeshStandardMaterial({color: 0xffd08a, metalness: 1, roughness: .5, roughnessMap: scr, emissive: 0xffa040, emissiveIntensity: 0});
  const halves = [halfRing(P, 0), halfRing(P, Math.PI)].map(({g, cap}, i) => {
    const o = new THREE.Group(), body = new THREE.Mesh(g, gold), face = new THREE.Mesh(cap, cutMat); cutMat.side = THREE.DoubleSide; body.castShadow = body.receiveShadow = true; o.add(body, face); const pivot = new THREE.Group(); pivot.add(o); scene.add(pivot); return {pivot, o, side: i ? -1 : 1};
  });

  // ⚡ blade of light
  const blade = new THREE.Mesh(new THREE.PlaneGeometry(.012, 9), new THREE.MeshBasicMaterial({color: new THREE.Color(9, 7.5, 13), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false})); scene.add(blade);
  // ✨ gold dust thrown by the cut
  const ND = 900, dust = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({color: 0xffc46a, metalness: 1, roughness: .25, emissive: 0xff8a2a, emissiveIntensity: 1.6}), ND); dust.frustumCulled = false; scene.add(dust);

  // 🔤 Title, standing in the set
  const font = await loadFont3d(url, 'Cormorant-SemiBold');
  const tm = new THREE.MeshPhysicalMaterial({color: 0xf6f0ff, metalness: 0, roughness: .22, clearcoat: 1, clearcoatRoughness: .05, emissive: 0xd9c8ff, emissiveIntensity: 0});
  const {letters, width} = text3d(font, 'Half of what?', .62, .09, {track: .012});
  const title = letters.map(({g, x}, i) => { const mat = tm.clone(), m = new THREE.Mesh(g, mat); m.castShadow = true; m.userData = {x: x - width / 2, i}; scene.add(m); return m; });

  const key = new THREE.SpotLight(0xffe6c4, 160, 0, .5, .8, 2); key.position.set(-3.2, 6, 4.2); key.target.position.set(0, .4, 0); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.camera.near = 2; key.shadow.camera.far = 14; key.shadow.bias = -.0006; key.shadow.normalBias = .01;
  const rim = new THREE.PointLight(0x7a3dff, 26, 0, 2); rim.position.set(2.4, 2.6, -3.4); const flash = new THREE.PointLight(0xffc98a, 0, 0, 2); flash.position.set(0, .8, .5); scene.add(key, key.target, rim, flash);

  const air = makeAir({glow: [0, 1.6, -9], size: [17, 9], color: 0x6b2a8f, k: .30, motes: 260, box: [10, 4.5, 7], at: [0, 2, -2.6]}); scene.add(air.group);

  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const update = (t) => {
    const macro = t < SHOT.ring, c = t - CUT, open = c > 0 ? .055 * outExpo(prog(c, 0, .18)) + 1.86 * smooth(prog(c, .16, 1.35)) : 0;
    const yaw = macro ? .55 + t * .05 : track([[SHOT.ring, .78], [CUT, .30], [CUT + 1.3, 0], [6, 0]], t)[0];
    halves.forEach(({pivot, o, side}) => {
      const x = side * open, roll = -side * (c > 0 ? .16 * smooth(prog(c, .3, 1.4)) + .05 * damp(c - 1.0, .8, 1.7) : 0);
      pivot.position.set(Math.cos(yaw) * x, R, -Math.sin(yaw) * x); pivot.rotation.set(0, yaw - side * .5 * smooth(prog(c, .4, 1.8)), roll);
    });
    const hot = c > 0 ? Math.exp(-c * 1.5) : 0; cutMat.emissiveIntensity = 7 * hot + (c > 0 ? .12 : 0); flash.intensity = c > -.02 ? 46 * Math.exp(-Math.max(0, c) * 3.4) : 0;
    const b = prog(t, CUT - .09, CUT + .02); blade.visible = t > CUT - .1 && t < CUT + .32; blade.position.set(0, mix(8, 2, b), .02); blade.scale.set(1 + 2 * b, 1, 1); blade.material.opacity = t < CUT ? 1 : (1 - prog(t, CUT, CUT + .3)) ** 2; blade.rotation.y = 0;
    for (let i = 0; i < ND; i++) {
      const s = c - rand(i, 5) * .05, up = i % 2; let sc = 0, p = [0, -9, 0];
      if (s > 0) { const a = rand(i, 1) * 6.283, v = .35 + 2.6 * rand(i, 2) ** 2.2, drag = (1 - Math.exp(-2.6 * s)) / 2.6; p = [Math.cos(a) * v * drag * 1.2, (up ? 1.95 : .1) + (Math.abs(Math.sin(a)) * v * .9 + .3) * drag * 1.3 - .16 * s * s * (1 + rand(i, 8)), Math.sin(a * 1.7) * v * drag * 1.1 + (rand(i, 3) - .5) * .3]; if (p[1] < .008) p[1] = .008; sc = (.0028 + .0095 * rand(i, 4) ** 3) * (1 - .4 * prog(s, 1.2, 3)); }
      M.compose(new THREE.Vector3(...p), q.setFromEuler(e.set(i + s * 5, i * 2 + s * 7, i)), new THREE.Vector3(sc, sc * .5, sc)); dust.setMatrixAt(i, M);
    }
    dust.instanceMatrix.needsUpdate = true; dust.material.emissiveIntensity = 5 * hot + .25;
    title.forEach((m) => { const {i, x} = m.userData, t0 = i < 4 ? CUE.ask - .28 + i * .035 : CUE.ask + .0 + (i - 4) * .035, u = prog(t, t0 - .1, t0 + .55), k = outCubic(u);
      m.visible = u > 0; m.position.set(x, mix(-.5, .5, back(u, .7)), -.42 - .5 * (1 - k)); m.rotation.x = -.9 * (1 - k); m.material.emissiveIntensity = 0.14 * smooth(u) + .5 * Math.sin(Math.PI * u) * (1 - u); });
    scene.environmentRotation.set(0, macro ? mix(-1.15, .35, smooth(prog(t, -.1, SHOT.ring + .25))) : mix(-.55, .75, prog(t, SHOT.ring, 5.4)), macro ? .25 : 0);
    key.intensity = macro ? 90 : 150; air.update(t); air.group.visible = !macro;
  };
  const at = (t) => {
    update(t);
    if (t < SHOT.ring) { const u = prog(t, 0, SHOT.ring); return {pos: [mix(.62, .30, u), mix(1.02, .92, u), mix(1.75, 1.62, u)], look: [mix(.10, -.16, u), mix(.34, .30, u), -.35], fov: 24, focus: mix(1.95, 2.16, smooth(u)), aperture: .042, spp: 30, exposure: 1.05, bloom: .1, fade: seg(t, 0, .55), vig: .7}; }
    const push = Math.max(0, t - 5.0), z = 1 - inPush(push);
    const [x, y, d, ly, f] = track([[SHOT.ring, 1.5, .62, 5.6, .98, 5.5], [CUT, .55, .72, 5.5, .95, 5.4], [CUT + 1.35, 0, .82, 6.4, .93, 6.75], [5.0, 0, .82, 6.15, .93, 6.5], [6, 0, .82, 6.0, .93, 6.3]], t);
    return {pos: [x, y, d - 5.6 * inPush(push)], look: [x * .1, ly, -10 * inPush(push)], fov: 31, focus: Math.max(.4, f - 5.6 * inPush(push)), aperture: t < CUT + 1 ? .055 : mix(.055, .03, prog(t, CUT + 1, CUT + 1.6)), spp: push > 0 ? 24 : 22, exposure: 1.05 * z ** .5, bloom: .11, streaks: .09, fade: 1};
  };
  const inPush = (s) => clamp(s / .44) ** 3;
  return {scene, floor, at, light: ([a, b]) => key.position.set(-3.2 + a * .7, 6 + b * .4, 4.2 + b * .7)};
};
