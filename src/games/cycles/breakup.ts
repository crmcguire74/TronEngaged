import { PhasePanel } from './obstacles';
import type { Track } from './track';

/** Seconds a slab shakes before it lets go. */
export const SLAB_WARN = 1.7;

/** 🧱 Half the road that lets go for good. It wakes as the player comes up on it, on the lap it was built to fail. */
export class CrumbleSlab extends PhasePanel {
  /** Race time at which it drops. Infinity until something wakes it. */ fallAt = Infinity;
  constructor(i0: number, i1: number, side: -1 | 1, hw: number, readonly lap: number) { super(i0, i1, side, hw, 0); }
  clock(time: number) { return time; }
  state(time: number, lead = 0): 'solid' | 'warn' | 'open' { return time >= this.fallAt - lead ? 'open' : time >= this.fallAt - SLAB_WARN ? 'warn' : 'solid'; }
}

export const ROUT = { delay: 5, start: 70, near: 34, far: 78, reform: 60 } as const;

/**
 * 🌊 The road coming apart behind the field ('breakaway' sprints). The break hangs back from a rider who keeps their speed
 * up and closes on one who does not. It waits for a player who is off the bike or re-forming, so one mistake is one fall.
 */
export class Rout {
  /** Metres from the start of the road: everything before this has gone. */ at = 0;
  live = false; gap = Infinity;
  constructor(readonly end: number) {}
  /** `me` is the player's distance along the road; returns true on the step it begins. */
  step(dt: number, time: number, me: number, top: number, held: boolean, ease: number): boolean {
    if (!this.live) { if (time < ROUT.delay || me < ROUT.start + 40) return false; this.live = true; this.at = me - ROUT.start; this.gap = ROUT.start; return true; }
    this.gap = me - this.at;
    const pace = this.gap > ROUT.far ? 1.3 : this.gap > ROUT.near + 14 ? 0.82 : 0.6;
    if (!held) this.at = Math.min(this.end, this.at + top * pace * ease * dt);
    this.gap = me - this.at; return false;
  }
  /** The first safe track sample beyond the break, `clear` metres on. */
  safeIdx(t: Track, idx: number, clear: number) { return this.live ? Math.min(t.n - 8, Math.max(idx, Math.ceil((this.at + clear) / t.step))) : idx; }
}
