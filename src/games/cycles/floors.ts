import type { CombatSim, Obstacle } from './combat';

/** 🧱 Arena floor plans for Cycle Combat. An open square is one game; walls that make rooms, avenues and corners are several more. */
export type FloorPlan = 'open' | 'cross' | 'avenues' | 'keep' | 'pinwheel' | 'colonnade' | 'shift';
export const FLOOR_NOTE: Readonly<Record<FloorPlan, string>> = {
  open: '', cross: 'The corners are walled off: four arms and one crossroads. Whoever holds the middle holds the arena.', avenues: 'Long walls split the floor into avenues. Seal one end, then wait at the other.',
  keep: 'A solid keep fills the middle. Nobody sees round it, so check the map before you take a corner.', pinwheel: 'Four walls in a pinwheel. Every lane feeds into the next one, and none of them is a dead end until somebody makes it one.',
  colonnade: 'Rows of columns. Thread them to shake a chaser, and use them as the last side of a trap.', shift: 'The walls move. Blocks marked in amber are about to rise, and the ones standing are about to drop.',
};
export const FLOOR_PLANS: readonly FloorPlan[] = ['cross', 'avenues', 'shift', 'keep', 'colonnade', 'pinwheel', 'shift', 'open'];
interface Block { x: number; z: number; hx: number; hz: number; set?: 0 | 1 }

/** Blocks for a plan, as fractions of the arena's half size. */
const PLANS: Readonly<Record<FloorPlan, readonly Block[]>> = {
  open: [],
  cross: [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => ({ x: x * .78, z: z * .78, hx: .2, hz: .2 })),
  avenues: [-.5, -.24, .24, .5].flatMap((x) => [-1, 1].map((s) => ({ x, z: s * .27, hx: .022, hz: .17 }))),
  keep: [{ x: 0, z: 0, hx: .23, hz: .23 }, ...[[-1, -1], [1, 1]].map(([x, z]) => ({ x: x * .66, z: z * .1, hx: .05, hz: .16 }))],
  pinwheel: [{ x: .38, z: .16, hx: .24, hz: .022 }, { x: -.38, z: -.16, hx: .24, hz: .022 }, { x: -.16, z: .38, hx: .022, hz: .2 }, { x: .16, z: -.38, hx: .022, hz: .2 }],
  colonnade: [-.54, -.27, .27, .54].flatMap((x) => [-.36, 0, .36].map((z) => ({ x, z, hx: .032, hz: .032 }))),
  shift: [
    ...[-.44, .44].flatMap((x) => [-.3, .3].map((z): Block => ({ x, z, hx: .15, hz: .03, set: 0 }))), { x: 0, z: 0, hx: .03, hz: .16, set: 0 },
    ...[-.3, .3].flatMap((x) => [-.34, .34].map((z): Block => ({ x, z, hx: .03, hz: .15, set: 1 }))), { x: 0, z: 0, hx: .16, hz: .03, set: 1 },
  ],
};
/** Seconds between changes of a shifting floor, and how long the next walls are marked before they rise. */
export const SHIFT = { every: 13, warn: 3 } as const;

/** Lays a plan on the floor: each block shrinks, then gives way, if a spawn lane, ramp, gate, beacon or rail needs the ground. */
export function planObstacles(plan: FloorPlan, H: number, free: (x: number, z: number, hx: number, hz: number) => boolean): Obstacle[] {
  return PLANS[plan].flatMap((b): Obstacle[] => {
    for (const k of [1, .75, .55]) {
      const hx = Math.max(1, Math.round(b.hx * H * (b.hx < .04 ? 1 : k))), hz = Math.max(1, Math.round(b.hz * H * (b.hz < .04 ? 1 : k))), x = Math.round(b.x * H), z = Math.round(b.z * H);
      if (free(x, z, hx, hz)) return [{ x, z, hx, hz, state: b.set === 1 ? 'off' : 'solid', t: 0, dyn: false, kind: 'pillar', set: b.set }];
    }
    return [];
  });
}

/** ↕️ Runs a shifting floor: warn, drop the standing set, raise the marked one. Never raises a wall under a rider or in their face. */
export class FloorShift {
  private at: number = SHIFT.every; private next: 0 | 1 = 1; private warned = false;
  constructor(private sim: CombatSim, private fill: (o: Obstacle, on: boolean) => void) {}
  /** Seconds until the walls change. */ get left() { return this.at - this.sim.time; }
  step(dt: number) {
    const s = this.sim, all = s.obstacles;
    if (!this.warned && s.time > this.at - SHIFT.warn) { this.warned = true; all.forEach((o, i) => { if (o.set === this.next && o.state === 'off') { o.state = 'warn'; s.events.push({ type: 'obstacleWarn', index: i, quiet: true }); } }); s.events.push({ type: 'shiftWarn' }); }
    if (s.time >= this.at) { all.forEach((o) => { if (o.set !== undefined && o.set !== this.next && o.state !== 'off') { if (o.state === 'solid') this.fill(o, false); o.state = 'off'; } }); this.next = this.next ? 0 : 1; this.at += SHIFT.every; this.warned = false; s.events.push({ type: 'shift' }); }
    // anything marked whose time has come goes up as soon as the ground is clear
    for (const o of all) if (o.set !== undefined && o.state === 'warn' && o.set !== this.next) {
      o.t -= dt; if (o.t > 0) continue;
      if (s.cycles.some((c) => { if (!c.alive || c.lvl) return false; const [dx, dz] = [[1, 0], [0, 1], [-1, 0], [0, -1]][c.dir], run = c.speed * .55; for (let d = 0; d <= run; d += 2) if (Math.abs(c.x + dx * d - o.x) < o.hx + 2 && Math.abs(c.z + dz * d - o.z) < o.hz + 2) return true; return false; })) { o.t = .3; continue; }
      o.state = 'solid'; o.since = s.time; this.fill(o, true); s.events.push({ type: 'obstacleUp', index: all.indexOf(o), quiet: true });
    }
  }
}
