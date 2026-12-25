import { clamp, lerp, smooth } from '../../engine/math';
import type { DiscSim, Fighter } from './sim';

/** 🌪️ Storm convoy: a crosswind on a clock. It is called out, then leans on fighters and bends every disc in the air. */
export const GUST = { every: 9.5, warn: 1.8, blow: 2.8, drift: 1.55, curve: 13 } as const;
/** 🏙️ Falling tower: it drops, catches on the city, and every deck jolts. In the air you feel nothing. */
export const SLAM = { every: 10.5, warn: 2.1 } as const;

/** 🛰️ Low orbit: the station's gravity cuts out. Fighters slide, rivals cannot shield, and a raised shield holds your boots to the deck. */
export const FLOAT = { every: 11.5, warn: 1.9, hold: 3.8, slide: 0.2 } as const;
/** 🌋 Foundry: two of every deck's three lanes erupt. The third is lit cold; stand in it. */
export const VENT = { every: 9.5, warn: 2.1, burn: 1.2, lanes: 3 } as const;
export type TurbulenceKind = 'storm' | 'topple' | 'orbit' | 'foundry';

export class Turbulence {
  /** 0 = weight, 1 = none. */ float = 0; /** 1 while the vents burn. */ vent = 0; /** The lane, 0 to 2 across x, that stays cold. */ cold = 0; private burnt = new Set<number>();
  /** Signed strength of the crosswind along x, -1 to 1. */ wind = 0;
  /** Which way the next or current gust blows; 0 between gusts. */ windDir = 0;
  /** Seconds until the announced gust or slam lands, 0 when nothing is called. */ due = 0;
  /** Seconds since the last slam. */ sinceSlam = 0;
  private t = 3; private called = false;
  constructor(private sim: DiscSim, readonly kind: TurbulenceKind) { this.t = kind === 'storm' ? 3.5 : 4; }

  step(dt: number) { this.t += dt; if (this.kind === 'storm') this.stepStorm(dt); else if (this.kind === 'topple') this.stepTopple(dt); else if (this.kind === 'orbit') this.stepOrbit(); else this.stepFoundry(); }
  /** How much of a fighter's footing is left: 1 on the deck, a slide while weightless, and a raised shield is planted. */
  footing(f: Fighter) { return this.float > 0.05 && !f.shieldUp ? lerp(1, FLOAT.slide, this.float) : 1; }
  /** Where `f` stands across its deck: -1 below the cold lane, 0 in it, 1 past it. Drives the arrow the player gets. */
  coldSide(f: Fighter) { const p = this.sim.platforms[f.platform], w = (2 * p.r) / VENT.lanes, a = p.x - p.r + w * this.cold, x = f.x; return x < a - 0.12 ? -1 : x > a + w + 0.12 ? 1 : 0; }

  private stepOrbit() {
    const { every, warn, hold } = FLOAT, s = this.sim, k = this.t - every;
    if (k >= -warn && !this.called) { this.called = true; s.events.push({ type: 'floatWarn' }); }
    this.due = this.called && k < 0 ? -k : 0; if (k < 0) return;
    if (this.float === 0) s.events.push({ type: 'float' });
    this.float = Math.max(0.001, clamp(k / 0.35, 0, 1) * clamp((hold - k) / 0.4, 0, 1));
    // nothing to brace against: a rival's guard is down for as long as it lasts
    for (const f of s.fighters) if (!f.isPlayer && f.alive) { f.shieldUp = false; f.shieldLock = Math.max(f.shieldLock, 0.05); }
    if (k >= hold) { this.t = 0; this.called = false; this.float = 0; s.events.push({ type: 'floatEnd' }); }
  }

  private stepFoundry() {
    const { every, warn, burn } = VENT, s = this.sim, k = this.t - every;
    if (k >= -warn && !this.called) { this.called = true; const next = s.rng.int(0, VENT.lanes - 2); this.cold = next >= this.cold ? next + 1 : next; this.burnt.clear(); s.events.push({ type: 'ventWarn', lane: this.cold }); }
    this.due = this.called && k < 0 ? -k : 0; if (k < 0) return;
    if (this.vent === 0) { this.vent = 1; s.events.push({ type: 'vents' }); }
    for (const f of s.fighters) {
      if (this.burnt.has(f.id) || !f.alive || f.spawnT > 0 || f.falling || f.hop || this.coldSide(f) === 0) continue; this.burnt.add(f.id);
      if (f.isPlayer) s.damage(f, Math.round(14 * s.cfg.hazardMul), 0, 0, 'vents'); else { f.stagger = Math.max(f.stagger, f.arch.boss ? 0.8 : 1.7); f.shieldUp = false; }
      s.events.push({ type: 'ventHit', id: f.id, x: f.x, y: f.y, z: f.z });
    }
    if (k >= burn) { if (s.player.alive && !this.burnt.has(s.player.id)) s.award(80, 'Vent cleared'); this.t = 0; this.called = false; this.vent = 0; s.events.push({ type: 'ventsEnd' }); }
  }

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

/**
 * 🕳️ Street collapse. The road past an opened gate shakes, then falls away from the gate forward, and the edge chases the
 * player to a lit safe line at the next district. Outrun it for a bonus, step back through the gate and wait for a
 * hard-light bridge, or let it take you: you drop out of the sky into the same district, unhurt.
 */
export const PLUNGE = { shake: 1.6, chase: 5.5, down: 1.75, sky: 1.5, height: 62, rebuild: 2.4 } as const;
export class Plunge {
  phase: 'wait' | 'shake' | 'run' | 'gone' | 'down' | 'sky' | 'done' = 'wait'; t = 0;
  /** The stretch that falls: from `start`, just past the gate, to `safe`. The player walks toward smaller z. */ readonly start: number; readonly safe: number;
  /** Everything between `start` and here has fallen. */ front: number;
  /** 0 = open gap, 1 = hard-light bridge in place. */ bridge = 0;
  constructor(private sim: DiscSim, readonly into: number) { const all = sim.cfg.arena.districts!; this.start = this.front = all[into - 1].z - 15.8; this.safe = all[into].z + 14.6; }
  get active() { return this.phase === 'down' || this.phase === 'sky'; }
  /** The gate before the bad stretch is open and the player has not crossed it yet. */
  get ahead() { return this.phase === 'wait' && this.sim.wave === this.into && this.sim.approaching; }
  /** Metres left to the safe line. */ get left() { return Math.max(0, this.sim.player.z - this.safe); }
  private over(z: number) { return z < this.start - 0.25 && z > this.front + 0.2; }
  /** True while the drop has the player, so nothing else should move them. */
  step(dt: number): boolean {
    const s = this.sim, P = s.player, all = s.cfg.arena.districts;
    if (this.phase === 'done' || !all) { this.bridge = Math.min(1, this.bridge + dt / 0.6); return false; }
    if (this.phase === 'wait') {
      if (this.ahead && P.alive && P.z < this.start - 1) { this.phase = 'shake'; this.t = 0; s.events.push({ type: 'quake' }); }
      return false;
    }
    this.t += dt;
    if (this.phase === 'shake' || this.phase === 'run' || this.phase === 'gone') {
      if (this.phase === 'shake') { if (this.t < PLUNGE.shake) return false; this.phase = 'run'; this.t = 0; s.events.push({ type: 'collapse' }); }
      if (this.phase === 'run') {
        this.front = Math.max(this.safe, this.front - (PLUNGE.chase + clamp(s.cfg.hazardMul - 1, -0.5, 0.5)) * dt);
        if (this.front <= this.safe) { this.phase = 'gone'; this.t = 0; s.events.push({ type: 'gap', ahead: P.z <= this.safe }); }
      }
      // feet off the ground, there is nothing to fall through yet
      if (this.over(P.z) && P.alive && P.jumpT <= 0 && !P.hop) {
        this.phase = 'down'; this.t = 0; P.falling = true; P.fallT = 0.001; P.hop = null; P.jumpT = P.dodgeT = 0; P.vault = false; P.winding = P.shieldUp = false; P.vx = P.vz = P.kx = P.kz = 0;
        s.events.push({ type: 'plunge', x: P.x, z: P.z }); return true;
      }
      if (this.phase !== 'gone' && P.z <= this.safe) { this.phase = 'done'; this.front = this.safe; P.shield = P.maxShield; s.award(400, 'Outran the collapse'); s.events.push({ type: 'outran', x: P.x, z: P.z }); return false; }
      if (this.phase === 'gone' && this.t > PLUNGE.rebuild) { this.phase = 'done'; s.events.push({ type: 'bridge' }); }
      return false;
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
