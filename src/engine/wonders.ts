import * as THREE from 'three';
import { Rng } from './math';
import { TONE, type Theme, type venueFor } from './env';
import { mergeStatic } from './merge';

/**
 * 🎡 What makes each venue somewhere rather than another ring of towers: weather that falls round the player, and one or
 * two large things that move. A gear train turns behind the Chronoworks, a leviathan circles the Abyss, fireworks go up
 * over the Carnival.
 *
 * Everything is instanced and moved in the vertex shader, or is a merged prop turned by a single matrix, so a venue costs
 * a handful of draws and next to no CPU. Nothing here touches the simulation, and every piece keeps clear of the ground
 * the game is played on: the caller hands over the free spots.
 */
export type Venue = ReturnType<typeof venueFor>;
/** A free place outside play: `room` is how far it can spread, `tall` how high it may stand. */
export interface Spot { x: number; z: number; room: number; tall: number }
export interface WonderOpts { cx: number; cz: number; ground: number; radius: number; spots: Spot[]; seed: number; lite: boolean; /** false inside a closed building: no weather */ open?: boolean; /** reduced motion: no lightning, no fireworks, thinner weather */ calm?: boolean }
type Weather = 'embers' | 'snow' | 'rain' | 'spores' | 'ash' | 'confetti' | 'motes' | 'data';

/** Which weather falls where. */
export const WEATHER: Record<Venue, Weather | null> = {
  foundry: 'embers', glacier: 'snow', abyss: 'spores', helios: 'motes', dominion: 'ash', horizon: null, tempest: 'rain', orbit: null, rift: 'embers', sundown: 'motes',
  spire: null, vault: 'data', umbra: 'ash', aurora: 'snow', monsoon: 'rain', canopy: 'spores', chrono: 'motes', carnival: 'confetti',
};

const HASH = 'float hash(float n){ return fract(sin(n * 12.9898) * 43758.5453); } vec2 hash2(float n){ return vec2(hash(n), hash(n + 17.3)); }';
const NOISE = `float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1., 0.)), f.x), mix(h2(i + vec2(0., 1.)), h2(i + vec2(1.)), f.x), f.y); }
  float fbm(vec2 p){ return noise(p) * .55 + noise(p * 2.1 + 7.) * .3 + noise(p * 4.3 + 3.) * .15; }`;
const col = (c: number, k = 1) => new THREE.Color(c).multiplyScalar(k);
const glowing = (uniforms: Record<string, THREE.IUniform>, vertexShader: string, fragmentShader: string, extra: THREE.ShaderMaterialParameters = {}) =>
  new THREE.ShaderMaterial({ transparent: true, depthWrite: false, forceSinglePass: true, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, ...uniforms }, vertexShader, fragmentShader, ...extra });
/** Instanced copy of a plain geometry with its own per-instance data. */
function crowd(base: THREE.BufferGeometry, n: number, data: Record<string, [Float32Array, number]>) {
  const g = new THREE.InstancedBufferGeometry(); g.index = base.index; for (const [k, a] of Object.entries(base.attributes)) g.setAttribute(k, a);
  for (const [k, [a, size]] of Object.entries(data)) g.setAttribute(k, new THREE.InstancedBufferAttribute(a, size)); g.instanceCount = n; return g;
}
const loose = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; return o; };

/** Flat-shaded solid that knows where its own edges are, so they can be lit. `quads`: hide the diagonal of box faces. */
function faceted(src: THREE.BufferGeometry, quads = false) {
  const g = src.index ? src.toNonIndexed() : src; g.computeVertexNormals(); const n = g.attributes.position.count, e = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const c = i % 3, at = i * 3; e[at + c] = 1; if (quads) e[at + (i % 6 < 3 ? 0 : 1)] = 1; }
  g.setAttribute('aEdge', new THREE.BufferAttribute(e, 3)); return g;
}

interface Body { x: number; y: number; z: number; s: number; /** rad/s round the centre */ orbit?: number; bob?: number; spin?: number; c: number }
/** Drifting solids: rocks, shards, cubes, lanterns, jellyfish. One draw, all motion in the shader. */
function swarm(base: THREE.BufferGeometry, list: Body[], at: THREE.Vector3, o: { body?: number; edge?: number; fill?: number; upright?: boolean; rise?: [number, number]; warp?: string; soft?: boolean } = {}) {
  const n = list.length, a = new Float32Array(n * 4), b = new Float32Array(n * 4), c = new Float32Array(n * 3), k = new THREE.Color();
  list.forEach((q, i) => { a.set([q.x, q.y, q.z, q.s], i * 4); b.set([q.orbit ?? 0, q.bob ?? 0, q.spin ?? 0, (i * 2.399) % 6.283], i * 4); k.set(q.c); c.set([k.r, k.g, k.b], i * 3); });
  const mat = new THREE.ShaderMaterial({
    side: o.soft ? THREE.DoubleSide : THREE.FrontSide, transparent: !!o.soft, depthWrite: !o.soft, forceSinglePass: true, blending: o.soft ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { uTime: { value: 0 }, uAt: { value: at }, uBody: { value: col(o.body ?? 0x0b141f) }, uEdge: { value: o.edge ?? 1 }, uFill: { value: o.fill ?? 0 }, uRise: { value: new THREE.Vector2(...(o.rise ?? [0, 1])) } },
    vertexShader: `attribute vec4 aAt, aGo; attribute vec3 aCol, aEdge; uniform float uTime; uniform vec3 uAt; uniform vec2 uRise; varying vec3 vN, vC, vE, vV; varying float vFade, vUp;
      mat3 turn(vec3 k, float a){ float s = sin(a), c = cos(a), d = 1. - c; return mat3(c + k.x*k.x*d, k.y*k.x*d + k.z*s, k.z*k.x*d - k.y*s, k.x*k.y*d - k.z*s, c + k.y*k.y*d, k.z*k.y*d + k.x*s, k.x*k.z*d + k.y*s, k.y*k.z*d - k.x*s, c + k.z*k.z*d); }
      void main(){
        float ph = aGo.w, t = uTime; vec3 p = position; vec3 n = normal; vUp = p.y;
        ${o.warp ?? ''}
        mat3 m = turn(${o.upright ? 'vec3(0., 1., 0.)' : 'normalize(vec3(sin(ph * 3.1), 1.1, cos(ph * 5.3)))'}, ph + aGo.z * t); p = m * p; n = m * n;
        float w = aGo.x * t, cw = cos(w), sw = sin(w); vec3 q = aAt.xyz; q.xz = vec2(q.x * cw - q.z * sw, q.x * sw + q.z * cw);
        q.y += aGo.y * sin(t * .5 + ph); vFade = 1.;
        if (uRise.x != 0.) { float h = mod(q.y + uRise.x * t + ph * uRise.y, uRise.y); q.y = h; q.x += sin(t * .3 + ph) * 3.; vFade = smoothstep(0., .12, h / uRise.y) * smoothstep(1., .75, h / uRise.y); p *= max(.001, vFade); }
        vec3 world = uAt + q + p * aAt.w; vN = n; vC = aCol; vE = aEdge; vV = cameraPosition - world; gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
      }`,
    fragmentShader: `uniform vec3 uBody; uniform float uEdge, uFill, uTime; varying vec3 vN, vC, vE, vV; varying float vFade, vUp;
      void main(){
        vec3 n = normalize(vN), v = normalize(vV); float key = .5 + .5 * dot(n, normalize(vec3(.4, .8, .3))), rim = pow(1. - abs(dot(n, v)), 3.);
        vec3 aa = fwidth(vE) * 1.6 + .012; vec3 l = 1. - smoothstep(vec3(0.), aa, vE); float line = max(l.x, max(l.y, l.z));
        vec3 c = uBody * (.35 + key) + vC * (rim * .8 + line * uEdge + uFill * (.55 + .45 * key));
        gl_FragColor = vec4(c, ${o.soft ? 'clamp(rim * .8 + .16 + uFill * .3, 0., 1.) * vFade' : '1.'}); ${TONE} }`,
  });
  return loose(crowd(base, n, { aAt: [a, 4], aGo: [b, 4], aCol: [c, 3] }), mat);
}

/** Weather in a box that follows the player. Flakes wrap round it and fade at its walls, so none is ever seen to jump. */
function weather(kind: Weather, th: Theme, n: number) {
  const W = { embers: { fall: -2.6, sway: 1.6, size: [.05, .05], a: 0xffa030, b: 0xff4a18, k: 2.2 }, snow: { fall: 1.5, sway: 1.1, size: [.055, .055], a: 0xe8f6ff, b: 0xa8dcff, k: .9 }, rain: { fall: 34, sway: 0, size: [.012, .9], a: 0xbfe4ff, b: 0x6aa8ff, k: .42 },
    spores: { fall: -.35, sway: 2.4, size: [.07, .07], a: 0x7dffcf, b: th.accent2, k: 1.4 }, ash: { fall: .9, sway: 1.7, size: [.045, .06], a: 0xff8a5a, b: 0x8a7a78, k: .8 }, confetti: { fall: 2.2, sway: 1.9, size: [.07, .11], a: 0xffd23c, b: 0xff4fa8, k: 1.3 },
    motes: { fall: .12, sway: .8, size: [.035, .035], a: 0xffe2a8, b: th.accent, k: 1.1 }, data: { fall: 5, sway: 0, size: [.03, .34], a: 0xe07dff, b: 0x7dd4ff, k: 1 } }[kind];
  const seed = new Float32Array(n * 4), r = new Rng(77); for (let i = 0; i < n * 4; i++) seed[i] = r.next();
  const mat = glowing({ uFocus: { value: new THREE.Vector3() }, uSize: { value: new THREE.Vector2(...(W.size as [number, number])) }, uFall: { value: W.fall }, uSway: { value: W.sway }, uA: { value: col(W.a, W.k) }, uB: { value: col(W.b, W.k) } },
    `attribute vec4 aSeed; uniform float uTime, uFall, uSway; uniform vec2 uSize; uniform vec3 uFocus, uA, uB; varying vec2 vP; varying vec3 vC; varying float vK;
      const vec3 BOX = vec3(56., 26., 56.);
      void main(){
        float t = uTime, sp = .7 + .6 * aSeed.w; vec3 p = aSeed.xyz * BOX; p.y -= uFall * sp * t; p.x += uSway * sin(t * .7 + aSeed.w * 40.); p.z += uSway * cos(t * .53 + aSeed.y * 40.);
        p = mod(p - uFocus, BOX) - BOX * .5; vec3 e = 1. - smoothstep(.34, .5, abs(p) / BOX); vec3 w = uFocus + p;
        vec3 view = (viewMatrix * vec4(w, 1.)).xyz; float d = -view.z; vec2 s = uSize * (.6 + .8 * aSeed.w);
        ${kind === 'confetti' ? 's.x *= abs(sin(t * 5. + aSeed.x * 30.)) + .1;' : ''}
        // never thinner than a pixel or so: far flakes dim instead of sparkling
        float grow = max(1., d * .0016 / s.x); s.x *= grow; vK = e.x * e.y * e.z * smoothstep(1.2, 3.5, d) / grow;
        ${kind === 'rain' || kind === 'data' ? 'vec4 a = projectionMatrix * vec4(view, 1.); vec3 up = (viewMatrix * vec4(0., 1., 0., 0.)).xyz; view += up * position.y * s.y; view.x += position.x * s.x;' : 'view.xy += position.xy * s;'}
        vP = position.xy * 2.; vC = mix(uA, uB, step(.6, aSeed.x)); ${kind === 'embers' || kind === 'spores' ? 'vK *= .45 + .55 * sin(t * (2. + 5. * aSeed.y) + aSeed.z * 50.);' : ''}
        gl_Position = projectionMatrix * vec4(view, 1.);
      }`,
    `varying vec2 vP; varying vec3 vC; varying float vK; void main(){ float a = ${kind === 'rain' || kind === 'data' ? '(1. - abs(vP.x)) * (1. - vP.y * vP.y)' : kind === 'confetti' ? '1.' : 'smoothstep(1., .1, length(vP))'}; gl_FragColor = vec4(vC, max(0., a * vK)); ${TONE} }`);
  const m = loose(crowd(new THREE.PlaneGeometry(1, 1), n, { aSeed: [seed, 4] }), mat); m.renderOrder = 3; m.name = 'weather'; return m;
}

/** Hanging light: tall wavering sheets, brightest along a ragged lower hem. */
function curtains(at: THREE.Vector3, r: number, y: number, h: number, a: number, b: number, sheets: number, lite: boolean) {
  const seg = lite ? 60 : 110, data = new Float32Array(sheets * 4); for (let i = 0; i < sheets; i++) data.set([(i / sheets) * 6.283 + .7, r * (1 + .22 * (i % 3)), y + h * .16 * (i % 2), 1 + (i % 3) * .3], i * 4);
  const base = new THREE.PlaneGeometry(1, 1, seg, 1);
  return loose(crowd(base, sheets, { aAt: [data, 4] }), glowing({ uAt: { value: at }, uH: { value: h }, uA: { value: col(a) }, uB: { value: col(b) } },
    `attribute vec4 aAt; uniform float uTime, uH; uniform vec3 uAt; varying vec2 vP; varying float vS;
      void main(){ float u = position.x + .5, v = position.y + .5, t = uTime * .12 * aAt.w; float a = aAt.x + u * 1.75; float r = aAt.y * (1. + .1 * sin(u * 9. + t * 4. + aAt.x) + .045 * sin(u * 23. - t * 7.));
        vec3 p = uAt + vec3(cos(a) * r, aAt.z + v * uH * (.8 + .3 * sin(u * 6. + aAt.x)), sin(a) * r); p.x += v * 14. * sin(t * 3. + u * 5.); vP = vec2(u, v); vS = aAt.x; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    `uniform float uTime; uniform vec3 uA, uB; varying vec2 vP; varying float vS; ${NOISE}
      void main(){ float x = vP.x * 26. + vS * 9.; float ray = noise(vec2(x * 1.7 + uTime * .22, uTime * .12)) * .65 + noise(vec2(x * 5. - uTime * .3, 3.)) * .35; ray = smoothstep(.28, .95, ray);
        float hem = smoothstep(0., .06 + .1 * noise(vec2(x, uTime * .2)), vP.y), up = pow(1. - vP.y, 1.7), side = smoothstep(0., .14, vP.x) * smoothstep(1., .86, vP.x);
        gl_FragColor = vec4(mix(uA, uB, smoothstep(.1, .85, vP.y + .2 * ray)) * (1. + .5 * up), hem * up * side * (.14 + .72 * ray)); ${TONE} }`, { side: THREE.DoubleSide }));
}

/** A long swimming body on a rolling circular course: leviathan, neon dragon, ribbon of light. */
function serpent(at: THREE.Vector3, o: { r: number; y: number; amp: number; len: number; w: number; speed: number; a: number; b: number; fin: number; body?: number; phase?: number }) {
  const N = 110, S = 10, pos: number[] = [], idx: number[] = []; for (let i = 0; i <= N; i++) for (let j = 0; j <= S; j++) pos.push(i / N, j / S, 0);
  for (let i = 0; i < N; i++) for (let j = 0; j < S; j++) { const a = i * (S + 1) + j, b = a + S + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return loose(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uTime: { value: 0 }, uAt: { value: at }, uGo: { value: new THREE.Vector4(o.r, o.y, o.amp, o.speed) }, uBody: { value: new THREE.Vector4(o.len, o.w, o.fin, o.phase ?? 0) }, uInk: { value: col(o.body ?? 0x04100f) }, uA: { value: col(o.a) }, uB: { value: col(o.b) } },
    vertexShader: `uniform float uTime; uniform vec3 uAt; uniform vec4 uGo, uBody; varying vec2 vP; varying vec3 vN, vV;
      vec3 path(float a){ float r = uGo.x * (1. + .13 * sin(a * 3. + 1.)); return vec3(cos(a) * r, uGo.y + uGo.z * sin(a * 2. + .6) + uGo.z * .4 * sin(a * 5.), sin(a) * r); }
      void main(){ float u = position.x, th = position.y * 6.2831853, a = uBody.w + uGo.w * uTime - sign(uGo.w) * u * uBody.x; vec3 p = path(a), f = normalize(path(a + .01) - path(a - .01)) * sign(uGo.w);
        vec3 side = normalize(cross(vec3(0., 1., 0.), f)), up = cross(f, side); float swim = sin(u * 15. - uTime * 2.6) * uBody.y * 1.5 * (.15 + u); p += side * swim;
        // head, neck, long body, tail; fluked every so often along the flanks
        float w = uBody.y * (smoothstep(0., .035, u) * (1.25 - .5 * smoothstep(.05, .13, u) + .35 * smoothstep(.13, .3, u)) * pow(1. - u, .7) + .01);
        float flank = pow(abs(cos(th)), 6.) * uBody.z * (exp(-pow((u - .22) * 22., 2.)) * 3. + exp(-pow((u - .97) * 26., 2.)) * 9. + .35 * pow(.5 + .5 * sin(u * 90.), 4.));
        vec3 q = side * cos(th) * w * (1. + flank) + up * sin(th) * w * .8; vP = vec2(u, position.y); vN = normalize(q); p = uAt + p + q; vV = cameraPosition - p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: `uniform float uTime; uniform vec3 uInk, uA, uB; varying vec2 vP; varying vec3 vN, vV;
      void main(){ vec3 n = normalize(vN), v = normalize(vV); float rim = pow(1. - abs(dot(n, v)), 2.2); float s = vP.x * 150., r = vP.y * 12.; vec2 c = vec2(fract(s + .5 * mod(floor(r), 2.)), fract(r)) - vec2(0., .5);
        float px = fwidth(s); float scale = (1. - smoothstep(.05, .05 + px * 1.5, abs(length(c) - .52))) * (1. - smoothstep(.4, 1.2, px)); float run = pow(.5 + .5 * sin(vP.x * 26. - uTime * 2.4), 6.);
        float spine = exp(-pow((fract(vP.y + .25) - .5) * 16., 2.)); float eye = smoothstep(.006, .0, abs(vP.x - .03) - .004) * smoothstep(.05, .02, abs(abs(fract(vP.y + .25) - .5) - .2));
        vec3 col = uInk * (1. + n.y) + mix(uA, uB, vP.x) * (rim * .75 + scale * (.18 + .5 * run) + spine * (.35 + 1.3 * run)) + vec3(2.) * eye; gl_FragColor = vec4(col, 1.); ${TONE} }` }));
}

/** Fork lightning between cloud and ground. Each bolt strikes on its own clock and never in the same place twice. */
function lightning(at: THREE.Vector3, r: number, h: number, c: number, n: number) {
  const K = 18, pos: number[] = [], idx: number[] = []; for (let i = 0; i <= K; i++) pos.push(-1, i / K, 0, 1, i / K, 0); for (let i = 0; i < K; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const id = new Float32Array(n).map((_, i) => i);
  return loose(crowd(g, n, { aId: [id, 1] }), glowing({ uAt: { value: at }, uR: { value: r }, uH: { value: h }, uC: { value: col(c) } },
    `attribute float aId; uniform float uTime, uR, uH; uniform vec3 uAt; varying float vX, vK; ${HASH}
      vec3 bolt(float v, float s, float a){ float i = v * 18.; vec2 j = (hash2(floor(i) + s) - .5) * 2.; j = mix(j, (hash2(floor(i) + 1. + s) - .5) * 2., fract(i)); float sway = sin(v * 3.1); return vec3(cos(a) * uR + j.x * uR * .06 * sway, v * uH, sin(a) * uR + j.y * uR * .06 * sway); }
      void main(){ float every = 4.5 + 3. * hash(aId), c = uTime / every + aId * .37, k = floor(c), age = fract(c) * every; float s = aId * 31. + k * 7.; float a = hash(s) * 6.283; vec3 p = uAt + bolt(position.y, s, a);
        vec3 side = normalize(cross(cameraPosition - p, vec3(0., 1., 0.))); float w = uR * .012 * (.35 + position.y); vK = age < .5 ? exp(-age * 7.) * (.7 + .3 * step(.5, fract(age * 9.))) : 0.; p += side * position.x * w * step(.001, vK); vX = position.x;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    `uniform vec3 uC; varying float vX, vK; void main(){ float d = abs(vX); gl_FragColor = vec4(mix(uC, vec3(1.6), smoothstep(.3, .05, d)), (exp(-d * 4.) + smoothstep(.2, .1, d)) * smoothstep(1., .7, d) * vK); ${TONE} }`, { side: THREE.DoubleSide }));
}

/** Rockets that climb and burst into falling chrysanthemums. */
function fireworks(at: THREE.Vector3, r: number, h: number, shells: number, per: number) {
  const n = shells * per, d = new Float32Array(n * 4), rng = new Rng(404); for (let i = 0; i < n; i++) { const u = rng.next() * 2 - 1, a = rng.next() * 6.283, q = Math.sqrt(1 - u * u); d.set([q * Math.cos(a), u, q * Math.sin(a), Math.floor(i / per) + rng.next() * .98], i * 4); }
  return loose(crowd(new THREE.PlaneGeometry(1, 1), n, { aDir: [d, 4] }), glowing({ uAt: { value: at }, uR: { value: r }, uH: { value: h } },
    `attribute vec4 aDir; uniform float uTime, uR, uH; uniform vec3 uAt; varying vec2 vP; varying vec3 vC; varying float vK; ${HASH}
      vec3 hue(float h){ return clamp(abs(fract(h + vec3(0., .667, .333)) * 6. - 3.) - 1., 0., 1.) * .85 + .15; }
      void main(){ float id = floor(aDir.w), jit = fract(aDir.w), every = 4.2, c = uTime / every + id * .618, k = floor(c), age = fract(c) * every, s = id * 13. + k * 5.; vec2 q = hash2(s); float a = q.x * 6.283, up = .55 + .45 * q.y; vec3 o = vec3(cos(a) * uR, uH * up, sin(a) * uR);
        float size = uH * (.16 + .1 * hash(s + 3.)); vec3 p; if (age < 1.1) { float e = age / 1.1; p = o * vec3(1., 1. - pow(1. - e, 2.), 1.); p.y -= jit * 7. * (1. - e); vK = .5 * (1. - jit); } else { float b = age - 1.1; float ring = step(.6, hash(s + 9.)); vec3 dir = mix(aDir.xyz, normalize(aDir.xyz * vec3(1., .12, 1.)), ring);
          p = o + dir * size * (.72 + .28 * jit) * (1. - exp(-2.8 * b)); p.y -= 2.6 * b * b; vK = smoothstep(2.9, .4, b) * (.65 + .35 * sin(uTime * 30. * jit + jit * 90.)) * 1.5; }
        vC = age < 1.1 ? vec3(1., .8, .5) : mix(vec3(1.), hue(hash(s + 1.) + .12 * step(.7, jit)), smoothstep(0., .35, age - 1.1)); vec3 view = (viewMatrix * vec4(uAt + p, 1.)).xyz; view.xy += position.xy * max(uH * .012, -view.z * .0045); vP = position.xy * 2.; gl_Position = projectionMatrix * vec4(view, 1.); }`,
    `varying vec2 vP; varying vec3 vC; varying float vK; void main(){ float d = length(vP); gl_FragColor = vec4(vC * (1. + 1.2 * smoothstep(.4, 0., d)), smoothstep(1., .0, d) * vK); ${TONE} }`));
}

/** Long cloth hanging from the towers, worked by the wind. */
function banners(list: Body[], at: THREE.Vector3, ink: number) {
  const n = list.length, a = new Float32Array(n * 4), b = new Float32Array(n * 2); list.forEach((q, i) => { a.set([q.x, q.y, q.z, q.s], i * 4); b.set([Math.atan2(-q.x, -q.z), i * 1.7], i * 2); });
  return loose(crowd(new THREE.PlaneGeometry(1, 1, 8, 24), n, { aAt: [a, 4], aGo: [b, 2] }), new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uTime: { value: 0 }, uAt: { value: at }, uC: { value: col(ink) } },
    vertexShader: `attribute vec4 aAt; attribute vec2 aGo; uniform float uTime; uniform vec3 uAt; varying vec2 vP; varying float vL;
      void main(){ float d = .5 - position.y; vec3 p = vec3(position.x * aAt.w * .27, -d * aAt.w, 0.); float w = d * 5. - uTime * 1.9 + aGo.y + position.x * 1.4; p.z = sin(w) * aAt.w * .055 * d + aAt.w * .16 * d * d; vL = .7 + .5 * cos(w); float s = sin(aGo.x), c = cos(aGo.x); p.xz = vec2(p.x * c + p.z * s, -p.x * s + p.z * c); vP = uv; gl_Position = projectionMatrix * viewMatrix * vec4(uAt + aAt.xyz + p, 1.); }`,
    fragmentShader: `uniform vec3 uC; varying vec2 vP; varying float vL; void main(){ vec2 p = (vP - .5) * vec2(1., 3.7); if (vP.y < .12 * abs(1. - 2. * abs(fract(vP.x * 2.) - .5) * 1.) ) discard; float e = max(abs(vP.x - .5) * 2., 0.); float hem = smoothstep(.86, .9, e) * smoothstep(.97, .93, e);
        vec2 q = p - vec2(0., .35); float r = length(q), px = fwidth(r) * 1.5; float mark = (1. - smoothstep(.022, .022 + px, abs(r - .3))) + (1. - smoothstep(.016, .016 + px, abs(abs(q.x) + abs(q.y) * .6 - .16))); float bar = step(.2, abs(p.x)) * step(abs(p.x), .24) * step(p.y, -.2);
        gl_FragColor = vec4(uC * .13 * vL + uC * (hem + min(1., mark) * 1.3 + bar * .7) * (.6 + .4 * vL), 1.); ${TONE} }` }));
}

/** Molten metal or water pouring in a sheet. */
function falls(list: Body[], at: THREE.Vector3, hot: number, cool: number, speed: number) {
  const n = list.length, a = new Float32Array(n * 4), b = new Float32Array(n); list.forEach((q, i) => { a.set([q.x, q.y, q.z, q.s], i * 4); b[i] = Math.atan2(-q.x, -q.z); });
  return loose(crowd(new THREE.CylinderGeometry(1, 1.25, 1, 18, 6, true, -1.35, 2.7).translate(0, .5, 0), n, { aAt: [a, 4], aYaw: [b, 1] }), new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, forceSinglePass: true, uniforms: { uTime: { value: 0 }, uAt: { value: at }, uHot: { value: col(hot, 1.7) }, uCool: { value: col(cool) }, uV: { value: speed } },
    vertexShader: `attribute vec4 aAt; attribute float aYaw; uniform vec3 uAt; varying vec2 vP; varying float vS; void main(){ vec3 p = position * vec3(aAt.w * .13, aAt.w, aAt.w * .06); float s = sin(aYaw), c = cos(aYaw); p.xz = vec2(p.x * c + p.z * s, -p.x * s + p.z * c); vP = uv; vS = aYaw; gl_Position = projectionMatrix * viewMatrix * vec4(uAt + aAt.xyz + p, 1.); }`,
    fragmentShader: `uniform float uTime, uV; uniform vec3 uHot, uCool; varying vec2 vP; varying float vS; ${NOISE}
      void main(){ float y = pow(1. - vP.y, .7); vec2 q = vec2(vP.x * 9. + vS * 7., -y * 5. + uTime * uV); float f = fbm(q * vec2(1., .55)) , g = fbm(q * vec2(2.7, .35) + 4.); float edge = smoothstep(0., .16 + .12 * g, vP.x) * smoothstep(1., .84 - .12 * g, vP.x); float heat = smoothstep(.25, .85, f * .6 + g * .55 + .12 * vP.y);
        vec3 c = mix(uCool * .5, uHot, heat); c += uHot * pow(g, 4.) * 1.4; gl_FragColor = vec4(c, edge * smoothstep(0., .05, vP.y) * (.75 + .25 * heat)); ${TONE} }` }));
}

/** Something hung in the far sky, always the same way off: a black hole, an eclipse, a sun. */
function sign(dir: THREE.Vector3, size: number, body: string, uniforms: Record<string, THREE.IUniform>) {
  const m = loose(new THREE.PlaneGeometry(size, size), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: { value: 0 }, ...uniforms },
    vertexShader: 'varying vec2 vP; void main(){ vP = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float uTime; uniform vec3 uA, uB; varying vec2 vP; ${NOISE} void main(){ vec4 o = vec4(0.); ${body} gl_FragColor = o; ${TONE} }` }));
  m.position.copy(dir).normalize().multiplyScalar(1100); m.lookAt(0, 0, 0); m.renderOrder = -1; return m;
}
const HOLE = `vec2 p = vP * 1.05; float r = length(p); vec2 q = mat2(.94, .34, -.34, .94) * p; float edge = smoothstep(1., .72, r);
  // the disk seen nearly edge on, and its far side bent up over the shadow
  float d = length(q * vec2(1., 5.2)), a = atan(q.y * 5.2, q.x); float gas = fbm(vec2(d * 13. - uTime * .25, a * 2.5 + 6. / (d + .15) - uTime * .8)); float band = smoothstep(.27, .34, d) * smoothstep(.98, .42, d);
  float halo = exp(-pow((r - .285) * 24., 2.)) * (.7 + .5 * fbm(vec2(atan(p.y, p.x) * 3., uTime * .4))) + exp(-pow((r - .235) * 70., 2.)) * 1.4; float side = 1. + .55 * q.x / (abs(q.x) + .2);
  vec3 c = mix(uB, uA, smoothstep(.9, .3, d)) * band * (.25 + 1.5 * gas * gas * 1.6) * side; float shade = smoothstep(.232, .222, r) * (1. - band * step(q.y, 0.)); c = c * (1. - shade) + mix(uA, vec3(1.), .4) * halo * (1. - shade * .9);
  float l = max(c.r, max(c.g, c.b)); o = vec4(c, clamp(max(l * 1.4, shade), 0., 1.) * edge);`;

type Turner = { o: THREE.Object3D; v: number; axis: 'x' | 'z' | 'y'; swing?: number };
/** Meshes with real materials: gears, wheels, trees, sails. */
function workshop(metal: number, light: number, rough = .32) {
  const body = new THREE.MeshStandardMaterial({ color: metal, metalness: .82, roughness: rough, envMapIntensity: 1.3 }), dark = new THREE.MeshStandardMaterial({ color: 0x101a26, metalness: .7, roughness: .4 }), lamp = new THREE.MeshBasicMaterial({ color: col(light, 1.7) });
  const put = (to: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); to.add(o); return o; };
  return { body, dark, lamp, put };
}

/** A gear a metre across: cut teeth, webbed spokes, a lit pitch line. */
function gear(w: ReturnType<typeof workshop>, teeth: number) {
  const g = new THREE.Group(), s = new THREE.Shape(), step = (Math.PI * 2) / teeth, tooth = 2.6 / teeth;
  for (let i = 0; i < teeth; i++) for (const [f, r] of [[-.27, 1 - tooth], [-.15, 1 + tooth * .9], [.15, 1 + tooth * .9], [.27, 1 - tooth]] as const) { const a = (i + f) * step; if (!i && f === -.27) s.moveTo(Math.cos(a) * r, Math.sin(a) * r); else s.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  s.closePath(); const spokes = teeth > 20 ? 7 : 5;
  for (let i = 0; i < spokes; i++) { const h = new THREE.Path(), a0 = (i + .12) * Math.PI * 2 / spokes, a1 = (i + .88) * Math.PI * 2 / spokes; h.absarc(0, 0, .76, a0, a1, false); h.absarc(0, 0, .3, a1 - .1, a0 + .1, true); h.closePath(); s.holes.push(h); }
  w.put(g, new THREE.ExtrudeGeometry(s, { depth: .14, bevelEnabled: true, bevelSize: .012, bevelThickness: .014, bevelSegments: 1, curveSegments: 10 }), w.body, 0, 0, -.07);
  w.put(g, new THREE.CylinderGeometry(.2, .24, .34, 20), w.dark, 0, 0, 0, Math.PI / 2); for (const z of [-.1, .1]) { w.put(g, new THREE.TorusGeometry(.84, .009, 5, 80), w.lamp, 0, 0, z); w.put(g, new THREE.TorusGeometry(.215, .012, 5, 32), w.lamp, 0, 0, z * 1.75); }
  return mergeStatic(g);
}

/** A big wheel a metre in radius, hung with lit gondolas. */
function bigWheel(w: ReturnType<typeof workshop>, a: number, b: number) {
  const g = new THREE.Group(), lit = [a, b, 0xffd23c].map((c) => new THREE.MeshBasicMaterial({ color: col(c, 1.6) })), N = 18;
  for (const z of [-.07, .07]) { w.put(g, new THREE.TorusGeometry(1, .012, 6, 90), w.body, 0, 0, z); w.put(g, new THREE.TorusGeometry(.985, .007, 5, 90), lit[0], 0, 0, z * 1.2); w.put(g, new THREE.TorusGeometry(.62, .006, 5, 70), lit[1], 0, 0, z); }
  for (let i = 0; i < N; i++) { const t = (i / N) * Math.PI * 2, x = Math.cos(t), y = Math.sin(t); for (const z of [-.07, .07]) { w.put(g, new THREE.CylinderGeometry(.005, .008, 1, 5), w.body, x * .5, y * .5, z, 0, 0, t - Math.PI / 2); w.put(g, new THREE.BoxGeometry(.006, .55, .006), lit[i % 3], x * .7, y * .7, z * 1.2, 0, 0, t - Math.PI / 2); }
    w.put(g, new THREE.CylinderGeometry(.05, .034, .07, 8), w.dark, x, y, 0, Math.PI / 2); w.put(g, new THREE.TorusGeometry(.052, .008, 5, 14), lit[(i + 1) % 3], x, y, .036); w.put(g, new THREE.TorusGeometry(.052, .008, 5, 14), lit[(i + 1) % 3], x, y, -.036); }
  w.put(g, new THREE.CylinderGeometry(.09, .09, .24, 20), w.dark, 0, 0, 0, Math.PI / 2); w.put(g, new THREE.TorusGeometry(.09, .012, 6, 28), lit[2], 0, 0, .12); w.put(g, new THREE.TorusGeometry(.09, .012, 6, 28), lit[2], 0, 0, -.12);
  return mergeStatic(g);
}

/** Trees of light: fluted trunks under tiers of glowing fronds, with sap running up them. Instanced, one draw. */
function grove(list: Body[], at: THREE.Vector3, a: number, b: number) {
  const pos: number[] = [], kind: number[] = [], idx: number[] = [], tube = (path: (t: number) => [number, number, number], r: (t: number) => number, seg: number, sides: number, k: number) => {
    const base = pos.length / 3; for (let i = 0; i <= seg; i++) { const t = i / seg, [x, y, z] = path(t), [x2, y2, z2] = path(Math.min(1, t + .02)), d = new THREE.Vector3(x2 - x, y2 - y + 1e-4, z2 - z).normalize(), s = new THREE.Vector3(d.z, 0, -d.x); if (s.lengthSq() < 1e-4) s.set(1, 0, 0); s.normalize(); const u = s.clone().cross(d); for (let j = 0; j < sides; j++) { const q = (j / sides) * 6.2832, R = r(t); pos.push(x + (s.x * Math.cos(q) + u.x * Math.sin(q)) * R, y + (s.y * Math.cos(q) + u.y * Math.sin(q)) * R, z + (s.z * Math.cos(q) + u.z * Math.sin(q)) * R); kind.push(k, t); } }
    for (let i = 0; i < seg; i++) for (let j = 0; j < sides; j++) { const p = base + i * sides + j, q = base + i * sides + ((j + 1) % sides); idx.push(p, q, p + sides, q, q + sides, p + sides); }
  };
  tube((t) => [.03 * Math.sin(t * 5), t * .82, .03 * Math.cos(t * 4)], (t) => .055 * (1 + 1.7 * Math.pow(1 - t, 7)) * (1 - .45 * t), 12, 9, 0);
  for (let i = 0; i < 6; i++) { const q = i * 1.047 + .4; tube((t) => [Math.cos(q) * (.03 + .2 * t), .1 * Math.pow(1 - t, 2), Math.sin(q) * (.03 + .2 * t)], (t) => .024 * (1 - t) + .002, 5, 5, 0); }
  for (let ring = 0; ring < 3; ring++) for (let i = 0; i < 9; i++) { const q = (i / 9) * 6.283 + ring * .5, L = .44 - ring * .09, y = .62 + ring * .1; tube((t) => [Math.cos(q) * L * t, y + .16 * Math.sin(t * 2.5) * (1 + ring * .2) - .13 * t * t, Math.sin(q) * L * t], (t) => .016 * Math.sin(Math.min(1, t * 1.15 + .12) * 2.9) + .003, 7, 4, 1); for (let d = 1; d < 4; d++) { const e = .35 + d * .2, x = Math.cos(q) * L * e, z = Math.sin(q) * L * e, y0 = y + .16 * Math.sin(e * 2.5) * (1 + ring * .2) - .13 * e * e; tube((t) => [x, y0 - t * (.07 + .05 * ((i + d) % 3)), z], () => .0035, 1, 3, 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 2)); g.setIndex(idx); g.computeVertexNormals();
  const n = list.length, d = new Float32Array(n * 4), e = new Float32Array(n); list.forEach((q, i) => { d.set([q.x, q.y, q.z, q.s], i * 4); e[i] = i * 2.4; });
  return loose(crowd(g, n, { aAt: [d, 4], aPh: [e, 1] }), new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uTime: { value: 0 }, uAt: { value: at }, uA: { value: col(a) }, uB: { value: col(b) } },
    vertexShader: `attribute vec4 aAt; attribute vec2 aKind; attribute float aPh; uniform float uTime; uniform vec3 uAt; varying vec2 vK; varying vec3 vN, vV; varying float vP;
      void main(){ float s = sin(aPh), c = cos(aPh); vec3 p = position; p.xz += vec2(sin(uTime * .7 + aPh + p.y * 2.), cos(uTime * .6 + aPh)) * .012 * p.y * p.y; p.y += aKind.x * .008 * sin(uTime * 1.3 + aPh + position.x * 9.); p.xz = mat2(c, s, -s, c) * p.xz; vN = normal; vN.xz = mat2(c, s, -s, c) * vN.xz; vK = aKind; vP = aPh; vec3 w = uAt + aAt.xyz + p * aAt.w; vV = cameraPosition - w; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
    fragmentShader: `uniform float uTime; uniform vec3 uA, uB; varying vec2 vK; varying vec3 vN, vV; varying float vP; void main(){ vec3 n = normalize(vN); float rim = pow(1. - abs(dot(n, normalize(vV))), 2.); vec3 ink = mix(uA, uB, .5 + .5 * sin(vP * 3.)); float sap = pow(.5 + .5 * sin(vK.y * 16. - uTime * 2.2 + vP), 8.); vec3 c;
        if (vK.x < .5) c = vec3(.012, .03, .035) * (1.4 + n.y) + ink * (rim * .3 + sap * .8 * (.3 + rim)); else if (vK.x < 1.5) c = ink * (.12 + .5 * vK.y + .5 * rim + .5 * sap); else c = mix(ink, vec3(1.), .35) * (.4 + 1.1 * vK.y); gl_FragColor = vec4(c, 1.); ${TONE} }` }));
}

/** Ice and stone standing up out of the ground, and the mirrors of the Helios array, are all plain bodies. */
const ringOf = (n: number, r: number, f: (i: number, a: number) => Partial<Body> & { c: number; s: number; y: number }, jitter = 0, rng?: Rng): Body[] => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 + (rng ? rng.range(-jitter, jitter) : 0), q = f(i, a), R = r * (rng ? rng.range(.86, 1.25) : 1); return { x: Math.cos(a) * R, z: Math.sin(a) * R, ...q } as Body; });

export class Wonder {
  readonly group = new THREE.Group(); private mats: THREE.ShaderMaterial[] = []; private far = new THREE.Group(); private turners: Turner[] = []; private focus: THREE.Vector3 | null = null;
  constructor(readonly venue: Venue, private th: Theme, private o: WonderOpts) {
    this.group.name = 'wonder'; this.group.add(this.far); this.build(); const kind = WEATHER[venue];
    if (kind && o.open !== false) { const heavy = venue === 'monsoon' ? 1.9 : 1, w = weather(kind, th, Math.round((kind === 'rain' ? 620 : 420) * heavy * (o.lite ? .45 : 1) * (o.calm ? .4 : 1))); this.focus = (w.material as THREE.ShaderMaterial).uniforms.uFocus.value; this.group.add(w); }
    this.group.traverse((m: any) => { if (m.material?.uniforms?.uTime) this.mats.push(m.material); });
  }
  /** `eye`: where the player's head is. Both eyes share it, so weather lines up in a headset. */
  update(t: number, dt: number, eye: THREE.Vector3) {
    for (const m of this.mats) m.uniforms.uTime.value = t; this.far.position.copy(eye); this.focus?.copy(eye);
    for (const k of this.turners) if (k.swing) k.o.rotation[k.axis] = Math.sin(t * k.v) * k.swing; else k.o.rotation[k.axis] += k.v * dt;
  }

  private build() {
    const { o, th, group, far } = this, at = new THREE.Vector3(o.cx, o.ground, o.cz), R = o.radius, lite = o.lite, rng = new Rng(o.seed ^ 0x51f3), few = (n: number) => (lite ? Math.ceil(n * .55) : n);
    const spots = o.spots.slice(0, lite ? 4 : 7), local = (s: Spot) => ({ x: s.x - o.cx, z: s.z - o.cz }), tall = spots[0]?.tall ?? R * .8, start = o.seed * .7;
    const dir = (y: number) => new THREE.Vector3(Math.cos(start), y, Math.sin(start));
    const facing = (g: THREE.Object3D, s: Spot, y: number) => { g.position.set(s.x, o.ground + y, s.z); g.rotation.y = Math.atan2(o.cx - s.x, o.cz - s.z); group.add(g); return g; };
    switch (this.venue) {
      case 'foundry': {
        group.add(falls(spots.map((s) => ({ ...local(s), y: 0, s: s.tall * .92, c: 0 })), at, 0xffb347, 0xd9270a, 1.5)); const w = workshop(0x4a3328, 0xff8a2c, .5);
        for (const s of spots) { const g = new THREE.Group(), h = s.tall; w.put(g, new THREE.CylinderGeometry(h * .2, h * .12, h * .2, 10, 1, true), w.dark, 0, h, -h * .1); w.dark.side = THREE.DoubleSide; w.put(g, new THREE.TorusGeometry(h * .2, h * .012, 6, 30), w.lamp, 0, h * 1.1, -h * .1, Math.PI / 2); for (const x of [-1, 1]) { w.put(g, new THREE.BoxGeometry(h * .05, h * 1.25, h * .07), w.body, x * h * .23, h * .6, -h * .12); w.put(g, new THREE.BoxGeometry(h * .008, h * 1.1, h * .01), w.lamp, x * h * .2, h * .56, -h * .08); } w.put(g, new THREE.CylinderGeometry(h * .23, h * .26, h * .03, 24), w.lamp, 0, h * .012, 0); facing(mergeStatic(g), s, 0); }
        break; }
      case 'glacier': {
        group.add(curtains(at, R * 2.1, R * .75, R * 1.3, 0x5affd2, 0xb06cff, few(6), lite));
        group.add(swarm(faceted(new THREE.OctahedronGeometry(1).scale(.42, 1, .42)), ringOf(few(26), R * 1.75, (i) => ({ y: R * (.12 + .5 * rng.next()), s: R * rng.range(.05, .17), bob: R * .02, spin: rng.range(-.12, .12), orbit: .006, c: i % 4 ? 0xbfefff : 0xff9ae0 }), .1, rng), at, { body: 0x1c4a68, edge: .8, fill: .12 })); break; }
      case 'abyss': {
        group.add(serpent(at, { r: R * 1.6, y: R * .55, amp: R * .14, len: 1.5, w: R * .055, speed: .055, a: 0x38ffcf, b: 0x2a7dff, fin: 1.1 }));
        const bell = new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI * .52), arms = Array.from({ length: 9 }, (_, i) => new THREE.PlaneGeometry(.05, 2.6, 1, 10).translate(0, -1.3, .62).rotateY(i * .698)); group.add(swarm(joined([bell, ...arms]), ringOf(few(16), R * 1.5, (i) => ({ y: R * (.15 + .8 * rng.next()), s: R * rng.range(.035, .095), bob: R * .05, orbit: rng.range(-.016, .016), c: i % 3 ? 0x5affdc : 0xff9a6a }), .15, rng), at, { soft: true, upright: true, fill: .35, edge: 0, warp: 'float beat = sin(t * 1.6 + ph); if (p.y >= -.05) { p.xz *= 1. + .13 * beat; p.y *= 1. - .16 * beat; } else { p.x += .22 * p.y * sin(p.y * 2.6 + t * 1.6 + ph); p.z += .16 * p.y * cos(p.y * 2.2 + t * 1.3 + ph); }' })); break; }
      case 'helios': {
        group.add(swarm(faceted(new THREE.CylinderGeometry(1, 1, .07, 6)), ringOf(few(34), R * 1.55, (i) => ({ y: R * (.2 + .75 * ((i * 5) % 7) / 7), s: R * rng.range(.06, .1), bob: R * .015, orbit: i % 2 ? .02 : -.015, c: 0xffd58a }), .08, rng), at, { body: 0x4a3a1c, edge: 1.5, fill: .06, warp: 'float lean = 1.25 + .22 * sin(t * .4 + ph); float s0 = sin(lean), c0 = cos(lean); p.yz = mat2(c0, s0, -s0, c0) * p.yz; n.yz = mat2(c0, s0, -s0, c0) * n.yz;' })); break; }
      case 'dominion': {
        group.add(banners(spots.flatMap((s) => { const q = local(s); return [-1, 0, 1].map((k) => ({ x: q.x + k * s.tall * .3 * -q.z / Math.hypot(q.x, q.z), z: q.z + k * s.tall * .3 * q.x / Math.hypot(q.x, q.z), y: s.tall * (k ? .95 : 1.12), s: s.tall * (k ? .75 : .92), c: 0 })); }), at, 0xff3a3a));
        group.add(swarm(faceted(new THREE.CylinderGeometry(.16, 1, .34, 4).rotateY(Math.PI / 4).scale(.62, 1, 1.5)), Array.from({ length: few(18) }, (_, i) => { const a = Math.floor(i / 6) * 2.1 + (i % 6) * .085, r = R * (1.9 + .1 * (i % 2)); return { x: Math.cos(a) * r, z: Math.sin(a) * r, y: R * (.95 + .12 * Math.floor(i / 6)), s: R * .055, orbit: .03, bob: R * .01, c: 0xff5040 }; }), at, { body: 0x240a0c, edge: 1.2, upright: true })); break; }
      case 'horizon': {
        far.add(sign(dir(.5), 1150, HOLE, { uA: { value: col(0xffc79a, 1.25) }, uB: { value: col(0x8a5cff, 1.1) } }));
        group.add(swarm(faceted(new THREE.IcosahedronGeometry(1, 0)), ringOf(few(60), R * 1.7, (i) => ({ y: R * (.35 + .16 * Math.sin(i * .5) + .3 * rng.next()), s: R * rng.range(.012, .06), orbit: .035, spin: rng.range(-.5, .5), c: i % 5 ? 0xb79cff : 0xffa060 }), .1, rng), at, { body: 0x171226, edge: .5 })); break; }
      case 'tempest': if (!o.calm) group.add(lightning(at, R * 2, R * 1.7, 0x8fb8ff, few(5))); group.add(swarm(faceted(new THREE.ConeGeometry(.5, 1.6, 3)), ringOf(few(18), R * 1.5, () => ({ y: R * (.3 + .6 * rng.next()), s: R * rng.range(.02, .05), bob: R * .05, spin: .4, orbit: .05, c: 0x8fd0ff }), .1, rng), at, { edge: 1.1 })); break;
      case 'orbit': {
        const w = workshop(0x5a6d84, 0xffc373), g = new THREE.Group(); for (const [r, t, m] of [[1, .05, w.body], [1, .012, w.lamp], [.62, .03, w.body], [1.08, .01, w.lamp]] as const) w.put(g, new THREE.TorusGeometry(r, t, 8, 96), m, 0, 0, m === w.lamp ? .05 : 0); for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; w.put(g, new THREE.BoxGeometry(.03, 1, .05), i % 3 ? w.dark : w.body, Math.cos(a) * .5, Math.sin(a) * .5, 0, 0, 0, a - Math.PI / 2); w.put(g, new THREE.BoxGeometry(.12, .16, .13), w.dark, Math.cos(a), Math.sin(a), 0, 0, 0, a); w.put(g, new THREE.BoxGeometry(.02, .1, .135), w.lamp, Math.cos(a) * 1.05, Math.sin(a) * 1.05, 0, 0, 0, a); } w.put(g, new THREE.SphereGeometry(.14, 18, 12), w.body); mergeStatic(g);
        const hold = new THREE.Group(); hold.position.copy(at).addScaledVector(dir(.8), R * 1.9); hold.lookAt(at); hold.rotateX(.5); g.scale.setScalar(R * .5); hold.add(g); group.add(hold); this.turners.push({ o: g, v: .07, axis: 'z' });
        group.add(swarm(faceted(new THREE.IcosahedronGeometry(1, 0).scale(1, .72, .85)), ringOf(few(70), R * 1.9, (i) => ({ y: R * (.55 + .3 * Math.sin(i * .37) + .1 * rng.next()), s: R * Math.pow(rng.next(), 3) * .11 + R * .01, orbit: .02, spin: rng.range(-.4, .4), c: i % 6 ? 0x9dcaff : 0xffc373 }), .05, rng), at, { body: 0x2a3444, edge: .18 })); break; }
      case 'rift': group.add(swarm(faceted(new THREE.TetrahedronGeometry(1).scale(.7, 1.6, .7)), ringOf(few(40), R * 1.55, (i) => ({ y: R * 1.2 * rng.next(), s: R * rng.range(.015, .07), spin: rng.range(-.3, .3), c: i % 3 ? 0xff5030 : 0xffb060 }), .1, rng), at, { body: 0x1c0a0a, edge: 1.3, rise: [2.2, R * 1.3] })); group.add(falls(spots.slice(0, 3).map((s) => ({ ...local(s), y: 0, s: s.tall * 1.1, c: 0 })), at, 0xff7a5a, 0x7a0a18, -1.1)); break;
      case 'sundown': group.add(swarm(joined([new THREE.CylinderGeometry(.62, .42, 1.1, 8, 1, true), new THREE.SphereGeometry(.62, 8, 4, 0, 6.2832, 0, 1.57).translate(0, .55, 0)]), ringOf(few(90), R * 1.35, (i) => ({ y: 0, s: R * rng.range(.012, .028), c: i % 4 ? 0xffa04a : 0xff6f91 }), .2, rng), at, { body: 0x3a1c0c, fill: 1.1, edge: 0, upright: true, rise: [2.4, R * 1.15] })); break;
      case 'spire': {
        const w = workshop(0x5c7288, 0x98dfff); spots.slice(0, lite ? 3 : 5).forEach((s, i) => { const h = s.tall * 1.25, g = new THREE.Group(); w.put(g, new THREE.CylinderGeometry(h * .004, h * .05, h, 6), w.body, 0, h / 2, 0); for (const a of [0, 2.09, 4.19]) w.put(g, new THREE.CylinderGeometry(h * .002, h * .004, h * .98, 4), w.lamp, Math.cos(a) * h * .032, h / 2, Math.sin(a) * h * .032); facing(mergeStatic(g), s, 0);
          for (let k = 0; k < 3; k++) { const ring = new THREE.Group(), r = h * (.13 - k * .03); w.put(ring, new THREE.TorusGeometry(r, h * .006, 6, 48, 5.2), w.body); w.put(ring, new THREE.TorusGeometry(r * 1.06, h * .0025, 5, 48, 4.4), w.lamp); mergeStatic(ring); const tip = new THREE.Group(); tip.add(ring); tip.rotation.x = Math.PI / 2 + .16 * (k - 1); tip.position.set(s.x, o.ground + h * (.4 + k * .2), s.z); group.add(tip); this.turners.push({ o: ring, v: (k % 2 ? -1 : 1) * (.25 + .12 * i % .4), axis: 'z' }); } }); break; }
      case 'vault': group.add(swarm(faceted(new THREE.BoxGeometry(1, 1, 1), true), Array.from({ length: few(150) }, (_, i) => { const k = i % 30, row = Math.floor(i / 30), a = (k / 30) * Math.PI * 2; return { x: Math.cos(a) * R * 1.5, z: Math.sin(a) * R * 1.5, y: R * (.12 + row * .19), s: R * .075, bob: 0, c: (k + row) % 5 ? 0xb06cff : 0x6fe0ff }; }), at, { body: 0x120a20, edge: 1.1, fill: .04, upright: true, warp: 'float wave = .55 + .45 * sin(aAt.y * .05 + atan(aAt.z, aAt.x) * 4. - t * 1.1); p *= .25 + .85 * wave;' })); break;
      case 'umbra': group.add(swarm(faceted(new THREE.BoxGeometry(.35, 1.8, .35), true), ringOf(few(22), R * 1.6, () => ({ y: R * (.3 + .5 * rng.next()), s: R * rng.range(.04, .11), bob: R * .03, spin: .06, c: 0xff8c46 }), .1, rng), at, { body: 0x0c0a0c, edge: 1, upright: true })); break;
      case 'aurora': group.add(curtains(at, R * 1.9, R * .7, R * 1.25, 0x56ffce, 0x4f8cff, few(7), lite)); break;
      case 'monsoon': {
        if (!o.calm) group.add(lightning(at, R * 2.1, R * 1.8, 0xc7a0ff, few(3))); group.add(serpent(at, { r: R * 1.32, y: R * .62, amp: R * .12, len: 2.3, w: R * .034, speed: .11, a: 0xff4fa8, b: 0x35d8ff, fin: 1.6, body: 0x12061a })); group.add(serpent(at, { r: R * 1.62, y: R * .85, amp: R * .1, len: 1.7, w: R * .03, speed: -.085, a: 0x35ffd0, b: 0xffc34a, fin: 1.6, body: 0x04161a, phase: 2.4 }));
        group.add(falls(spots.map((s) => ({ ...local(s), y: 0, s: s.tall * 1.05, c: 0 })), at, 0x9fe6ff, 0x2a4bd0, 1.9)); break; }
      case 'canopy': {
        const trees = spots.flatMap((s) => { const q = local(s), k = s.tall * 1.3; return [{ ...q, y: 0, s: k, c: 0 }, { x: q.x * 1.14 - q.z * .16, z: q.z * 1.14 + q.x * .16, y: 0, s: k * .72, c: 0 }]; }); group.add(grove(trees, at, 0x4dffb0, 0xb98cff));
        group.add(swarm(joined([new THREE.CircleGeometry(1, 5).rotateX(-1.2).translate(.75, .1, 0), new THREE.CircleGeometry(1, 5).rotateX(-1.2).translate(-.75, .1, 0)]), ringOf(few(34), R * 1.25, (i) => ({ y: R * (.12 + .5 * rng.next()), s: R * rng.range(.008, .018), bob: R * .05, orbit: rng.range(.03, .09) * (i % 2 ? 1 : -1), c: i % 2 ? 0xffb8f0 : 0x9affd8 }), .2, rng), at, { soft: true, upright: true, fill: 1.6, edge: 0, warp: 'p.y += abs(p.x) * .9 * sin(t * 9. + ph * 7.);' })); break; }
      case 'chrono': {
        const w = workshop(0xb07a34, 0x59f0dc, .28);
        spots.slice(0, lite ? 3 : 4).forEach((s, i) => { const hold = new THREE.Group(), k = s.tall * .4, a = gear(w, 28), b = gear(w, 16), c = gear(w, 11), q = 16 / 28, r = 11 / 28; a.scale.setScalar(k); b.scale.setScalar(k * q); c.scale.setScalar(k * r); a.position.y = k * 1.05; b.position.set(k * (1 + q) * .84, k * 1.05 + k * (1 + q) * .55, 0); c.position.set(-k * (1 + r) * .72, k * 1.05 + k * (1 + r) * .7, 0); hold.add(a, b, c); const v = (i % 2 ? -1 : 1) * .16; this.turners.push({ o: a, v, axis: 'z' }, { o: b, v: -v / q, axis: 'z' }, { o: c, v: -v / r, axis: 'z' });
          const frame = new THREE.Group(); for (const x of [-1, 1]) w.put(frame, new THREE.BoxGeometry(k * .1, k * 2.4, k * .12), w.dark, x * k * .55, k * .9, -k * .3, 0, 0, x * .2); w.put(frame, new THREE.CylinderGeometry(k * .06, k * .06, k * .6, 12), w.body, 0, k * 1.05, -k * .1, Math.PI / 2); hold.add(mergeStatic(frame)); facing(hold, s, 0);
          if (i % 4 === 0) { const p = new THREE.Group(), L = k * 1.7; w.put(p, new THREE.CylinderGeometry(k * .018, k * .018, L, 8), w.body, 0, -L / 2, 0); w.put(p, new THREE.CylinderGeometry(k * .3, k * .3, k * .07, 36), w.body, 0, -L, 0, Math.PI / 2); w.put(p, new THREE.TorusGeometry(k * .24, k * .012, 6, 40), w.lamp, 0, -L, k * .045); mergeStatic(p); p.position.set(0, k * 2.6, k * .45); hold.add(p); this.turners.push({ o: p, v: 1.05, axis: 'z', swing: .42 }); } }); break; }
      case 'carnival': {
        const w = workshop(0x8894b0, 0xffd23c); spots.forEach((s, i) => { const k = s.tall * .47, hold = new THREE.Group(), pal = [[0xff4fa8, 0x35d8ff], [0xffa02c, 0xb56bff], [0x5affa0, 0xff5f6d]][i % 3];
          if (i % 3 < 2) { const wheel = bigWheel(w, pal[0], pal[1]); wheel.scale.setScalar(k); wheel.position.y = k * 1.16; hold.add(wheel); this.turners.push({ o: wheel, v: i % 2 ? .13 : -.16, axis: 'z' }); const legs = new THREE.Group(); for (const x of [-1, 1]) for (const z of [-1, 1]) { w.put(legs, new THREE.CylinderGeometry(k * .014, k * .024, k * 1.27, 8), w.body, x * k * .25, k * .6, z * k * .17, -z * .06, 0, x * .4); } hold.add(mergeStatic(legs)); }
          else { const top = new THREE.Group(), lit = pal.map((c) => new THREE.MeshBasicMaterial({ color: col(c, 1.5) })); w.put(top, new THREE.ConeGeometry(k * .75, k * .34, 24), w.dark, 0, k * 1.2, 0); w.put(top, new THREE.CylinderGeometry(k * .1, k * .13, k * 1.1, 14), w.body, 0, k * .55, 0); for (let j = 0; j < 24; j++) { const a = j * Math.PI / 12; w.put(top, new THREE.BoxGeometry(k * .03, k * .03, k * .8), lit[j % 2], Math.cos(a) * k * .39, k * 1.21, Math.sin(a) * k * .39, 0, -a + Math.PI / 2, 0).rotateX(.425); if (j % 2) { const x = Math.cos(a) * k * .62, z = Math.sin(a) * k * .62; w.put(top, new THREE.CylinderGeometry(k * .006, k * .006, k * .75, 5), w.lamp, x, k * .66, z); w.put(top, new THREE.CapsuleGeometry(k * .035, k * .12, 4, 8), lit[(j >> 1) % 2], x, k * (.42 + .13 * (j % 4 === 1 ? 1 : 0)), z, 0, -a, Math.PI / 2); } } for (const y of [.2, 1.04]) w.put(top, new THREE.TorusGeometry(k * .75, k * .014, 6, 48), lit[y < 1 ? 1 : 0], 0, k * y, 0, Math.PI / 2); mergeStatic(top); hold.add(top); this.turners.push({ o: top, v: .5, axis: 'y' }); }
          facing(hold, s, 0); });
        if (!o.calm) group.add(fireworks(at, R * 1.7, Math.max(tall * 1.9, R * 1.05), few(7), lite ? 60 : 110)); group.add(swarm(joined([new THREE.SphereGeometry(1, 16, 12), new THREE.CylinderGeometry(.22, .18, .3, 6).translate(0, -1.55, 0)]), ringOf(few(12), R * 1.4, (i) => ({ y: R * (.5 + .5 * rng.next()), s: R * rng.range(.03, .05), bob: R * .03, orbit: .012, c: [0xff4fa8, 0xffd23c, 0x35d8ff, 0xb56bff][i % 4] }), .1, rng), at, { body: 0x141020, fill: .35, edge: 0, upright: true })); break; }
    }
  }
}

/** Several plain geometries as one, with blank edge data so the swarm shader can read it. */
function joined(list: THREE.BufferGeometry[]) {
  const pos: number[] = [], nor: number[] = []; for (const src of list) { const g = src.index ? src.toNonIndexed() : src; pos.push(...(g.attributes.position.array as Float32Array)); nor.push(...(g.attributes.normal.array as Float32Array)); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aEdge', new THREE.Float32BufferAttribute(new Float32Array(pos.length).fill(1), 3)); return g;
}

/** Evenly spaced spots on a ring outside a square or round arena. */
export function ringSpots(n: number, r: number, room: number, tall: number, turn = 0): Spot[] { return Array.from({ length: n }, (_, i) => { const a = turn + (((i * 3) % n) / n) * Math.PI * 2; return { x: Math.cos(a) * r, z: Math.sin(a) * r, room, tall: tall * (1 - .12 * (i % 3)) }; }); }
/** The best free ground near a road: well clear of every part of it, spread out, nearest first. */
export function roadSpots(road: { n: number; x: ArrayLike<number>; z: ArrayLike<number>; width: number }, cx: number, cz: number, reach: number, room: number, tall: number, n: number): Spot[] {
  const out: Spot[] = [], all: { x: number; z: number; d: number }[] = [], step = reach / 9, need = road.width / 2 + room;
  for (let i = -11; i <= 11; i++) for (let j = -11; j <= 11; j++) { const x = cx + i * step, z = cz + j * step; let d = Infinity; for (let k = 0; k < road.n; k += 2) d = Math.min(d, (x - road.x[k]) ** 2 + (z - road.z[k]) ** 2); d = Math.sqrt(d); if (d > need && d < need * 2.6) all.push({ x, z, d }); }
  all.sort((a, b) => a.d - b.d); for (const p of all) { if (out.length >= n) break; if (out.every((q) => Math.hypot(q.x - p.x, q.z - p.z) > reach * .55)) out.push({ x: p.x, z: p.z, room, tall }); }
  return out;
}
