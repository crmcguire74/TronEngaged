import * as THREE from 'three';
import { Rng } from '../../engine/math';
import { TONE, type Theme } from '../../engine/env';
import { mergeStatic } from '../../engine/merge';
import { crowded, inFeature, surfaceY, wrapIdx, type Track, type TrackFeature } from './track';

/**
 * Trackside world built from the circuit's own feature list: enclosed tunnels, elevated bridge spans, tower-walled
 * city canyons, and light posts along everything else. Everything here is decoration — the simulation only knows the
 * ribbon — so it is all instanced or merged and never collides.
 */

/** Emissive panel material used for tower faces: dark glass with a scatter of lit windows. */
function towerMaterial(th: Theme, seed: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uAcc: { value: new THREE.Color(th.accent) }, uAcc2: { value: new THREE.Color(th.accent2) }, uTime: { value: 0 }, uSeed: { value: seed } },
    vertexShader: `varying vec2 vUv; varying vec3 vW; varying vec3 vN; void main(){ vUv = uv; mat4 m = modelMatrix;
      #ifdef USE_INSTANCING
        m = m * instanceMatrix;
      #endif
      vec4 w = m * vec4(position,1.0); vW = w.xyz; vN = normalize(mat3(m) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform vec3 uAcc, uAcc2; uniform float uTime, uSeed; varying vec2 vUv; varying vec3 vW; varying vec3 vN;
      float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21) + uSeed); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      void main(){
        // Vertical smoked-glass fins. Fade fine features before they alias at racing speed.
        vec3 eye = cameraPosition-vW;
        float dist = length(eye);
        vec3 v = eye/max(dist,.001), n = normalize(vN);
        float glancing = 1.0-abs(dot(v,n));
        float depth = clamp(dist*.005,0.,1.);
        float edge = min(vUv.x,1.-vUv.x);
        float lintel = min(vUv.y,1.-vUv.y);
        vec2 uv = vec2(vUv.x*12.,vW.y*.56);
        vec2 g = floor(uv), f = fract(uv);
        float r = h21(g+floor(vW.xz*.014));
        float detail = 1.-smoothstep(.28,1.15,fwidth(uv.y));
        float cut = smoothstep(.1,.17,f.x)*(1.-smoothstep(.84,.9,f.x));
        float joint = 1.-smoothstep(.012,.055,min(f.x,1.-f.x));
        float slit = smoothstep(.63,.7,f.y)*(1.-smoothstep(.8,.87,f.y));
        float lit = smoothstep(.75,.94,r)*slit*cut*detail;
        vec3 metal = vec3(.02,.028,.04) + .06*uAcc;
        float spec = .5+.5*sin(7.*v.x+9.*v.z+v.y*3.);
        vec3 col = metal*(.18 + .38*spec + .48*glancing + .14*f.x);
        col += vec3(.14,.23,.3)*pow(spec,8.)*glancing;
        col *= 1. - joint*detail*.64;
        col += mix(vec3(.72,.9,1.),vec3(1.,.53,.2),step(.95,r))*lit;
        // Spandrels and setback crowns. A travelling highlight climbs the edge rail.
        float ledge = abs(fract(vW.y*.096)-.5);
        col *= .38+.62*smoothstep(.025,.055,ledge);
        col += uAcc*.42*(1.-smoothstep(.004,.016,abs(ledge-.048)));
        float strip = abs(edge-.045);
        float hot = smoothstep(.1,.5,fract(vUv.y*2.-uTime*.085));
        float rail = 1.-smoothstep(.003,.008+fwidth(edge)*.35,strip);
        col += mix(uAcc,vec3(.75,.92,1.),.48)*rail*(.55+.58*hot);
        col += uAcc*.21*(1.-smoothstep(0.,.039,strip));
        col += uAcc2*(1.-smoothstep(.002,.006,abs(lintel-.026)));
        col = mix(col,mix(vec3(.05,.08,.11),uAcc*.16,.55),depth*depth*.68);
        gl_FragColor = vec4(col, 1.0); ${TONE} }`,
  });
}

/** 🪶 A curved blade: broad at the foot, a hand wide at the tip, bowing over the kerb. `uv` runs edge-to-back and foot-to-tip. */
export function mastGeometry(height = 4.7, steps = 7): THREE.BufferGeometry {
  const ring = (k: number) => {
    const h = k / steps, half = .05 + .25 * (1 - h) ** 1.6, lean = -.62 * h ** 2.4, thick = .055 * (1 - .55 * h), y = h * height;
    return [[lean - half, y, thick * .35], [lean + half, y, thick], [lean + half, y, -thick], [lean - half, y, -thick * .35]] as const;
  };
  // faces of the section, each with the edge-to-back coordinate of its two rails: the 0-0 face is the light itself
  const faces = [[0, 1, 0, 1], [1, 2, 1, 1], [2, 3, 1, 0], [3, 0, 0, 0]] as const;
  const pos: number[] = [], uv: number[] = [];
  for (let k = 0; k < steps; k++) {
    const a = ring(k), b = ring(k + 1), v0 = k / steps, v1 = (k + 1) / steps;
    for (const [i, j, ui, uj] of faces) { pos.push(...a[i], ...a[j], ...b[j], ...a[i], ...b[j], ...b[i]); uv.push(ui, v0, uj, v0, uj, v1, ui, v0, uj, v1, ui, v1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
}

/** Dark satin blade with a filament down its leading edge. The filament spills onto the metal, and a charge runs up it as the field passes. */
function mastMaterial(th: Theme): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uAcc: { value: new THREE.Color(th.accent) }, uAcc2: { value: new THREE.Color(th.accent2) }, uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv; varying vec3 vW, vN; varying float vP; void main(){ vUv = uv; mat4 m = modelMatrix * instanceMatrix; vec4 w = m * vec4(position,1.); vW = w.xyz; vN = normalize(mat3(m) * normal); vP = fract(dot(m[3].xz, vec2(.013,.021))); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform vec3 uAcc, uAcc2; uniform float uTime; varying vec2 vUv; varying vec3 vW, vN; varying float vP;
      void main(){
        vec3 eye = cameraPosition - vW; float dist = length(eye), rim = pow(1. - abs(dot(eye / max(dist, .001), normalize(vN))), 2.);
        float aa = fwidth(vUv.x) + .001, u = vUv.x, h = vUv.y;
        float wire = 1. - smoothstep(.05, .05 + aa, u), spill = exp(-u * 5.5), charge = pow(.5 + .5 * sin(h * 3.4 - uTime * 2.4 + vP * 6.28), 5.);
        float seam = 1. - smoothstep(.006, .006 + aa, abs(u - .62)), foot = 1. - smoothstep(.0, .09, h);
        vec3 col = vec3(.012, .017, .026) + (uAcc * .10 + vec3(.05, .07, .10)) * rim;
        col += uAcc2 * spill * (.13 + .22 * charge) + uAcc2 * seam * .22 + uAcc * foot * .10;
        col += (uAcc2 * .95 + vec3(.32) * charge) * wire * smoothstep(.02, .06, h);
        col *= .45 + .55 / (1. + dist * .012);
        gl_FragColor = vec4(col, 1.); ${TONE} }`,
  });
}

/** Tunnel shell: a dark arch over the ribbon with lit ribs and a strip running the length of the crown. */
function tunnelShell(t: Track, f: TrackFeature, th: Theme, timed: THREE.ShaderMaterial[]): THREE.Object3D {
  const g = new THREE.Group(), hw = t.width / 2, R = hw * 1.42, H = 7.4;
  const SEG = 14, n = f.i1 - f.i0;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let k = 0; k <= n; k++) {
    const i = wrapIdx(t, f.i0 + k), nx = -t.tz[i], nz = t.tx[i];
    // taper the mouth open at each end so a rider is never swallowed by a flat wall
    const mouth = Math.min(1, Math.min(k, n - k) / 7), ry = H * (0.55 + 0.45 * mouth), rx = R * (1 + (1 - mouth) * 0.22);
    for (let s = 0; s <= SEG; s++) {
      const a = (s / SEG) * Math.PI; // half-ring from right rail, over the crown, to the left rail
      pos.push(t.x[i] + nx * Math.cos(a) * rx, t.y[i] + Math.sin(a) * ry, t.z[i] + nz * Math.cos(a) * rx);
      uv.push(s / SEG, (f.i0 + k) * t.step);
      if (k < n && s < SEG) { const a0 = k * (SEG + 1) + s; idx.push(a0, a0 + SEG + 1, a0 + 1, a0 + 1, a0 + SEG + 1, a0 + SEG + 2); }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  // three linings, so consecutive bores never look alike: ribbed vault, hexagonal cell wall, spiral conduit
  const lining = t.features.filter((o) => o.kind === 'tunnel').indexOf(f) % 3;
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, defines: { LINING: lining }, uniforms: { uAcc: { value: new THREE.Color(th.accent) }, uAcc2: { value: new THREE.Color(th.accent2) }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform vec3 uAcc, uAcc2; uniform float uTime; varying vec2 vUv; varying vec3 vW;
      void main(){
        float along = vUv.y, round = vUv.x;
        // ribs every six metres, a crown strip, and a pulse that runs away down the bore
        float rib = 1.0 - smoothstep(0.08, 0.26, abs(fract(along / 6.0) - 0.5) * 6.0);
        float ra = fwidth(round), crown = 1.0 - smoothstep(0.014, 0.018 + ra, abs(round - 0.5));
        float haunch = 1.0 - smoothstep(0.007, 0.010 + ra, abs(abs(round - 0.5) - 0.33)); // a hard-edged tube; its spill is added with the plates
        float run = smoothstep(0.86, 1.0, sin(along * 0.14 - uTime * 2.6) * 0.5 + 0.5);
        // plated wall: staggered panels with their own tone, a dark joint, and a lit bevel on the side that faces the nearest strip
        float lane = floor(round * 12.0); vec2 cell = vec2(along / 3.0 + 0.5 * mod(lane, 2.0), round * 12.0), pf = fract(cell), pid = floor(cell);
        float tone = fract(sin(dot(pid, vec2(12.99, 78.2))) * 43758.5), near = 1.0 - smoothstep(0.02, 0.22, fwidth(cell.x));
        vec2 e2 = min(pf, 1.0 - pf) * vec2(3.0, 1.5); float joint = smoothstep(0.03, 0.07, min(e2.x, e2.y)), bevel = joint * (1.0 - smoothstep(0.07, 0.13, min(e2.x, e2.y)));
        float strips = exp(-abs(round - 0.5) * 9.0) + 0.8 * (exp(-abs(round - 0.17) * 11.0) + exp(-abs(round - 0.83) * 11.0));
        float louvre = step(0.8, tone) * smoothstep(0.35, 0.5, abs(fract(pf.x * 9.0) - 0.5) * 2.0) * step(0.25, pf.y) * step(pf.y, 0.75);
        vec3 plate = vec3(0.016, 0.022, 0.033) * (0.6 + 0.8 * tone) * (1.0 - 0.7 * louvre * near) + uAcc * 0.05 * bevel * near;
        vec3 col = plate * mix(1.0, joint, near) + (uAcc * 0.12 + vec3(0.012)) * strips * (0.55 + 0.45 * tone) * mix(1.0, joint, near);
        #if LINING == 0
        col += uAcc * (rib * 0.5 + crown * 0.7 + haunch * 0.85) + uAcc2 * crown * run * 1.5;
        #elif LINING == 1
        vec2 h = vec2(along * 0.42, round * 11.0), s = vec2(1.0, 1.732), a = mod(h, s) - s * 0.5, b = mod(h - s * 0.5, s) - s * 0.5, c = dot(a, a) < dot(b, b) ? a : b; vec2 id = h - c;
        float d = max(abs(c.x), dot(abs(c), vec2(0.5, 0.866))), line = smoothstep(0.43, 0.49, d), seed = fract(sin(dot(floor(id * 7.0), vec2(12.99, 78.2))) * 43758.5);
        float lit = smoothstep(0.72, 1.0, sin(uTime * 0.9 + seed * 6.28 + along * 0.05) * 0.5 + 0.5) * step(0.55, seed);
        col = mix(plate * 1.2, uAcc * 0.42, line) + mix(uAcc, uAcc2, step(0.85, seed)) * lit * 0.34 * (1.0 - line) * smoothstep(0.0, 0.4, d) + uAcc2 * crown * run * 1.2;
        #else
        // rifled bore: paired hairline conduits wind down the tube, each lighting the plate beside it as a charge passes
        float sp = fract(along / 20.0 + round * 1.5) - 0.5, wide = fwidth(along / 20.0 + round * 1.5) + 0.0004, gap = abs(abs(sp) - 0.022);
        float wire = (1.0 - smoothstep(0.0035, 0.0035 + wide, gap)) * min(1.0, 0.007 / wide + 0.35), glow = exp(-abs(sp) * 26.0);
        float charge = pow(0.5 + 0.5 * sin(along * 0.11 - uTime * 3.0), 6.0);
        float bs = fract(along / 20.0 - round * 1.5) - 0.5, back = (1.0 - smoothstep(0.004, 0.004 + wide, abs(bs))) * step(0.35, fract(along * 0.5));
        col += uAcc * (wire * 0.85 + glow * (0.05 + 0.16 * charge) + haunch * 0.7) + uAcc2 * (back * 0.4 + crown * (0.25 + run)) + vec3(0.5) * wire * charge;
        #endif
        float fade = 1.0 - smoothstep(90.0, 320.0, length(vW - cameraPosition)); col *= 0.3 + 0.7 * fade;
        gl_FragColor = vec4(col, 1.0); ${TONE} }`,
  });
  timed.push(mat); g.add(new THREE.Mesh(geo, mat));
  return g;
}

/** Bridge span: paired towers at each end, catenary cables, and vertical hangers down to the deck. */
function bridgeSpan(t: Track, f: TrackFeature, th: Theme, groundY: number): THREE.Object3D {
  const g = new THREE.Group(), hw = t.width / 2;
  const steel = new THREE.MeshStandardMaterial({ color: 0x080b11, metalness: 0.95, roughness: 0.28 });
  const lit = new THREE.MeshBasicMaterial({ color: new THREE.Color(th.accent).multiplyScalar(1.5) });
  const warm = new THREE.MeshBasicMaterial({ color: new THREE.Color(th.accent2).multiplyScalar(1.4) });
  const span = (f.i1 - f.i0) * t.step, towerH = Math.min(62, 22 + span * 0.16);
  // sample indices arrive fractional from the cable sweeps; a typed array needs a whole one or it reads undefined
  const at = (i: number, d: number, y: number) => { const j = wrapIdx(t, Math.round(i)); return new THREE.Vector3(t.x[j] - t.tz[j] * d, t.y[j] + t.bank[j] * d + y, t.z[j] + t.tx[j] * d); };
  const ends = [f.i0 + 3, f.i1 - 3];
  for (const ei of ends) for (const s of [-1, 1]) {
    const base = at(ei, s * (hw + 2.2), 0);
    // A-frame tower: two raked legs meeting under a lit crown
    for (const r of [-1, 1]) {
      const foot = at(ei + r * 5, s * (hw + 3.4), 0), top = base.clone().setY(base.y + towerH);
      const len = foot.distanceTo(top), leg = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.86, len, 6), steel);
      leg.position.copy(foot).lerp(top, 0.5); leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(foot).normalize()); g.add(leg);
    }
    const crown = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.5, 2.4), lit); crown.position.copy(base).setY(base.y + towerH); g.add(crown);
    const pier = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.4, Math.max(4, base.y - groundY), 6), steel);
    pier.position.copy(base).setY((base.y + groundY) / 2); g.add(pier);
  }
  // main cables, sagging between the tower crowns, with hangers dropping to the deck edge
  for (const s of [-1, 1]) {
    const a = at(ends[0], s * (hw + 2.2), towerH), b = at(ends[1], s * (hw + 2.2), towerH);
    const pts: THREE.Vector3[] = []; const STEPS = 26;
    for (let k = 0; k <= STEPS; k++) { const u = k / STEPS, p = at(f.i0 + 3 + (f.i1 - f.i0 - 6) * u, s * (hw + 2.2), 0); p.y += towerH - Math.sin(u * Math.PI) * towerH * 0.66; pts.push(p); }
    pts[0].copy(a); pts[STEPS].copy(b);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), STEPS * 2, 0.17, 5, false), lit));
    for (let k = 2; k < STEPS - 1; k += 2) {
      const p = pts[k], deck = at(f.i0 + 3 + (f.i1 - f.i0 - 6) * (k / STEPS), s * (hw + 1.1), 0.6), h = Math.max(1, p.y - deck.y);
      const hang = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, h, 4), steel); hang.position.copy(deck).setY(deck.y + h / 2); g.add(hang);
    }
  }
  // deck truss under the span, and a warm marker light at each end
  for (const s of [-1, 1]) for (let k = 0; k < f.i1 - f.i0; k += 6) {
    const p = at(f.i0 + k, s * (hw + 0.5), -1.5), q = at(f.i0 + k + 6, 0, -3.2), len = p.distanceTo(q);
    const d = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, len, 4), steel);
    d.position.copy(p).lerp(q, 0.5); d.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize()); g.add(d);
  }
  for (const ei of ends) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 6), warm); m.position.copy(at(ei, 0, towerH + 1.4)); g.add(m); }
  return g;
}

/** City canyon: blocks of towers walling both sides of the ribbon, with sky-bridges across the gap. */
function cityCanyon(t: Track, f: TrackFeature, th: Theme, groundY: number, rng: Rng, timed: THREE.ShaderMaterial[]): THREE.Object3D {
  const g = new THREE.Group(), hw = t.width / 2, mat = towerMaterial(th, rng.range(0, 50)); timed.push(mat);
  const boxes: THREE.Matrix4[] = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const step = Math.max(5, Math.round(26 / t.step));
  for (let k = 0; k < f.i1 - f.i0; k += step) {
    const i = wrapIdx(t, f.i0 + k), yaw = Math.atan2(t.tx[i], t.tz[i]);
    for (const s of [-1, 1]) for (let row = 0; row < 2; row++) {
      const off = hw + 15 + row * 29 + rng.range(-3, 3), w = rng.range(9, 17), dep = rng.range(9, 18);
      const h = (row === 0 ? rng.range(26, 62) : rng.range(44, 128)) * (1 - row * 0.05);
      const base = groundY + 1;
      q.setFromEuler(e.set(0, yaw + rng.range(-0.1, 0.1), 0));
      v.set(t.x[i] - t.tz[i] * s * off, base + h / 2, t.z[i] + t.tx[i] * s * off); sc.set(w, h, dep);
      boxes.push(m.clone().compose(v, q, sc));
      // Step the upper floors back without adding another draw.
      v.y += h*.61;
      sc.set(w*.79,h*.23,dep*.79);
      boxes.push(m.clone().compose(v,q,sc));
    }
  }
  if (boxes.length) {
    const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, boxes.length);
    boxes.forEach((mm, k) => inst.setMatrixAt(k, mm)); inst.computeBoundingSphere(); g.add(inst);
  }
  // sky-bridges arcing over the road: dark spans with a lit underside, high enough to clear everything
  const beam = new THREE.MeshStandardMaterial({ color: 0x06090e, metalness: 0.9, roughness: 0.35 });
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(th.accent2).multiplyScalar(1.3) });
  for (let k = step; k < f.i1 - f.i0; k += step * 3) {
    const i = wrapIdx(t, f.i0 + k), yaw = Math.atan2(t.tx[i], t.tz[i]), y = t.y[i] + rng.range(26, 46), w = hw * 2 + 30;
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, 2.4, 7), beam); b.position.set(t.x[i], y, t.z[i]); b.rotation.y = yaw; g.add(b);
    const u = new THREE.Mesh(new THREE.BoxGeometry(w, 0.22, 1.1), glow); u.position.set(t.x[i], y - 1.3, t.z[i]); u.rotation.y = yaw; g.add(u);
  }
  return g;
}

/** 🌉 Where a course flies over itself: portal frames straddling the lower road, a lit edge on the deck above, and a height sign. */
function flyovers(t: Track, th: Theme, G: THREE.Group, groundY: number) {
  const out = new THREE.Group(), steel = new THREE.MeshStandardMaterial({ color: 0x1a2536, roughness: .38, metalness: .8 }), glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(th.accent2).multiplyScalar(1.6) }), hot = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb23c).multiplyScalar(1.6) }), hw = t.width / 2;
  const done: number[] = [], skip = Math.round(90 / t.step);
  for (let i = 0; i < t.n; i += 2) for (let j = 0; j < t.n; j += 2) {
    const far = Math.min(Math.abs(i - j), t.closed ? t.n - Math.abs(i - j) : 1e9); if (far < skip || t.y[i] - t.y[j] < 6 || Math.hypot(t.x[i] - t.x[j], t.z[i] - t.z[j]) > 2.4 || done.some((k) => Math.abs(k - i) < 30)) continue; done.push(i);
    const deck = t.y[i], low = t.y[j], yaw = Math.atan2(t.tx[j], t.tz[j]), g = new THREE.Group(); g.position.set(t.x[j], low, t.z[j]); g.rotation.y = yaw;
    const box = (m: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, rz = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.rotation.z = rz; g.add(b); };
    const top = deck - low - 1.1, foot = groundY - low;
    for (const z of [-hw * .8, hw * .8]) { for (const s of [-1, 1]) { box(steel, s * (hw + 3.2), (top + foot) / 2, z, 1.5, top - foot, 1.7); box(glow, s * (hw + 2.4), top / 2, z, .12, top * .8, .3); box(steel, s * (hw - .2), top - 1.6, z, .7, 6.4, 1, s * .9); } box(steel, 0, top - .3, z, t.width + 8.4, 1.3, 1.9); box(hot, 0, top - 1.1, z + Math.sign(z) * 1, t.width - 2, .16, .1); }
    for (const s of [-1, 1]) box(steel, s * (hw + 3.2), top - .3, 0, 1.1, 1, hw * 1.6); out.add(g);
  }
  if (out.children.length) G.add(mergeStatic(out));
}

export interface SceneryOpts { groundY: number; seed: number; quality: 'low' | 'medium' | 'high' | string }

/**
 * Builds every trackside structure for a circuit and returns the group plus the shader materials that need a clock.
 * Light posts, support columns and tunnel ribs are instanced; the rest is a handful of merged meshes per section.
 */
export function buildScenery(t: Track, th: Theme, opts: SceneryOpts): { group: THREE.Group; timed: THREE.ShaderMaterial[] } {
  const G = new THREE.Group(), timed: THREE.ShaderMaterial[] = [], rng = new Rng(opts.seed), hw = t.width / 2, low = opts.quality === 'low';
  const mx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();

  for (const f of t.features) {
    if (f.kind === 'tunnel') G.add(tunnelShell(t, f, th, timed));
    else if (f.kind === 'bridge') G.add(mergeStatic(bridgeSpan(t, f, th, opts.groundY)));
    else if (f.kind === 'canyon' && !low) G.add(mergeStatic(cityCanyon(t, f, th, opts.groundY, rng, timed)));
  }

  // light posts: paired masts along everything that is not a tunnel, skipped inside bridge spans where the towers lead
  const over = (i: number) => t.gaps.some((g) => i > g.i0 - 8 && i < g.i1 + 3);
  const every = 9, slots: number[] = [];
  for (let i = 0; i < t.n; i += every) if (!inFeature(t, i, 'tunnel') && !inFeature(t, i, 'bridge') && !over(i)) slots.push(i);
  if (slots.length) {
    const light = mastMaterial(th); timed.push(light);
    const posts = new THREE.InstancedMesh(mastGeometry(), light, slots.length * 2);
    slots.forEach((i, k) => {
      const yaw = Math.atan2(t.tx[i], t.tz[i]), lead = k % 4 === 0 ? 1.35 : 1; // every fourth pair stands taller, which sets the rhythm of the road
      for (const s of [-1, 1]) {
        q.setFromEuler(e.set(0, s > 0 ? yaw + Math.PI : yaw, 0)); // the light faces the road on both sides
        v.set(t.x[i] - t.tz[i] * s * (hw + 0.95), surfaceY(t, i, s * hw) - 0.1, t.z[i] + t.tx[i] * s * (hw + 0.95));
        posts.setMatrixAt(k * 2 + (s > 0 ? 1 : 0), mx.compose(v, q, sc.set(1, lead, 1)));
      }
    });
    posts.frustumCulled = false; G.add(posts);
  }
  // support columns down to the ground, left out under bridge spans so their piers carry the deck instead
  const colIdx: number[] = [];
  for (let i = 0; i < t.n; i += 26) if (!inFeature(t, i, 'bridge') && !over(i) && !crowded(t, i)) colIdx.push(i);
  if (t.close) flyovers(t, th, G, opts.groundY);
  if (colIdx.length) {
    const cols = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x070a10, roughness: 0.4, metalness: 0.8 }), colIdx.length);
    colIdx.forEach((i, k) => { const h = t.y[i] - opts.groundY; q.identity(); cols.setMatrixAt(k, mx.compose(v.set(t.x[i], opts.groundY + h / 2 - 0.4, t.z[i]), q, sc.set(1.6, h, 1.6))); });
    cols.frustumCulled = false; G.add(cols);
  }
  return { group: G, timed };
}
