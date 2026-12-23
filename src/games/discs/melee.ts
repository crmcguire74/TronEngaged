import { clamp } from '../../engine/math';
import type { DiscSim, Fighter } from './sim';

/**
 * Close combat and found weapons.
 *
 * One weapon is in the hand at a time, and it stays there until it is spent or put away.
 * Streets: a light staff stands at the first and the last district. Walking over it draws it; a swing hits everything in
 * front of you and turns discs back at whoever threw them, and a charged swing sends a blade of light down the street.
 * Each hit costs a charge. At zero the staff goes out and the discs come back.
 * Decks: drop pods land on your side with a few throws of a different weapon, which replaces the disc until used up.
 */
export interface Rack { x: number; z: number; /** seconds until it refills; 0 = ready */ wait: number }
export type ArmsKind = 'javelin' | 'cleaver' | 'trident';
export interface Pod { id: number; kind: ArmsKind; platform: number; ox: number; oz: number; x: number; y: number; z: number; /** seconds since it was dropped */ age: number }
export const STAFF_HITS = 12, WAVE_COST = 2, SWING_REACH = 3, STRIKE_WINDUP = 0.62, STRIKE_REACH = 2.9;
export const ARMS: Readonly<Record<ArmsKind, { name: string; ammo: number; note: string }>> = {
  javelin: { name: 'JAVELIN', ammo: 4, note: 'STRAIGHT THROUGH SHIELDS' },
  cleaver: { name: 'CLEAVER', ammo: 3, note: 'HEAVY HIT · CUTS COVER' },
  trident: { name: 'TRIDENT', ammo: 3, note: 'THREE BLADES A THROW' },
};
const KINDS: readonly ArmsKind[] = ['javelin', 'trident', 'cleaver'];

export class Melee {
  readonly racks: Rack[]; pods: Pod[] = [];
  private podT = 7; private podN = 0;
  constructor(private sim: DiscSim) { this.racks = (sim.cfg.arena.racks ?? []).map((r) => ({ ...r, wait: 0 })); }

  step(dt: number) {
    const s = this.sim, P = s.player;
    for (const r of this.racks) {
      r.wait = Math.max(0, r.wait - dt);
      if (r.wait > 0 || P.staff || Math.hypot(P.x - r.x, P.z - r.z) > 1.6) continue;
      P.staff = STAFF_HITS; P.staffOut = true; r.wait = 45;
      s.events.push({ type: 'staff', x: r.x, y: 1, z: r.z });
    }
    for (const f of s.fighters) {
      if (!f.alive) continue;
      f.swingCd = Math.max(0, (f.swingCd ?? 0) - dt); f.swingT = Math.max(0, (f.swingT ?? 0) - dt);
      if (f.strike) {
        if (f.stagger > 0) { f.strike = 0; continue; }
        f.strike -= dt; if (f.strike <= 0) { f.strike = 0; this.land(f); }
      }
    }
    if (s.cfg.modifiers.includes('armory')) this.stepPods(dt);
  }

  /** The player's swing. Lands at once: the blade is already moving when the button or the hand says so. */
  swing(P: Fighter): boolean {
    const s = this.sim;
    if (!P.staff || (P.swingCd ?? 0) > 0 || P.stagger > 0 || P.hop || P.falling) return false;
    P.combo = s.time - (P.lastSwing ?? -9) < 0.95 ? ((P.combo ?? 0) + 1) % 3 : 0; P.lastSwing = s.time;
    const heavy = P.combo === 2; P.swingCd = heavy ? 0.55 : 0.34; P.swingT = 0.24;
    s.events.push({ type: 'swing', id: P.id, combo: P.combo });
    const h = Math.hypot(P.ax, P.az) || 1, fx = P.ax / h, fz = P.az / h; let landed = false;
    for (const f of s.fighters) {
      if (f.team !== 1 || !f.alive || f.spawnT > 0) continue;
      const dx = f.x - P.x, dz = f.z - P.z, d = Math.hypot(dx, dz); if (d > SWING_REACH || (d > 0.9 && (dx * fx + dz * fz) / d < 0.25)) continue;
      const nx = dx / (d || 1), nz = dz / (d || 1); landed = true;
      if (f.shieldUp && !heavy) { f.shield -= 34; s.events.push({ type: 'block', id: f.id, x: f.x - nx * 0.6, y: 1.2, z: f.z - nz * 0.6 }); if (f.shield <= 0) s.crackShield(f); continue; }
      s.events.push({ type: 'hit', id: f.id, by: P.id, x: f.x - nx * 0.4, y: 1.25, z: f.z - nz * 0.4, dx: nx, dz: nz, bounces: 0, parried: false });
      s.stats.hits++; s.stats.throws++; s.award(heavy ? 90 : 50, heavy ? 'Staff finisher' : 'Staff strike'); s.ordnance.charge(0.1);
      s.damage(f, heavy ? 46 : 27, nx * (heavy ? 13 : 6), nz * (heavy ? 13 : 6), 'staff');
    }
    for (const d of s.discs) {
      if (d.team !== 1 || d.state !== 'flying' || Math.hypot(d.x - P.x, d.z - P.z) > 2.8) continue;
      const o = s.fighter(d.owner), sp = Math.hypot(d.vx, d.vy, d.vz) * 1.25; if (!o) continue;
      const tx = o.x - d.x, ty = o.y + 1.2 - d.y, tz = o.z - d.z, l = Math.hypot(tx, ty, tz) || 1;
      Object.assign(d, { vx: tx / l * sp, vy: ty / l * sp, vz: tz / l * sp, team: 0, parried: true, bounces: 0, age: 0, homing: 0 }); d.hit.clear(); landed = true;
      s.events.push({ type: 'deflect', id: P.id, x: d.x, y: d.y, z: d.z }); s.award(80, 'Disc batted back');
    }
    if (landed) this.spend(P, 1);
    return true;
  }
  private spend(P: Fighter, n: number) { P.staff = Math.max(0, (P.staff ?? 0) - n); if (!P.staff) { P.staffOut = false; this.sim.events.push({ type: 'staffSpent' }); } }
  /** Swap between the staff and the discs. The staff keeps its charge on your back. */
  stow() { const P = this.sim.player; if (!P.staff || P.winding) return; P.staffOut = !P.staffOut; this.sim.events.push({ type: 'staffStow', out: P.staffOut }); }
  /** A charged swing: a crescent of light that flies straight down the aim line, through shields. */
  wave(P: Fighter): boolean {
    const s = this.sim, like = s.disc(P.discIds[0]);
    if (!P.staff || !P.staffOut || !like || (P.swingCd ?? 0) > 0 || P.stagger > 0 || P.hop || P.falling) return false;
    P.swingCd = 0.6; P.swingT = 0.24; P.combo = 2; P.lastSwing = s.time; const v = 34;
    s.discs.push({ ...like, id: s.newId(), hit: new Set(), temp: true, dead: false, rail: false, amped: false, parried: false, state: 'flying', team: 0, bounces: 0, age: 0, homing: 0, target: 0, weapon: 'lance', arms: 'wave', light: 1.25,
      x: P.x + P.ax * 0.9, y: P.y + 1.25, z: P.z + P.az * 0.9, px: P.x, py: P.y + 1.25, pz: P.z, vx: P.ax * v, vy: P.ay * v, vz: P.az * v });
    s.stats.throws++; const w = s.discs[s.discs.length - 1]; s.events.push({ type: 'swing', id: P.id, combo: 2 }, { type: 'split', id: P.id, discs: [w.id], x: w.x, y: w.y, z: w.z }, { type: 'staffWave' }); this.spend(P, WAVE_COST); return true;
  }

  /** A duelist's blow, at the end of its wind-up. Step out of reach, dodge through it, block it, or parry it late. */
  private land(f: Fighter) {
    const s = this.sim, P = s.player, dx = P.x - f.x, dz = P.z - f.z, d = Math.hypot(dx, dz) || 1, nx = dx / d, nz = dz / d;
    f.swingT = 0.24; f.swingCd = 1.25; s.events.push({ type: 'swing', id: f.id, combo: 1 });
    if (d > STRIKE_REACH || P.falling || P.y > 1.2) return;
    if (P.invuln > 0) { s.events.push({ type: 'evade', id: P.id }); return; }
    if (P.shieldUp && -(nx * P.ax + nz * P.az) > 0.3) {
      const at = { x: P.x - nx * 0.7, y: 1.3, z: P.z - nz * 0.7 };
      if (P.shieldT < 0.24) { f.stagger = 1.7; s.stats.parries++; s.award(150, 'Staff parry'); s.events.push({ type: 'parry', id: P.id, ...at }); }
      else { P.shield -= 24; s.events.push({ type: 'block', id: P.id, ...at }); if (P.shield <= 0) s.crackShield(P); }
      return;
    }
    s.events.push({ type: 'hit', id: P.id, by: f.id, x: P.x, y: 1.2, z: P.z, dx: nx, dz: nz, bounces: 0, parried: false });
    s.damage(P, Math.round(17 * (s.cfg.enemyDmgMul ?? 1)), nx * 7, nz * 7, 'staff');
  }

  private stepPods(dt: number) {
    const s = this.sim, P = s.player;
    for (const p of this.pods) {
      const q = s.platforms[p.platform]; p.x = q.x + p.ox; p.y = q.y; p.z = q.z + p.oz; p.age += dt;
      if (p.age < 0.8 || P.hop || P.falling || Math.hypot(P.x - p.x, P.z - p.z) > 1.5 || Math.abs(P.y - p.y) > 1.6) continue;
      p.age = 99; P.arms = { kind: p.kind, ammo: ARMS[p.kind].ammo }; s.events.push({ type: 'arms', kind: p.kind, x: p.x, y: p.y, z: p.z }); s.award(40, 'Weapon drop');
    }
    this.pods = this.pods.filter((p) => p.age < 18 && s.platforms[p.platform].state !== 'down');
    this.podT -= dt; if (this.podT > 0 || this.pods.length || P.arms) return; this.podT = 13;
    const decks = s.platforms.map((p, i) => ({ p, i })).filter((e) => e.p.side === 0 && e.p.state === 'up' && !e.p.gone && !e.p.def.ghost);
    if (!decks.length) return;
    // land it on a deck the player is not on, when there is one, so taking it means moving
    const away = decks.filter((e) => e.i !== P.platform), from = away.length ? away : decks, { p, i } = from[this.podN % from.length], a = this.podN * 2.4 + 0.7, r = p.r * 0.5;
    const pod: Pod = { id: this.podN, kind: KINDS[(s.cfg.seed + this.podN++) % 3], platform: i, ox: Math.cos(a) * r, oz: Math.sin(a) * r, x: p.x, y: p.y, z: p.z, age: 0 };
    if (s.barriers.some((b) => b.alive && b.def.pillar && Math.hypot(b.x - p.x - pod.ox, b.z - p.z - pod.oz) < Math.hypot(b.def.hx, b.def.hz) + 1)) { pod.ox = pod.oz = 0; }
    this.pods = [...this.pods, pod]; s.events.push({ type: 'podDrop', kind: pod.kind, x: p.x + pod.ox, y: p.y, z: p.z + pod.oz });
  }
}

/** Duelists close in, circle just out of reach while they recover, then commit to one readable strike. */
export function duelistThink(sim: DiscSim, f: Fighter) {
  const ai = f.ai!, it = ai.intent, P = sim.player, dx = P.x - f.x, dz = P.z - f.z, d = Math.hypot(dx, dz) || 1;
  it.ax = dx / d; it.ay = 0; it.az = dz / d; it.throwHeld = false;
  if (it.dodge) return;
  if (f.strike) { it.mx = it.mz = 0; it.shield = false; ai.mode = 'aiming'; return; }
  const ready = (f.swingCd ?? 0) <= 0;
  if (ready && d < 2.35 && f.stagger <= 0 && !P.falling && P.spawnT <= 0) { f.strike = STRIKE_WINDUP * (1.25 - 0.35 * ai.skill); it.shield = false; ai.mode = 'attacking'; sim.events.push({ type: 'meleeTell', id: f.id, dur: f.strike }); return; }
  const want = ready ? 1 : clamp((d - 4.2) / 1.5, -1, 1), side = f.id % 2 ? 1 : -1, base = Math.atan2(dx, dz);
  // follow the first clear heading, widening away from the direct line round whatever is in the way
  let heading = base;
  if (want > 0) for (const off of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) { const a = base + off * side; if (!sim.blocked(f.x, 0.5, f.z, f.x + Math.sin(a) * 2.6, 0.5, f.z + Math.cos(a) * 2.6)) { heading = a; break; } }
  it.mx = Math.sin(heading) * want + (ready ? 0 : it.az * side * 0.55); it.mz = Math.cos(heading) * want - (ready ? 0 : it.ax * side * 0.55);
  ai.mode = ready ? 'positioning' : 'recovering';
}
