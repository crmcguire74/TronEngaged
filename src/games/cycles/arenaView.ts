import * as THREE from 'three';
import { TONE, type Theme } from '../../engine/env';
import { mergeStatic } from '../../engine/merge';
import { Rng } from '../../engine/math';
import type { Obstacle } from './combat';
import { GUST } from './race';

const rgb = (c: number, k = 1) => new THREE.Color(c).multiplyScalar(k);
/** Height of the walls built into an arena. */ export const WALL_H = 6;

/** 🧱 One cladding material for every built wall in an arena: armoured panels with recessed joints, lit slots, and a charge line that runs along the plinth. */
export function wallCladding(th: Theme) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uLine: { value: rgb(th.accent2) }, uCool: { value: rgb(th.accent) }, uFog: { value: rgb(th.fog) } },
    vertexShader: `varying vec3 vP, vN, vW; void main(){ vP = position; vN = normal; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uTime; uniform vec3 uLine, uCool, uFog; varying vec3 vP, vN, vW;
      float h2(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
      void main(){
        vec3 n = normalize(vN), v = normalize(cameraPosition - vW); float dist = length(cameraPosition - vW);
        bool top = n.y > .5; vec2 u = top ? vP.xz : vec2(abs(n.x) > .5 ? vP.z : vP.x, vP.y + ${(WALL_H / 2).toFixed(1)});
        // tall armour cassettes, four metres wide, split by a waist rail at a third of the height; chamfered corners
        float tier = step(2., u.y); vec2 size = vec2(4., tier > .5 ? 3.4 : 1.5), cell = vec2(u.x / 4. + .5, top ? u.y / 4. : 0.), id = vec2(floor(cell.x), tier + floor(cell.y) * 3.); vec2 f = vec2(fract(cell.x), top ? fract(u.y / 4.) : tier > .5 ? (u.y - 2.1) / 3.4 : (u.y - .5) / 1.5); if (top) size.y = 4.;
        vec2 e = min(f, 1. - f) * size; float edge = min(min(e.x, e.y), (e.x + e.y) * .7071 - .22), aa = fwidth(edge) + .004, near = 1. - smoothstep(30., 95., dist);
        float joint = 1. - smoothstep(.05, .05 + aa, edge), bevel = (1. - smoothstep(.09, .2, edge)) * (1. - joint), r = h2(id + floor(vW.xz * .02));
        vec3 light = normalize(vec3(.4, .8, .45)); float lam = .32 + .68 * max(dot(n, light), 0.);
        vec3 body = mix(vec3(.009, .013, .021), vec3(.024, .032, .046), r) * (.7 + lam); body += vec3(.05, .075, .11) * bevel * near * (.4 + lam); body *= 1. - .85 * joint * near;
        // brushed grain and a cool grazing sheen, so the wall reads as metal and not as a painted box
        body *= .93 + .07 * sin(u.y * 90. + h2(vec2(floor(u.x * 7.), 1.)) * 6.) * near; float fres = pow(1. - max(dot(n, v), 0.), 4.); vec3 col = body + uCool * fres * .34;
        // upper cassettes carry a stack of lit louvres or a tall blade of light; the waist rail glows between them
        if (!top && tier > .5) { float blade = smoothstep(.05, .02, abs(e.x - .62)) * step(.42, e.y) * step(r, .62), lou = step(.62, r) * step(.9, e.x) * step(.5, e.y) * smoothstep(.36, .3, abs(fract(u.y * 2.6) - .5)); float lift = fract(u.y * .22 - uTime * .35 + r * 5.);
          col += uCool * (blade * (.6 + 1.7 * smoothstep(.75, 1., lift)) + lou * near * .34); }
        if (!top) col += uLine * smoothstep(.05, .025, abs(u.y - 2.05)) * .9;
        if (!top) {
          float plinth = smoothstep(.34, .26, abs(u.y - .42)), run = smoothstep(.72, 1., fract(u.x * .045 - uTime * .32)); col += uLine * plinth * (.55 + 2.2 * run);
          float crown = smoothstep(${(WALL_H - 0.22).toFixed(2)}, ${(WALL_H - 0.14).toFixed(2)}, u.y); col += uLine * crown * 1.9;
          col += uLine * .16 * exp(-u.y * 1.6);
        } else { float lip = min(1., near) * (1. - smoothstep(.0, .06, min(abs(fract(u.x / 3.) - .5), abs(fract(u.y / 3.) - .5)))); col += uLine * lip * .22; }
        col = mix(col, uFog, 1. - exp(-dist * .0032)); gl_FragColor = vec4(col, 1.); ${TONE} }`,
  });
}

/** A built wall with roof plant and corner posts. Origin at its middle, like every other pillar. */
export function wallBlock(o: Obstacle, skin: THREE.ShaderMaterial, th: Theme, seed: number): THREE.Group {
  const g = new THREE.Group(), rng = new Rng(seed * 977 + 13), w = o.hx * 2, d = o.hz * 2, steel = new THREE.MeshStandardMaterial({ color: 0x1b2636, roughness: .36, metalness: .82 }), glow = new THREE.MeshBasicMaterial({ color: rgb(th.accent2, 1.7) });
  const box = (m: THREE.Material, x: number, y: number, z: number, a: number, b: number, c: number) => { const q = new THREE.Mesh(new THREE.BoxGeometry(a, b, c), m); q.position.set(x, y, z); g.add(q); };
  const shell = new THREE.Mesh(new THREE.BoxGeometry(w, WALL_H, d), skin), top = WALL_H / 2;
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { box(steel, sx * (o.hx - .12), 0, sz * (o.hz - .12), .5, WALL_H + .5, .5); box(glow, sx * (o.hx - .12), top + .32, sz * (o.hz - .12), .26, .14, .26); }
  // plant on the roof: housings, ducts and a mast, only where there is room for them
  if (Math.min(w, d) > 5) for (let k = 0; k < Math.min(7, Math.round(w * d / 45)); k++) { const a = rng.range(1.2, 3), b = rng.range(.5, 1.6), c = rng.range(1.2, 3), x = rng.range(-o.hx + 2.2, o.hx - 2.2), z = rng.range(-o.hz + 2.2, o.hz - 2.2); box(steel, x, top + b / 2, z, a, b, c); if (k % 2) box(glow, x, top + b + .03, z, a * .7, .06, .12); if (k % 3 === 0) box(steel, x, top + b + 1.4, z, .1, 2.8, .1); }
  else { const long = w > d; box(steel, 0, top + .14, 0, long ? w : .5, .28, long ? .5 : d); }
  mergeStatic(g); g.add(shell); return g;
}

/** Amber hazard hatching where a wall is about to rise; a faint outline where one is parked under the floor. */
export function footprint(o: Obstacle) {
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, uHot: { value: 0 }, uSize: { value: new THREE.Vector2(o.hx * 2, o.hz * 2) } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uTime, uHot; uniform vec2 uSize; varying vec2 vUv; void main(){ vec2 p = vUv * uSize, e = min(p, uSize - p); float edge = min(e.x, e.y), rim = 1. - smoothstep(.12, .3, edge), hatch = step(.5, fract((p.x + p.y) * .28 - uTime * .9)); float pulse = .65 + .35 * sin(uTime * 14.);
      gl_FragColor = vec4(vec3(2.3, 1.05, .12) * (uHot > .5 ? pulse : .5), rim * (uHot > .5 ? 1. : .35) + hatch * .55 * uHot); ${TONE} }` });
  const q = new THREE.Mesh(new THREE.PlaneGeometry(o.hx * 2, o.hz * 2), m); q.rotation.x = -Math.PI / 2; q.position.set(o.x, .05, o.z); q.renderOrder = 1; return { mesh: q, mat: m };
}

/** 🏆 The gold marker that rides over the courier: a turning crystal, a shaft of light and a ring on the floor. */
export function courierBeacon() {
  const g = new THREE.Group(), gold = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 1.35, .16) }), gem = new THREE.Mesh(new THREE.OctahedronGeometry(.62), new THREE.MeshStandardMaterial({ color: 0xffc648, emissive: 0xff9a1c, emissiveIntensity: 1.6, metalness: .6, roughness: .15 }));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.05, .05, 8, 40), gold), shaft = new THREE.Mesh(new THREE.CylinderGeometry(.5, 1.1, 34, 20, 1, true), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }', fragmentShader: `varying vec2 vUv; void main(){ gl_FragColor = vec4(1.6, .82, .12, .34 * pow(1. - vUv.y, 1.6)); ${TONE} }` }));
  gem.position.y = 4.1; ring.position.y = 4.1; shaft.position.y = 17; g.add(gem, ring, shaft);
  return { group: g, update(t: number, x: number, z: number, on: boolean) { g.visible = on; g.position.set(x, 0, z); gem.rotation.y = t * 2.1; gem.position.y = 4.1 + Math.sin(t * 2.6) * .18; ring.position.y = gem.position.y; ring.rotation.set(Math.PI / 2 + Math.sin(t * 1.3) * .35, t * .8, 0); } };
}

/** 🌬️ Crosswind made visible: long streaks torn across the road round the player, faint while it is only a warning. */
export function windView(parent: THREE.Object3D, count: number) {
  const N = count, pos = new Float32Array(N * 6), seed = new Float32Array(N * 8), rng = new Rng(4711), geo = new THREE.BufferGeometry();
  for (let i = 0; i < N; i++) { const s = [rng.range(-1, 1), rng.next(), rng.range(-1, 1), rng.next()]; seed.set([...s, ...s], i * 8); pos[i * 6 + 3] = 1; }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, uWind: { value: new THREE.Vector2(1, 0) }, uAt: { value: new THREE.Vector3() }, uK: { value: 0 } },
    vertexShader: `attribute vec4 aSeed; uniform float uTime, uK; uniform vec2 uWind; uniform vec3 uAt; varying float vA;
      void main(){ vec2 side = vec2(-uWind.y, uWind.x); float run = (fract(aSeed.x * .5 + .5 + uTime * (.75 + aSeed.w * .7)) - .5) * 76.; float tail = position.x * (5. + 9. * aSeed.w) * (.35 + uK);
        vec3 p = uAt + vec3(uWind.x * (run - tail) + side.x * aSeed.z * 55., .5 + aSeed.y * 11. + sin(run * .14 + aSeed.w * 6.) * .7, uWind.y * (run - tail) + side.y * aSeed.z * 55.);
        vA = (1. - position.x) * (1. - abs(run) / 38.); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: `uniform float uK; varying float vA; void main(){ gl_FragColor = vec4(vec3(.72, .93, 1.15), vA * uK * .8); ${TONE} }` });
  const lines = new THREE.LineSegments(geo, mat); lines.frustumCulled = false; lines.visible = false; parent.add(lines); let k = 0;
  return (dt: number, t: number, g: { phase: string; t: number; blow: number; x: number; z: number }, at: { x: number; y: number; z: number }) => {
    const want = g.phase === 'warn' ? .28 * (1 - g.t / GUST.warn) : g.phase === 'blow' ? .35 + .65 * g.blow : 0; k += (want - k) * Math.min(1, dt * 6); lines.visible = k > .01; if (!lines.visible) return;
    mat.uniforms.uTime.value = t; mat.uniforms.uK.value = k; if (g.x || g.z) mat.uniforms.uWind.value.set(g.x, g.z); mat.uniforms.uAt.value.set(at.x, at.y, at.z);
  };
}
