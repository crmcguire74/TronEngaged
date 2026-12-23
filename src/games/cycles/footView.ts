import * as THREE from 'three';
import type { Actions } from '../../input/input';
import { angleLerp, clamp, damp, smooth, wrapAngle } from '../../engine/math';
import type { Ctx } from '../../app/context';
import { GET_UP } from './onFoot';
import type { FallenRider } from './recovery';

const EYE = 1.68;
/** The view and prompts while the player is off the bike: their own eyes or a camera at their shoulder, free to look round. */
export class FootView {
  private yaw = 0; private pitch = 0; private rest = 9; private bob = 0; private faced = false; private on = false; private dark = false;
  private readonly pos = new THREE.Vector3(); private readonly off = new THREE.Vector3(); private readonly beacon = new THREE.Group(); private readonly ring: THREE.Mesh;
  constructor(private readonly ctx: Ctx, world: THREE.Object3D, color: number) {
    const mat = (o: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.6), transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 30, 10, 1, true).translate(0, 17, 0), mat(0.4)); this.ring = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.05, 6, 40).rotateX(Math.PI / 2), mat(0.9));
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.8, 4).rotateX(Math.PI), mat(0.95)); arrow.position.y = 2.6; this.beacon.add(beam, this.ring, arrow); this.beacon.visible = false; world.add(this.beacon);
  }
  /** World heading the player is looking along, for the simulation to steer by. */
  get look() { return this.ctx.xr.presenting ? this.ctx.xr.headYaw() : this.yaw; }
  start(heading: number, x: number, y: number, z: number) {
    this.on = true; this.yaw = heading; this.pitch = 0; this.rest = 9; this.faced = false; this.pos.set(x, y, z); this.beacon.visible = true; if (!this.ctx.xr.presenting) this.ctx.input.setPointerLock(true);
  }
  /** Back in the saddle, or out of the round. */
  end() {
    if (!this.on) return; this.on = false; this.beacon.visible = false; this.ctx.input.setPointerLock(false); if (this.dark) { this.dark = false; this.ctx.engine.fadeTo(0, 5); }
  }
  view(f: FallenRider, bike: { x: number; y: number; z: number }, first: boolean, a: Actions, dt: number, offset: THREE.Vector3) {
    const w = f.walk!, { engine, xr, settings } = this.ctx, cam = engine.camera, calm = engine.reducedMotion, t = engine.elapsed;
    this.pos.x = damp(this.pos.x, f.x, 45, dt); this.pos.y = damp(this.pos.y, f.y, 30, dt); this.pos.z = damp(this.pos.z, f.z, 45, dt);
    this.beacon.position.set(bike.x, bike.y, bike.z); this.beacon.children[2].position.y = 2.6 + 0.2 * Math.sin(t * 5); this.beacon.children[2].rotation.y = t * 2; this.ring.position.y = 0.1 + 0.5 * (0.5 + 0.5 * Math.sin(t * 4));
    const home = Math.atan2(bike.x - f.x, bike.z - f.z), rising = f.age < GET_UP; if (rising && f.age < 0.3) this.faced = false;
    // down: the eye drops to the floor with the body, then rises as it gets up
    const low = rising && !calm ? smooth(clamp((f.age - 0.3) / 0.3, 0, 1)) * (1 - smooth(clamp((f.age - 0.78) / 0.46, 0, 1))) : 0;
    if (xr.presenting) {
      const rig = engine.rig, dark = first && ((f.age > 0.72 && f.age < 0.92) || f.mount > 0.1);
      if (dark !== this.dark) { this.dark = dark; engine.fadeTo(dark ? 1 : 0, dark ? 12 : 5); }
      // the turn to face the bike happens in the blink, never as a swing of the whole world
      if (!this.faced && f.age > 0.86) { this.faced = true; xr.turn(wrapAngle(home - xr.headYaw())); }
      const fx = Math.sin(rig.rotation.y + Math.PI), fz = Math.cos(rig.rotation.y + Math.PI), back = first ? 0 : 4.8;
      this.off.copy(offset).applyQuaternion(rig.quaternion);
      rig.position.set(this.pos.x - fx * back - this.off.x, this.pos.y + (first ? EYE - 0.75 * low + w.lift * (calm ? 0 : 0.6) : 2.7) + settings.vr.height - offset.y, this.pos.z - fz * back - this.off.z);
      xr.showHands = true; xr.update(dt, true); engine.vignetteAmount = settings.vr.vignette * (rising || f.flip > 0 ? 0.95 : w.moving ? 0.45 : 0); return;
    }
    const looked = Math.abs(a.lookX) + Math.abs(a.lookY) > 1e-4; this.rest = looked ? 0 : this.rest + dt; this.yaw -= a.lookX; this.pitch = clamp(this.pitch - a.lookY, -1.1, 0.9);
    // with the mouse or stick left alone the view swings round to the bike, so "forward" always leads home
    if (this.rest > 1.1 && f.age > 0.75) { this.yaw = angleLerp(this.yaw, home, 1 - Math.exp(-(f.age < 1.6 ? 6 : 2.2) * dt)); this.pitch = damp(this.pitch, 0, 3, dt); }
    this.bob += w.moving && f.flip <= 0 && !rising ? dt * 11 : 0; const cp = Math.cos(this.pitch), fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    if (first) {
      const u = clamp(f.age / 0.62, 0, 1), spin = calm ? 0 : rising ? Math.sin(Math.PI * u) : 0, tuck = calm ? 0 : Math.sin(Math.PI * f.flip);
      const pitch = this.pitch - 0.75 * spin - 0.35 * low - 0.5 * tuck, c = Math.cos(pitch);
      cam.position.set(this.pos.x, this.pos.y + EYE - 1.15 * low - 0.35 * tuck + w.lift * 0.7 + (calm ? 0 : 0.045 * Math.sin(this.bob)), this.pos.z); void cp;
      cam.lookAt(cam.position.x + fx * c * 10, cam.position.y + Math.sin(pitch) * 10, cam.position.z + fz * c * 10); if (!calm) cam.rotateZ(0.55 * spin * w.vx * 0.05 + 0.5 * low * 0.4);
    } else {
      cam.position.set(this.pos.x - fx * cp * 5, this.pos.y + 2.3 - Math.sin(this.pitch) * 4, this.pos.z - fz * cp * 5); cam.position.y = Math.max(cam.position.y, this.pos.y + 0.5); cam.lookAt(this.pos.x + fx * 4, this.pos.y + 1.35 + Math.sin(this.pitch) * 4, this.pos.z + fz * 4);
    }
    const fov = first ? 82 : 70; if (Math.abs(cam.fov - fov) > 0.1) { cam.fov = damp(cam.fov, fov, 8, dt); cam.updateProjectionMatrix(); }
  }
  /** One line: what to do, or which side a bike is coming from. */
  hint(f: FallenRider, bikes: readonly { x: number; z: number; px: number; pz: number }[], device: string) {
    const { settings, xr } = this.ctx, key = (n: string) => settings.bindings[n].replace(/^Key/, '').toUpperCase(), dodge = device === 'xr' ? xr.labels.jump : device === 'pad' ? 'A' : key('jump');
    if (f.mount > 0) return 'MOUNTING'; if (f.age < GET_UP) return f.walk!.hits ? 'KNOCKED DOWN · ONE MORE HIT ENDS IT' : 'THROWN CLEAR · GET BACK TO YOUR CYCLE';
    for (const b of bikes) {
      const vx = (b.x - b.px) * 120, vz = (b.z - b.pz) * 120, v2 = vx * vx + vz * vz; if (v2 < 16) continue;
      const dx = f.x - b.x, dz = f.z - b.z, when = (dx * vx + dz * vz) / v2; if (when <= 0 || when > 1.3 || Math.hypot(dx - vx * when, dz - vz * when) > 2.2) continue;
      const a = wrapAngle(Math.atan2(-dx, -dz) - this.look), side = Math.abs(a) < 0.6 ? 'AHEAD' : Math.abs(a) > 2.4 ? 'BEHIND' : a > 0 ? 'LEFT' : 'RIGHT'; return `CYCLE ${side} · ${dodge} TO DODGE`;
    }
    return `${device === 'kbm' ? [key('moveUp'), key('moveLeft'), key('moveDown'), key('moveRight')].join('') : 'STICK'} RUN · ${dodge} DODGE · CYCLE ${Math.round(f.offset)} m`;
  }
}

/** What happens to a rider on foot, seen and heard. Returns true when the event was one of these. */
export function footEvent(ctx: Ctx, foot: FootView, e: any, color: number, heading: number): boolean {
  const { hud, audio, vfx, xr, input, engine } = ctx, y = e.y ?? 0;
  switch (e.type) {
    case 'spill':
      foot.start(heading, e.x, y, e.z); vfx.sparks(e.x, y + 0.8, e.z, color, 70, 13, 0.7); vfx.ring(e.x, y + 0.2, e.z, 0xffffff, 0.5, 7, 0.4); audio.sfx('crash'); audio.sfx('grunt'); engine.addShake(0.7); engine.hurt(0.7); hud.flash('hurt'); xr.pulse('both', 1, 260); input.rumble(1, 0.8, 260);
      hud.toast(e.left === undefined ? 'THROWN CLEAR · RUN BACK TO YOUR CYCLE' : e.left > 0 ? `THROWN CLEAR · ${e.left} MORE CRASH${e.left > 1 ? 'ES' : ''} BEFORE YOU DEREZ` : 'THROWN CLEAR · NEXT CRASH IS FINAL', 'danger'); return true;
    case 'footDodge': hud.toast('CLEAN DODGE · BOOST +', 'score'); audio.sfx('nearMiss'); xr.pulse('both', 0.5, 90); return true;
    case 'footHit': vfx.sparks(e.x, y + 1, e.z, 0xff5a30, 50, 10, 0.5); audio.sfx('hit'); audio.sfx('grunt'); hud.flash('hurt'); engine.hurt(1); hud.toast('KNOCKED DOWN · NEXT HIT MAY END IT', 'danger'); xr.pulse('both', 1, 300); input.rumble(1, 1, 300); return true;
    default: return false;
  }
}
