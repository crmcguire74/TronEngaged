import { clamp } from '../../engine/math';
import type { Disc, DiscSim } from './sim';

/** 🗿 Black towers stand over both sides. Hit one with a disc and it comes down across the decks beneath it. */
export const MONOLITH = { height: 13, width: 1.5, crush: 1.75, fall: 0.95, lie: 1.3, gone: 12, rise: 1.1, warn: 2.6, every: 13 } as const;
export type MonolithState = 'stand' | 'lean' | 'fall' | 'down' | 'gone' | 'rise';
export interface Monolith { id: number; side: 0 | 1; x: number; y: number; z: number; /** unit direction it falls in */ dx: number; dz: number; state: MonolithState; t: number }

export class Monoliths {
  readonly list: Monolith[] = []; private callT: number = 7;
  constructor(private sim: DiscSim) {
    const A = sim.cfg.arena, clear = (x: number, z: number) => Math.min(...A.platforms.map((p) => Math.hypot(p.x - x, p.z - z) - p.r)), free = (x: number, z: number) => Math.min(99, ...this.list.map((m) => Math.hypot(m.x - x, m.z - z)));
    const put = (side: 0 | 1, want: number) => {
      const back = side ? -1 : 1, decks = A.platforms.filter((p) => p.side === side);
      for (let k = 0; k < decks.length * 2 && this.list.filter((m) => m.side === side).length < want; k++) {
        const p = decks[k % decks.length]; let best: [number, number] | null = null, score = -1e9;
        // beside or behind the deck it threatens, never between the two sides, where it would be cover
        for (let a = 0; a <= 12; a++) for (const gap of [1.7, 2.6, 3.6]) {
          const th = (a / 12) * Math.PI, x = p.x + Math.cos(th) * (p.r + gap), z = p.z + back * Math.sin(th) * (p.r + gap), c = clear(x, z);
          if (c < 1.3 || Math.hypot(x, z) > A.radius * Math.cos(Math.PI / A.sides) - 1.8 || free(x, z) < 5) continue; const v = -Math.abs(Math.abs(Math.cos(th)) - 0.75) - gap * 0.1 - (k % 2 ? Math.cos(th) : -Math.cos(th)) * 0.2; if (v > score) { score = v; best = [x, z]; }
        }
        if (best) { const l = Math.hypot(p.x - best[0], p.z - best[1]); this.list.push({ id: this.list.length, side, x: best[0], y: p.y, z: best[1], dx: (p.x - best[0]) / l, dz: (p.z - best[1]) / l, state: 'stand', t: 0 }); }
      }
    };
    put(1, 3); put(0, 1);
  }
  /** The one leaning over the player's side now, and the seconds until it lands. */
  get threat() { const m = this.list.find((q) => q.side === 0 && (q.state === 'lean' || q.state === 'fall')); return m ? { m, left: m.state === 'lean' ? MONOLITH.warn - m.t + MONOLITH.fall : MONOLITH.fall - m.t } : null; }
  /** Metres from the line a tower falls along, or Infinity past either end. */
  static offLine(m: Monolith, x: number, z: number) { const u = (x - m.x) * m.dx + (z - m.z) * m.dz; return u < 0 || u > MONOLITH.height + 0.5 ? Infinity : Math.abs((x - m.x) * m.dz - (z - m.z) * m.dx); }
  private aim(m: Monolith) {
    const s = this.sim; let best = 1e9; const reach = MONOLITH.height;
    for (const f of s.fighters) { if (f.team !== m.side || !f.alive || f.spawnT > 0) continue; const d = Math.hypot(f.x - m.x, f.z - m.z); if (d > reach || d < 0.5 || d >= best) continue; best = d; m.dx = (f.x - m.x) / d; m.dz = (f.z - m.z) / d; }
  }
  /** A player's disc against the towers over the rival side: true when it struck one, which turns the disc. */
  strike(d: Disc, ex: number, ey: number, ez: number): boolean {
    for (const m of this.list) {
      if (m.side !== 1 || m.state !== 'stand') continue; const vx = ex - d.x, vz = ez - d.z, l2 = vx * vx + vz * vz || 1, k = clamp(((m.x - d.x) * vx + (m.z - d.z) * vz) / l2, 0, 1), y = d.y + (ey - d.y) * k;
      if (Math.hypot(d.x + vx * k - m.x, d.z + vz * k - m.z) > MONOLITH.width * 0.75 + 0.35 || y < m.y - 9 || y > m.y + MONOLITH.height) continue;
      this.aim(m); m.state = 'fall'; m.t = 0; this.sim.events.push({ type: 'monolithHit', id: m.id, x: m.x, y, z: m.z }); return true;
    }
    return false;
  }
  step(dt: number) {
    const s = this.sim;
    this.callT -= dt * s.cfg.hazardMul;
    if (this.callT <= 0) { const m = this.list.find((q) => q.side === 0 && q.state === 'stand'); if (m && s.player.alive && !s.player.falling) { this.callT = MONOLITH.every; this.aim(m); m.state = 'lean'; m.t = 0; s.events.push({ type: 'monolithCall', id: m.id, x: m.x, y: m.y + 6, z: m.z }); } else this.callT = 1; }
    for (const m of this.list) {
      if (m.state === 'stand') continue; m.t += dt;
      if (m.state === 'lean' && m.t >= MONOLITH.warn) { m.state = 'fall'; m.t = 0; s.events.push({ type: 'monolithFall', id: m.id, x: m.x, y: m.y, z: m.z }); }
      else if (m.state === 'fall' && m.t >= MONOLITH.fall) { m.state = 'down'; m.t = 0; this.land(m); }
      else if (m.state === 'down' && m.t >= MONOLITH.lie) { m.state = 'gone'; m.t = 0; s.events.push({ type: 'monolithBreak', id: m.id }); }
      else if (m.state === 'gone' && m.t >= MONOLITH.gone) { m.state = 'rise'; m.t = 0; }
      else if (m.state === 'rise' && m.t >= MONOLITH.rise) { m.state = 'stand'; m.t = 0; }
    }
  }
  private land(m: Monolith) {
    const s = this.sim; s.events.push({ type: 'monolithLand', id: m.id, side: m.side, x: m.x + m.dx * 7, y: m.y, z: m.z + m.dz * 7 });
    for (const f of [...s.fighters]) {
      if (!f.alive || f.falling || f.spawnT > 0 || f.team !== m.side || Monoliths.offLine(m, f.x, f.z) > MONOLITH.crush) continue;
      s.events.push({ type: 'monolithCrush', id: f.id, x: f.x, y: f.y, z: f.z });
      if (f.isPlayer) s.damage(f, Math.round(16 * s.cfg.hazardMul), 0, 0, 'monolith');
      else { s.award(200, 'Tower dropped'); f.stagger = Math.max(f.stagger, 1.4); s.damage(f, 60, 0, 0, 'monolith'); }
    }
  }
}
