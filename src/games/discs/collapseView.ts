import * as THREE from 'three';
import { STREET_HALF } from './arena';
import type { Plunge } from './turbulence';

const DEEP = 46, SLAB = 2.38;
/** Shared by both shaders: where the broken edge of the road is at this x. */
const EDGE = 'uniform float uFront, uStart; float hh(vec2 p){ return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.5); } float edgeAt(float x){ float c = floor(x / 1.19); return uFront + (hh(vec2(c, 3.)) - .5) * 1.5; }';
/**
 * 🕳️ The road coming down. Three draws: the pit, looked into through a flat sheet laid on the road (each pixel follows its
 * own view ray down to the walls, so it has true depth in both eyes); the slabs, which shake and then tumble away as the
 * edge passes; and the lit line that marks solid ground.
 */
export class CollapseView {
  readonly group = new THREE.Group(); private pit: THREE.Mesh; private slabs: THREE.InstancedMesh; private line: THREE.Mesh;
  private u: Record<string, THREE.IUniform>;
  constructor(private p: Plunge, accent: number, safe: number) {
    const w = STREET_HALF * 2, len = p.start - p.safe, mid = (p.start + p.safe) / 2;
    this.u = { uFront: { value: p.start }, uStart: { value: p.start }, uSafe: { value: p.safe }, uTime: { value: 0 }, uShake: { value: 0 }, uBridge: { value: 0 }, uRate: { value: 5.5 }, uA: { value: new THREE.Color(accent) }, uHot: { value: new THREE.Color(0xff6a24) }, uIce: { value: new THREE.Color(safe) } };
    this.pit = new THREE.Mesh(new THREE.PlaneGeometry(w, len).rotateX(-Math.PI / 2).translate(0, 0.05, mid), new THREE.ShaderMaterial({ uniforms: this.u, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'varying vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 vW; uniform float uTime, uSafe, uBridge; uniform vec3 uA, uHot, uIce; ${EDGE}
        void main(){ float e = vW.z - edgeAt(vW.x); if (e < 0. || vW.z > uStart) discard;
          vec3 d = normalize(vW - cameraPosition), lo = vec3(-${STREET_HALF}., -${DEEP}., uSafe), hi = vec3(${STREET_HALF}., 0., uStart);
          vec3 tt = (mix(lo, hi, step(0., d)) - vW) / (d + step(abs(d), vec3(1e-5)) * 1e-5); float t = min(tt.x, min(abs(tt.y), tt.z)); vec3 q = vW + d * t;
          float deep = clamp(-q.y / ${DEEP}., 0., 1.); bool side = tt.x < tt.z; float along = side ? q.z : q.x;
          vec2 g = vec2(along / 2.6, q.y / 1.9), c = floor(g), f = fract(g); float n = hh(c + (side ? 7. : 0.));
          float slabLine = smoothstep(.9, .97, fract(q.y / 5.7)), lamp = step(.76, n) * smoothstep(.16, .24, f.x) * smoothstep(.16, .24, 1. - f.x) * smoothstep(.36, .44, f.y) * smoothstep(.36, .44, 1. - f.y);
          vec3 col = vec3(.012, .02, .034) * (1. + 2. * n) + uA * slabLine * .5 + mix(uA, uHot, step(.9, n)) * lamp * 1.5;
          if (q.y < -${DEEP}. + .5) { vec2 r = abs(fract(q.xz / 4.) - .5); col = uHot * (.5 + 1.2 * smoothstep(.46, .5, max(r.x, r.y))); }
          col = mix(col, uHot * .8, pow(deep, 2.2)); col += uHot * 2.4 * smoothstep(.5, 0., e) * (1. - uBridge);
          if (uBridge > 0.) { float reach = step((uStart - vW.z) / (uStart - uSafe), uBridge); vec2 r = abs(fract(vW.xz / 1.9) - .5); float grid = smoothstep(.44, .5, max(r.x, r.y)); vec3 deck = col * .28 + uIce * (.1 + 1.15 * grid + .12 * sin(vW.z * 1.6 + uTime * 5.)); col = mix(col, deck, reach); }
          gl_FragColor = vec4(col, 1.); }` }));
    const nx = Math.floor(w / SLAB), nz = Math.ceil(len / SLAB), geo = new THREE.BoxGeometry(SLAB - 0.05, 0.5, SLAB - 0.05).translate(0, -0.25, 0), seed = new Float32Array(nx * nz * 4);
    for (let i = 0; i < nx * nz; i++) { const a = Math.sin(i * 91.7) * 4375.5, b = Math.sin(i * 37.3) * 7919.3; seed.set([(i % nx + 0.5) * (w / nx) - w / 2, p.safe + (Math.floor(i / nx) + 0.5) * (len / nz), a - Math.floor(a), b - Math.floor(b)], i * 4); }
    geo.setAttribute('aSlab', new THREE.InstancedBufferAttribute(seed, 4));
    // A slab under the road is drawn where its view ray crosses the pit sheet, so the road itself never hides it.
    this.slabs = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({ uniforms: this.u, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 aSlab; varying vec3 vN, vQ; varying vec2 vUv; varying float vDrop; uniform float uTime, uShake, uRate; ${EDGE}
        mat3 rot(vec3 a, float t){ float s = sin(t), c = cos(t), o = 1. - c; return mat3(o*a.x*a.x+c, o*a.x*a.y+a.z*s, o*a.x*a.z-a.y*s, o*a.x*a.y-a.z*s, o*a.y*a.y+c, o*a.y*a.z+a.x*s, o*a.x*a.z+a.y*s, o*a.y*a.z-a.x*s, o*a.z*a.z+c); }
        void main(){ float age = max(0., (aSlab.y - uFront) / uRate - .28 * aSlab.z); vec3 ax = normalize(vec3(aSlab.z - .5, .15, aSlab.w - .5)); mat3 R = rot(ax, age * (1.2 + 2.4 * aSlab.w));
          float near = smoothstep(9., 0., uFront - aSlab.y) * uShake; vec3 at = vec3(aSlab.x, .11 + (.05 * sin(uTime * 37. + aSlab.z * 40.) + .09 * aSlab.w) * near - 11. * age * age, aSlab.y);
          vec3 w = at + R * position; vN = R * normal; vUv = uv; vDrop = -at.y; vQ = w;
          if (w.y < .1) { vec3 r = w - cameraPosition; float k = (cameraPosition.y - (.07 + .03 * exp(w.y * .12))) / max(.01, cameraPosition.y - w.y); if (k < 1.) vQ = cameraPosition + r * k; }
          gl_Position = projectionMatrix * viewMatrix * vec4(vQ, 1.); }`,
      fragmentShader: `varying vec3 vN, vQ; varying vec2 vUv; varying float vDrop; uniform vec3 uHot, uA; uniform float uShake, uSafe; ${EDGE}
        void main(){ if (vDrop > 44. || (vDrop > .6 && (vQ.z < edgeAt(vQ.x) || vQ.z > uStart || abs(vQ.x) > ${STREET_HALF}.))) discard; vec2 e = min(vUv, 1. - vUv); float rim = smoothstep(.05, .0, min(e.x, e.y)), top = step(.7, vN.y);
          vec3 col = vec3(.03, .045, .07) * (.35 + .9 * max(0., dot(normalize(vN), normalize(vec3(.3, .9, .4))))); vec2 g = abs(fract(vUv * 3.) - .5); col += uA * top * .06 * smoothstep(.46, .5, max(g.x, g.y));
          col += uHot * rim * (.25 + 1.5 * uShake); col = mix(col, uHot * .5, clamp(vDrop / 44., 0., 1.)); gl_FragColor = vec4(col, 1.); }` }), nx * nz);
    this.line = new THREE.Mesh(new THREE.PlaneGeometry(w, 3.4).translate(0, 1.7, p.safe), new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 vUv; uniform float uTime; uniform vec3 uIce; void main(){ float a = pow(1. - vUv.y, 3.) * .5 + smoothstep(.05, .0, vUv.y) * 1.6; float bars = smoothstep(.35, .5, abs(fract(vUv.x * 19.) - .5)) * pow(1. - vUv.y, 1.5) * .5; float up = smoothstep(.06, 0., abs(vUv.y - fract(uTime * .7))) * .35 * (1. - vUv.y); gl_FragColor = vec4(uIce * (a + bars + up), 1.); }' }));
    this.pit.renderOrder = 1; this.slabs.renderOrder = 2; this.line.renderOrder = 7; for (const m of [this.pit, this.slabs, this.line]) { m.frustumCulled = false; this.group.add(m); }
    this.group.visible = false;
  }
  update(time: number, dt: number) {
    const { p, u } = this, breaking = p.phase === 'shake' || p.phase === 'run' || p.phase === 'gone', near = Math.abs(p.left) < 80 && this.p.phase !== 'wait';
    this.group.visible = (p.ahead || near) && !p.active; if (!this.group.visible) return;
    u.uTime.value = time; u.uFront.value = p.phase === 'gone' || p.phase === 'done' ? Math.max(p.safe - 1, u.uFront.value - dt * 6) : p.front; u.uBridge.value = p.bridge;
    u.uShake.value = p.phase === 'shake' ? Math.min(1, p.t / 0.8) : breaking ? 1 : 0;
    this.pit.visible = p.front < p.start - 0.01; this.slabs.visible = breaking || (p.phase === 'done' && p.bridge < 0.2); this.line.visible = p.ahead || breaking;
  }
}
