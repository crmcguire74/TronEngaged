import * as THREE from 'three';
import type { Assets } from '../../engine/assets';
import type { Theme } from '../../engine/env';
import { damp } from '../../engine/math';
import { mergeStatic } from '../../engine/merge';
import { clad, kitFinish, placeKit, type Finish } from './streetKit';
import { scroller, tubeWall, type MovingVenue } from './movingVenue';
import type { ArenaDef } from './arena';

const boxes = (to: THREE.Object3D) => (m: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, rx = 0, ry = 0, rz = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.rotation.set(rx, ry, rz); to.add(b); return b; };

/** City lights a long way down: what you see through the cloud, and what comes up at you when you fall. */
const cityBelow = (color: number, hot: number) => new THREE.ShaderMaterial({
  fog: false, uniforms: { uRun: { value: new THREE.Vector2() }, uA: { value: new THREE.Color(color) }, uB: { value: new THREE.Color(hot) } },
  vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: `varying vec2 vP; uniform vec2 uRun; uniform vec3 uA, uB; float h(vec2 p){ return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.5); }
    void main(){ vec2 p = vP + uRun, b = p / 13., c = floor(b), f = fract(b); float n = h(c); vec2 e = min(f, 1. - f); float road = 1. - smoothstep(.0, .09, min(e.x, e.y));
      vec2 w = floor(p / 1.6); float lit = step(.78, h(w)) * smoothstep(.12, .16, min(e.x, e.y)); float main = step(.86, h(vec2(c.x, 3.))) * (1. - smoothstep(.0, .13, e.x)) + step(.86, h(vec2(7., c.y))) * (1. - smoothstep(.0, .13, e.y));
      vec3 col = vec3(.006,.012,.025) + uA * road * .22 + mix(uA, uB, step(.7, n)) * lit * (.25 + .5 * n) + uB * main * .9; col *= exp(-length(vP) / 210.); gl_FragColor = vec4(col, 1.); }` });

/** Rolling storm cloud, lit from inside by lightning, that opens round a falling player. */
const cloudDeck = (light: number, hole: THREE.Vector3) => new THREE.ShaderMaterial({
  fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  uniforms: { uTime: { value: 0 }, uRun: { value: new THREE.Vector2() }, uFlash: { value: new THREE.Vector4() }, uC: { value: new THREE.Color(light) }, uGain: { value: 1 }, uHole: { value: hole } },
  vertexShader: 'varying vec2 vP; void main(){ vec4 w = modelMatrix * vec4(position,1.); vP = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: `varying vec2 vP; uniform vec2 uRun; uniform vec4 uFlash; uniform vec3 uC, uHole; uniform float uTime, uGain;
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
    float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + vec2(1,1)), f.x), f.y); }
    float fbm(vec2 p){ return n(p) * .5 + n(p * 2.1 + 5.) * .27 + n(p * 4.3 + 9.) * .15 + n(p * 8.7) * .08; }
    void main(){ vec2 p = (vP + uRun) / 34.; float a = fbm(p), b = fbm(p + vec2(a * 1.6, .06 * uTime) + 3.), d = smoothstep(.3, .72, b); float up = clamp((b - fbm(p + vec2(a * 1.6 + .09, .06 * uTime + .05) + 3.)) * 5., -1., 1.);
      vec3 col = mix(vec3(.012,.02,.045), vec3(.10,.15,.25), d) + uC * (.10 * d + .16 * max(up, 0.)); float fl = uFlash.z * exp(-length(vP - uFlash.xy) / 38.); col += vec3(.65,.8,1.15) * fl * (.25 + d);
      float r = length(vP), k = uHole.z > 0. ? smoothstep(uHole.z * .6, uHole.z * 1.2, distance(vP, uHole.xy)) : 1.; gl_FragColor = vec4(col, uGain * mix(.35, .97, d) * k * (1. - smoothstep(150., 235., r))); }` });

/** A war airship: ribbed envelope, lit spine and windows, cruciform tail, ducted engines. Built along +X, nose forward. */
function airship(F: Finish, skin: THREE.Material, assets: Assets, len: number, r: number): THREE.Group {
  const g = new THREE.Group(), box = boxes(g), at = (u: number) => r * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u * 2 - 1.08) / 1.08, 2.6)), 0.62);
  const pts = Array.from({ length: 34 }, (_, i) => new THREE.Vector2(Math.max(0.01, at(i / 33)), (i / 33 - 0.5) * len)), hull = new THREE.LatheGeometry(pts, 28); hull.rotateZ(-Math.PI / 2);
  const uv = hull.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * len / 13, uv.getX(i) * 5); g.add(new THREE.Mesh(hull, skin));
  for (let k = 1; k < 10; k++) { const u = k / 10, t = new THREE.Mesh(new THREE.TorusGeometry(at(u) + 0.06, k % 3 ? 0.12 : 0.2, 6, 40), k % 3 ? F.Steel : F.Light); t.rotation.y = Math.PI / 2; t.position.x = (u - 0.5) * len; g.add(t); }
  for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) { const fin = new THREE.Group(), fb = boxes(fin); fb(F.Body, 0, r * 0.95, 0, len * 0.13, r * 1.15, 0.5, 0, 0, 0.22); fb(F.Hot, -len * 0.055, r * 0.98, 0, 0.3, r * 1.1, 0.56, 0, 0, 0.22); fin.position.x = -len * 0.39; fin.rotation.x = a; g.add(fin); }
  // gondola: a two-storey bridge slung under the keel
  box(F.Body, len * 0.08, -r - 0.9, 0, len * 0.34, 2.4, r * 0.62); box(F.Dark, len * 0.08, -r - 2.3, 0, len * 0.26, 0.7, r * 0.5); box(F.Glass, len * 0.255, -r - 0.8, 0, 0.8, 1.5, r * 0.55);
  for (const s of [-1, 1]) { for (let k = 0; k < 13; k++) box(F.Light, len * (-0.07 + k * 0.025), -r - 0.6, s * r * 0.315, len * 0.017, 0.75, 0.08); box(F.Hot, len * 0.08, -r - 1.9, s * r * 0.315, len * 0.33, 0.12, 0.1);
    for (const x of [-0.16, 0.2]) { const duct = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.42, 8, 24), F.Body), glow = new THREE.Mesh(new THREE.CircleGeometry(1.2, 20), F.Hot); duct.position.set(len * x, -r * 0.45, s * (r + 2)); duct.rotation.y = Math.PI / 2; glow.position.copy(duct.position); glow.position.x -= 0.2; glow.rotation.y = -Math.PI / 2; g.add(duct, glow); box(F.Steel, len * x, -r * 0.45, s * (r + 0.4), 0.8, 0.35, 2.6); } }
  placeKit(assets, 'prop:cargo-pod', F, g, -len * 0.12, -r - 2.4, 0, Math.PI / 2, 1.1); return g;
}

/** ⛈️ Two airships run abreast through a storm with the fighting decks slung between them. */
export function stormVenue(A: ArenaDef, th: Theme, assets: Assets, lite: boolean, hole: THREE.Vector3): MovingVenue {
  const group = new THREE.Group(), F = kitFinish(th.accent, 0xff8a3a), { wall, g } = tubeWall(A, th.accent); group.add(g);
  const skin = scroller('panels', 0x9db4d6, 0.95), pair = new THREE.Group(), box = boxes(pair);
  for (const [z, y] of [[31, 5], [-39, 9]] as const) { const s = airship(F, skin.mat, assets, 96, 9.5); s.position.set(2, y, z); pair.add(s); }
  // outriggers and hanging cables from the keels to every deck
  for (const p of A.platforms) {
    const near = p.side === 0, keel = near ? 24 : -31, z1 = p.z + (near ? p.r * 0.75 : -p.r * 0.75), len = Math.abs(keel - z1);
    for (const s of [-1, 1]) box(F.Steel, p.x + s * p.r * 0.5, p.y - 0.85, (keel + z1) / 2, 0.36, 0.46, len);
    for (let k = 1; k < 5; k++) box(F.Body, p.x, p.y - 0.85, z1 + (keel - z1) * k / 5, p.r, 0.2, 0.3); box(F.Hot, p.x, p.y - 0.6, z1, p.r * 0.9, 0.08, 0.12);
  }
  mergeStatic(pair); group.add(pair);
  // escorts hold formation further out and drift against each other
  const escort = new THREE.Group(); escort.add(airship(F, skin.mat, assets, 60, 6)); mergeStatic(escort);
  const convoy = ([[-70, 26, -120, 1], [60, -6, -150, 0.8], [96, 18, 104, 1.1], [-110, 34, 90, 0.9], [150, 40, -60, 0.8]] as const).slice(0, lite ? 3 : 5).map(([x, y, z, s], i) => { const e = escort.clone(); e.scale.setScalar(s); group.add(e); return { e, x, y, z, w: i * 1.7 }; });
  const city = cityBelow(th.accent, 0xffa24a), land = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), city); land.rotation.x = -Math.PI / 2; land.position.y = A.floor - 92; group.add(land);
  const decks = [0, lite ? null : -13].filter((v): v is number => v !== null).map((y, i) => { const mat = cloudDeck(i ? th.accent : 0x9fc4ff, hole), m = new THREE.Mesh(new THREE.CircleGeometry(240, 48), mat); m.rotation.x = -Math.PI / 2; m.position.y = A.floor + y; m.renderOrder = -2 - i; mat.uniforms.uGain.value = i ? 0.8 : 1; group.add(m); return mat; });
  // rain: one instanced draw, slanted by the wind
  const N = lite ? 260 : 620, seed = (i: number, k: number) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
  const drop = new THREE.InstancedBufferGeometry(); drop.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); drop.setIndex([0, 1, 2, 0, 2, 3]); drop.instanceCount = N;
  drop.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: N * 3 }, (_, i) => seed(Math.floor(i / 3), i % 3))), 3));
  const rainMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, uniforms: { uTime: { value: 0 }, uWind: { value: 0 }, uC: { value: new THREE.Color(0x9fd0ff) } },
    vertexShader: `attribute vec3 aSeed; uniform float uTime, uWind; varying float vA;
      void main(){ vec3 dir = normalize(vec3(.55 + uWind * 1.7, -1., .08)); float run = fract(aSeed.y + uTime * (1.1 + aSeed.x * .5)); vec3 c = vec3((aSeed.x - .5) * 64., 26. - run * 46., (aSeed.z - .5) * 64.); c.x += dir.x * run * 46.;
        vec3 view = normalize((viewMatrix * vec4(c, 1.)).xyz); vec3 d = normalize((viewMatrix * vec4(dir, 0.)).xyz), side = normalize(cross(d, view)); vec4 p = viewMatrix * vec4(c, 1.); float far = -p.z; p.xyz += d * position.y * (1.1 + abs(uWind)) + side * position.x * .022; vA = smoothstep(1.5, 5., far) * (1. - position.y) * .5; gl_Position = projectionMatrix * p; }`,
    fragmentShader: 'uniform vec3 uC; varying float vA; void main(){ gl_FragColor = vec4(uC, vA); }' });
  const rain = new THREE.Mesh(drop, rainMat); rain.frustumCulled = false; rain.renderOrder = 6; group.add(rain);
  // the crosswind shows as chevrons streaming over the decks in the direction it will push
  const arrow = new THREE.Shape([[-1, 0.7], [0.1, 0], [-1, -0.7], [-0.45, -0.7], [0.75, 0], [-0.45, 0.7]].map(([x, y]) => new THREE.Vector2(x, y))), gustMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc24a).multiplyScalar(1.6), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const chevrons = new THREE.InstancedMesh(new THREE.ShapeGeometry(arrow), gustMat, 21); chevrons.frustumCulled = false; group.add(chevrons); const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3();
  let run = 0, time = 0, bolt = 3, flash = 0;
  return { group, timed: [wall], update(dt, sim, calm) {
    const w = sim.turbulence, wind = w?.wind ?? 0, v = calm ? 6 : 26; time += dt; run += v * dt; city.uniforms.uRun.value.set(-run * 0.5, 0);
    // lightning lives inside the cloud, eased rather than strobed, and never fires twice within four seconds
    bolt -= dt; if (bolt <= 0 && !calm) { bolt = 4.5 + seed(Math.floor(time * 10), 3) * 6; flash = 1; const a = seed(Math.floor(time * 10), 1) * Math.PI * 2, r = 45 + 70 * seed(Math.floor(time * 10), 2); for (const m of decks) m.uniforms.uFlash.value.set(Math.cos(a) * r, Math.sin(a) * r, 0, 0); } flash = damp(flash, 0, 2.4, dt);
    decks.forEach((m, i) => { m.uniforms.uTime.value = time; m.uniforms.uRun.value.set(-run * (i ? 0.7 : 1), 0); m.uniforms.uFlash.value.z = flash; });
    convoy.forEach(({ e, x, y, z, w: o }) => { e.position.set(x + Math.sin(time * 0.11 + o) * 9, y + Math.sin(time * 0.3 + o) * 1.6, z); });
    rainMat.uniforms.uTime.value = calm ? time * 0.6 : time; rainMat.uniforms.uWind.value = damp(rainMat.uniforms.uWind.value, wind, 5, dt);
    const dir = w?.windDir ?? 0, call = w && w.due > 0 ? 0.35 + 0.3 * Math.sin(time * 9) : Math.abs(wind) * 0.8; gustMat.opacity = damp(gustMat.opacity, call, 9, dt); chevrons.visible = gustMat.opacity > 0.01;
    if (chevrons.visible && dir) for (let i = 0; i < 21; i++) { const lane = i % 3, k = Math.floor(i / 3), x = (((k * 5.2 + time * (6 + Math.abs(wind) * 16)) % 36.4) - 18.2) * dir; Q.setFromEuler(E.set(0, dir > 0 ? 0 : Math.PI, 0)); M.compose(V.set(x + sim.player.x * 0.4, sim.player.y + 3.1 + lane * 1.15, sim.player.z - 6.5 - lane * 2.4), Q, S.setScalar(0.85)); chevrons.setMatrixAt(i, M); }
    chevrons.instanceMatrix.needsUpdate = true;
  } };
}

/** 🏙️ The crown of a skyscraper, sheared off and going down through the city floor by floor. */
export function toppleVenue(A: ArenaDef, th: Theme, assets: Assets, lite: boolean): MovingVenue {
  const group = new THREE.Group(), F = kitFinish(th.accent, 0xff6a2a), R = A.radius, { wall, g } = tubeWall(A, th.accent); group.add(g);
  // the city stands at a lean: it is upright, and you are not
  const world = new THREE.Group(); world.rotation.set(0.05, 0, 0.16); group.add(world);
  const H = 260, glass = scroller('facade', 0xa9c4f4, 1.15), stone = scroller('facade', new THREE.Color(0x8fa8d8).lerp(new THREE.Color(th.accent2), 0.25).getHex(), 0.9), blocks = [new THREE.Group(), new THREE.Group()];
  ([[-62, -44, 30, 0], [-24, -78, 26, 1], [22, -70, 24, 0], [64, -52, 32, 1], [80, 0, 30, 0], [-84, 6, 32, 1], [62, 52, 28, 0], [-58, 56, 30, 1], [10, 84, 34, 0], [-120, -80, 46, 0], [118, -90, 50, 1], [0, -140, 60, 0]] as const).slice(0, lite ? 9 : 12).forEach(([x, z, w, k]) => { const m = new THREE.Mesh(clad(w, H, w, 20, 20, (x * 7 + z) % 1), (k ? stone : glass).mat); m.position.set(x, 0, z); blocks[k].add(m); });
  for (const b of blocks) { mergeStatic(b); world.add(b); }
  // lit ledges, skybridges and signs rush up past, which is what gives the speed away
  const GAP = 44, N = 6, tier = new THREE.Group(), tb = boxes(tier);
  for (const [x, z, w] of [[-62, -44, 31], [22, -70, 25], [64, -52, 33], [-24, -78, 27], [80, 0, 31], [-84, 6, 33]] as const) { for (const s of [-1, 1]) { tb(F.Light, x, 0, z + s * w / 2, w, 0.35, 0.3); tb(F.Light, x + s * w / 2, 0, z, 0.3, 0.35, w); } tb(F.Body, x, -1.2, z, w + 1.4, 1.6, w + 1.4); tb(F.Hot, x * 0.78, 14, z * 0.78, 1.1, 11, 1.1); }
  tb(F.Body, -20, 22, -58, 66, 2.6, 5); tb(F.Light, -20, 23.5, -55.4, 66, 0.2, 0.2); for (let k = -6; k <= 6; k++) tb(F.Hot, -20 + k * 5, 22, -55.4, 2.6, 1, 0.1);
  mergeStatic(tier); const tiers = Array.from({ length: N }, (_, i) => { const t = tier.clone(); world.add(t); t.position.y = i * GAP; return t; });
  const city = cityBelow(th.accent, 0xffa24a), street = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), city); street.rotation.x = -Math.PI / 2; street.position.y = -H / 2 + 1; world.add(street);
  // what is left of our own tower: a bent core, torn slabs on every storey, cladding still hanging on
  const wreck = new THREE.Group(), wb = boxes(wreck); let sd = 5; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.13, c = Math.cos(a) * (R + 2.2), s = Math.sin(a) * (R + 2.2), top = 6 + rnd() * 26, low = 20 + rnd() * 26;
    wb(F.Steel, c, (top - low) / 2, s, 0.9, top + low, 0.9, (rnd() - 0.5) * 0.07, 0, (rnd() - 0.5) * 0.07); wb(F.Hot, c, top + 0.3, s, 0.96, 0.5, 0.96);
    for (let k = -4; k < 5; k++) { const y = k * 6.4; if (y > top || y < -low || rnd() < 0.28) continue; const w = 7 + rnd() * 6, out = R + 3.4 + rnd() * 2, m = wb(F.Body, Math.cos(a + 0.2) * out, y, Math.sin(a + 0.2) * out, w, 0.7, 6 + rnd() * 4, (rnd() - 0.5) * 0.16, -a - 0.2 + Math.PI / 2, (rnd() - 0.5) * 0.2); const e = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, 0.12), rnd() < 0.5 ? F.Light : F.Hot); e.position.copy(m.position).multiplyScalar((out - 3.6) / out); e.position.y = y + 0.2; e.rotation.copy(m.rotation); wreck.add(e); if (rnd() < 0.3) wb(F.Glass, Math.cos(a + 0.2) * (out - 1), y + 3, Math.sin(a + 0.2) * (out - 1), w * 0.7, 5, 0.2, 0, -a - 0.2 + Math.PI / 2, (rnd() - 0.5) * 0.1); }
  }
  for (const p of A.platforms) { const l = Math.hypot(p.x, p.z), a = Math.atan2(p.x, p.z), from = l + p.r * 0.6, len = Math.max(0.5, R + 2 - from); wb(F.Steel, Math.sin(a) * (from + len / 2), Math.min(-1.3, p.y - 1.3), Math.cos(a) * (from + len / 2), 0.7, 0.8, len, 0, a, 0); wb(F.Body, p.x, p.y - 3.4, p.z, p.r * 0.7, 4.6, p.r * 0.7, 0, 0.5, 0.06); wb(F.Hot, p.x, p.y - 5.8, p.z, p.r * 0.5, 0.2, p.r * 0.5, 0, 0.5, 0.06); }
  mergeStatic(wreck); group.add(wreck);
  // loose debris falls with you, so it hangs in the air and tumbles, then showers past on a slam
  const K = lite ? 50 : 110, debris = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.35, 1.5), F.Body, K), embers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.5, 0.1), F.Hot, K), bits = Array.from({ length: K }, () => { const a = rnd() * Math.PI * 2, r = R + 5 + rnd() * 26; return { x: Math.cos(a) * r, z: Math.sin(a) * r, y: rnd() * 80 - 40, s: 0.4 + rnd() * 1.5, w: rnd() * 2 - 1, v: 0.6 + rnd() }; });
  debris.frustumCulled = embers.frustumCulled = false; group.add(debris, embers); const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(); let run = 0, time = 0, drop = 0;
  return { group, timed: [wall], update(dt, sim, calm) {
    // it catches, hangs for a moment, tears loose and gathers speed until the next impact
    const since = sim.turbulence?.sinceSlam ?? 0, want = calm ? 5 : since < 0.9 ? 0.4 : Math.min(40, (since - 0.9) * 9); drop = want < drop ? damp(drop, want, 24, dt) : damp(drop, want, 4, dt); time += dt; run += drop * dt;
    glass.map.offset.y = stone.map.offset.y = -(run / 20) % 1; tiers.forEach((t, i) => { t.position.y = ((i * GAP + run) % (N * GAP)) - N * GAP / 2; });
    bits.forEach((b, i) => { b.y += (since < 0.9 && !calm ? -16 * b.v : 1.6 * b.v) * dt; if (b.y > 40) b.y -= 80; if (b.y < -40) b.y += 80; Q.setFromEuler(E.set(time * b.w, time * b.w * 0.7 + i, i)); debris.setMatrixAt(i, M.compose(V.set(b.x, b.y, b.z), Q, S.setScalar(b.s))); embers.setMatrixAt(i, M.compose(V.set(b.z * 0.9, ((b.y * 1.7 + run * 0.6 * b.v + 40) % 80 + 80) % 80 - 40, b.x * 0.9), Q.identity(), S.set(b.s, b.s * (0.6 + drop * 0.12), b.s))); });
    debris.instanceMatrix.needsUpdate = embers.instanceMatrix.needsUpdate = true;
  } };
}
