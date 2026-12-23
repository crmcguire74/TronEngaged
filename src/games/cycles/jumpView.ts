import * as THREE from 'three';
import { TONE } from '../../engine/env';
import { fairing } from '../../engine/fairing';
import { mergeStatic } from '../../engine/merge';
import { HAULER_LENGTH, type Hauler, type PhasePanel } from './obstacles';
import { surfaceY, trackPoint, wrapIdx, KICKER, type Track } from './track';

const pt = { x: 0, y: 0, z: 0 };
const metal = () => new THREE.MeshStandardMaterial({ color: 0x0c131f, roughness: 0.24, metalness: 0.85, envMapIntensity: 1.5 });
const lit = (color: number, k = 1.7) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide });

/**
 * The dressing of every break in the road: a lit lip on the kicker, swept blades either side that count the rider in,
 * a truss under both ends, and a well of light rising out of the void. Statics merge to a few draws.
 */
export function jumpView(t: Track, accent: number, warm: number): { group: THREE.Group; timed: THREE.ShaderMaterial[] } {
  const G = new THREE.Group(), timed: THREE.ShaderMaterial[] = [], hw = t.width / 2;
  if (!t.gaps.length) return { group: G, timed };
  const solid = new THREE.Group(), body = metal(), edge = lit(warm, 2), cool = lit(accent, 1.6);
  for (const g of t.gaps) {
    for (const [i, dir] of [[g.i0, 1], [g.i1, -1]] as const) {
      const end = new THREE.Group(), yaw = Math.atan2(t.tx[i], t.tz[i]), col = dir > 0 ? edge : cool;
      const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); end.add(b); return b; };
      box(t.width + 1.4, 0.16, 0.24, 0, 0.02, 0, col);                   // the lip
      box(t.width + 1.8, 1.5, 0.7, 0, -0.95, -dir * 0.5, body);          // end beam
      box(t.width + 1.2, 0.07, 0.06, 0, -1.2, dir * -0.12, col);
      for (let k = -2; k <= 2; k++) { const strut = box(0.5, 7, 0.5, k * hw * 0.42, -4.4, -dir * 2.6, body); strut.rotation.x = dir * 0.42; }
      for (const s of [-1, 1]) {
        // swept blade pylons, tallest at the lip
        const blades = dir > 0 ? 4 : 2;
        for (let k = 0; k < blades; k++) {
          const z = -dir * k * 4.4, h = (dir > 0 ? 6.4 : 3.4) - k * 1.15, x = s * (hw + 1.25);
          const blade = box(0.34, h, 1.15, x, h / 2 - 0.6, z, body); blade.rotation.set(dir * 0.26, 0, -s * 0.13);
          const line = box(0.1, h * 0.94, 0.1, x - s * 0.2, h / 2 - 0.55, z + dir * 0.52, col); line.rotation.copy(blade.rotation);
        }
      }
      end.position.set(t.x[i], t.y[i], t.z[i]); end.rotation.y = yaw; solid.add(end);
    }
    // chevrons painted up the kicker
    const n = Math.round(KICKER / t.step), shape = new THREE.Shape();
    shape.moveTo(-3, 0); shape.lineTo(0, 1.5); shape.lineTo(3, 0); shape.lineTo(3, 0.75); shape.lineTo(0, 2.25); shape.lineTo(-3, 0.75); shape.closePath();
    const chev = new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2);
    for (let k = 1; k <= 4; k++) {
      const i = g.i0 - Math.round(n * k / 4.6), a = wrapIdx(t, i + 1), slope = Math.atan2(t.y[a] - t.y[i], t.step);
      const m = new THREE.Mesh(chev, edge); m.position.set(t.x[i], t.y[i] + 0.09, t.z[i]); m.rotation.set(-slope, Math.atan2(t.tx[i], t.tz[i]), 0, 'YXZ'); solid.add(m);
    }
    // the well: crossed curtains that fade out before they reach the flight line
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uCol: { value: new THREE.Color(warm) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec2 vUv; uniform float uTime; uniform vec3 uCol;
        void main(){ float x=vUv.x*26.; float id=floor(x), s=fract(sin(id*91.7)*4375.5);
          float strand=smoothstep(.5,.06,abs(fract(x)-.5))*step(.35,s);
          float rise=smoothstep(.72,1.,fract(vUv.y*1.6-uTime*(.25+s*.5)+s*7.));
          float a=(.10+strand*(.16+.75*rise))*pow(1.-vUv.y,1.4)*smoothstep(0.,.12,vUv.x)*smoothstep(1.,.88,vUv.x);
          gl_FragColor=vec4(uCol*1.5,a); ${TONE} }` });
    timed.push(mat);
    const mid = Math.round((g.i0 + g.i1) / 2), span = (g.i1 - g.i0) * t.step, base = Math.min(t.y[g.i0], t.y[g.i1]) - 1.5, tall = 24;
    for (const z of [-0.28, 0.28]) {
      const c = new THREE.Mesh(new THREE.PlaneGeometry(t.width + 4, tall), mat); const i = mid + Math.round(z * span / t.step);
      c.position.set(t.x[i], base - tall / 2, t.z[i]); c.rotation.y = Math.atan2(t.tx[i], t.tz[i]); G.add(c);
    }
  }
  G.add(mergeStatic(solid));
  return { group: G, timed };
}

/** Phase panels: a hologram seam while solid, an amber countdown, then a lit shaft where the road was. */
export function panelView(t: Track, panels: PhasePanel[], world: THREE.Group, accent: number) {
  if (!panels.length) return (_time: number) => {};
  const mats = panels.map((p) => {
    const n = p.i1 - p.i0 + 1, pos: number[] = [], uv: number[] = [], idx: number[] = [], len = (n - 1) * t.step, wide = p.hw - 0.75;
    for (let k = 0; k < n; k++) {
      const i = p.i0 + k;
      for (const u of [0, 1]) { const d = p.side * (0.55 + u * wide); trackPoint(t, i, d, pt); pos.push(pt.x, surfaceY(t, i, d) + 0.06, pt.z); uv.push(u * wide, k * t.step); }
      if (k < n - 1) { const a = 2 * k; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
    const i = p.i0, right = new THREE.Vector3(-t.tz[i] * p.side, 0, t.tx[i] * p.side), fwd = new THREE.Vector3(t.tx[i], 0, t.tz[i]);
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true, polygonOffset: true, polygonOffsetFactor: -2,
      uniforms: { uOpen: { value: 0 }, uWarn: { value: 0 }, uSize: { value: new THREE.Vector2(wide, len) }, uRight: { value: right }, uFwd: { value: fwd }, uCol: { value: new THREE.Color(accent) } },
      vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv=uv; vW=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }',
      fragmentShader: `varying vec2 vUv; varying vec3 vW; uniform float uOpen,uWarn; uniform vec2 uSize; uniform vec3 uRight,uFwd,uCol;
        void main(){
          vec2 m=min(vUv,uSize-vUv); float rim=1.-smoothstep(.10,.22,min(m.x,m.y));
          vec3 e=normalize(vW-cameraPosition); vec3 l=vec3(dot(e,uRight),min(e.y,-.02),dot(e,uFwd));
          // walk the sight line down the shaft to whichever wall it meets first
          vec2 lim=mix(vec2(0.),uSize,step(vec2(0.),l.xz)); vec2 s=(lim-vUv)/(l.xz+sign(l.xz)*1e-4+1e-5); float far=min(s.x,s.y); float depth=-l.y*far;
          float ring=1.-smoothstep(.05,.12+depth*.02,abs(fract(depth/1.6)-.5)*1.6);
          vec3 shaft=vec3(1.,.13,.04)*(ring*.9+.10)*exp(-depth*.16)+vec3(.004,.003,.006);
          float stripe=step(.5,fract((vUv.x+vUv.y)*.42));
          vec3 warn=mix(vec3(.03,.012,.002),vec3(1.,.52,.04),stripe*.75);
          vec3 idle=uCol*rim;
          vec3 c=mix(mix(idle,warn+vec3(1.,.5,.05)*rim,uWarn),shaft+vec3(1.,.12,.05)*rim*1.6,uOpen);
          float a=mix(mix(rim*.55,.42+rim*.5,uWarn),1.,uOpen);
          gl_FragColor=vec4(c,a); ${TONE} }` });
    const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = 1; world.add(mesh); return mat;
  });
  return (time: number) => panels.forEach((p, k) => {
    const s = p.state(time), u = mats[k].uniforms;
    u.uOpen.value += ((s === 'open' ? 1 : 0) - u.uOpen.value) * 0.45;
    u.uWarn.value = s === 'warn' ? 0.55 + 0.45 * Math.sin(p.clock(time) * 22) : 0;
  });
}

/** One freighter: a low armoured sled on four lift pods with a lit tail ramp. +Z is forward, the tail sits at the origin. */
function haulerMesh(accent: number) {
  const g = new THREE.Group(), body = metal(), hot = lit(0xffb040, 1.9), cool = lit(accent, 1.5), L = HAULER_LENGTH;
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); g.add(b); return b; };
  const ramp = new THREE.Shape(); ramp.moveTo(0, 0.12); ramp.lineTo(3.4, 1.72); ramp.lineTo(3.4, 0.35); ramp.lineTo(0, 0.02); ramp.closePath();
  const wedge = new THREE.Mesh(new THREE.ExtrudeGeometry(ramp, { depth: 3.9, bevelEnabled: false }), body); wedge.rotation.y = -Math.PI / 2; wedge.position.x = 1.95; g.add(wedge);
  for (let k = 0; k < 4; k++) for (const s of [-1, 1]) { const c = box(1.5, 0.05, 0.22, s * 0.68, 0.3 + k * 0.4, 0.5 + k * 0.84, hot); c.rotation.set(-0.44, s * 0.5, 0, 'YXZ'); }
  g.add(new THREE.Mesh(fairing([3.3, 0, 1.02, 2.05, 0.7], [5.2, 0, 1.12, 2.2, 0.78], [8.6, 0, 1.0, 1.95, 0.66], [L, 0, 0.72, 0.9, 0.2]), body));
  for (const s of [-1, 1]) {
    for (const z of [2.2, 7.8]) { g.add(new THREE.Mesh(fairing([z - 1.5, s * 2.15, 0.5, 0.2, 0.18], [z, s * 2.3, 0.55, 0.42, 0.36], [z + 1.7, s * 2.1, 0.55, 0.12, 0.1]), body)); box(0.5, 0.05, 2.1, s * 2.3, 0.16, z, cool); }
    box(0.07, 0.09, 7, s * 2.17, 1.18, 6.1, cool); box(0.12, 1.5, 0.12, s * 1.95, 1.0, 3.35, hot);
  }
  box(1.7, 0.42, 1.5, 0, 1.92, 7.6, body); box(1.4, 0.08, 0.06, 0, 2.0, 8.37, hot);
  return mergeStatic(g);
}

export function haulerView(t: Track, haulers: Hauler[], world: THREE.Group, accent: number) {
  if (!haulers.length) return (_time: number) => {};
  const proto = haulerMesh(accent), views = haulers.map((_, k) => { const v = k ? proto.clone() : proto; world.add(v); return v; });
  return (time: number) => haulers.forEach((h, k) => {
    const i = Math.floor(h.p), f = h.p - i, a = wrapIdx(t, i), b = wrapIdx(t, i + 1), c = wrapIdx(t, i + 5), v = views[k];
    trackPoint(t, a, h.d, pt); const x = pt.x, z = pt.z; trackPoint(t, b, h.d, pt);
    const y0 = surfaceY(t, a, h.d), y1 = surfaceY(t, b, h.d);
    v.position.set(x + (pt.x - x) * f, y0 + (y1 - y0) * f + 0.12 + 0.05 * Math.sin(time * 3 + k), z + (pt.z - z) * f);
    trackPoint(t, c, h.d, pt); v.rotation.set(-Math.atan2(surfaceY(t, c, h.d) - v.position.y, 5 * t.step), Math.atan2(pt.x - v.position.x, pt.z - v.position.z), 0, 'YXZ');
  });
}
