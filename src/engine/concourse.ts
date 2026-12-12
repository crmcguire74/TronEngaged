import * as THREE from 'three';
import { mergeStatic } from './merge';

/** Static architecture outside the playable volume. Three opaque batches, including the luminous inlays. */
export function concourse(radius: number, floor: number, accent: number) {
  const g = new THREE.Group();
  const alloy = new THREE.MeshStandardMaterial({ color: 0x435976, roughness: .32, metalness: .62 });
  const ice = new THREE.MeshBasicMaterial({ color: new THREE.Color(accent).lerp(new THREE.Color(0xc1e8ff), .75).multiplyScalar(1.55) });
  const gold = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff9953).multiplyScalar(1.6) });
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, m: THREE.Material, yaw = 0) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z); mesh.rotation.y = yaw; g.add(mesh);
  };
  // Staggered blades, each with a recessed luminous spine and warm crown.
  for (let i = 0; i < 36; i++) {
    const a = Math.PI * 2 * i / 36;
    if (Math.cos(a) > .94) continue;
    const h = 18 + (i * 19 % 31), r = 40 + (i % 3) * 3, w = 2.6 + i % 4;
    const blade = (offset: number, inset: number, y: number, width: number, height: number, depth: number, mat: THREE.Material) =>
      box(Math.cos(a) * offset - Math.sin(a) * (r - inset), y, -Math.sin(a) * offset - Math.cos(a) * (r - inset), width, height, depth, mat, a);
    blade(0, 0, h / 2, w, h, 4, alloy);
    blade(-w * .36, 2.05, h * .52, .11, h * .88, .14, ice);
    blade(0, 2.04, h * .92, w * .43, .17, .14, gold);
    blade(w * .3, 1, h, .23, 5, .3, alloy);
  }
  const ring = (r: number, tube: number, z: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 6, 72), mat);
    m.position.set(0, 17, z); g.add(m);
  };
  ring(8, 1.14, -36, alloy); ring(7, .14, -35.35, ice);
  ring(8.3, .06, -34.8, ice); ring(2.5, .06, -35, ice);
  box(0, 22, -36, .24, 44, .24, ice);
  for (const dir of [-1, 1]) {
    box(dir * 3.8, 5, -35, 2.1, 10, 3, alloy);
    box(dir * 3.8, 5, -33.46, .1, 10, .12, gold);
  }
  mergeStatic(g);
  g.scale.setScalar(radius / 30); g.position.y = floor;
  return g;
}
