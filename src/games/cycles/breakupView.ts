import * as THREE from 'three';
import { TONE } from '../../engine/env';
import type { RaceSim } from './race';
import { wrapIdx, type Track } from './track';

/** ⏱️ `iDrop` is the race time a piece lets go; until 1.7 s before it, a piece is ordinary road. One draw for the whole course. */
export const BREAK_VERT = `attribute float aDrop; attribute vec3 aC; varying vec2 vUv; varying vec3 vW; varying float vHot; uniform float uNow;
  vec3 spin(vec3 p, vec3 k, float a){ return p*cos(a)+cross(k,p)*sin(a)+k*dot(k,p)*(1.-cos(a)); }
  void main(){ vUv = uv; vec3 p = position; float t = uNow - aDrop; vHot = 0.;
    if (t > -1.7) {
      float r = fract(sin(dot(aC.xz, vec2(12.9898, 78.233))) * 43758.5453), q = fract(r * 57.31);
      vHot = t < 0. ? .35 + .65 * (t + 1.7) / 1.7 : exp(-t * 1.3);
      if (t < 0.) p.y += (.05 + .10 * (t + 1.7)) * sin(uNow * (34. + 9. * r) + r * 40.) - .10 * (t + 1.7);
      else {
        float d = max(0., t - r * .32), side = r - .5;
        vec3 axis = normalize(vec3(q - .5, .22 * side, r - .5) + 1e-3);
        p = aC + spin(p - aC, axis, d * (1.1 + 2.4 * q)) + vec3(side * 3. * d, -.17 - 9.5 * d * d, (q - .5) * 3. * d);
        if (d > 2.6) p = aC - vec3(0., 9000., 0.);
      }
    }
    vec4 w = modelMatrix * vec4(p, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

/** The road surface cut into pieces wherever it is going to fail: four across, each a couple of metres long. */
export class BreakRoad {
  readonly geo = new THREE.BufferGeometry();
  private readonly drop: THREE.BufferAttribute;
  /** first vertex of each track sample's pieces */ private readonly first: Int32Array;
  private seen = 0;
  private readonly slabsDone = new Set<number>();
  constructor(private readonly t: Track, private readonly sim: RaceSim) {
    const n = t.closed ? t.n : t.n - 1, hw = t.width / 2, pos: number[] = [], uv: number[] = [], c: number[] = [], idx: number[] = [];
    this.first = new Int32Array(n + 1);
    for (let i = 0; i < n; i++) {
      this.first[i] = pos.length / 3; if (t.gaps.some((g) => i >= g.i0 && i < g.i1)) continue;
      const cut = sim.rout || sim.slabs.some((s) => i >= s.i0 && i < s.i1) ? 4 : 1, j = wrapIdx(t, i + 1);
      for (let k = 0; k < cut; k++) {
        const a = pos.length / 3, mid = [0, 0, 0];
        for (const [m, v] of [[i, i], [j, i + 1]]) for (const u of [k / cut, (k + 1) / cut]) {
          const d = -hw + u * t.width, x = t.x[m] - t.tz[m] * d, y = t.y[m] + t.bank[m] * d, z = t.z[m] + t.tx[m] * d;
          pos.push(x, y, z); uv.push(u, v * t.step); mid[0] += x / 4; mid[1] += y / 4; mid[2] += z / 4;
        }
        for (let q = 0; q < 4; q++) c.push(...mid);
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    this.first[n] = pos.length / 3;
    const f = (a: number[], s: number) => new THREE.Float32BufferAttribute(a, s);
    this.drop = new THREE.BufferAttribute(new Float32Array(pos.length / 3).fill(1e9), 1).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', f(pos, 3)); this.geo.setAttribute('uv', f(uv, 2)); this.geo.setAttribute('aC', f(c, 3)); this.geo.setAttribute('aDrop', this.drop); this.geo.setIndex(idx); this.geo.computeBoundingSphere();
  }
  private set(i0: number, i1: number, at: (i: number) => number, side = 0) {
    const a = this.drop.array as Float32Array, v0 = this.first[i0], v1 = this.first[i1]; if (v1 <= v0) return;
    for (let i = i0; i < i1; i++) for (let v = this.first[i]; v < this.first[i + 1]; v++) {
      const col = (v - this.first[i]) >> 2; if (!side || (side > 0) === (col > 1)) a[v] = at(i);
    }
    this.drop.addUpdateRange(v0, v1 - v0); this.drop.needsUpdate = true;
  }
  /** Carries the race's state into the pieces. Returns how far along the road the break has eaten, in samples. */
  update(): number {
    const { sim, t } = this;
    this.drop.clearUpdateRanges();
    sim.slabs.forEach((s, k) => { if (s.fallAt < Infinity && !this.slabsDone.has(k)) { this.slabsDone.add(k); this.set(s.i0, s.i1, () => s.fallAt, s.side); } });
    const R = sim.rout; if (!R?.live) return 0;
    // pieces start to shake a little ahead of the line that takes a rider down
    const to = Math.min(this.first.length - 1, Math.floor((R.at + 14) / t.step));
    if (to > this.seen) { const from = this.seen, skip = Math.max(from, to - 60); if (skip > from) this.set(from, skip, () => sim.time - 9); this.set(skip, to, (i) => sim.time + 0.55 - (to - i) * 0.02); this.seen = to; }
    return Math.floor(R.at / t.step);
  }
}

/** 🟠 Amber outline round every slab that will fail, so its place is known long before it goes. */
export function slabMarks(t: Track, sim: RaceSim): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } | null {
  if (!sim.slabs.length) return null;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], hw = t.width / 2 - 0.5;
  const quad = (p: [number, number][], len: number) => { // corners as [track sample, metres across]
    const a = pos.length / 3; p.forEach(([i, d], k) => { const m = wrapIdx(t, i); pos.push(t.x[m] - t.tz[m] * d, t.y[m] + t.bank[m] * d + 0.05, t.z[m] + t.tx[m] * d); uv.push(k & 1, k > 1 ? len : 0); });
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  };
  for (const s of sim.slabs) {
    for (let i = s.i0; i < s.i1; i++) quad([[i, -0.24 * s.side], [i, -0.02 * s.side], [i + 1, -0.24 * s.side], [i + 1, -0.02 * s.side]], t.step);
    // the bars at each end sit on road that stays
    for (const [i, j] of [[s.i0 - 1, s.i0], [s.i1, s.i1 + 1]]) quad([[i, 0], [j, 0], [i, hw * s.side], [j, hw * s.side]], hw);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, uniforms: { uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 vUv; uniform float uTime; void main(){ float s=step(.5,fract(vUv.y*.55+vUv.x*.5)); gl_FragColor=vec4(mix(vec3(.10,.035,.0),vec3(1.6,.62,.06)*(.85+.15*sin(uTime*5.)),s),1.); ${TONE} }` });
  return { mesh: new THREE.Mesh(geo, mat), mat };
}
