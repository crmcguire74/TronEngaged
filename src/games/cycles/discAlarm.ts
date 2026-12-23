import { clamp } from '../../engine/math';
import type { Ctx } from '../../app/context';

/** Seconds a rival spends lining up a throw at the player. It is called out, so turning in that time spoils the shot. */
export const DISC_TELL = 0.85;
export interface DiscThreat {
  x: number; z: number; y: number;
  /** metres to go */ dist: number;
  /** seconds until it arrives; Infinity while a rival is still lining it up */ eta: number;
  /** a rival is about to throw, nothing is in the air yet */ aiming: boolean;
}
/** The one to worry about: whatever is in the air beats whatever is being lined up, then the soonest wins. */
export const worst = (list: readonly DiscThreat[]): DiscThreat | null =>
  list.reduce<DiscThreat | null>((a, b) => (!a || (a.aiming && !b.aiming) || (a.aiming === b.aiming && (a.aiming ? b.dist < a.dist : b.eta < a.eta)) ? b : a), null);

export type Side = 'AHEAD' | 'BEHIND' | 'LEFT' | 'RIGHT';
/** Where a point is, seen from a rider at `p` with heading `h` (radians, forward = sin h, cos h). */
export const sideOf = (p: { x: number; z: number }, h: number, q: { x: number; z: number }): Side => {
  const rx = q.x - p.x, rz = q.z - p.z, front = rx * Math.sin(h) + rz * Math.cos(h), right = -rx * Math.cos(h) + rz * Math.sin(h);
  return Math.abs(front) >= Math.abs(right) ? (front >= 0 ? 'AHEAD' : 'BEHIND') : right > 0 ? 'RIGHT' : 'LEFT';
};
const ARROW: Readonly<Record<Side, string>> = { AHEAD: '▲', BEHIND: '▼', LEFT: '◀', RIGHT: '▶' };

/**
 * 🚨 The incoming-disc warning shared by both cycle modes. The alarm comes from the disc's own direction, climbs in pitch
 * and tightens as it closes; the hand on that side shakes; a red edge lights on that side; and a voice calls the throw.
 */
export class DiscAlarm {
  threat: DiscThreat | null = null; /** what the dash says about it */ line = ''; private t = 0; private spokenAt = -99; private clock = 0; private was = false;
  constructor(private ctx: Ctx) {}
  /** `advice` is what to do about it. Returns the coaching line, or null when nothing is coming. */
  update(...a: Parameters<DiscAlarm['read']>): string | null { const line = this.read(...a); this.line = line ?? ''; return line; }
  clear() { this.threat = null; this.line = ''; }
  private read(dt: number, list: readonly DiscThreat[], me: { x: number; y: number; z: number; h: number }, advice: string, guarded: boolean): string | null {
    this.clock += dt; const w = (this.threat = worst(list)); if (!w) { this.t = 0; this.was = false; return null; }
    const { audio, xr, engine } = this.ctx, side = sideOf(me, me.h, w), k = w.aiming ? 0.05 : clamp(1 - w.eta / 1.8, 0.15, 1);
    if (!this.was && this.clock - this.spokenAt > 5) { this.spokenAt = this.clock; audio.vo('incoming_disc', 'Incoming disc!'); }
    this.was = true; this.t -= dt;
    if (this.t <= 0) {
      this.t = w.aiming ? 0.3 : 0.26 - 0.19 * k;
      // played close by in the right direction: loud enough over an engine, and still easy to place
      const dx = w.x - me.x, dz = w.z - me.z, l = Math.hypot(dx, dz) || 1; audio.sfx('discAlarm', { x: me.x + (dx / l) * 4, y: me.y + 1.2, z: me.z + (dz / l) * 4 }, k);
      if (!guarded) { xr.pulse(side === 'LEFT' ? 'left' : side === 'RIGHT' ? 'right' : 'both', 0.25 + 0.6 * k, 60); if (!w.aiming) engine.hurt(0.2 + 0.35 * k, { x: w.x, y: w.y, z: w.z }); }
    }
    if (guarded) return 'DISC GUARD · INCOMING DISC COVERED';
    return w.aiming ? `${ARROW[side]} DISC LOCK ${side} · ${advice}` : `${ARROW[side]} DISC ${side} · ${Math.max(0, Math.round(w.dist))} m · ${advice}`;
  }
}
