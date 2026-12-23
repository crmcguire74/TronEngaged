import * as THREE from 'three';
import type { Assets } from '../../engine/assets';
import { mergeStatic } from '../../engine/merge';
import { clamp, damp } from '../../engine/math';
import { kitFinish, placeKit } from './streetKit';
import type { DiscSim, Fighter } from './sim';
import type { ArmsKind } from './melee';

const HAND: Readonly<Record<string, string>> = { duelist: 'arm:staff', lancer: 'arm:lance', breaker: 'arm:cleaver', bombard: 'arm:launcher', hive: 'arm:launcher', weaver: 'arm:lance' };
/** A weapon model with its light in the holder's colour, grip at the origin, blade along +Y. */
export function weaponModel(assets: Assets, key: string, color: number): THREE.Group {
  const g = new THREE.Group(); placeKit(assets, key, kitFinish(color, color, 1.5), g, 0, 0, 0); mergeStatic(g); return g;
}
/** Which prop a rival carries, given the weapon it is using now (rivals re-arm as they take damage). */
export const heldWeapon = (f: Fighter) => f.arch.melee ? 'arm:staff' : f.arch.weapon === 'lance' ? 'arm:lance' : f.arch.weapon === 'arc' ? 'arm:cleaver' : f.arch.weapon === 'mortar' || f.arch.weapon === 'swarm' ? 'arm:launcher' : HAND[f.kind];

/** Puts a weapon in a runner's right hand. The bone chain carries the rig's own scale, which is cancelled here. */
export function armFighter(assets: Assets, body: THREE.Object3D, key: string, color: number): THREE.Group | null {
  const hand = body.getObjectByName('RightHand'); if (!hand || !assets.has(key)) return null;
  const g = weaponModel(assets, key, color), s = new THREE.Vector3(); body.updateWorldMatrix(true, true); hand.getWorldScale(s); const own = new THREE.Vector3(); body.getWorldScale(own);
  g.scale.setScalar(own.x / s.x); g.position.set(0, 0.09 / s.y, 0); g.rotation.set(0, 0, -Math.PI / 2); hand.add(g); return g;
}

/** A crescent of light left by a swing. */
class Slash {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; private t = 1;
  constructor() {
    const g = new THREE.RingGeometry(1.15, 2.1, 30, 1, 0, Math.PI * 0.95), c = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < c.length / 3; i++) { const k = (i % 31) / 30; c.fill(k * k * (i < 31 ? 0.15 : 1), i * 3, i * 3 + 3); }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); this.mesh.visible = false; this.mesh.renderOrder = 6;
  }
  fire(x: number, y: number, z: number, yaw: number, tilt: number, color: number) { this.t = 0; this.mesh.position.set(x, y, z); this.mesh.rotation.set(-Math.PI / 2 + tilt, 0, 0); this.mesh.rotation.order = 'YXZ'; this.mesh.rotation.y = yaw; this.mesh.rotation.z = Math.PI * 0.02; this.mesh.material.color.setHex(color).multiplyScalar(2.2); }
  update(dt: number) { this.t += dt; const k = this.t / 0.22; this.mesh.visible = k < 1; this.mesh.material.opacity = 1 - k; this.mesh.scale.setScalar(0.85 + 0.35 * k); }
}

/** Staff racks, weapon drops, swings and the player's own staff in hand. */
export class WeaponsView {
  private racks: { base: THREE.Group; staff: THREE.Group; glow: THREE.Mesh }[] = []; private slashes = [new Slash(), new Slash(), new Slash()]; private n = 0;
  private pods = new Map<number, THREE.Group>(); private fp: THREE.Group; private swing = 1; private side = 1; private draw = 0;
  constructor(private assets: Assets, private world: THREE.Object3D, private sim: DiscSim, private color: number) {
    for (const r of sim.melee.racks) {
      const base = new THREE.Group(), F = kitFinish(color, 0xffffff), box = (m: THREE.Material, y: number, rad: number, h: number, n = 8) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 1.12, h, n), m); c.position.y = y; base.add(c); };
      box(F.Body, .16, .72, .32); box(F.Light, .335, .66, .03); box(F.Steel, .44, .3, .2); mergeStatic(base); base.position.set(r.x, 0, r.z);
      const staff = weaponModel(assets, 'arm:staff', color); staff.position.set(r.x, 1.5, r.z);
      const glow = new THREE.Mesh(new THREE.CylinderGeometry(.62, .62, 7, 24, 1, true).translate(0, 3.8, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(color) } }, vertexShader: 'varying float h; void main(){ h = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }', fragmentShader: 'varying float h; uniform vec3 c; void main(){ gl_FragColor = vec4(c * 1.2, .34 * (1.-h) * (1.-h)); }' })); glow.position.set(r.x, 0, r.z);
      world.add(base, staff, glow); this.racks.push({ base, staff, glow });
    }
    for (const s of this.slashes) world.add(s.mesh);
    this.fp = weaponModel(assets, 'arm:staff', color); this.fp.visible = false; world.add(this.fp);
  }
  slash(x: number, y: number, z: number, yaw: number, combo: number, color: number, own: boolean) { this.slashes[this.n++ % 3].fire(x, y, z, yaw, [0.35, -0.35, 0][combo] ?? 0, color); if (own) { this.swing = 0; this.side = combo === 1 ? -1 : 1; } }
  dropPod(id: number, kind: ArmsKind) {
    const g = new THREE.Group(), color = 0xffc23a; placeKit(this.assets, 'prop:weapon-pod', kitFinish(color, 0xffffff), g, 0, 0, 0); mergeStatic(g);
    const arm = weaponModel(this.assets, kind === 'javelin' ? 'arm:lance' : kind === 'cleaver' ? 'arm:cleaver' : 'arm:launcher', color); arm.name = 'arm'; arm.position.y = 1.9; arm.scale.setScalar(0.8); g.add(arm); this.world.add(g); this.pods.set(id, g);
  }
  /** `ready` is true while the staff, not the disc, is in the player's hand. In a headset it is parented to the glove. */
  update(dt: number, time: number, cam: THREE.Camera, first: boolean, ready: boolean, palm: THREE.Object3D | null) {
    const s = this.sim; for (const v of this.slashes) v.update(dt);
    this.racks.forEach((r, i) => { const near = Math.abs(s.melee.racks[i].z - s.player.z) < 60, on = near && s.melee.racks[i].wait <= 0; r.base.visible = near; r.staff.visible = r.glow.visible = on; r.staff.rotation.set(0.2, time * 1.4, 0); r.staff.position.y = 1.55 + 0.08 * Math.sin(time * 2); });
    for (const [id, g] of this.pods) {
      const p = s.melee.pods.find((q) => q.id === id); if (!p) { g.removeFromParent(); this.pods.delete(id); continue; }
      const fall = clamp(p.age / 0.8, 0, 1); g.position.set(p.x, p.y + 34 * (1 - fall * fall), p.z); const arm = g.getObjectByName('arm')!; arm.visible = fall >= 1; arm.rotation.y = time * 2; g.visible = p.age < 14 || Math.floor(time * 7) % 2 === 0;
    }
    this.draw = damp(this.draw, ready ? 1 : 0, 14, dt); this.swing = Math.min(1, this.swing + dt / 0.26); const fp = this.fp; fp.visible = this.draw > 0.04 && (first || !!palm);
    if (!fp.visible) return;
    if (palm) { if (fp.parent !== palm) palm.add(fp); fp.position.set(0, 0, -0.02); fp.rotation.set(-0.5, 0, 0); fp.scale.setScalar(0.85 * this.draw); return; }
    if (fp.parent !== this.world) this.world.add(fp);
    // held low across the body, then thrown through a wide arc that crosses the whole view
    const k = Math.sin(Math.PI * this.swing) * (this.swing < 1 ? 1 : 0), arc = (this.swing < 1 ? 1 - 2 * this.swing : 0) * this.side;
    fp.position.set(0.3 - 0.2 * k, -0.34 + 0.16 * k - (1 - this.draw) * 0.5, -0.62 - 0.12 * k).applyQuaternion(cam.quaternion).add(cam.position);
    fp.quaternion.copy(cam.quaternion).multiply(Q.setFromEuler(E.set(-0.45 - 0.7 * k, 0.2 + arc * 1.2, 0.5 - arc * 1.9))); fp.scale.setScalar(0.62);
  }
  dispose() { this.fp.removeFromParent(); }
}
const Q = new THREE.Quaternion(), E = new THREE.Euler();
