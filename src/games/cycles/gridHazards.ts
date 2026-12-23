import { DIRS, type CombatSim, type Cycle } from './combat';

/** Paired gates ('portals'): enter one, leave by its twin on the same heading, thrown clear of the ground for a moment. */
export interface Gate { x: number; z: number; twin: number; flash: number }
export const GATE_R = 2.6, GATE_HOP = 0.42, GATE_GHOST = 1.15;
/** A hunting mine ('seekers'). It steers slower than a cycle, dies on any wall, and shocks whoever it touches. */
export interface Seeker { id: number; x: number; z: number; px: number; pz: number; h: number; arm: number; life: number; cd: number }
export const WIPE_EVERY = 16, WIPE_WARN = 3.2, SEEKER_ARM = 1.6;

export class GridHazards {
  readonly gates: Gate[] = []; seekers: Seeker[] = [];
  readonly wipes: boolean; readonly hunts: boolean; wipeAt = WIPE_EVERY; private warned = false; private seekT = 5; private nextId = 1; private cd = new Map<number, number>();

  constructor(private sim: CombatSim) {
    const m = sim.cfg.modifiers, H = sim.half0; this.wipes = m.includes('grid-wipe'); this.hunts = m.includes('seekers');
    if (m.includes('portals')) {
      const x = Math.round(H * 0.6), z = Math.round(H * (m.includes('two-level') ? 0.74 : 0.5));
      for (const [a, b] of [[-1, -1], [1, 1], [1, -1], [-1, 1]]) this.gates.push({ x: a * x, z: b * z, twin: this.gates.length ^ 1, flash: 0 });
    }
  }
  /** A gate shuts once the closing boundary reaches it. */
  open(g: Gate) { return Math.abs(g.x) < this.sim.half - 9 && Math.abs(g.z) < this.sim.half - 9; }
  usable(i: number) { const g = this.gates[i]; return this.open(g) && this.open(this.gates[g.twin]); }
  /** Seconds to the next pulse, or Infinity where walls are never cleared. */
  untilWipe() { return this.wipes ? this.wipeAt - this.sim.time : Infinity; }

  /** The gate a grounded rider has just entered, if any. */
  enter(c: Cycle): Gate | null {
    if (!this.gates.length || c.lvl || c.airT > 0 || c.fallen || this.sim.time < (this.cd.get(c.id) ?? 0)) return null;
    for (let i = 0; i < this.gates.length; i++) {
      const g = this.gates[i]; if (Math.abs(c.x - g.x) > GATE_R || Math.abs(c.z - g.z) > GATE_R || !this.usable(i)) continue;
      const out = this.gates[g.twin]; g.flash = out.flash = 1; this.cd.set(c.id, this.sim.time + 1.4); return out;
    }
    return null;
  }

  step(dt: number) {
    const s = this.sim;
    for (const g of this.gates) g.flash = Math.max(0, g.flash - dt * 1.6);
    if (this.wipes) {
      if (!this.warned && s.time > this.wipeAt - WIPE_WARN) { this.warned = true; s.events.push({ type: 'wipeWarn' }); }
      if (s.time >= this.wipeAt) { this.wipeAt += WIPE_EVERY; this.warned = false; s.clearWalls(); s.events.push({ type: 'wipe' }); }
    }
    if (this.hunts) this.stepSeekers(dt);
  }

  private stepSeekers(dt: number) {
    const s = this.sim, max = (s.cfg.pressure ?? 0) >= 1 && s.aliveRivals() > 1 ? 3 : 2;
    this.seekT -= dt * s.cfg.hazardMul;
    if (this.seekT <= 0 && this.seekers.length < max) {
      this.seekT = 5.5; const r = s.half * 0.7;
      for (let k = 0; k < 12; k++) {
        const x = s.rng.range(-r, r), z = s.rng.range(-r, r);
        if (s.solid(x, z) || s.cycles.some((c) => c.alive && Math.hypot(c.x - x, c.z - z) < 24)) continue;
        this.seekers.push({ id: this.nextId++, x, z, px: x, pz: z, h: 0, arm: SEEKER_ARM, life: 13, cd: 0 }); s.events.push({ type: 'seekerSpawn', x, z }); break;
      }
    }
    const v = s.cfg.speed * 0.84;
    for (const m of this.seekers) {
      m.px = m.x; m.pz = m.z; m.life -= dt; m.cd -= dt;
      if (m.arm > 0) { m.arm -= dt; continue; }
      let prey: Cycle | null = null, best = 1e9;
      for (const c of s.cycles) { if (!c.alive || c.lvl || c.airT > 0) continue; const d = Math.hypot(c.x - m.x, c.z - m.z); if (d < best) { best = d; prey = c; } }
      if (prey) {
        const [dx, dz] = DIRS[prey.dir], lead = Math.min(0.5, best / 60) * prey.speed, want = Math.atan2(prey.z + dz * lead - m.z, prey.x + dx * lead - m.x);
        const e = Math.atan2(Math.sin(want - m.h), Math.cos(want - m.h)), t = 2.3 * dt; m.h += Math.max(-t, Math.min(t, e));
      }
      const nx = m.x + Math.cos(m.h) * v * dt, nz = m.z + Math.sin(m.h) * v * dt;
      if (prey && best < 1.9) {
        m.life = 0; prey.shockT = Math.max(prey.shockT, 2.1); prey.boost = Math.max(0, prey.boost - 0.4);
        if (!prey.isPlayer) s.stats.score += 60;
        s.events.push({ type: 'seekerHit', id: prey.id, x: m.x, z: m.z, player: prey.isPlayer }); continue;
      }
      if (Math.abs(nx) > s.half - 1 || Math.abs(nz) > s.half - 1 || s.blocksDisc(m.x, m.z, nx, nz)) { m.life = 0; s.events.push({ type: 'seekerPop', x: m.x, z: m.z }); continue; }
      m.x = nx; m.z = nz;
      if (m.cd <= 0) for (let i = 0; i < this.gates.length; i++) {
        const g = this.gates[i]; if (Math.abs(m.x - g.x) > GATE_R || Math.abs(m.z - g.z) > GATE_R || !this.usable(i)) continue;
        const out = this.gates[g.twin]; g.flash = out.flash = 1; m.x = m.px = out.x + Math.cos(m.h) * 4; m.z = m.pz = out.z + Math.sin(m.h) * 4; m.cd = 2; break;
      }
      if (m.life <= 0) s.events.push({ type: 'seekerPop', x: m.x, z: m.z });
    }
    if (this.seekers.some((m) => m.life <= 0)) this.seekers = this.seekers.filter((m) => m.life > 0);
  }
  /** Destroys mines within r of a point (a shock charge, or a thrown disc passing through). */
  burst(x: number, z: number, r: number) {
    let n = 0; for (const m of this.seekers) if (m.life > 0 && Math.hypot(m.x - x, m.z - z) < r) { m.life = 0; n++; this.sim.events.push({ type: 'seekerPop', x: m.x, z: m.z }); }
    if (n) this.seekers = this.seekers.filter((m) => m.life > 0); return n;
  }
  /** Where a hunter should ride to reach (tx, tz): the target itself, or a gate when going through it is much shorter. */
  route(c: Cycle, tx: number, tz: number): [number, number] {
    let best = Math.hypot(tx - c.x, tz - c.z) * 0.75, out: [number, number] = [tx, tz];
    if (!c.lvl) this.gates.forEach((g, i) => { if (!this.usable(i)) return; const o = this.gates[g.twin], d = Math.hypot(g.x - c.x, g.z - c.z) + Math.hypot(tx - o.x, tz - o.z); if (d < best) { best = d; out = [g.x, g.z]; } });
    return out;
  }
}
