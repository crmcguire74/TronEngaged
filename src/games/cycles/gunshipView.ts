import * as THREE from 'three';
import { coachwork } from '../../engine/finish';
import { clamp, damp, smooth, wrapAngle } from '../../engine/math';
import type { Ctx } from '../../app/context';
import { strafeFront, type Strafe } from './gunship';

const SEGS = 48;
/** The gunship, the lanes it marks, and the two cannon beams that walk down each of them. */
export class GunshipView {
  private readonly ship = new THREE.Group(); private readonly lanes: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; beams: THREE.Mesh[] }[]; private seen = -1;
  private readonly a = new THREE.Vector3(); private readonly b = new THREE.Vector3(); private readonly up = new THREE.Vector3(0, 1, 0); private readonly eye = new THREE.Vector3(); private bank = 0; private shot = 0;
  constructor(private readonly ctx: Ctx, world: THREE.Object3D, private readonly height: number) {
    const hull = ctx.assets.instance('gunship').root; coachwork(hull, new THREE.Color(0xff8a3c), 1, 1.6); this.ship.add(hull); this.ship.visible = false; world.add(this.ship);
    const beamMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.75, 0.18), transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending });
    this.lanes = [0, 1].map(() => {
      const g = new THREE.BufferGeometry(), uv = new Float32Array((SEGS + 1) * 4), idx: number[] = []; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SEGS + 1) * 6), 3));
      for (let i = 0; i <= SEGS; i++) { uv.set([i / SEGS, -1, i / SEGS, 1], i * 4); if (i < SEGS) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
      const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: { value: 0 }, uWarn: { value: 1 }, uFire: { value: 1 }, uBurn: { value: 1 }, uLen: { value: 50 } },
        vertexShader: 'varying vec2 p; void main(){ p = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: `varying vec2 p; uniform float uT, uWarn, uFire, uBurn, uLen;
          float n(vec2 q){ return fract(sin(dot(floor(q), vec2(12.99, 78.23))) * 43758.5); }
          void main(){ float heat = uT - uWarn - p.x * uFire, k = clamp(uT / uWarn, 0., 1.), edge = smoothstep(.9, .94, abs(p.y));
            float chev = step(.55, fract(p.x * uLen * .16 - abs(p.y) * .5 - uT * 1.6)); vec3 c = vec3(1.7, .1, .05); float a = max(edge * .95, (.14 + .42 * chev) * (.45 + .55 * k)) * (heat < 0. ? 1. : 0.);
            if (heat >= 0.) { float h = 1. - clamp(heat / uBurn, 0., 1.), grit = n(vec2(p.x * uLen * 5., p.y * 14.)), core = 1. - smoothstep(.0, .75, abs(p.y)); c = mix(vec3(1.5, .1, .02), vec3(2.4, 1.1, .35), h * h * (.35 + .65 * core)); a = h > 0. ? h * (.25 + .4 * core) * (.35 + .65 * grit) + edge * .8 * h : 0.; }
            if (a < .01) discard; gl_FragColor = vec4(c, min(a, .95)); }` });
      const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 3; world.add(mesh);
      const beams = [-1, 1].map(() => { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.28, 1, 8, 1, true).translate(0, 0.5, 0), beamMat.clone()); b.visible = false; b.frustumCulled = false; world.add(b); return b; });
      return { mesh, beams };
    });
  }
  /** Colour the strip on the ground from the run's own path, so it follows bends and banking exactly. */
  private lay(s: Strafe) {
    this.lanes.forEach((l, i) => {
      l.mesh.visible = i < s.lanes.length; if (!l.mesh.visible) return; const p = l.mesh.geometry.attributes.position as THREE.BufferAttribute;
      for (let k = 0; k <= SEGS; k++) for (const e of [0, 1]) { s.path(k / SEGS, s.lanes[i] + (e ? s.hw : -s.hw), this.a); p.setXYZ(k * 2 + e, this.a.x, this.a.y + 0.12, this.a.z); }
      p.needsUpdate = true; const u = l.mesh.material.uniforms; u.uWarn.value = s.warn; u.uFire.value = s.fire; u.uBurn.value = s.burn; u.uLen.value = s.len;
    });
  }
  update(s: Strafe | null, dt: number) {
    const { vfx, audio } = this.ctx; this.ctx.engine.camera.getWorldPosition(this.eye);
    if (!s) { for (const l of this.lanes) { l.mesh.visible = false; for (const b of l.beams) b.visible = false; } if (this.ship.visible) { this.ship.position.addScaledVector(this.b, 90 * dt); this.ship.position.y += 34 * dt; if ((this.shot += dt) > 3) this.ship.visible = false; } return; }
    if (s.id !== this.seen) { this.seen = s.id; this.lay(s); this.ship.visible = true; this.shot = 0; }
    // in over the far end while the lanes are marked, down the lane as it fires, then away over the riders' heads
    const front = strafeFront(s), firing = s.t >= s.warn && front < 1, u = s.t < s.warn ? -0.5 + 0.35 * smooth(s.t / s.warn) : -0.15 + 0.7 * front + Math.max(0, s.t - s.warn - s.fire) * 0.9;
    const mid = s.lanes.reduce((x, l) => x + l, 0) / s.lanes.length, c = clamp(u, 0, 1); s.path(Math.min(c, 0.97), mid, this.a); s.path(Math.min(c, 0.97) + 0.03, mid, this.b); this.b.sub(this.a).setY(0).normalize();
    this.a.addScaledVector(this.b, (u - Math.min(c, 0.97)) * s.len); this.a.y += this.height * (1 + 0.5 * (1 - smooth(clamp(s.t / s.warn, 0, 1))));
    const jump = this.shot === 0 && s.t < 0.05; this.shot = 0.001; if (jump) this.ship.position.copy(this.a); else this.ship.position.lerp(this.a, 1 - Math.exp(-14 * dt));
    const yaw = Math.atan2(this.b.x, this.b.z), turn = wrapAngle(yaw - this.ship.rotation.y); this.bank = damp(this.bank, clamp(turn, -0.4, 0.4), 4, dt); this.ship.rotation.set(firing ? 0.16 : 0.05, yaw, -this.bank, 'YXZ');
    this.lanes.forEach((l, i) => {
      l.mesh.material.uniforms.uT.value = s.t; const on = firing && i < s.lanes.length;
      l.beams.forEach((b, k) => {
        b.visible = on; if (!on) return; const side = k ? 1 : -1; s.path(front, s.lanes[i] + side * s.hw * 0.45 * Math.sin(s.t * 40 + k), this.a); const near = this.a.distanceTo(this.eye); if (near > 7 && Math.random() < 0.6) vfx.sparks(this.a.x, this.a.y + 0.2, this.a.z, 0xffa040, 9, 10, 0.4, { x: 0, y: 1.4, z: 0 });
        b.position.copy(this.a); const from = this.a.clone().negate().add(this.ship.localToWorld(new THREE.Vector3(side * 2.4, -0.6, 3))); b.scale.set(1, from.length(), 1);
        // a beam passing close to the eye thins out instead of filling the view with white
        const along = clamp(this.eye.clone().sub(this.a).dot(from) / from.lengthSq(), 0, 1), gap = this.eye.distanceTo(this.a.clone().addScaledVector(from, along)); (b.material as THREE.MeshBasicMaterial).opacity = 0.85 * clamp((gap - 1.5) / 9, 0.05, 1); b.quaternion.setFromUnitVectors(this.up, from.normalize());
      });
    });
    if (firing && Math.random() < dt * 16) { s.path(front, mid, this.a); audio.sfx('explosion', { x: this.a.x, y: this.a.y, z: this.a.z }, 1.6); }
  }
}

/** Sound, light and words for a strafing run. Returns true when the event was one of its own. */
export function strafeEvent(ctx: Ctx, e: any, dodge: string): boolean {
  const { hud, audio, vfx, xr, input, engine } = ctx;
  switch (e.type) {
    case 'strafeWarn': hud.toast(`GUNSHIP · ${dodge}`, 'danger'); audio.sfx('warn'); audio.sfx('tellHoming'); xr.pulse('both', 0.4, 120); return true;
    case 'strafeFire': audio.sfx('lanceFire'); engine.addShake(0.35); xr.pulse('both', 0.5, 350); input.rumble(0.5, 0.3, 350); return true;
    case 'strafeHit': if (!e.player) vfx.sparks(e.x, e.y + 0.8, e.z, 0xffa040, 60, 14, 0.6); vfx.ring(e.x, e.y + 0.3, e.z, 0xff5020, 0.5, 6, 0.4); audio.sfx('ram', e.player ? undefined : e); if (e.player) { hud.toast('CANNON HIT', 'danger'); hud.flash('hurt'); engine.hurt(0.8, e); xr.pulse('both', 1, 220); input.rumble(1, 0.8, 240); } return true;
    case 'strafeClear': hud.toast('STRAFE DODGED · BOOST +', 'good'); audio.sfx('power'); xr.pulse('both', 0.4, 90); return true;
    default: return false;
  }
}
