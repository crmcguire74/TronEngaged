import * as THREE from 'three';

/** Asset units vary, especially for the imported Identity model. Keep animation and
 * hand transforms on the outer group so drawing a disc never overwrites its fit. */
export function fitDisc(model: THREE.Object3D, diameter = .28): THREE.Group {
  const bounds = new THREE.Box3().setFromObject(model, true);
  const size = bounds.getSize(new THREE.Vector3());
  const width = Math.max(size.x, size.y, size.z);
  const pivot = new THREE.Group();
  if (width > 0 && Number.isFinite(width)) {
    model.position.sub(bounds.getCenter(new THREE.Vector3()));
    pivot.scale.setScalar(diameter / width);
  }
  pivot.add(model);
  const grip = new THREE.Group();
  grip.add(pivot);
  return grip;
}

export function poseHeldDisc(grip: THREE.Object3D, side: 'left' | 'right', draw: number, spin: number) {
  grip.position.set(side === 'left' ? .025 : -.025, .018, -.135);
  // The disc lies in XZ. Spin about its own normal after turning it edge-on.
  grip.rotation.set(0, spin, Math.PI / 2, 'ZYX');
  grip.scale.setScalar(.25 + .75 * draw);
}
