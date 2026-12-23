import { clamp, smooth } from '../../engine/math';
import type { DiscSim } from './sim';

/** 🌪️ Storm convoy: a crosswind on a clock. It is called out, then leans on fighters and bends every disc in the air. */
export const GUST = { every: 9.5, warn: 1.8, blow: 2.8, drift: 1.55, curve: 13 } as const;
/** 🏙️ Falling tower: it drops, catches on the city, and every deck jolts. In the air you feel nothing. */
export const SLAM = { every: 10.5, warn: 2.1 } as const;

export class Turbulence {
  /** Signed strength of the crosswind along x, -1 to 1. */ wind = 0;
  /** Which way the next or current gust blows; 0 between gusts. */ windDir = 0;
  /** Seconds until the announced gust or slam lands, 0 when nothing is called. */ due = 0;
  /** Seconds since the last slam. */ sinceSlam = 0;
  private t = 3; private called = false;
  constructor(private sim: DiscSim, private kind: 'storm' | 'topple') { this.t = kind === 'storm' ? 3.5 : 4; }

  step(dt: number) { this.t += dt; if (this.kind === 'storm') this.stepStorm(dt); else this.stepTopple(dt); }

  private stepStorm(dt: number) {
    const { every, warn, blow, drift, curve } = GUST, s = this.sim, k = this.t - every;
    if (k >= -warn && !this.called) { this.called = true; this.windDir = s.rng.chance(0.5) ? 1 : -1; s.events.push({ type: 'gustWarn', dir: this.windDir }); }
    this.due = this.called && k < 0 ? -k : 0; if (k < 0) return;
    if (this.wind === 0) s.events.push({ type: 'gust', dir: this.windDir });
    const u = clamp(k / blow, 0, 1); this.wind = this.windDir * Math.max(0.001, smooth(clamp(u / 0.25, 0, 1)) * smooth(clamp((1 - u) / 0.25, 0, 1)));
    for (const f of s.fighters) {
      if (!f.alive || f.spawnT > 0 || f.falling || f.hop) continue;
      // a raised shield is planted into the deck; feet off the ground, the wind has you
      f.x += this.wind * drift * (f.shieldUp ? 0.12 : f.jumpT > 0 ? 1.7 : 1) * dt;
    }
    for (const d of s.discs) if (d.state === 'flying') {
      // turned, not sped up: the throw keeps its pace and arrives somewhere else
      const v = Math.hypot(d.vx, d.vy, d.vz) || 1; d.vx += this.wind * curve * dt; const n = v / (Math.hypot(d.vx, d.vy, d.vz) || 1); d.vx *= n; d.vy *= n; d.vz *= n;
    }
    if (u >= 1) { this.t = 0; this.called = false; this.wind = this.windDir = 0; s.events.push({ type: 'gustEnd' }); }
  }

  private stepTopple(dt: number) {
    const { every, warn } = SLAM, s = this.sim, k = this.t - every; this.sinceSlam += dt;
    if (k >= -warn && !this.called) { this.called = true; s.events.push({ type: 'slamWarn' }); }
    this.due = this.called ? Math.max(0, -k) : 0; if (k < 0) return;
    this.t = 0; this.called = false; this.due = 0; this.sinceSlam = 0; s.events.push({ type: 'slam' });
    for (const f of s.fighters) {
      if (!f.alive || f.spawnT > 0 || f.falling) continue;
      if (f.hop || f.jumpT > 0) { if (f.isPlayer) s.award(80, 'Slam cleared'); continue; }
      if (f.isPlayer) { s.damage(f, Math.round(10 * s.cfg.hazardMul), 0, 0, 'slam'); f.stagger = Math.max(f.stagger, 0.35); }
      else { f.stagger = Math.max(f.stagger, 1.7); f.shieldUp = false; }
      s.events.push({ type: 'slamHit', id: f.id, x: f.x, y: f.y, z: f.z });
    }
  }
}

/** 🕳️ Street collapse: the road shakes, gives way, and the player drops out of the sky into the next district. */
export const PLUNGE = { shake: 1.35, down: 1.75, sky: 1.5, height: 62 } as const;
export class Plunge {
  phase: 'wait' | 'shake' | 'down' | 'sky' | 'done' = 'wait'; t = 0;
  constructor(private sim: DiscSim, readonly into: number) {}
  get active() { return this.phase === 'down' || this.phase === 'sky'; }
  /** True while the drop has the player, so nothing else should move them. */
  step(dt: number): boolean {
    const s = this.sim, P = s.player, all = s.cfg.arena.districts;
    if (this.phase === 'done' || !all) return false;
    if (this.phase === 'wait') {
      if (s.wave === this.into && s.approaching && P.alive && P.z < all[this.into - 1].z - 16.5) { this.phase = 'shake'; this.t = 0; s.events.push({ type: 'quake' }); }
      return false;
    }
    this.t += dt;
    if (this.phase === 'shake') {
      if (this.t < PLUNGE.shake) return false;
      this.phase = 'down'; this.t = 0; P.falling = true; P.fallT = 0.001; P.hop = null; P.jumpT = P.dodgeT = 0; P.vault = false; P.winding = P.shieldUp = false; P.vx = P.vz = P.kx = P.kz = 0;
      s.events.push({ type: 'plunge', x: P.x, z: P.z }); return true;
    }
    P.px = P.x; P.py = P.y; P.pz = P.z; P.invuln = Math.max(P.invuln, 0.3);
    if (this.phase === 'down') {
      P.fallT = this.t; P.y -= Math.min(30, 4 + 26 * this.t) * dt; if (this.t < PLUNGE.down) return true;
      this.phase = 'sky'; this.t = 0; P.fallT = 0; const spot = this.landing(all[this.into].z); P.x = P.px = spot.x; P.z = P.pz = spot.z; P.y = P.py = PLUNGE.height;
      s.events.push({ type: 'plungeSky' }); return true;
    }
    const u = clamp(this.t / PLUNGE.sky, 0, 1); P.y = PLUNGE.height * (1 - u ** 1.35); if (u < 1) return true;
    this.phase = 'done'; P.y = P.py = 0; P.falling = false; P.fallT = 0; P.invuln = Math.max(P.invuln, 1.4); s.events.push({ type: 'plungeLand', x: P.x, z: P.z }); return false;
  }
  /** The clearest spot in the middle of the next district. */
  private landing(z: number) {
    const solid = this.sim.barriers.filter((b) => b.alive && b.def.street !== 'gate'); let best = { x: 0, z: z + 13 }, room = -1;
    for (const dz of [13, 11, 9, 6]) for (const x of [0, 3, -3, 6, -6]) {
      const d = Math.min(...solid.map((b) => Math.hypot(Math.max(0, Math.abs(b.x - x) - Math.max(b.def.hx, b.def.hz)), Math.max(0, Math.abs(b.z - z - dz) - Math.max(b.def.hx, b.def.hz)))), 4) - Math.abs(x) * 0.05; if (d > room) { room = d; best = { x, z: z + dz }; }
    }
    return best;
  }
}
