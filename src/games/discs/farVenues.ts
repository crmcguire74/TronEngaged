import * as THREE from 'three';
import type { Assets } from '../../engine/assets';
import { TONE, type Theme } from '../../engine/env';
import { clamp, damp } from '../../engine/math';
import { mergeStatic } from '../../engine/merge';
import { clad, kitFinish, placeKit } from './streetKit';
import { scroller, tubeWall, type MovingVenue } from './movingVenue';
import type { ArenaDef } from './arena';
import { VENT } from './turbulence';

type Box = (m: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, rx?: number, ry?: number, rz?: number) => THREE.Mesh;
const boxes = (to: THREE.Object3D): Box => (m, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.rotation.set(rx, ry, rz); to.add(b); return b; };
const NOISE = `float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
  float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ return n(p) * .5 + n(p * 2.1 + 5.) * .27 + n(p * 4.3 + 9.) * .15 + n(p * 8.7) * .08; }`;

/** 🌌 Space seen from orbit: hard stars, a band of nebula and a small fierce sun. */
const starField = (a: number, b: number) => new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) }, uSun: { value: new THREE.Vector3(-0.62, 0.34, -0.7).normalize() } },
  vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position = p.xyww; }',
  fragmentShader: `varying vec3 vD; uniform vec3 uA, uB, uSun; ${NOISE}
    float stars(vec3 d, float k, float cut){ vec3 a = abs(d); vec2 p = a.x > a.y && a.x > a.z ? d.yz / a.x : a.y > a.z ? d.xz / a.y : d.xy / a.z; p *= k; vec2 c = floor(p), f = fract(p) - .5; float r = h(c + k); vec2 o = vec2(h(c + 3.), h(c + 7.)) - .5; return step(cut, r) * smoothstep(.09, .0, length(f - o * .7)) * (.35 + 1.4 * h(c + 11.)); }
    void main(){ vec3 d = normalize(vD); float band = exp(-pow((d.y * .8 + d.x * .35 - .18) * 2.6, 2.)); float c = fbm(d.xz * 3.2 + d.y * 2.), e = fbm(d.zy * 5. + 4.);
      vec3 col = vec3(.004,.006,.014) + mix(uA, uB, smoothstep(.35, .7, e)) * band * pow(c, 2.2) * .85; col += vec3(.85,.92,1.) * (stars(d, 46., .93) + stars(d, 90., .955) * .6);
      float s = max(dot(d, uSun), 0.); col += vec3(1.,.93,.8) * (smoothstep(.9992, .9996, s) * 9. + pow(s, 900.) * 1.6 + pow(s, 60.) * .22); gl_FragColor = vec4(col, 1.); ${TONE} }` });

/** 🌍 The planet under the station: a lit crescent, city light on the night side, cloud, and a glowing rim of air. */
const planetSkin = (glow: number, hot: number) => new THREE.ShaderMaterial({
  fog: false, uniforms: { uTime: { value: 0 }, uA: { value: new THREE.Color(glow) }, uB: { value: new THREE.Color(hot) }, uSun: { value: new THREE.Vector3(-0.62, 0.34, -0.7).normalize() } },
  vertexShader: 'varying vec3 vN, vW, vP; void main(){ vP = normalize(position); vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: `varying vec3 vN, vW, vP; uniform vec3 uA, uB, uSun; uniform float uTime; ${NOISE}
    void main(){ vec3 n0 = normalize(vN), v = normalize(cameraPosition - vW); vec2 p = vP.xz * 7. + vP.y * 2.; float land = smoothstep(.47, .55, fbm(p)), cl = smoothstep(.45, .8, fbm(p * 2.1 + vec2(uTime * .012, 0.)));
      float day = smoothstep(-.12, .35, dot(n0, uSun)); vec2 g = vP.xz * 90.; vec2 c = floor(g), f = min(fract(g), 1. - fract(g)); float grid = 1. - smoothstep(.0, .07, min(f.x, f.y)); float lit = land * (step(.62, h(c)) * .55 * (1. - smoothstep(.1,.5,length(fract(g)-.5))) + grid * .35 * step(.45, n(c * .13)));
      vec3 col = mix(vec3(.012,.05,.12), vec3(.05,.085,.09), land) * (.10 + day * 1.5) + (mix(uA, uB, step(.8, h(c + 2.))) * lit) * (1. - day) * (1. - cl * .8) + vec3(.55,.68,.85) * cl * (.03 + day * .85);
      float rim = pow(1. - max(dot(n0, v), 0.), 3.2); col += mix(uA, vec3(.6,.85,1.), .5) * rim * (.35 + 1.5 * day); gl_FragColor = vec4(col, 1.); ${TONE} }` });

/**
 * 🛰️ Low orbit. The fight hangs in the hub of a turning station with the planet filling the sky below. On the station's
 * clock its gravity cuts out: everyone leaves the deck, slides on their own momentum, and rivals cannot raise a shield.
 */
export function orbitVenue(A: ArenaDef, th: Theme, assets: Assets, lite: boolean): MovingVenue {
  const group = new THREE.Group(), F = kitFinish(th.accent, 0xffb45a), { wall, g } = tubeWall(A, th.accent); group.add(g);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), starField(th.accent, th.accent2)); sky.renderOrder = -20; sky.frustumCulled = false; group.add(sky);
  const world = planetSkin(th.accent, 0xffb25a), planet = new THREE.Mesh(new THREE.SphereGeometry(330, lite ? 48 : 72, lite ? 32 : 48), world); planet.position.set(40, -390, -120); group.add(planet);
  // the habitat ring: armoured segments with lit galleries, turning slowly round the arena
  const skin = scroller('panels', 0xb9cbe6, 1.05), ring = new THREE.Group(), R = 74, N = 24, rb = boxes(ring);
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), seg = new THREE.Mesh(clad(2 * R * Math.tan(Math.PI / N) + .3, 9, 7, 10, 6), skin.mat); seg.position.set(c * R, s * R, 0); seg.rotation.z = a + Math.PI / 2; ring.add(seg);
    const put = (m: THREE.Material, r: number, w: number, h: number, d: number, z = 0) => rb(m, c * r, s * r, z, w, h, d, 0, 0, a + Math.PI / 2);
    for (const z of [-3.6, 3.6]) { put(F.Light, R - 1.5, 16, .35, .14, z); put(F.Dark, R + 1.6, 17, 1.5, .3, z); } put(F.Hot, R - 4.62, 9, .12, 1.6); if (i % 3 === 0) { put(F.Steel, R + 6.2, 3.4, 4, 3); put(F.Hot, R + 8.4, 1, .5, 1); }
    if (i % 6 === 0) { put(F.Steel, R / 2 + 12, .9, R - 27, .9); put(F.Light, R / 2 + 12, .12, R - 27, 1); }
  }
  mergeStatic(ring); ring.rotation.set(0.32, 0.5, 0); ring.position.set(0, 2, -6); group.add(ring); const far = ring.clone(); far.scale.setScalar(.8); far.position.set(16, 14, -170); if (!lite) group.add(far);
  // hub: trusses to every deck, solar wings, docking arms, moored shuttles
  const hub = new THREE.Group(), box = boxes(hub);
  for (const p of A.platforms) { const s = p.z > 0 ? 1 : -1; for (const k of [-1, 1]) { box(F.Steel, p.x + k * 1.5, p.y - 1.1, p.z + s * (p.r * .6 + 11), .26, .26, 22); box(F.Steel, p.x + k * 1.5, p.y - 2.7, p.z + s * (p.r * .6 + 11), .2, .2, 22); } for (let j = 0; j < 8; j++) box(F.Body, p.x, p.y - 1.9, p.z + s * (p.r * .6 + 1.4 + j * 2.7), 3.1, .16, .16, 0, j % 2 ? .5 : -.5, 0); box(F.Hot, p.x, p.y - .66, p.z + s * p.r * .72, p.r * .8, .08, .1); }
  for (const sx of [-1, 1]) for (const [y, z] of [[9, 26], [-9, -30]] as const) {
    box(F.Steel, sx * 40, y, z, 30, .7, .7); for (let k = 0; k < 4; k++) { box(F.Glass, sx * (30 + k * 7), y, z + 9, 6.2, .14, 15); box(F.Glass, sx * (30 + k * 7), y, z - 9, 6.2, .14, 15); for (const q of [-9, 9]) { box(F.Light, sx * (30 + k * 7), y + .1, z + q, .08, .06, 15); box(F.Light, sx * (30 + k * 7), y + .1, z + q, 6.2, .06, .08); } }
  }
  for (const [x, z] of [[-24, 31], [24, 31], [-26, -36], [26, -36]] as const) { const m = new THREE.Mesh(clad(11, 9, 11, 9, 9), skin.mat); m.position.set(x, -3, z); hub.add(m); box(F.Dark, x, 1.9, z, 9.4, .8, 9.4); box(F.Light, x, 2.4, z, 8.6, .12, 8.6); box(F.Steel, x, 7, z, .3, 9, .3); box(F.Hot, x, 11.6, z, .6, .4, .6); placeKit(assets, 'prop:cargo-pod', F, hub, x, 2.5, z + 2.4, .4, 1.1); placeKit(assets, 'prop:parked-flyer', F, hub, x, 2.5, z - 2, 1.2, 1.5); }
  mergeStatic(hub); group.add(hub);
  // loose things in the hub that lift when the gravity goes
  const K = lite ? 40 : 90, bits = Array.from({ length: K }, (_, i) => { const r = (k: number) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); }, a = r(1) * 6.283, d = 13 + r(2) * 26; return { x: Math.cos(a) * d, y: r(3) * 26 - 12, z: Math.sin(a) * d, s: .12 + r(4) * .5, w: r(5) * 2 - 1 }; });
  const loose = new THREE.InstancedMesh(new THREE.BoxGeometry(1, .6, .8), F.Steel, K); loose.frustumCulled = false; group.add(loose);
  const pulse = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xc79bff).multiplyScalar(1.5), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const hoops = A.platforms.map((p) => { const m = new THREE.Mesh(new THREE.TorusGeometry(p.r * .98, .05, 6, 48), pulse); m.rotation.x = Math.PI / 2; group.add(m); return m; });
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(); let time = 0, lift = 0;
  return { group, timed: [wall], update(dt, sim, calm) {
    const w = sim.turbulence, off = w?.float ?? 0; time += dt; ring.rotation.z += dt * (calm ? .008 : .035); far.rotation.z -= dt * .02; planet.rotation.y += dt * .004; world.uniforms.uTime.value = time; lift += off * dt * 1.6;
    pulse.opacity = damp(pulse.opacity, w && w.due > 0 ? .45 + .4 * Math.sin(time * 10) : off * .75, 9, dt);
    hoops.forEach((m, i) => { const p = sim.platforms[i]; m.visible = pulse.opacity > .01 && p.state !== 'down'; m.position.set(p.x, p.y + .12 + (off * (time * 1.1 % 1)) * 1.6, p.z); });
    bits.forEach((b, i) => { Q.setFromEuler(E.set(time * b.w * .3, time * b.w * .2 + i, i)); loose.setMatrixAt(i, M.compose(V.set(b.x + Math.sin(time * .1 + i) * .6, ((b.y + lift * (0.6 + b.s) + 14) % 30) - 14, b.z), Q, S.setScalar(b.s))); }); loose.instanceMatrix.needsUpdate = true;
  } };
}

const LAVA = (color: number, hot: number) => new THREE.ShaderMaterial({
  fog: false, uniforms: { uTime: { value: 0 }, uA: { value: new THREE.Color(color) }, uB: { value: new THREE.Color(hot) }, uGain: { value: 1 } },
  vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: `varying vec2 vP; uniform vec3 uA, uB; uniform float uTime, uGain; ${NOISE}
    void main(){ vec2 p = vP / 11.; float a = fbm(p + uTime * .035), b = fbm(p * 1.7 + vec2(a * 2.4 - uTime * .05, a * 1.6)); float crust = smoothstep(.40, .58, b), vein = smoothstep(.10, .0, abs(b - .47));
      vec3 col = mix(uB * 1.7, vec3(.035,.012,.008), crust) + uA * vein * 1.5 + vec3(1.,.85,.5) * smoothstep(.36, .24, b) * .9; col *= uGain * exp(-length(vP) / 95.); gl_FragColor = vec4(col, 1.); }` });

/**
 * 🌋 The disc foundry. Crucibles run overhead, metal pours past the decks and the lake below heaves. On its clock the
 * furnace vents through the decks: every deck is split into three lanes, two of them light up, and the third stays cold.
 */
export function foundryVenue(A: ArenaDef, th: Theme, assets: Assets, lite: boolean): MovingVenue {
  const group = new THREE.Group(), HOT = 0xff7a26, F = kitFinish(th.accent, HOT), { wall, g } = tubeWall(A, th.accent); group.add(g);
  const lava = LAVA(0xffb050, 0xff4a12), lake = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), lava); lake.rotation.x = -Math.PI / 2; lake.position.y = A.floor; group.add(lake);
  const skin = scroller('panels', 0xc2a48e, .95), side = scroller('facade', 0xa8806a, .8), hall = new THREE.Group(), box = boxes(hall), W = 58;
  // the hall: riveted walls, buttresses, furnace mouths, gantries
  for (const s of [-1, 1]) {
    const w = new THREE.Mesh(clad(150, 74, 2, 16, 16), skin.mat); w.position.set(0, 14, s * W); hall.add(w); const e = new THREE.Mesh(clad(2, 74, 120, 16, 16), side.mat); e.position.set(s * 72, 14, 0); hall.add(e);
    for (let k = -3; k <= 3; k++) {
      const x = k * 20; box(F.Body, x + 10, 12, s * (W - 3), 3, 70, 5); box(F.Hot, x + 10, 12, s * (W - 5.6), .3, 60, .2);
      // furnace mouth: heavy lintel, a white-hot throat, teeth across it
      box(F.Dark, x, -4, s * (W - 1.6), 13, 13, 1.6); box(F.Hot, x, -4.6, s * (W - 2.5), 10, 9.4, .3); for (let q = -2; q <= 2; q++) box(F.Body, x + q * 2, -4.6, s * (W - 2.9), .5, 9.6, .5); box(F.Steel, x, 1.4, s * (W - 3), 14, 1.4, 3); box(F.Light, x, 2.4, s * (W - 4.4), 12, .16, .16);
    }
    box(F.Steel, 0, 16, s * (W - 8), 150, .6, 4); box(F.Light, 0, 16.5, s * (W - 9.9), 150, .12, .12); for (let k = -14; k <= 14; k++) box(F.Dark, k * 5, 17.3, s * (W - 9.8), .12, 1.5, .12);
  }
  for (const x of [-46, 46]) for (const z of [-34, 34]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(6, 8, 76, 16), F.Body); c.position.set(x, 12, z); hall.add(c); for (let k = 0; k < 6; k++) { const t = new THREE.Mesh(new THREE.TorusGeometry(7.2 - k * .16, .32, 6, 28), k % 2 ? F.Hot : F.Steel); t.rotation.x = Math.PI / 2; t.position.set(x, -14 + k * 11, z); hall.add(t); } }
  // decks ride hydraulic columns out of the lake
  for (const p of A.platforms) { const h = p.y - A.floor, c = new THREE.Mesh(new THREE.CylinderGeometry(p.r * .34, p.r * .5, h - 1.6, 12), F.Dark); c.position.set(p.x, A.floor + h / 2 - 1.2, p.z); hall.add(c); for (let k = 0; k < 3; k++) { const a = k * 2.094 + .4; box(F.Steel, p.x + Math.cos(a) * p.r * .55, A.floor + h / 2 - 1, p.z + Math.sin(a) * p.r * .55, .5, h - 1.4, .5); } const t = new THREE.Mesh(new THREE.TorusGeometry(p.r * .42, .22, 6, 24), F.Hot); t.rotation.x = Math.PI / 2; t.position.set(p.x, p.y - 3, p.z); hall.add(t); }
  for (const z of [-20, 20]) { box(F.Steel, 0, 25, z, 150, 1, 1.4); box(F.Steel, 0, 25, z + (z > 0 ? 2.4 : -2.4), 150, 1, 1.4); } mergeStatic(hall); group.add(hall);
  // crucibles on overhead rails, each with a stream pouring into the lake
  const pot = new THREE.Group(), pb = boxes(pot), shell = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [2.6, .2], [3.6, 2], [3.9, 5], [4.3, 5.2], [4.3, 5.8], [3.5, 5.8]].map(([x, y]) => new THREE.Vector2(x, y)), 24), F.Body); pot.add(shell); const melt = new THREE.Mesh(new THREE.CircleGeometry(3.5, 24), F.Hot); melt.rotation.x = -Math.PI / 2; melt.position.y = 5.3; pot.add(melt);
  for (const y of [1.6, 3.6]) { const t = new THREE.Mesh(new THREE.TorusGeometry(3.4 + y * .1, .2, 6, 28), F.Hot); t.rotation.x = Math.PI / 2; t.position.y = y; pot.add(t); } for (const s of [-1, 1]) { pb(F.Steel, s * 4.6, 8, 0, .5, 10, .8); pb(F.Dark, s * 4.6, 3.6, 0, 1.4, 1.4, 1.6); } pb(F.Steel, 0, 13, 0, 10, 1, 3.4); mergeStatic(pot);
  const pour = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, uniforms: { uTime: { value: 0 } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec2 vUv; uniform float uTime; ${NOISE} void main(){ float k = fbm(vec2(vUv.x * 9., vUv.y * 7. + uTime * 3.2)); float e = smoothstep(0., .25, vUv.x) * smoothstep(1., .75, vUv.x); gl_FragColor = vec4(mix(vec3(1.5,.35,.06), vec3(2.1,1.5,.75), smoothstep(.35,.6,k)), (.55 + .45 * k) * mix(.7, 1., e)); }` });
  const pots = ([[-34, 20], [30, 20], [-12, -20], [40, -20]] as const).slice(0, lite ? 2 : 4).map(([x, z], i) => { const p = pot.clone(); p.position.set(x, 11.5, z); group.add(p); const s = new THREE.Mesh(new THREE.CylinderGeometry(.5, .85, 11.5 - A.floor, 10, 1, true), pour); s.position.set(x, (11.5 + A.floor) / 2, z); group.add(s); return { p, s, x, i, dir: z > 0 ? 1 : -1 }; });
  // the lanes: painted on the deck by one shader, so the cold one is a solid block of blue and the others burn
  const laneMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: { uCold: { value: 0 }, uCall: { value: 0 }, uFire: { value: 0 }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec2 vP; uniform float uCold, uCall, uFire, uTime; void main(){ if (uCall + uFire < .01) discard; float k = (vP.x + 1.) * 1.5, lane = clamp(floor(k), 0., 2.), f = fract(k), edge = smoothstep(.0, .035, min(f, 1. - f)); float cold = 1. - step(.5, abs(lane - uCold));
      float chev = step(.55, fract(vP.y * 3. + abs(f - .5) * 1.4 - uTime * 1.6)); vec3 safe = vec3(.12,.95,1.4), burn = mix(vec3(1.5,.3,.04), vec3(2.,1.2,.4), uFire);
      float a = mix((.26 + .5 * uCall * (.5 + .5 * sin(uTime * 14.)) + .16 * chev) , .32 + .28 * chev, cold); gl_FragColor = vec4(mix(burn, safe, cold), a * mix(1., 1.4, 1. - edge) * max(uCall, uFire)); }` });
  const lanes = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 40), laneMat, A.platforms.length); lanes.frustumCulled = false; lanes.renderOrder = 2; group.add(lanes);
  const jetMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, uniforms: { uTime: { value: 0 }, uFire: { value: 0 } },
    vertexShader: 'varying vec2 vUv; varying float vI; uniform float uFire; void main(){ vUv = uv; vI = instanceMatrix[3].x * 3.1 + instanceMatrix[3].z; vec3 p = position; p.xz *= 1. + uv.y * 1.1; p.y *= uFire; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p,1.); }',
    fragmentShader: `varying vec2 vUv; varying float vI; uniform float uTime, uFire; ${NOISE} void main(){ float k = fbm(vec2(vUv.x * 7. + vI, vUv.y * 3.4 - uTime * 5.)); float a = smoothstep(vUv.y * .85, 1., k + .42) * (1. - vUv.y) * uFire; gl_FragColor = vec4(mix(vec3(1.6,.34,.05), vec3(2.2,1.6,.8), k * k * 1.5) * a, a); }` });
  const JETS = 3, jets = new THREE.InstancedMesh(new THREE.CylinderGeometry(.62, .5, 6.5, 12, 1, true).translate(0, 3.25, 0), jetMat, A.platforms.length * 2 * JETS); jets.frustumCulled = false; jets.renderOrder = 7; group.add(jets);
  const n = lite ? 90 : 220, ember = new THREE.InstancedMesh(new THREE.BoxGeometry(.05, .26, .05), F.Hot, n); ember.frustumCulled = false; group.add(ember); const seed = (i: number, k: number) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), FLAT = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), V = new THREE.Vector3(), S = new THREE.Vector3(); let time = 0;
  return { group, timed: [wall], update(dt, sim, calm) {
    const w = sim.turbulence, fire = w?.vent ?? 0, call = w && w.due > 0 ? 1 : 0; time += dt; lava.uniforms.uTime.value = pour.uniforms.uTime.value = laneMat.uniforms.uTime.value = jetMat.uniforms.uTime.value = time; lava.uniforms.uGain.value = damp(lava.uniforms.uGain.value, 1 + fire * .9 + call * .3, 5, dt);
    laneMat.uniforms.uCold.value = w?.cold ?? 0; laneMat.uniforms.uCall.value = call; laneMat.uniforms.uFire.value = jetMat.uniforms.uFire.value = damp(jetMat.uniforms.uFire.value, fire, 14, dt); const on = call > 0 || laneMat.uniforms.uFire.value > .01; lanes.visible = on; jets.visible = jetMat.uniforms.uFire.value > .02;
    if (on) { let j = 0; sim.platforms.forEach((p, i) => { const up = p.state === 'down' ? 0 : 1; lanes.setMatrixAt(i, M.compose(V.set(p.x, p.y + .07, p.z), FLAT, S.set(p.r * .97 * up, p.r * .97 * up, 1)));
      for (let l = 0; l < VENT.lanes; l++) if (l !== (w?.cold ?? 0) && j < jets.count) for (let k = 0; k < JETS; k++) { const ox = (l - 1) * p.r * .64, reach = Math.sqrt(Math.max(0, p.r * p.r * .82 - ox * ox)); jets.setMatrixAt(j++, M.compose(V.set(p.x + ox, p.y, p.z + (k - 1) * reach * .8), Q.identity(), S.setScalar(up))); } }); lanes.instanceMatrix.needsUpdate = jets.instanceMatrix.needsUpdate = true; }
    pots.forEach(({ p, s, x, i, dir }) => { const at = ((x + dir * time * (calm ? .6 : 2.6) + 62 + i * 9) % 124 + 124) % 124 - 62; p.position.x = s.position.x = at; p.rotation.z = Math.sin(time * .8 + i) * .02; });
    for (let i = 0; i < n; i++) { const a = seed(i, 1) * 6.283, r = 6 + seed(i, 2) * 40, y = (seed(i, 3) * 50 + time * (2.2 + seed(i, 4) * 4)) % 50; ember.setMatrixAt(i, M.compose(V.set(Math.cos(a) * r + Math.sin(time + i) * .8, A.floor + y, Math.sin(a) * r), Q.identity(), S.setScalar(clamp(1.4 - y / 40, .2, 1.4)))); } ember.instanceMatrix.needsUpdate = true;
  } };
}
