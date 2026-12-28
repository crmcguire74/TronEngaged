// Lays the Monolith's wheel rings and flank lines on its hull. They were built as flat hoops standing up to 9 cm off a
// rounded shell; each vertex is now dropped along x until it meets the body, keeping the line's own thickness.
//   node scripts/seat-monolith-rings.mjs   (safe to re-run: a seated ring does not move)
import path from 'node:path'; import { fileURLToPath } from 'node:url';
import * as THREE from 'three'; import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public/game-assets/vehicles/enemies/cycle-monolith.glb');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(file), body = [], trim = [];
for (const n of doc.getRoot().listNodes()) for (const p of n.getMesh()?.listPrimitives() ?? []) { const m = new THREE.Matrix4().fromArray(n.getWorldMatrix()); (p.getMaterial()?.getName() === 'Trim' ? trim : body).push([p, m, n.getName()]); }
const solid = body.map(([p, m]) => { const g = new THREE.BufferGeometry(), a = p.getAttribute('POSITION'), v = []; for (let i = 0; i < a.getCount(); i++) v.push(...a.getElement(i, [])); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); const ix = p.getIndices(); if (ix) g.setIndex([...ix.getArray()]); g.applyMatrix4(m); return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); });
console.log('body', body.map((b) => b[2]).join(), 'trim', trim.map((t) => t[2]).join());
const ray = new THREE.Raycaster(), v = new THREE.Vector3(); let moved = 0, most = 0;
for (const [p, m] of trim) {
  const a = p.getAttribute('POSITION'), inv = m.clone().invert();
  for (let i = 0; i < a.getCount(); i++) {
    v.fromArray(a.getElement(i, [])).applyMatrix4(m); const s = Math.sign(v.x), off = Math.abs(v.x); if (off < 0.3) continue;
    ray.set(new THREE.Vector3(s * 2, v.y, v.z), new THREE.Vector3(-s, 0, 0)); const hit = ray.intersectObjects(solid)[0]; if (!hit) continue;
    const gap = off - Math.abs(hit.point.x) - 0.012; if (gap < 0.02) continue; v.x = s * (Math.abs(hit.point.x) + 0.012 + (off > 0.4 ? 0.008 : 0)); moved++; most = Math.max(most, gap); a.setElement(i, v.applyMatrix4(inv).toArray());
  }
}
await io.write(file, doc); console.log(`${moved} vertices seated, furthest ${most.toFixed(3)} m`);
