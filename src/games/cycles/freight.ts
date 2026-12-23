import type { CombatSim } from './combat';
import type { Track } from './track';

/** 🚆 A freight train on marked rails. In the arena it cuts every wall in its way; on a circuit it is a level crossing. */
export const TRAIN = { speed: 48, length: 52, half: 2.1, warn: 3.6, every: 15, first: 9 } as const;

/** The arena line: straight across at z, called by horn, lamps and the map before anything moves. */
export class Freight {
  readonly z: number; readonly reach: number; dir: 1 | -1 = 1; t = -TRAIN.first; private cut = 0; private side = 0;
  constructor(private sim: CombatSim) { this.reach = sim.half0 + 2; this.z = Math.round(sim.half0 * 0.15); }
  get warning() { return this.t >= -TRAIN.warn && this.t < 0; }
  get running() { return this.t >= 0; }
  /** x of the nose, along the line of travel from the gate it leaves. */ private get run() { return -this.reach + this.t * TRAIN.speed; }
  /** World x of the nose, or null while the line is empty. */ get head() { return this.running ? this.run * this.dir : null; }
  /** Does the train cover x at any moment from now until `ahead` seconds on? */
  covers(x: number, ahead = 0) { if (this.t + ahead < 0) return false; const u = x * this.dir, lo = -this.reach + Math.max(0, this.t) * TRAIN.speed - TRAIN.length, hi = -this.reach + (this.t + ahead) * TRAIN.speed; return u > lo - 1 && u < hi + 1; }
  near(z: number, pad = 0) { return Math.abs(z - this.z) < TRAIN.half + pad; }
  step(dt: number, erase: (x: number, z: number, hx: number, hz: number) => void, crash: (id: number) => void) {
    const s = this.sim, was = this.t, P = s.player; this.t += dt;
    if (was < -TRAIN.warn && this.t >= -TRAIN.warn) s.events.push({ type: 'trainHorn', x: -this.reach * this.dir, z: this.z });
    // the nose just missed you: worth something, because it was a choice
    const now = Math.sign(P.z - this.z) || 1; if (this.side && now !== this.side && P.alive && !P.fallen && this.t > -0.6) { const gap = P.x * this.dir - this.run; if (gap > 0 && gap < 26) { s.stats.score += 150; P.boost = 1; s.events.push({ type: 'trainBeat' }); } } this.side = now;
    if (!this.running) return;
    if (was < 0) { this.cut = -this.reach; s.events.push({ type: 'trainRun', x: -this.reach * this.dir, z: this.z }); }
    const to = Math.min(this.run, this.reach); if (to - this.cut >= 4 || (to === this.reach && this.cut < to)) { erase((this.cut + to) / 2 * this.dir, this.z, (to - this.cut) / 2 + 0.6, TRAIN.half + 0.4); this.cut = to; }
    for (const c of s.cycles) { if (!c.alive || c.phaseT > 0 || (!c.fallen && (c.airT > 0 || c.lvl))) continue; const b = c.fallen ?? c; if (this.near(b.z, 0.5) && this.covers(b.x)) crash(c.id); }
    if (this.run - TRAIN.length > this.reach) { this.t = -TRAIN.every / Math.max(0.7, s.cfg.hazardMul); this.dir = -this.dir as 1 | -1; }
  }
}

/** A line across a circuit, on a fixed clock, so its timing can be read on the way in. */
export const CROSS = { period: 8.5, reach: 25, speed: 46, length: 42, warn: 2.6 } as const;
export class Crossing {
  readonly x: number; readonly y: number; readonly z: number; /** across the road, toward positive d */ readonly ax: number; readonly az: number; readonly half: number;
  constructor(t: Track, readonly idx: number, private phase: number) { this.x = t.x[idx]; this.y = t.y[idx]; this.z = t.z[idx]; this.ax = -t.tz[idx]; this.az = t.tx[idx]; this.half = t.width / 2; }
  /** Seconds since the nose left its gate. */ clock(time: number) { return (((time + this.phase) % CROSS.period) + CROSS.period) % CROSS.period; }
  /** Where the nose is along the crossing, or null when no train is out. */
  head(time: number) { const c = this.clock(time), h = -CROSS.reach + c * CROSS.speed; return h - CROSS.length > CROSS.reach ? null : h; }
  /** Is any of the road blocked at this moment? `pad` widens it in metres. */
  blocked(time: number, pad = 0) { const h = this.head(time); return h !== null && h > -this.half - pad && h - CROSS.length < this.half + pad; }
  covers(time: number, d: number) { const h = this.head(time); return h !== null && d < h + 0.6 && d > h - CROSS.length - 0.6; }
  /** Seconds until the nose reaches the road; 0 while it is blocked. */
  eta(time: number) { if (this.blocked(time)) return 0; const at = (CROSS.reach - this.half) / CROSS.speed, c = this.clock(time); return c < at ? at - c : CROSS.period - c + at; }
}
