import * as THREE from 'three';
import { mergeStatic } from '../../engine/merge';
import { kitFinish } from '../discs/streetKit';

export interface Line { x: number; y: number; z: number; /** unit direction of positive travel */ ax: number; az: number; /** gate to centre */ reach: number; length: number; /** half the road it crosses, 0 in the arena */ road: number }
/** 🚆 The line, its two gates and the train. Cars appear out of one gate and vanish into the other. */
export function freightView(L: Line, world: THREE.Object3D, accent: number) {
  const root = new THREE.Group(); root.position.set(L.x, L.y, L.z); root.rotation.y = Math.atan2(-L.az, L.ax); world.add(root);
  const F = kitFinish(accent, 0xffa02c, 1.5), box = (to: THREE.Object3D, m: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, r = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.rotation.z = r; to.add(b); };
  // rails, sleepers and gates
  const bed = new THREE.Group(), lamp = new THREE.MeshBasicMaterial({ color: 0x331008 }), rail = new THREE.MeshBasicMaterial({ color: 0x6f8aa0 }), R = L.reach;
  for (const s of [-1, 1]) { box(bed, rail, 0, 0.05, s * 1.15, R * 2, 0.07, 0.16); box(bed, lamp, 0, 0.045, s * 2.5, R * 2, 0.05, 0.12); }
  for (let x = -R + 1.5; x < R; x += 3) box(bed, F.Steel, x, 0.025, 0, 0.5, 0.04, 3.4);
  if (L.road) for (const s of [-1, 1]) { const w = R - L.road - 0.4; box(bed, F.Body, s * (L.road + 0.4 + w / 2), -0.35, 0, w, 0.6, 5.4); for (const k of [0.3, 0.8]) box(bed, F.Dark, s * (L.road + w * k), -9, 0, 1.1, 17, 1.6); }
  for (const s of [-1, 1]) {
    for (const z of [-1, 1]) { box(bed, F.Body, s * R, 2.9, z * 2.9, 2, 5.8, 0.9); box(bed, F.Light, s * (R - 1.02), 2.9, z * 2.6, 0.06, 5.2, 0.12); box(bed, lamp, s * (R - 1.1), 4.2, z * 3.05, 0.2, 0.7, 0.5); }
    box(bed, F.Body, s * R, 6.1, 0, 2.4, 1, 7); box(bed, lamp, s * (R - 1.25), 6.1, 0, 0.1, 0.5, 5.4);
    if (L.road) for (const z of [-1, 1]) { const x = s * (L.road + 0.9); box(bed, F.Steel, x, 1.9, z * 3.4, 0.22, 3.8, 0.22); box(bed, lamp, x, 3.6, z * 3.4, 0.7, 0.34, 0.34); box(bed, F.Hot, x, 2.9, z * 3.4, 1.7, 0.2, 0.12, 0.7); box(bed, F.Hot, x, 2.9, z * 3.4, 1.7, 0.2, 0.12, -0.7); }
  }
  mergeStatic(bed); root.add(bed);
  const veil = new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }); for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(4.9, 5.6), veil); m.rotation.y = Math.PI / 2; m.position.set(s * (R - 0.2), 2.8, 0); root.add(m); }
  // the train, nose at x = 0, body behind it
  const T = kitFinish(accent, 0xff6a24, 1.7), train = new THREE.Group(), cars = Math.floor((L.length - 1) / 10), clip = { uReach: { value: R }, uAt: { value: new THREE.Vector3(L.x, 0, L.z) }, uDir: { value: new THREE.Vector3(L.ax, 0, L.az) } };
  for (const m of [T.Body, T.Dark, T.Steel, T.Light, T.Hot]) { m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, clip); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vAlong; uniform vec3 uAt, uDir;').replace('#include <project_vertex>', '#include <project_vertex>\nvAlong = dot((modelMatrix * vec4(transformed, 1.)).xyz - uAt, uDir);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAlong; uniform float uReach;').replace('void main() {', 'void main() {\n if (abs(vAlong) > uReach) discard;'); }; m.customProgramCacheKey = () => 'freight' + m.type; m.side = THREE.DoubleSide; }
  const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 2.05, 6, 4, 1).rotateY(Math.PI / 4).rotateZ(-Math.PI / 2), T.Body); nose.scale.set(1, 1.05, 1.2); nose.position.set(-3, 1.75, 0); train.add(nose);
  for (const z of [-1, 1]) { box(train, T.Hot, -1.6, 1.4, z * 0.95, 2.4, 0.26, 0.2); box(train, T.Light, -4, 2.7, z * 1.35, 3.2, 0.1, 0.1); } box(train, T.Hot, 0.1, 1.75, 0, 0.12, 0.5, 0.9);
  for (let c = 0; c < cars; c++) {
    const x = -6 - c * 10 - 4.8; box(train, T.Body, x, 1.9, 0, 9.2, 2.9, 3.4); box(train, T.Dark, x, 3.5, 0, 8.4, 0.4, 2.6); box(train, T.Dark, x + 4.9, 1.7, 0, 0.9, 1.8, 1.8); box(train, T.Dark, x, 0.35, 0, 8.4, 0.5, 2.7);
    for (const z of [-1, 1]) { box(train, T.Light, x, 0.62, z * 1.74, 9, 0.14, 0.08); box(train, c % 2 ? T.Hot : T.Light, x, 2.6, z * 1.74, 7.6, 0.5, 0.06); for (const k of [-3, -1, 1, 3]) box(train, T.Steel, x + k, 1.6, z * 1.76, 0.22, 2.4, 0.12); }
  }
  mergeStatic(train); train.visible = false; root.add(train);
  const cold = new THREE.Color(0x331008), hot = new THREE.Color(0xff4a18).multiplyScalar(2.2), amber = new THREE.Color(0xffb040).multiplyScalar(1.8), steel = new THREE.Color(0x6f8aa0);
  /** `head`: nose along the line, null when empty. `warn`: a train is called or passing. `flip`: it is coming the other way. */
  return (time: number, head: number | null, warn: boolean, flip = false) => {
    const on = warn || head !== null, beat = Math.sin(time * 15) > 0; lamp.color.copy(on ? (beat ? hot : amber) : cold); rail.color.copy(on ? amber : steel); veil.opacity = on ? 0.34 : 0.14;
    train.visible = head !== null; if (head !== null) { train.position.x = head; train.rotation.y = flip ? Math.PI : 0; }
  };
}
