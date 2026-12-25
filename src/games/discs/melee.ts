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
export type ArmsKind = 'javelin' | 'cleaver' | 'trident' | 'coil' | 'maul' | 'vortex';
export interface Pod { id: number; kind: ArmsKind; platform: number; ox: number; oz: number; x: number; y: number; z: number; /** seconds since it was dropped */ age: number }
/** 👣 A strike at a rival just out of reach carries you to them: from how far away, and how close it leaves you. */
export const LUNGE = { from: 6.2, to: 2, cone: 0.72 } as const;
export const STAFF_HITS = 12, STAFF_REFILL = 6, WAVE_COST = 2, SWING_REACH = 3, STRIKE_WINDUP = 0.62, STRIKE_REACH = 2.9;
/** 🥢 What a blow does: metres of reach, cosine of the half angle it covers, damage, push, seconds of stun. */
export interface Blow { reach: number; cone: number; damage: number; knock: number; cd: number; points: number; name: string; /** goes through a raised shield */ pierce?: boolean; stun?: number }
export type StaffMove = 'slash' | 'thrust' | 'spin' | 'slam' | 'hurl' | 'return';
export const SLAM_REACH = 4.8, SLAM_COST = 2, HURL = { speed: 27, range: 17, width: 1.45 } as const;
export const MOVES: Readonly<Record<StaffMove, Blow>> = {
  slash: { reach: SWING_REACH, cone: 0.25, damage: 27, knock: 6, cd: 0.34, points: 50, name: 'Staff strike' },
  thrust: { reach: 5, cone: 0.93, damage: 34, knock: 11, cd: 0.42, points: 70, name: 'Thrust', pierce: true },
  spin: { reach: 3.7, cone: -2, damage: 32, knock: 10, cd: 0.6, points: 80, name: 'Spin strike' },
  slam: { reach: SLAM_REACH, cone: -2, damage: 42, knock: 12, cd: 0.6, points: 110, name: 'Ground slam', pierce: true, stun: 1.3 },
  hurl: { reach: 0, cone: 0, damage: 44, knock: 9, cd: 0.3, points: 90, name: 'Staff throw', pierce: true, stun: 0.6 },
  return: { reach: 0, cone: 0, damage: 26, knock: 5, cd: 0.3, points: 60, name: 'Return hit', pierce: true },
};
export interface StaffFlight { x: number; y: number; z: number; vx: number; vz: number; far: number; back: boolean; t: number; hit: Set<number> }
export const ARMS: Readonly<Record<ArmsKind, { name: string; ammo: number; note: string }>> = {
  javelin: { name: 'JAVELIN', ammo: 4, note: 'STRAIGHT THROUGH SHIELDS' },
  cleaver: { name: 'CLEAVER', ammo: 3, note: 'HEAVY HIT · CUTS COVER' },
  trident: { name: 'TRIDENT', ammo: 3, note: 'THREE BLADES A THROW' },
  coil: { name: 'STORM COIL', ammo: 3, note: 'LIGHTNING JUMPS TO THE NEXT RIVAL' },
  maul: { name: 'METEOR MAUL', ammo: 2, note: 'BLAST THROWS EVERYONE NEAR IT' },
  vortex: { name: 'VORTEX', ammo: 2, note: 'DRAGS RIVALS IN · SHIELDS DROP' },
};
export const KINDS: readonly ArmsKind[] = ['javelin', 'coil', 'maul', 'trident', 'vortex', 'cleaver'];
export const BLAST = { reach: 4.6, damage: 30, knock: 13 } as const;
/** 🌀 A well of light: everything loose slides to the middle and guards drop for as long as it turns. */
export interface Well { x: number; y: number; z: number; t: number; tick: number }
export const WELL = { reach: 7.5, pull: 9, life: 2.6, tick: 0.5, damage: 7 } as const;

export class Melee {
  readonly racks: Rack[]; pods: Pod[] = []; wells: Well[] = [];
  private podT = 7; private podN = 0;
  constructor(private sim: DiscSim) { this.racks = (sim.cfg.arena.racks ?? []).map((r) => ({ ...r, wait: 0 })); }

  /** 🔋 Clearing a district puts charge back into a staff you still carry. */
  recharge() { const P = this.sim.player; if (P.staff) { P.staff = Math.min(STAFF_HITS, P.staff + STAFF_REFILL); this.sim.events.push({ type: 'staffCharged', left: P.staff }); } }
  /** ⏱️ A swing pressed during the recovery of the last one follows straight on instead of being lost. */
  ask(P: Fighter, thrust = false) { if (P.staff && P.staffOut) { P.swingAsk = 0.4; P.askThrust = thrust; } }
  /** The rival a strike would go for: nearest in front, within lunging distance and in plain sight. Drives the ring at its feet too. */
  mark(P: Fighter): { f: Fighter; d: number } | null {
    const s = this.sim, h = Math.hypot(P.ax, P.az) || 1; let best: { f: Fighter; d: number } | null = null;
    for (const f of s.fighters) {
      if (f.team !== 1 || !f.alive || f.spawnT > 0 || f.falling) continue; const dx = f.x - P.x, dz = f.z - P.z, d = Math.hypot(dx, dz) || 1;
      if (d > LUNGE.from || (d > 1.2 && (dx * P.ax + dz * P.az) / (d * h) < LUNGE.cone) || (best && best.d <= d) || s.blocked(P.x, P.y + 1.1, P.z, f.x, f.y + 1.1, f.z)) continue;
      best = { f, d };
    }
    return best;
  }

  step(dt: number) {
    const s = this.sim, P = s.player; this.stepDive(P); if ((P.swingAsk ?? 0) > 0) { P.swingAsk! -= dt; if ((P.swingCd ?? 0) <= dt && this.swing(P, P.askThrust)) P.swingAsk = 0; } this.stepFlight(dt, P);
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
    if (this.wells.length) this.stepWells(dt);
    if (s.cfg.modifiers.includes('armory')) this.stepPods(dt);
  }
  /** 💥 A maul or a vortex goes off where it first strikes anything: a rival, a shield, a wall or the deck. */
  detonate(kind: ArmsKind | 'wave' | undefined, x: number, y: number, z: number) {
    const s = this.sim;
    if (kind === 'maul') {
      s.events.push({ type: 'maul', x, y, z });
      for (const f of s.fighters) { if (f.team !== 1 || !f.alive || f.spawnT > 0 || f.falling) continue; const dx = f.x - x, dz = f.z - z, d = Math.hypot(dx, f.y + 1 - y, dz); if (d > BLAST.reach) continue; const l = Math.hypot(dx, dz) || 1, k = 1 - 0.5 * d / BLAST.reach; f.shieldUp = false; f.stagger = Math.max(f.stagger, 1.1); s.award(80, 'Maul blast'); s.damage(f, BLAST.damage * k, dx / l * BLAST.knock * k, dz / l * BLAST.knock * k, 'maul'); }
    } else if (kind === 'vortex') { this.wells = [...this.wells, { x, y, z, t: 0, tick: 0 }]; s.events.push({ type: 'vortex', x, y, z }); }
  }
  private stepWells(dt: number) {
    const s = this.sim;
    for (const w of this.wells) {
      w.t += dt; w.tick += dt; const hurt = w.tick >= WELL.tick; if (hurt) w.tick = 0;
      for (const f of s.fighters) {
        if (f.team !== 1 || !f.alive || f.spawnT > 0 || f.falling) continue; const dx = w.x - f.x, dz = w.z - f.z, d = Math.hypot(dx, dz); if (d > WELL.reach || Math.abs(f.y + 1 - w.y) > 5) continue;
        const go = Math.min(d, WELL.pull * (1 - 0.6 * d / WELL.reach) * dt * (f.arch.boss ? 0.35 : 1)), q = s.platforms[f.platform], nx = f.x + (dx / (d || 1)) * go, nz = f.z + (dz / (d || 1)) * go, lim = q.r - 0.5, o = Math.hypot(nx - q.x, nz - q.z), m = o > lim ? lim / o : 1;
        f.x = q.x + (nx - q.x) * m; f.z = q.z + (nz - q.z) * m; f.shieldUp = false; f.shieldLock = Math.max(f.shieldLock, 0.1); if (hurt) s.damage(f, WELL.damage, 0, 0, 'vortex');
      }
    }
    this.wells = this.wells.filter((w) => w.t < WELL.life);
  }

  /**
   * The player's swing. Lands at once: the blade is already moving when the button or the hand says so.
   * What it becomes depends on the body: a thrust reaches far and narrow, a swing out of a dodge spins right round, and a
   * swing in mid-jump is held for the landing.
   */
  swing(P: Fighter, thrust = false): boolean {
    const s = this.sim;
    if (!P.staff || !P.staffOut || this.flight || (P.swingCd ?? 0) > 0 || P.stagger > 0 || P.hop || P.falling || this.diving) return false;
    if (P.jumpT > 0 && !P.vault) { this.diving = true; P.swingCd = 0.3; s.events.push({ type: 'staffDive', id: P.id }); return true; }
    const move: StaffMove = P.vault || P.dodgeT > 0 ? 'spin' : thrust ? 'thrust' : 'slash', M = MOVES[move];
    P.combo = move === 'slash' && s.time - (P.lastSwing ?? -9) < 0.95 ? ((P.combo ?? 0) + 1) % 3 : 0; P.lastSwing = s.time;
    const heavy = move === 'slash' && P.combo === 2; P.swingCd = heavy ? 0.55 : M.cd; P.swingT = 0.24;
    s.events.push({ type: 'swing', id: P.id, combo: P.combo, move });
    const landed = this.strike(P, M.reach, M.cone, heavy ? { ...M, damage: 46, knock: 13, name: 'Staff finisher', points: 90, pierce: true } : M);
    // 👣 nobody in reach, but someone one step away: go to them, and land the blow on the way in
    const near = !landed && move !== 'spin' ? this.mark(P) : null; let lunged = false;
    if (near && near.d > LUNGE.to) {
      const nx = (near.f.x - P.x) / near.d, nz = (near.f.z - P.z) / near.d, go = near.d - LUNGE.to; P.kx += nx * go * 7; P.kz += nz * go * 7;
      s.events.push({ type: 'lunge', id: P.id }); lunged = true; this.blow(P, near.f, nx, nz, heavy ? { ...M, damage: 46, knock: 13, name: 'Staff finisher', points: 90, pierce: true } : M);
    }
    if (this.bat(P, move === 'spin' ? 3.6 : 2.8) || landed || lunged) this.spend(P, 1);
    return true;
  }
  /** Everyone in reach whose direction is within the cone (cosine) of the aim takes the blow. */
  private strike(P: Fighter, reach: number, cone: number, M: Blow): boolean {
    const s = this.sim, h = Math.hypot(P.ax, P.az) || 1, fx = P.ax / h, fz = P.az / h; let landed = false;
    for (const f of s.fighters) {
      if (f.team !== 1 || !f.alive || f.spawnT > 0) continue;
      const dx = f.x - P.x, dz = f.z - P.z, d = Math.hypot(dx, dz); if (d > reach || (d > 0.9 && (dx * fx + dz * fz) / d < cone)) continue;
      if (d > 3 && s.blocked(P.x, P.y + 1.1, P.z, f.x, f.y + 1.1, f.z)) continue;
      landed = true; this.blow(P, f, dx / (d || 1), dz / (d || 1), M);
    }
    return landed;
  }
  private blow(P: Fighter, f: Fighter, nx: number, nz: number, M: Blow) {
    const s = this.sim;
    if (f.shieldUp && !M.pierce) { f.shield -= 34; s.events.push({ type: 'block', id: f.id, x: f.x - nx * 0.6, y: 1.2, z: f.z - nz * 0.6 }); if (f.shield <= 0) s.crackShield(f); return; }
    s.events.push({ type: 'hit', id: f.id, by: P.id, x: f.x - nx * 0.4, y: 1.25, z: f.z - nz * 0.4, dx: nx, dz: nz, bounces: 0, parried: false, staff: true });
    s.stats.hits++; s.stats.throws++; s.award(M.points, M.name); s.ordnance.charge(0.1); if (M.stun) f.stagger = Math.max(f.stagger, M.stun);
    s.damage(f, M.damage, nx * M.knock, nz * M.knock, 'staff');
  }
  /** Turn discs near the player back at whoever threw them. */
  private bat(P: Fighter, reach: number): boolean {
    const s = this.sim; let landed = false;
    for (const d of s.discs) {
      if (d.team !== 1 || d.state !== 'flying' || Math.hypot(d.x - P.x, d.z - P.z) > reach) continue;
      const o = s.fighter(d.owner), sp = Math.hypot(d.vx, d.vy, d.vz) * 1.25; if (!o) continue;
      const tx = o.x - d.x, ty = o.y + 1.2 - d.y, tz = o.z - d.z, l = Math.hypot(tx, ty, tz) || 1;
      Object.assign(d, { vx: tx / l * sp, vy: ty / l * sp, vz: tz / l * sp, team: 0, parried: true, bounces: 0, age: 0, homing: 0 }); d.hit.clear(); landed = true;
      s.events.push({ type: 'deflect', id: P.id, x: d.x, y: d.y, z: d.z }); s.award(80, 'Disc batted back');
    }
    return landed;
  }
  /** 🌩️ Set by a swing in mid-jump; the blow lands with the feet. */ diving = false;
  private stepDive(P: Fighter) {
    if (!this.diving) return; if (P.falling || P.hop || !P.staff || !P.staffOut) { this.diving = false; return; }
    if (P.jumpT > 0) return; this.diving = false; const s = this.sim;
    s.events.push({ type: 'staffSlam', x: P.x, y: P.y, z: P.z }); P.swingCd = 0.6; P.swingT = 0.24;
    this.strike(P, SLAM_REACH, -2, MOVES.slam); this.bat(P, SLAM_REACH); this.spend(P, SLAM_COST);
  }
  /** 🪃 The staff in the air: out along the aim, through everyone on the line, and back to the hand. */ flight: StaffFlight | null = null;
  hurl(P: Fighter): boolean {
    const s = this.sim; if (!P.staff || !P.staffOut || this.flight || P.stagger > 0 || P.hop || P.falling) return false;
    const h = Math.hypot(P.ax, P.az) || 1, vx = P.ax / h, vz = P.az / h; this.diving = false; P.swingT = 0.24; P.swingCd = 0.3;
    this.flight = { x: P.x + vx * 0.8, y: P.y + 1.25, z: P.z + vz * 0.8, vx, vz, far: 0, back: false, t: 0, hit: new Set() };
    s.events.push({ type: 'staffHurl', x: P.x, y: P.y + 1.25, z: P.z }); return true;
  }
  private stepFlight(dt: number, P: Fighter) {
    const w = this.flight, s = this.sim; if (!w) return; w.t += dt;
    if (!w.back) {
      const step = HURL.speed * dt, nx = w.x + w.vx * step, nz = w.z + w.vz * step;
      if (s.blocked(w.x, w.y, w.z, nx + w.vx * 0.4, w.y, nz + w.vz * 0.4)) { w.back = true; w.hit.clear(); s.events.push({ type: 'staffTurn', x: w.x, y: w.y, z: w.z, wall: true }); }
      else { w.x = nx; w.z = nz; w.far += step; if (w.far > HURL.range) { w.back = true; w.hit.clear(); s.events.push({ type: 'staffTurn', x: w.x, y: w.y, z: w.z, wall: false }); } }
    } else {
      const dx = P.x - w.x, dy = P.y + 1.2 - w.y, dz = P.z - w.z, l = Math.hypot(dx, dy, dz), step = (HURL.speed + 14 * w.t) * dt;
      if (l <= step + 0.7 || w.t > 4) { this.flight = null; s.events.push({ type: 'staffCaught' }); if (!P.staff) { P.staffOut = false; s.events.push({ type: 'staffSpent' }); } return; }
      w.vx = dx / l; w.vz = dz / l; w.x += w.vx * step; w.y += dy / l * step; w.z += w.vz * step;
    }
    for (const f of s.fighters) {
      if (f.team !== 1 || !f.alive || f.spawnT > 0 || w.hit.has(f.id) || Math.hypot(f.x - w.x, f.z - w.z) > HURL.width || Math.abs(f.y + 1.1 - w.y) > 1.6) continue;
      w.hit.add(f.id); this.blow(P, f, w.vx, w.vz, w.back ? MOVES.return : MOVES.hurl); P.staff = Math.max(0, (P.staff ?? 0) - 1);
    }
  }
  /** ⚡ Storm coil: from the rival it strikes, lightning runs on to the two nearest others, shield or no shield. */
  arcFrom(f: Fighter) {
    const s = this.sim, done = new Set([f.id]); let at = f; f.stagger = Math.max(f.stagger, 1);
    for (let k = 0; k < 2; k++) {
      const next = s.fighters.filter((o) => o.team === 1 && o.alive && !o.falling && o.spawnT <= 0 && !done.has(o.id)).map((o) => ({ o, d: Math.hypot(o.x - at.x, o.y - at.y, o.z - at.z) })).filter((c) => c.d < 17).sort((a, b) => a.d - b.d)[0]; if (!next) break;
      s.events.push({ type: 'arc', id: next.o.id, x: at.x, y: at.y + 1.2, z: at.z, tx: next.o.x, ty: next.o.y + 1.2, tz: next.o.z }); s.award(70, 'Chain lightning'); done.add(next.o.id); at = next.o;
      next.o.stagger = Math.max(next.o.stagger, 1.2); s.damage(next.o, k ? 18 : 26, 0, 0, 'coil');
    }
    if (done.size === 1) { s.events.push({ type: 'arc', id: f.id, x: f.x, y: f.y + 7, z: f.z, tx: f.x, ty: f.y + 1.2, tz: f.z }); s.damage(f, 16, 0, 0, 'coil'); }
  }
  private spend(P: Fighter, n: number) { P.staff = Math.max(0, (P.staff ?? 0) - n); if (!P.staff) { P.staffOut = false; this.sim.events.push({ type: 'staffSpent' }); } }
  /** Swap between the staff and the discs. The staff keeps its charge on your back. */
  stow() { const P = this.sim.player; if (!P.staff || P.winding || this.flight) return; P.staffOut = !P.staffOut; this.sim.events.push({ type: 'staffStow', out: P.staffOut }); }
  /** A charged swing: a crescent of light that flies straight down the aim line, through shields. */
  wave(P: Fighter): boolean {
    const s = this.sim, like = s.disc(P.discIds[0]);
    if (!P.staff || !P.staffOut || this.flight || !like || (P.swingCd ?? 0) > 0 || P.stagger > 0 || P.hop || P.falling) return false;
    P.swingCd = 0.6; P.swingT = 0.24; P.combo = 2; P.lastSwing = s.time; const v = 34;
    s.discs.push({ ...like, id: s.newId(), hit: new Set(), temp: true, dead: false, rail: false, amped: false, parried: false, state: 'flying', team: 0, bounces: 0, age: 0, homing: 0, target: 0, weapon: 'lance', arms: 'wave', light: 1.25,
      x: P.x + P.ax * 0.9, y: P.y + 1.25, z: P.z + P.az * 0.9, px: P.x, py: P.y + 1.25, pz: P.z, vx: P.ax * v, vy: P.ay * v, vz: P.az * v });
    s.stats.throws++; const w = s.discs[s.discs.length - 1]; s.events.push({ type: 'swing', id: P.id, combo: 2 }, { type: 'split', id: P.id, discs: [w.id], x: w.x, y: w.y, z: w.z }, { type: 'staffWave' }); this.spend(P, WAVE_COST); return true;
  }

  /** A rival's blow, at the end of its wind-up. A duelist swings a staff; everyone else cuts with the disc in hand. Step out of reach, dodge through it, block it, or parry it late. */
  private land(f: Fighter) {
    const s = this.sim, P = s.player, dx = P.x - f.x, dz = P.z - f.z, d = Math.hypot(dx, dz) || 1, nx = dx / d, nz = dz / d;
    const duel = !!f.arch.melee; f.swingT = 0.24; f.swingCd = duel ? 1.25 : 2.1 - 0.7 * (f.ai?.skill ?? 0.5); s.events.push({ type: 'swing', id: f.id, combo: 1 });
    if (d > STRIKE_REACH || P.falling || P.y > 1.2) return;
    if (P.invuln > 0) { s.events.push({ type: 'evade', id: P.id }); return; }
    if (P.shieldUp && -(nx * P.ax + nz * P.az) > 0.3) {
      const at = { x: P.x - nx * 0.7, y: 1.3, z: P.z - nz * 0.7 };
      if (P.shieldT < 0.24) { f.stagger = 1.7; s.stats.parries++; s.award(150, 'Staff parry'); s.events.push({ type: 'parry', id: P.id, ...at }); }
      else { P.shield -= 24; s.events.push({ type: 'block', id: P.id, ...at }); if (P.shield <= 0) s.crackShield(P); }
      return;
    }
    s.events.push({ type: 'hit', id: P.id, by: f.id, x: P.x, y: 1.2, z: P.z, dx: nx, dz: nz, bounces: 0, parried: false });
    s.damage(P, Math.round((duel ? 17 : 12) * (s.cfg.enemyDmgMul ?? 1)), nx * 7, nz * 7, 'staff');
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
    const pod: Pod = { id: this.podN, kind: KINDS[(s.cfg.seed + this.podN++) % KINDS.length], platform: i, ox: Math.cos(a) * r, oz: Math.sin(a) * r, x: p.x, y: p.y, z: p.z, age: 0 };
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

/** 🥊 One rival at a time closes in; the rest keep throwing. */
export const BRAWL = { notice: 7.5, drawn: 13, strike: 2.45, windup: 0.7 } as const;
/**
 * Every rival on a street fights hand to hand once you are close, not only duelists. The nearest one drops its throw,
 * guards against your swings, steps in and cuts with its disc. Draw the staff and it comes to meet you from further off.
 * Returns true while the rival is brawling, so its throwing logic stands down.
 */
export function brawlThink(sim: DiscSim, f: Fighter): boolean {
  const ai = f.ai!, it = ai.intent, P = sim.player, dx = P.x - f.x, dz = P.z - f.z, d = Math.hypot(dx, dz) || 1;
  if (f.strike) { it.mx = it.mz = 0; it.ax = dx / d; it.ay = 0; it.az = dz / d; it.shield = it.throwHeld = false; ai.mode = 'attacking'; return true; }
  if (f.winding || ai.throwHeld || f.arch.boss || P.falling || P.y > 2 || sim.approaching) return false;
  const range = P.staffOut ? BRAWL.drawn : BRAWL.notice; if (d > range) return false;
  const nearer = sim.fighters.some((o) => o !== f && o.team === 1 && o.alive && o.spawnT <= 0 && !o.arch.melee && (!!o.strike || Math.hypot(P.x - o.x, P.z - o.z) < d - 0.4));
  if (nearer || sim.blocked(f.x, 1, f.z, P.x, 1, P.z)) return false;
  it.ax = dx / d; it.ay = 0; it.az = dz / d; it.throwHeld = false; ai.cooldown = Math.max(ai.cooldown, 0.5);
  // 🛡️ your swing is something to be read too: a rival in reach may meet it with its shield, which a finisher or a thrust breaks
  if ((P.swingT ?? 0) > 0.2 && d < 3.6 && ai.shieldHold <= 0 && f.shield > 20 && f.shieldLock <= 0 && sim.rng.chance(0.12 + 0.3 * f.arch.shieldUse * (0.4 + ai.skill))) ai.shieldHold = 0.7;
  if (ai.shieldHold > 0) { it.shield = true; it.mx = it.mz = 0; ai.mode = 'defending'; return true; }
  const ready = (f.swingCd ?? 0) <= 0 && f.stagger <= 0;
  if (ready && d < BRAWL.strike && P.spawnT <= 0) { f.strike = BRAWL.windup * (1.3 - 0.4 * ai.skill); ai.mode = 'attacking'; sim.events.push({ type: 'meleeTell', id: f.id, dur: f.strike }); return true; }
  // ready: straight in. Recovering: back off and circle, which is your opening
  const want = ready ? 1 : clamp((d - 4.4) / 1.4, -0.8, 0.8), side = f.id % 2 ? 1 : -1;
  if (!it.dodge) { it.mx = it.ax * want + (ready ? 0 : it.az * side * 0.5); it.mz = it.az * want - (ready ? 0 : it.ax * side * 0.5); }
  ai.mode = ready ? 'positioning' : 'recovering'; return true;
}
