import * as THREE from 'three';
import type { XRManager } from '../../engine/xr';
import { poseHeldDisc } from '../discs/discModel';

/** Same grip, scale and controller mapping in the cockpit and in chase view. */
export class HandDisc {
  private ring?: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;

  update(xr: XRManager, time: number, ready: boolean) {
    if (!xr.presenting || !xr.discHeld || !ready) {
      if (this.ring) this.ring.visible = false;
      return;
    }
    const ring = this.ring ??= new THREE.Mesh(new THREE.TorusGeometry(.129,.009,6,40),
      new THREE.MeshBasicMaterial({color:0x54efff}));
    // The vehicle hides the rigged glove while it shows the hands on the bars.
    const anchor = xr.hands[xr.dominant].grip;
    if (ring.parent !== anchor) anchor.add(ring);
    ring.visible = true;
    poseHeldDisc(ring,xr.dominant,1,time*4);
    ring.rotateX(Math.PI/2);
  }

  dispose() {
    this.ring?.removeFromParent();
    this.ring?.geometry.dispose();
    this.ring?.material.dispose();
  }
}
