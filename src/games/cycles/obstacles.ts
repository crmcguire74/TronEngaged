import type { Track } from './track';

/** How long a freighter is, tail ramp to nose, in metres. */
export const HAULER_LENGTH = 11;
const PERIOD = 5.2, WARN = 2.5, OPEN = 3.6;

/** Half the road, a few metres long, that drops out on a fixed cycle: solid, then a warning, then open. */
export class PhasePanel {
  constructor(readonly i0: number, readonly i1: number, readonly side: -1 | 1, readonly hw: number, readonly phase: number) {}
  /** 0..1 through the cycle's own clock, in seconds. */
  clock(time: number) { return (((time + this.phase * PERIOD) % PERIOD) + PERIOD) % PERIOD; }
  /** `lead` widens the unsafe window, for riders planning ahead. */
  state(time: number, lead = 0): 'solid' | 'warn' | 'open' { const c = this.clock(time); return c >= OPEN - lead ? 'open' : c >= WARN ? 'warn' : 'solid'; }
  /** The painted edge is a little inside the lethal one, so a wheel on the line survives. */
  holds(idx: number, d: number) { return idx >= this.i0 && idx <= this.i1 && d * this.side > 0.55; }
}

/** A hover freighter running the course slower than the field. `p` is its tail, in fractional track samples. */
export class Hauler {
  d: number;
  constructor(public p: number, readonly lane: number, readonly v: number) { this.d = lane; }
  step(t: Track, time: number, dt: number) {
    this.p += (this.v * dt) / t.step; if (this.p >= t.n - 12) this.p = t.closed ? this.p - t.n + 12 : 60;
    if (this.p < 0) this.p += t.n;
    this.d = this.lane * Math.cos(time * 0.16 + this.lane);
  }
  /** Metres from a rider to this freighter's tail: positive while it is still ahead. */
  ahead(t: Track, idx: number) { let k = this.p - idx; if (t.closed) { if (k > t.n / 2) k -= t.n; else if (k < -t.n / 2) k += t.n; } return k * t.step; }
}
