import * as THREE from 'three';
import type { Assets } from '../../engine/assets';
import { mergeStatic } from '../../engine/merge';
import { clamp, damp } from '../../engine/math';
import { kitFinish, placeKit } from './streetKit';
import type { DiscSim, Fighter } from './sim';
import { ARMS, STAFF_HITS, type ArmsKind } from './melee';

const HAND: Readonly<Record<string, string>> = { duelist: 'arm:staff', lancer: 'arm:lance', breaker: 'arm:cleaver', bombard: 'arm:launcher', hive: 'arm:launcher', weaver: 'arm:lance' };
/** A weapon model with its light in the holder's colour, grip at the origin, blade along +Y. */
export function weaponModel(assets: Assets, key: string, color: number): THREE.Group {
  const g = new THREE.Group(), F = kitFinish(color, color, 1.5);
  if (key === 'coil') { // a caged spark: core, three hoops, a grip through the middle
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, y = 0, rx = 0, ry = 0) => { const o = new THREE.Mesh(geo, m); o.position.y = y; o.rotation.set(rx, ry, 0); g.add(o); };
    add(new THREE.CylinderGeometry(0.035, 0.035, 0.5, 8), F.Dark); add(new THREE.IcosahedronGeometry(0.11, 0), F.Hot, 0.38); for (let k = 0; k < 3; k++) { add(new THREE.TorusGeometry(0.26, 0.026, 6, 22), k ? F.Steel : F.Light, 0.38, 0, k * Math.PI / 3); } add(new THREE.TorusGeometry(0.28, 0.022, 6, 24), F.Light, 0.38, Math.PI / 2);
  } else placeKit(assets, key, F, g, 0, 0, 0); mergeStatic(g); g.userData.lights = [F.Light, F.Hot].map((m) => ({ m, c: (m as THREE.MeshBasicMaterial).color.clone() })); return g;
}
export type Tool = 'staff' | ArmsKind;
const MODEL: Readonly<Record<Tool, string>> = { staff: 'arm:staff', javelin: 'arm:lance', cleaver: 'arm:cleaver', trident: 'arm:trident', coil: 'coil' };
export const toolModel = (t: Tool) => MODEL[t];
/** What a found weapon looks like in the air: point first, or spinning flat, or a crescent of light. */
export function flyingArms(assets: Assets, kind: ArmsKind | 'wave', color: number): THREE.Group {
  const root = new THREE.Group();
  if (kind === 'wave') {
    for (const [r, o, gain] of [[1.5, 0.95, 2.6], [1.2, 0.4, 1.4]] as const) { const m = new THREE.Mesh(new THREE.RingGeometry(r - 0.16, r, 30, 1, Math.PI * 0.18, Math.PI * 0.64), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(gain), transparent: true, opacity: o, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })); m.rotation.set(Math.PI / 2 - 0.75, 0, 0.0); m.position.z = -0.9; root.add(m); } root.children.forEach((m) => { m.rotation.order = 'ZXY'; m.rotation.z = 0.55; });
    return root;
  }
  const m = weaponModel(assets, MODEL[kind], color); if (kind === 'cleaver') m.rotation.set(0, 0, Math.PI / 2); else m.rotation.x = Math.PI / 2; root.add(m); return root;
}
/** A small plate over a drop: its name, and what it does. */
function plate(name: string, note: string, color: number): THREE.Sprite {
  const c = document.createElement('canvas'); c.width = 512; c.height = 150; const x = c.getContext('2d')!, hex = '#' + new THREE.Color(color).getHexString();
  x.fillStyle = 'rgba(3,9,17,.82)'; x.fillRect(0, 0, 512, 150); x.fillStyle = hex; x.fillRect(0, 0, 512, 6); x.textAlign = 'center'; x.font = '700 62px "Saira Condensed", sans-serif'; x.fillText(name, 256, 74, 492); x.fillStyle = '#eaf6ff'; x.font = '600 34px "Saira Condensed", sans-serif'; x.fillText(note, 256, 124, 492);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })); s.scale.set(2.3, 0.67, 1); s.renderOrder = 8; return s;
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
/** ⚡ Jagged bolts of light between two points, gone in a quarter of a second. */
export class Bolts {
  private live: { m: THREE.Mesh; t: number }[] = [];
  constructor(private world: THREE.Object3D) {}
  strike(ax: number, ay: number, az: number, bx: number, by: number, bz: number, color: number) {
    for (const [r, amp] of [[0.05, 0.5], [0.022, 1]] as const) {
      const pts = Array.from({ length: 9 }, (_, i) => { const u = i / 8, j = (i % 8 ? amp : 0) * (Math.random() - 0.5) * 1.3; return new THREE.Vector3(ax + (bx - ax) * u + j, ay + (by - ay) * u + (i % 8 ? amp * (Math.random() - 0.3) : 0), az + (bz - az) * u + (i % 8 ? amp * (Math.random() - 0.5) : 0)); });
      const path = new THREE.CurvePath<THREE.Vector3>(); for (let i = 0; i < 8; i++) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
      const m = new THREE.Mesh(new THREE.TubeGeometry(path, 32, r, 5), new THREE.MeshBasicMaterial({ color: new THREE.Color(r > 0.03 ? 0xffffff : color).multiplyScalar(2.4), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); this.world.add(m); this.live.push({ m, t: 0.28 });
    }
  }
  update(dt: number) { this.live = this.live.filter((b) => { b.t -= dt; (b.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, b.t / 0.28); if (b.t > 0) return true; b.m.removeFromParent(); b.m.geometry.dispose(); (b.m.material as THREE.Material).dispose(); return false; }); }
}
export class WeaponsView {
  private fly: THREE.Group | null = null; private racks: { base: THREE.Group; staff: THREE.Group; glow: THREE.Mesh }[] = []; private slashes = [new Slash(), new Slash(), new Slash()]; private n = 0;
  private pods = new Map<number, THREE.Group>(); /** Handle of the weapon in view, relative to the eye. */ readonly grip = new THREE.Vector3(0.3, -0.34, -0.62); private fp = new Map<Tool, THREE.Group>(); private labels: THREE.Sprite[] = []; private swing = 1; private side = 1; private draw = 0;
  constructor(private assets: Assets, private world: THREE.Object3D, private sim: DiscSim, private color: number) {
    for (const r of sim.melee.racks) {
      const base = new THREE.Group(), F = kitFinish(color, 0xffffff), box = (m: THREE.Material, y: number, rad: number, h: number, n = 8) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 1.12, h, n), m); c.position.y = y; base.add(c); };
      box(F.Body, .16, .72, .32); box(F.Light, .335, .66, .03); box(F.Steel, .44, .3, .2); mergeStatic(base); base.position.set(r.x, 0, r.z);
      const staff = weaponModel(assets, 'arm:staff', color); staff.position.set(r.x, 1.5, r.z);
      const glow = new THREE.Mesh(new THREE.CylinderGeometry(.62, .62, 7, 24, 1, true).translate(0, 3.8, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(color) } }, vertexShader: 'varying float h; void main(){ h = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }', fragmentShader: 'varying float h; uniform vec3 c; void main(){ gl_FragColor = vec4(c * 1.2, .34 * (1.-h) * (1.-h)); }' })); glow.position.set(r.x, 0, r.z);
      const label = plate('LIGHT STAFF', `WALK IN TO TAKE IT · ${STAFF_HITS} CHARGES`, color); label.position.set(r.x, 3.1, r.z); this.labels.push(label);
      world.add(base, staff, glow, label); this.racks.push({ base, staff, glow });
    }
    for (const s of this.slashes) world.add(s.mesh);
  }
  slash(x: number, y: number, z: number, yaw: number, combo: number, color: number, own: boolean) { this.slashes[this.n++ % 3].fire(x, y, z, yaw, [0.35, -0.35, 0][combo] ?? 0, color); if (own) { this.swing = 0; this.side = combo === 1 ? -1 : 1; } }
  dropPod(id: number, kind: ArmsKind) {
    const g = new THREE.Group(), color = 0xffc23a; placeKit(this.assets, 'prop:weapon-pod', kitFinish(color, 0xffffff), g, 0, 0, 0); mergeStatic(g);
    const arm = weaponModel(this.assets, MODEL[kind], color); arm.name = 'arm'; arm.position.y = 1.75; arm.scale.setScalar(0.95); const label = plate(`${ARMS[kind].name} ×${ARMS[kind].ammo}`, ARMS[kind].note, color); label.name = 'label'; label.position.y = 3.35; g.add(arm, label); this.world.add(g); this.pods.set(id, g);
  }
  private model(t: Tool) { let g = this.fp.get(t); if (!g) { g = weaponModel(this.assets, MODEL[t], this.color); g.visible = false; this.world.add(g); this.fp.set(t, g); } return g; }
  /**
   * `tool` is the found weapon in the player's hand, or null while it holds a disc. `drawn` 0..1 brings the next throw to
   * hand, `charge` 0..1 lights it. In a headset it is parented to the glove.
   */
  update(dt: number, time: number, cam: THREE.Camera, first: boolean, tool: Tool | null, drawn: number, charge: number, palm: THREE.Object3D | null) {
    const s = this.sim; for (const v of this.slashes) v.update(dt);
    this.racks.forEach((r, i) => { const near = Math.abs(s.melee.racks[i].z - s.player.z) < 60, on = near && s.melee.racks[i].wait <= 0 && !s.player.staff; this.labels[i].visible = on; r.base.visible = near; r.staff.visible = r.glow.visible = on; r.staff.rotation.set(0.2, time * 1.4, 0); r.staff.position.y = 1.55 + 0.08 * Math.sin(time * 2); });
    for (const [id, g] of this.pods) {
      const p = s.melee.pods.find((q) => q.id === id); if (!p) { g.removeFromParent(); this.pods.delete(id); continue; }
      const fall = clamp(p.age / 0.8, 0, 1); g.position.set(p.x, p.y + 34 * (1 - fall * fall), p.z); const arm = g.getObjectByName('arm')!; arm.visible = g.getObjectByName('label')!.visible = fall >= 1; arm.rotation.y = time * 2; g.visible = p.age < 14 || Math.floor(time * 7) % 2 === 0;
    }
    const w = s.melee.flight; // 🪃 the staff in the air, spinning flat, with sparks of light off its ends
    if (w) { if (!this.fly) { this.fly = weaponModel(this.assets, 'arm:staff', this.color); this.fly.rotation.order = 'YXZ'; this.world.add(this.fly); } this.fly.visible = true; this.fly.position.set(w.x, w.y, w.z); this.fly.rotation.set(0, time * 26, Math.PI / 2); if (tool === 'staff') this.draw = 0; }
    else if (this.fly) this.fly.visible = false;
    if (w && tool === 'staff') tool = null;
    this.draw = damp(this.draw, tool === 'staff' ? 1 : 0, 14, dt); this.swing = Math.min(1, this.swing + dt / 0.26);
    const show = first || !!palm; for (const [k, g] of this.fp) if (k !== tool || !show) g.visible = false;
    if (!tool || !show) return;
    const fp = this.model(tool), out = tool === 'staff' ? this.draw : drawn; fp.visible = out > 0.04; if (!fp.visible) return;
    // the light in the weapon is its charge: it dims as it runs down, flickers at the end, and flares while a blade is building
    const P = s.player, left = tool === 'staff' ? (P.staff ?? 0) / STAFF_HITS : 1, low = left < 0.26 && Math.sin(time * 26) > 0.2 ? 0.45 : 1, lit = (0.35 + 0.65 * left) * low * (1 + 1.6 * charge);
    for (const l of fp.userData.lights as { m: THREE.MeshBasicMaterial; c: THREE.Color }[]) l.m.color.copy(l.c).multiplyScalar(lit);
    const thrown = tool === 'javelin' || tool === 'trident';
    if (palm) { if (fp.parent !== palm) palm.add(fp); fp.position.set(0, 0, -0.02); fp.rotation.set(thrown ? -Math.PI / 2 : -0.5, 0, 0); fp.scale.setScalar(0.85 * out); return; }
    if (fp.parent !== this.world) this.world.add(fp);
    if (tool !== 'staff') { // carried at the shoulder, point toward the aim, drawn back as the throw winds up
      const w = P.winding ? clamp(P.wind / 0.4, 0, 1) : 0;
      this.grip.set(0.3 + 0.05 * w, -0.2 + 0.08 * w - (1 - out) * 0.4, -0.52 + 0.2 * w); fp.position.copy(this.grip).applyQuaternion(cam.quaternion).add(cam.position); fp.quaternion.copy(cam.quaternion).multiply(Q.setFromEuler(E.set(thrown ? -1.3 : -0.35 + 0.7 * w, 0.06, thrown ? 0.04 : -0.35))); fp.scale.setScalar(0.62); return;
    }
    // held low across the body, then thrown through a wide arc that crosses the whole view
    const k = Math.sin(Math.PI * this.swing) * (this.swing < 1 ? 1 : 0), arc = (this.swing < 1 ? 1 - 2 * this.swing : 0) * this.side;
    this.grip.set(0.3 - 0.2 * k + 0.06 * charge, -0.28 + 0.14 * k + 0.12 * charge - (1 - out) * 0.5, -0.58 - 0.12 * k); fp.position.copy(this.grip).applyQuaternion(cam.quaternion).add(cam.position);
    fp.quaternion.copy(cam.quaternion).multiply(Q.setFromEuler(E.set(-0.45 - 0.7 * k + 0.5 * charge, 0.2 + arc * 1.2, 0.5 - arc * 1.9 - 0.5 * charge))); fp.scale.setScalar(0.62);
  }
  /** Take everything off the glove: it outlives the tier, and anything left on it shows up in the next one. */
  dispose() { for (const g of this.fp.values()) { g.removeFromParent(); g.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); }); } this.fp.clear(); }
}
const Q = new THREE.Quaternion(), E = new THREE.Euler();
