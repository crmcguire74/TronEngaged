import * as THREE from 'three';
import { clamp, damp, wrapAngle } from '../../engine/math';
import type { Interceptor } from './race';
import type { Track } from './track';

/** Fit the imported craft in meters. Its node hierarchy includes a unit
 * conversion and an off-center pivot. The loaded nose already faces +Z. */
export function fitInterceptor(model: THREE.Object3D) {
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  const extent = Math.max(size.x, size.y, size.z);
  if (bounds.isEmpty() || !Number.isFinite(extent) || extent <= 0) return false;
  const scale = 8 / extent;
  model.scale.multiplyScalar(scale);
  const center = bounds.getCenter(new THREE.Vector3());
  model.position.sub(center).multiplyScalar(scale);
  return true;
}

/** The barrier targets the race leader. The aircraft keeps flying at a bounded
 * speed even when the lead changes or it picks the other side of the road. */
export class InterceptorFlight {
  private initialized = false;
  private readonly ceiling: number;
  private readonly target = new THREE.Vector3();

  constructor(private readonly model: THREE.Object3D, private readonly track: Track) {
    this.ceiling = track.y.reduce((highest, y) => Math.max(highest, y), -Infinity) + 20;
  }

  update(jet: Interceptor, dt: number) {
    const track = this.track;
    const yaw = Math.atan2(track.tx[jet.idx], track.tz[jet.idx]);
    this.target.set(jet.x, Math.max(this.ceiling, jet.y + 6), jet.z);
    if (!this.initialized) {
      this.model.position.copy(this.target);
      this.model.rotation.y = yaw;
      this.initialized = true;
      return;
    }
    this.target.sub(this.model.position).clampLength(0, 110 * dt);
    this.model.position.add(this.target);
    // Keep the airframe pointed along the route while changing lanes.
    const bearing = wrapAngle(yaw - this.model.rotation.y);
    this.model.rotation.y += clamp(bearing, -1.4 * dt, 1.4 * dt);
    this.model.rotation.z = damp(this.model.rotation.z, clamp(bearing * .18, -.16, .16), 4, dt);
  }
}
