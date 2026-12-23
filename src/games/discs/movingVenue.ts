import * as THREE from 'three';
import type { Assets } from '../../engine/assets';
import { hardlight, type Theme } from '../../engine/env';
import { mergeStatic } from '../../engine/merge';
import { clad, kitFinish, placeKit, streetTexture } from './streetKit';
import type { ArenaDef } from './arena';
import type { DiscSim } from './sim';

/** An arena that travels. The decks stay put in world space and the world runs past, so nothing here moves the player. */
export interface MovingVenue { group: THREE.Group; timed: THREE.ShaderMaterial[]; update(dt: number, sim: DiscSim, calm: boolean): void }

export const scroller = (name: 'panels' | 'facade', color: number, gain: number) => {
  const map = streetTexture(name).clone(); map.userData = {}; map.needsUpdate = true; return { map, mat: new THREE.MeshBasicMaterial({ map, color: new THREE.Color(color).multiplyScalar(gain) }) };
};
export const tubeWall = (A: ArenaDef, color: number) => {
  const wall = hardlight(color, 0.035, 0.4, 0.002), g = new THREE.Group(), span = 2 * A.radius * Math.tan(Math.PI / A.sides), h = A.ceiling - A.floor;
  for (let i = 0; i < A.sides; i++) { const a = ((i + 0.5) / A.sides) * Math.PI * 2, m = new THREE.Mesh(new THREE.PlaneGeometry(span, h), wall); m.position.set(Math.cos(a) * A.radius, A.floor + h / 2, Math.sin(a) * A.radius); m.lookAt(0, m.position.y, 0); g.add(m); }
  return { wall, g: mergeStatic(g) };
};

/** Two trains at full speed on parallel lines, the fighting decks slung between them. */
export function expressVenue(A: ArenaDef, th: Theme, assets: Assets, lite: boolean, hole: THREE.Vector3): MovingVenue {
  const group = new THREE.Group(), F = kitFinish(th.accent, 0xffa02c), { wall, g } = tubeWall(A, th.accent); group.add(g);
  const box = (to: THREE.Object3D, m: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, r = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.rotation.z = r; to.add(b); };
  // the two trains: long armoured carriages with lit windows, cargo on the roofs
  const trains = new THREE.Group(), skin = scroller('panels', 0xbcd4f4, 1.2);
  for (const [z, face] of [[23.5, -1], [-33.5, 1]] as const) {
    for (let c = -3; c <= 3; c++) {
      const x = c * 27; const hull = new THREE.Mesh(clad(26, 5.6, 7, 11, 5.6), skin.mat); hull.position.set(x, -4, z); trains.add(hull);
      box(trains, F.Dark, x, -1.05, z, 25, .4, 6.2); box(trains, F.Light, x, -.82, z + face * 3.2, 25, .1, .12); box(trains, F.Light, x, -6.4, z + face * 3.55, 25, .16, .1); box(trains, F.Body, x + 13.5, -4, z, 1.2, 4.6, 5);
      for (let k = -4; k <= 4; k++) box(trains, F.Hot, x + k * 2.7, -3, z + face * 3.52, 1.7, .9, .06);
      if (c % 2) placeKit(assets, 'prop:cargo-pod', F, trains, x + 4, -.85, z, 0); 
    }
  }
  // arms reaching from the trains to every deck
  for (const p of A.platforms) { const near = p.side === 0, z0 = near ? 20 : -30, z1 = p.z + (near ? p.r * .7 : -p.r * .7), len = Math.abs(z1 - z0); for (const s of [-1, 1]) { const arm = new THREE.Mesh(new THREE.BoxGeometry(.34, .5, len), F.Steel); arm.position.set(p.x + s * p.r * .45, p.y - .9, (z0 + z1) / 2); trains.add(arm); } box(trains, F.Hot, p.x, p.y - .62, z1, p.r * .9, .08, .1); }
  mergeStatic(trains); group.add(trains);
  // running scenery: track bed, tower walls, arches overhead, oncoming trains in the trench
  const bed = scroller('panels', 0x7f9cc8, .8), side = scroller('facade', 0x9fbcf0, 1.05);
  bed.mat.onBeforeCompile = (s) => {
    s.uniforms.uHole = { value: hole }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vHole;').replace('#include <project_vertex>', '#include <project_vertex>\nvHole = (modelMatrix * vec4(transformed, 1.)).xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vHole; uniform vec3 uHole;').replace('void main() {', 'void main() {\n if (distance(vHole, uHole.xy) < uHole.z) discard;');
  };
  const floor = new THREE.Mesh(clad(320, .2, 76, 14, 14), bed.mat); floor.position.set(0, A.floor - .1, -4); group.add(floor);
  for (const [z, h] of [[58, 64], [-70, 92]] as const) { const w = new THREE.Mesh(clad(360, h, 2, 22, 22), side.mat); w.position.set(0, h / 2 - 14, z); group.add(w); }
  const rails = new THREE.Group(); for (const z of [2.6, -.6, -3.8]) box(rails, F.Light, 0, A.floor + .08, z, 320, .1, .16); mergeStatic(rails); group.add(rails);
  const N = 7, GAP = 46, arch = new THREE.Group();
  for (const s of [-1, 1]) { box(arch, F.Body, 0, 6, s * 42 - 5, 2.2, 44, 2.6); box(arch, F.Light, -1.2, 6, s * 40.6 - 5, .12, 40, .3); box(arch, F.Body, 0, 27, s * 21 - 5, 2.2, 2, 44, 0); }
  box(arch, F.Light, -1.2, 25.9, -5, .14, .2, 78); box(arch, F.Hot, 1.2, 28.1, -5, .14, .2, 78); mergeStatic(arch);
  const arches = Array.from({ length: N }, (_, i) => { const a = arch.clone(); a.position.x = (i - N / 2) * GAP; group.add(a); return a; });
  const tram = new THREE.Group(); placeKit(assets, 'prop:tram', F, tram, 0, 0, 0, Math.PI / 2); placeKit(assets, 'prop:tram', F, tram, 9.2, 0, 0, Math.PI / 2); placeKit(assets, 'prop:tram', F, tram, 18.4, 0, 0, Math.PI / 2); mergeStatic(tram);
  const trams = Array.from({ length: lite ? 1 : 2 }, (_, i) => { const t = tram.clone(); t.position.set(i * 130, A.floor + .1, i ? -2.2 : 1); group.add(t); return t; });
  // the low gantry: a hot bar that sweeps every deck at shin height
  const bar = new THREE.Group(); for (const p of [0, 1, 2, 3.4, 6]) box(bar, F.Hot, 0, p + .55, -5, .16, .22, 52); for (const z of [21, -31]) box(bar, F.Body, 0, 2, z, 1.4, 8, 1); mergeStatic(bar); bar.visible = false; group.add(bar);
  let run = 0;
  return { group, timed: [wall], update(dt, sim, calm) {
    const gantryX = sim.gantryX;
    const v = calm ? 9 : 34; run += v * dt; bed.map.offset.x = -(run / 14) % 1; side.map.offset.x = -(run / 22) % 1;
    arches.forEach((a, i) => { a.position.x = (((i * GAP + run) % (N * GAP)) + N * GAP) % (N * GAP) - N * GAP / 2; });
    trams.forEach((t) => { t.position.x += (v + 40) * dt; if (t.position.x > 170) t.position.x -= 340; });
    bar.visible = gantryX !== null; if (gantryX !== null) bar.position.x = gantryX;
  } };
}

/** The whole arena is a lift, dropping through a shaft with no bottom in sight. */
export function descentVenue(A: ArenaDef, th: Theme, assets: Assets): MovingVenue {
  const group = new THREE.Group(), F = kitFinish(th.accent, th.accent2), R = A.radius, H = 150, { wall, g } = tubeWall(A, th.accent); group.add(g);
  const skin = scroller('panels', new THREE.Color(0xbfd4f0).lerp(new THREE.Color(th.accent), .22).getHex(), 1.05), shell = new THREE.Group(), span = 2 * (R + 1.4) * Math.tan(Math.PI / A.sides) + .1;
  for (let i = 0; i < A.sides; i++) { const a = ((i + .5) / A.sides) * Math.PI * 2, m = new THREE.Mesh(clad(span, H, .4, 12, 12), skin.mat); m.position.set(Math.cos(a) * (R + 1.6), 0, Math.sin(a) * (R + 1.6)); m.lookAt(0, 0, 0); shell.add(m); }
  mergeStatic(shell); group.add(shell);
  // floors rushing up past: a structural ring with a lit lip and landing bays
  const N = 6, GAP = 25, floor = new THREE.Group();
  for (let i = 0; i < A.sides; i++) {
    const a = ((i + .5) / A.sides) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), put = (m: THREE.Material, r: number, y: number, w: number, h: number, d: number) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(c * r, y, s * r); b.lookAt(0, y, 0); floor.add(b); };
    put(F.Body, R + .5, 0, span, 1.8, 1.6); put(F.Light, R - .35, .55, span * .94, .16, .1); // a loading bay on every other face: recessed door, lit frame, slatted lamps, a pod waiting inside; pipes and a ladder between them
    if (i % 2) { put(F.Dark, R + 1.1, 5.4, span * .5, 9, .5); put(F.Hot, R + .7, 10, span * .5, .14, .2); for (let k = 0; k < 5; k++) put(F.Hot, R + .8, 8.6 - k * .55, span * .34, .12, .1); const pod = new THREE.Group(); placeKit(assets, 'prop:cargo-pod', F, pod, 0, 0, 0, 0, 1.15); pod.position.set(c * (R - .1), .95, s * (R - .1)); pod.rotation.y = Math.atan2(-c, -s); floor.add(pod); }
    else for (let k = -2; k <= 2; k++) { const q = a + k * .06; const pipe = new THREE.Mesh(new THREE.CylinderGeometry(.22, .22, GAP, 8), k % 2 ? F.Steel : F.Body); pipe.position.set(Math.cos(q) * (R + .7), GAP / 2, Math.sin(q) * (R + .7)); floor.add(pipe); }
  }
  mergeStatic(floor); const floors = Array.from({ length: N }, (_, i) => { const f = floor.clone(); group.add(f); f.position.y = i * GAP; return f; });
  // guide rails and the lift's own cradle: a hub under the decks with an arm to each
  const lift = new THREE.Group();
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, m = new THREE.Mesh(new THREE.BoxGeometry(.8, H, .8), F.Steel); m.position.set(Math.cos(a) * (R - .4), 0, Math.sin(a) * (R - .4)); lift.add(m); const l = new THREE.Mesh(new THREE.BoxGeometry(.14, H, .14), F.Hot); l.position.set(Math.cos(a) * (R - .95), 0, Math.sin(a) * (R - .95)); lift.add(l); }
  const ring = (r: number, w: number, y: number, m: THREE.Material) => { const t = new THREE.Mesh(new THREE.TorusGeometry(r, w, 8, 64), m); t.rotation.x = Math.PI / 2; t.position.y = y; lift.add(t); };
  ring(R - 1.2, .45, -3.6, F.Body); ring(R - 1.2, .1, -3.1, F.Light); ring(3.2, .5, -3.6, F.Body); ring(3.2, .12, -3.05, F.Hot);
  for (const p of A.platforms) { const l = Math.hypot(p.x, p.z), a = Math.atan2(p.x, p.z), from = l + p.r * .6, len = Math.max(.5, R - 1.2 - from), m = new THREE.Mesh(new THREE.BoxGeometry(.4, .5, len), F.Steel); m.position.set(Math.sin(a) * (from + len / 2), Math.min(-1.4, p.y - 1.4), Math.cos(a) * (from + len / 2)); m.rotation.y = a; lift.add(m); }
  mergeStatic(lift); group.add(lift);
  const glow = new THREE.Mesh(new THREE.CircleGeometry(R + 1, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(th.accent).multiplyScalar(.8), fog: false })); glow.rotation.x = -Math.PI / 2; glow.position.y = -H / 2 + 1; group.add(glow);
  let run = 0;
  return { group, timed: [wall], update(dt, _sim, calm) {
    run += (calm ? 5 : 21) * dt; skin.map.offset.y = -(run / 12) % 1; floors.forEach((f, i) => { f.position.y = ((i * GAP + run) % (N * GAP)) - N * GAP / 2; });
  } };
}
