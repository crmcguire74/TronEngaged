import { eject, recover, riderHit, REMOUNT_TIME, type FallenRider } from './recovery';
import { hitOnFoot, knock, stepWalk, throwRider, type FootInput } from './onFoot';
import { strafeHits, strafeOver, type Strafe } from './gunship';
import { slalom, SlalomRun, type Apex } from './slalom';
import { Shutter } from './shutter';
import { CROSS, Crossing } from './freight';
import { FluxField } from './flux';
import { Rng, approach, clamp, lerp, wrapAngle } from '../../engine/math';
import type { SimEvent } from '../../engine/events';
import type { RaceStats } from '../../progression/scoring';
import { CrumbleSlab, ROUT, Rout, SLAB_WARN } from './breakup';
import { gapAt, inFeature, lateral, nearestIdx, surfaceY, trackPoint, wrapIdx, type Track } from './track';
import { DISC_TELL } from './discAlarm';
import { Hauler, HAULER_LENGTH, PhasePanel } from './obstacles';

export type RaceFormat = 'circuit' | 'sprint' | 'elimination' | 'timetrial' | 'pursuit' | 'gauntlet';
export interface VehicleStats { top: number; accel: number; handling: number }
export const VEHICLES: Record<string, VehicleStats & { label: string; blurb: string }> = {
  blade: { label: 'Blade', blurb: 'Quick off the line, responsive in bends', top: 60, accel: 28, handling: 1.05 },
  azure: { label: 'Azure Mk I', blurb: 'Balanced all-rounder', top: 62, accel: 26, handling: 1 },
  jade: { label: 'Jade Lancer', blurb: 'Sharper handling, lower top end', top: 59.5, accel: 25, handling: 1.15 },
  ember: { label: 'Ember Rush', blurb: 'Explosive acceleration', top: 61, accel: 31, handling: 0.97 },
  violet: { label: 'Violet Apex', blurb: 'Highest top speed, heavy steering', top: 66, accel: 23, handling: 0.9 },
  argon: { label: 'Argon Runner', blurb: 'Light chassis, quick direction changes', top: 60.5, accel: 28, handling: 1.1 },
  moto: { label: 'Moto Bulk', blurb: 'Heavy: hard to shove, slow to turn', top: 63, accel: 24, handling: 0.84 },
  // Every machine has to give something up: Agile corners best and is the slowest in a straight line, Flynn's is
  // near the top end but lazy to turn and slow to build speed. Without the trade they were simply upgrades, and the
  // field they were dropped into got quicker across the board.
  wraith: { label: 'Wraith', blurb: 'Rapid launch with steady handling', top: 59, accel: 29, handling: 1.06 },
  agile: { label: 'Agile', blurb: 'Corners best on the grid, slowest down a straight', top: 57.5, accel: 27, handling: 1.2 },
  monolith: { label: 'Monolith', blurb: 'Enclosed shell: planted in the corners, strong down a straight', top: 63.5, accel: 25.5, handling: 0.98 },
  flynn: { label: "Flynn's", blurb: 'Big top end, heavy steering and a slow build', top: 64.5, accel: 23.5, handling: 0.88 },
  halberd: { label: 'Halberd', blurb: 'Strong launch and a high top end, wide in tight bends', top: 65, accel: 27, handling: 0.89 },
  solstice: { label: 'Solstice', blurb: 'Settled at speed, sharp to turn, gentle off the line', top: 62.5, accel: 23, handling: 1.13 },
  chronos: { label: 'Chronos', blurb: 'Even in every way: exact steering, an honest top end, no surprises', top: 62, accel: 26, handling: 1.05 },
  carousel: { label: 'Carousel', blurb: 'Leaps off the line and swings through bends, short of breath on a long straight', top: 58.5, accel: 28.5, handling: 1.12 },
};
export interface RaceIntent extends FootInput { steer: number; accel: number; brake: number; boost: boolean; ability: boolean; /** rivals only: fire a stun pulse */ pulse?: boolean; /** disc tiers: hurl a disc at the rider ahead */ disc?: boolean }
/**
 * A disc thrown from the saddle ('discs' tiers). It flies in track space - `p` along the road in sample units, `d`
 * across it in metres - so it follows the road through bends and over crests, homing gently on its target's lane.
 * A hit stalls the rider it strikes. The homing rate is below what a rider can steer, so a disc is always dodgeable.
 */
export interface RaceDisc { id: number; owner: number; target: number; p: number; d: number; v: number; life: number; x: number; y: number; z: number }
export const DISC_COOLDOWN = 4, DISC_RANGE = 70;
export interface RaceRival { skill: number; model: string }
/** Crosswind timing in seconds, and its push in metres a second at full blow. */
export const GUST = { calm: 6, warn: 1.7, blow: 2.8, push: 5.4 } as const;
export interface RaceConfig {
  track: Track; seed: number; laps: number; format: RaceFormat; rivals: readonly RaceRival[]; modifiers: readonly string[];
  pressure?: number; aiSkill: number; hazardMul: number; resources: number; passPlace: number; playerModel: string; hazards: number; pads: number;
}
export interface Racer {
  id: number; isPlayer: boolean; model: string; veh: VehicleStats; skill: number;
  x: number; y: number; z: number; px: number; py: number; pz: number; h: number; ph: number; vx: number; vz: number; speed: number; steer: number;
  idx: number; d: number; lap: number; cp: number; progress: number; place: number;
  vaultTime: number; /** Off a kicker: true from the lip to the landing, with the vertical speed that carries the arc. */ air?: boolean; vy?: number; airT?: number; boost: number; boosting: boolean; drifting: boolean; driftT: number; slip: number; stun: number; scrape: boolean; pulseCd: number;
  finished: boolean; finishT: number; out: boolean; integrity: number; slow: boolean; draft: boolean; intent: RaceIntent;
  /** Light-wall events: seconds of wall still to lay, cooldown, and where the last piece ended. */ wallT: number; wallCd: number; wx: number; wz: number;
  fallen?: FallenRider;
  /** Dropping out of the world: the speed of the fall while down in the void. */ sink?: number;
  /** Lateral speed imparted by a disc, in metres per second. */ discKick: number;
  /** Ramming: time left as a shoved rider, and the sideways shove still carrying it. */ shoveT: number; shx: number; shz: number; /** grace after being walled or rammed, so a rider is never chain-stalled */ graceT: number;
  /** Disc tiers: seconds until this rider can throw again. */ discCd: number; /** seconds until a called throw leaves the hand */ aimT?: number; /** seconds until another contact can register as a fresh impact */ bumpCd: number; /** passing: the side a rival committed to (-1/1, 0 none), and how long it has been held up */ passSide: number; stuckT: number;
  /** Taken down (derezzed on a wall or thrown off the road): seconds until this rider re-forms on the track. */ downT: number; /** Catch-up pacing: above 1 while a rival trails the player, a touch below while it leads. */ pace: number;
}
/** One piece of light wall laid behind a racer. It destroys rivals that ride into it and stuns the player. */
export interface WallSeg { owner: number; x0: number; z0: number; x1: number; z1: number; y: number; until: number }
export const WALL_LAY = 1.8, WALL_LIFE = 4.5, WALL_COOLDOWN = 8;
/** No light walls for the opening seconds: walling a bunched grid at the start took half the field out at once. */
export const OPENING_WALL_LOCK = 10;
/** Owner id of a barrier dropped by the interceptor: no rider has it, so it is live for the whole field. */
export const INTERCEPTOR_ID = 0;
/**
 * Air interceptor: a light jet that shadows the circuit, runs down the leader and drops a hardlight barrier across
 * part of the lane ahead of it. The barrier is an ordinary light wall owned by nobody, so every rider has to read it
 * and go round. `lead` is how far ahead of its target the run is laid, in metres.
 */
export interface Interceptor { idx: number; d: number; y: number; x: number; z: number; target: number; cd: number; runT: number; lead: number }
export interface Hazard { contacts?: Set<number>; idx: number; d: number; r: number; amp: number; w: number; phase: number; x: number; y: number; z: number }
export interface Pad { i0: number; i1: number; d: number; hw: number }
/** Charge gate: a hoop over part of the lane. Riding through it recharges your light wall at once. */
export interface ChargeGate { idx: number; d: number; r: number; flash: number }
export interface SlowZone { i0: number; i1: number }

const RACER_R = 0.85;
/** Seconds the player's cycle takes to re-materialise on the road before it is released. */
export const REBUILD = 1.35;
/** How often a rival's disc throws the player, when the last one did not. */
const THROW_ODDS = 0.55;
const pt = { x: 0, y: 0, z: 0 };

export class RaceSim {
  readonly cfg: RaceConfig; readonly rng: Rng; readonly track: Track;
  /** True in light-wall events: the ability lays a wall instead of firing a pulse. */ readonly lightwalls: boolean; walls: WallSeg[] = [];
  /** True where a rider at super speed can shove another off line; shoved into a rail or a wall, a rival is destroyed. */ readonly ramming: boolean;
  /** Disc tiers: discs in flight. */ flying: RaceDisc[] = []; readonly discsOn: boolean; private discId = 1;
  /** Rivals share one throw timer, so the field takes turns: a disc at the player at most every 5 s (shorter on harder settings). */ private rivalDiscT = 8; /** seconds between rival throws at the player before difficulty scaling; longer on the tiers that introduce discs */ private discGap = 5;
  racers: Racer[] = []; hazards: Hazard[] = []; pads: Pad[] = []; gates: ChargeGate[] = []; slows: SlowZone[] = []; events: SimEvent[] = [];
  /** Present on tiers with the 'interceptor' modifier. */ jet: Interceptor | null = null;
  readonly gunship: boolean;
  time = 0; state: 'active' | 'won' | 'lost' = 'active'; checkpoints: number[] = []; parTime: number;
  /** 🌬️ Crosswind ('gusts'): blows across open road on a world bearing. Tunnels are out of it. */ readonly gust = { on: false, phase: 'calm' as 'calm' | 'warn' | 'blow', t: 6, blow: 0, x: 0, z: 0 };
  /** ⏱️ Seconds left on the checkpoint clock ('rush'), or Infinity where there is none. */ clock = Infinity; private split = 0;
  readonly arches: Apex[] = [];
  private runs: SlalomRun[] = [];
  discGuard = false;
  readonly shutters: Shutter[] = [];
  readonly fields: FluxField[] = [];
  /** Road panels that drop out on a cycle ('phase-road'), and hover freighters to weave round or launch off ('haulers'). */ readonly panels: PhasePanel[] = []; readonly haulers: Hauler[] = [];
  stats: RaceStats = { place: 1, field: 1, breaches: 0, time: 0, parTime: 0, overtakes: 0, cleanSections: 0, sections: 0, scrapes: 0, driftMeters: 0, bestLap: 0, takedowns: 0 };
  /** The field shares one rhythm for laying walls, so a rider in the pack is not walled over and over. */ private rivalWallAt = 0;
  player!: Racer; elimT = 0; elimEvery = 0; private lapStart = 0; private sectorClean = true; private endT = -1; private lastPlace = 0;

  readonly vault: boolean;
  private lastVault = -1;
  linkUntil = 0;
  overdriveUntil = 0;
  constructor(cfg: RaceConfig) {
    this.cfg = cfg; this.rng = new Rng(cfg.seed); const t = (this.track = cfg.track); // every race against other riders has the light wall; later tiers add ramming
    this.vault = cfg.modifiers.includes('vault');
    const hasJet = cfg.modifiers.includes('interceptor'); this.gunship = cfg.modifiers.includes('gunship'); this.strafeT = 9;
    // the interceptor drops light walls, so wall simulation is on for its events even where no rider carries one.
    // 'no-walls' turns them off for events that are meant to be a clean speed contest.
    this.discsOn = cfg.modifiers.includes('discs') || cfg.modifiers.includes('discs-lite'); this.discGap = cfg.modifiers.includes('discs-lite') ? 11 : 5;
    this.lightwalls = hasJet || (cfg.rivals.length > 0 && cfg.format !== 'timetrial' && cfg.format !== 'gauntlet' && !cfg.modifiers.includes('no-walls'));
    this.ramming = this.lightwalls && cfg.rivals.length > 0 && cfg.modifiers.includes('ramming');
    if (hasJet) this.jet = { idx: 0, d: 0, y: 0, x: 0, z: 0, target: 0, cd: 7, runT: 0, lead: 95 };
    const solo = cfg.format === 'timetrial' || cfg.format === 'gauntlet';
    const rivals = solo ? [] : cfg.rivals;
    const n = rivals.length + 1;
    // starting grid: two columns behind the line, player at the back of the grid
    for (let i = 0; i < n; i++) {
      const isPlayer = i === n - 1, r = isPlayer ? null : rivals[i];
      const row = Math.floor(i / 2), col = i % 2 ? 1 : -1; let idx = wrapIdx(t, (t.closed ? t.n : 0) - 4 - row * 4 + (t.closed ? 0 : 20));
      if (cfg.format === 'pursuit' && !isPlayer) idx = wrapIdx(t, Math.round(t.n * 0.13));
      trackPoint(t, idx, col * t.width * 0.2, pt);
      const model = r ? r.model : cfg.playerModel;
      // Original rival grids used Azure handling for Wraith. Preserve their racing lines.
      const base = r && model === 'wraith' && !cfg.modifiers.includes('elite') ? VEHICLES.azure : VEHICLES[model] ?? VEHICLES.azure;
      const sk = r ? clamp(r.skill + cfg.aiSkill, 0.05, 1) : 1;
      const veh = r ? { top: base.top * (0.88 + 0.12 * sk) * (cfg.format === 'pursuit' ? 0.95 : 1), accel: base.accel * (0.9 + 0.1 * sk), handling: base.handling } : base;
      const h = Math.atan2(t.tx[idx], t.tz[idx]);
      const lapOff = t.closed && idx > t.n / 2 && !(cfg.format === 'pursuit' && !isPlayer) ? -1 : 0;
      this.racers.push({ id: i + 1, isPlayer, discCd: isPlayer ? 0 : 5 + i * 1.3, model, veh, skill: sk, x: pt.x, y: pt.y, z: pt.z, px: pt.x, py: pt.y, pz: pt.z, h, ph: h, vx: 0, vz: 0, speed: 0, steer: 0, idx, d: col * t.width * 0.2, lap: lapOff, cp: 0, progress: 0, place: i + 1, vaultTime: 0, boost: isPlayer ? clamp(0.5 * cfg.resources, 0, 1) : 0.4, boosting: false, drifting: false, driftT: 0, slip: 0, stun: 0, scrape: false, pulseCd: 6, finished: false, finishT: 0, out: false, integrity: Math.max(2, Math.round(4 * cfg.resources)), slow: false, draft: false, wallT: 0, wallCd: OPENING_WALL_LOCK, wx: pt.x, wz: pt.z, discKick: 0, shoveT: 0, shx: 0, shz: 0, graceT: 0, bumpCd: 0, passSide: 0, stuckT: 0, downT: 0, pace: 1, intent: { steer: 0, accel: 0, brake: 0, boost: false, ability: false } });
    }
    this.player = this.racers[n - 1];
    const C = t.closed ? 4 : 5; for (let i = 1; i <= C; i++) this.checkpoints.push(Math.min(t.n - 2, Math.round((i * t.n) / (t.closed ? C : C + 0.02)) % (t.closed ? t.n : 1e9)));
    if (t.closed) this.checkpoints[C - 1] = 0;
    // hazards, boost pads and storm cells, kept off the start straight
    const free = (i: number) => i > 40 && i < t.n - 30;
    for (let k = 0; k < cfg.pads; k++) { const i0 = Math.round(((k + 0.5) / cfg.pads) * t.n + this.rng.range(-10, 10)); if (free(i0)) this.pads.push({ i0, i1: i0 + 7, d: this.rng.range(-0.5, 0.5) * (t.width / 2 - 3), hw: 2.6 }); }
    if ((this.lightwalls || this.vault) && cfg.modifiers.includes('charge-gates')) { const ng = cfg.modifiers.includes('charge-gates-4') ? 4 : 3; for (let k = 0; k < ng; k++) { const idx = Math.round(((k + 0.3) / ng) * t.n + this.rng.range(-6, 6)); if (free(idx) && (this.vault || !this.pads.some((p) => Math.abs(p.i0 - idx) < 14))) this.gates.push({ idx, d: (k % 2 ? 1 : -1) * (t.width / 2 - 4.2) * this.rng.range(0.35, 0.8), r: 3.1, flash: 0 }); } }
    if (cfg.modifiers.includes('launch-gate')) {
      // A held boost from the starting line should carry a new rider through the first hoop.
      this.player.boost = 1;
      const idx = Math.round(56 / t.step);
      if (this.gates.length && this.gates[0].idx < .2 * t.n) this.gates.shift();
      this.gates.unshift({ idx, d: 0, r: 3.6, flash: 0 });
    }
    const hz = Math.round(cfg.hazards * cfg.hazardMul);
    for (let k = 0; k < hz; k++) {
      const idx = Math.round(((k + 0.7) / hz) * t.n + this.rng.range(-8, 8)); if (!free(idx)) continue;
      const sweep = cfg.modifiers.includes('sweepers') && k % 2 === 0, lim = t.width / 2 - 2;
      this.hazards.push({ idx, d: sweep ? 0 : this.rng.range(-lim, lim), r: 1.3, amp: sweep ? lim : 0, w: this.rng.range(0.9, 1.5), phase: this.rng.range(0, 6), x: 0, y: 0, z: 0 });
    }
    if (cfg.modifiers.includes('storm')) for (let k = 0; k < 3; k++) { const i0 = Math.round(((k + 0.45) / 3) * t.n); this.slows.push({ i0, i1: i0 + Math.round(70 / t.step) }); }
    const count = 2 + Math.floor((cfg.pressure ?? 0)*4);
    for (let i=0; i<count; i++) {
      // Leave a clear run to the first jump. Keep clear of red plates.
      let idx = Math.round(t.n * (.24 + .65*i/count));
      while (idx < t.n-2 && (this.hazards.some(h => Math.abs(h.idx-idx)<6) ||
        this.gates.some(g => Math.abs(g.idx-idx)<6))) idx++;
      this.fieldIndices.push(idx);
      this.fields.push(new FluxField(0,0,Math.min(3,t.width*.19)));
    }
    const pressure = cfg.pressure ?? 0;
    if (cfg.hazardMul >= 1 && pressure >= 2/83) {
      const total = 1 + Math.floor(pressure*2.99);
      for (let i=0; i<total; i++) {
        const start = Math.round(t.n*(.14 + i*.82/total));
        let idx = start;
        const busy = (k:number) => Math.abs(k-idx)*t.step < 32;
        while (idx<t.n-3 && (this.hazards.some(h=>busy(h.idx)) || this.gates.some(g=>busy(g.idx))
          || this.fieldIndices.some(busy) || this.shutters.some(g=>busy(g.idx)))) idx++;
        if (idx<t.n-3) this.shutters.push(new Shutter(t.x[idx],t.y[idx],t.z[idx],
          -t.tz[idx], t.tx[idx],t.bank[idx],t.width/2,pressure,idx));
      }
    }
    if (cfg.modifiers.includes('slalom')) {
      this.arches = slalom(t,pressure,[...this.fieldIndices,...this.hazards.map(h=>h.idx),
        ...this.gates.map(g=>g.idx),...this.shutters.map(g=>g.idx)]);
      this.runs = this.racers.map(()=>new SlalomRun());
    }
    if (t.gaps.length) this.clearJumps();
    this.addObstacles();
    if (cfg.modifiers.includes('breakaway') && !t.closed) this.rout = new Rout((t.n - 1) * t.step - 70);
    this.updateHazards(true);
    const laps = t.closed ? cfg.laps : 1, pv = VEHICLES[cfg.playerModel] ?? VEHICLES.azure;
    this.gust.on = cfg.modifiers.includes('gusts');
    // the clock buys a fixed pace: brisk from Standard up, forgiving on Apprentice, with a cushion on the grid
    if (cfg.modifiers.includes('rush')) { this.split = t.length / (t.closed ? 4 : 5) / (pv.top * (cfg.aiSkill < 0 ? 0.5 : 0.6 + 0.06 * (cfg.pressure ?? 0))); this.clock = this.split + 9; }
    this.parTime = this.stats.parTime = (t.length * laps) / (pv.top * (cfg.format === 'timetrial' ? 0.56 : 0.7));
    this.stats.field = n;
    if (cfg.format === 'elimination') { this.elimEvery = Math.max(14, (t.length * laps) / (pv.top * 0.72) / Math.max(1, n - 1)); this.elimT = this.elimEvery; }
    this.lastPlace = n;
  }

  /** Nothing sits on a run-up or a landing: anything the course put there is taken away, and checkpoints move past it. */
  private clearJumps() {
    const t = this.track, m = (d: number) => d / t.step;
    const near = (i0: number, i1 = i0) => t.gaps.some((g) => i1 > g.i0 - m(46) && i0 < g.i1 + m(52));
    const keep = <T>(list: T[], ok: (v: T) => boolean) => { const kept = list.filter(ok); list.length = 0; list.push(...kept); };
    keep(this.hazards, (h) => !near(h.idx)); keep(this.pads, (p) => !near(p.i0, p.i1)); keep(this.gates, (g) => !near(g.idx));
    keep(this.shutters, (g) => !near(g.idx)); keep(this.slows, (s) => !near(s.i0, s.i1));
    const live = this.fieldIndices.map((i) => !near(i)); keep(this.fields, (f) => live[this.fields.indexOf(f)]); keep(this.fieldIndices, (i) => !near(i));
    this.checkpoints = this.checkpoints.map((c) => { const g = t.gaps.find((j) => c > j.i0 - 6 && c < j.i1 + 8); return g ? g.i1 + 10 : c; });
    // a speed strip leads into every jump, so arriving slow is a choice
    for (const g of t.gaps) this.pads.push({ i0: g.i0 - Math.round(m(42)), i1: g.i0 - Math.round(m(26)), d: 0, hw: Math.min(4.4, t.width * 0.32) });
  }
  /** The road breaking up behind the field ('breakaway'). */ rout: Rout | null = null;
  /** Level crossings ('crossing'). */ readonly crossings: Crossing[] = [];
  /** Slabs of a 'crumble' course, which are also in `panels`. */ readonly slabs: CrumbleSlab[] = [];
  private stepBreakup(dt: number) {
    const t = this.track, P = this.player;
    for (const s of this.slabs) {
      if (s.fallAt < Infinity) continue;
      let k = s.i0 - P.idx; if (t.closed && k < 0) k += t.n;
      const lap = P.lap + (t.closed && s.i0 < P.idx ? 1 : 0), ahead = k * t.step;
      // timed so it goes just before the player gets there: seen, never sprung
      if (lap < s.lap || ahead < 24 || ahead > 18 + Math.max(P.speed, 18) * (SLAB_WARN + 0.75) || P.fallen || P.downT > 0 || P.finished) continue;
      s.fallAt = this.time + SLAB_WARN; this.events.push({ type: 'slabWarn', index: this.slabs.indexOf(s), x: t.x[s.i0], y: t.y[s.i0], z: t.z[s.i0], at: s.fallAt });
    }
    const R = this.rout; if (!R) return;
    if (R.step(dt, this.time, P.idx * t.step, P.veh.top, !!P.fallen || P.downT > 0 || P.graceT > 0 || P.finished, this.cfg.hazardMul < 1 ? 0.86 : 1)) this.events.push({ type: 'routStart' });
    if (!R.live) return;
    for (const r of this.racers) if (!r.out && !r.finished && r.downT <= 0 && r.graceT <= 0 && r.idx * t.step < R.at) {
      if (r.isPlayer) this.sectorClean = false;
      this.takedown(r, 'void', 0);
    }
  }
  private addObstacles() {
    const t = this.track, mods = this.cfg.modifiers, p = this.cfg.pressure ?? 0;
    const busy = (i: number) => t.gaps.some((g) => i > g.i0 - 50 && i < g.i1 + 34) || [...this.shutters, ...this.gates, ...this.hazards].some((o) => Math.abs(o.idx - i) < 14) || this.fieldIndices.some((f) => Math.abs(f - i) < 14);
    if (mods.includes('phase-road')) {
      const count = 5 + Math.round(p * 3);
      for (let k = 0; k < count; k++) {
        let i = Math.round(t.n * (0.13 + 0.8 * k / count)); const end = Math.min(t.n - 30, i + Math.round(t.n * 0.7 / count));
        while (i < end && (busy(i) || busy(i + 9))) i++;
        if (i < end) this.panels.push(new PhasePanel(i, i + Math.max(6, Math.round(15 / t.step)), k % 2 ? 1 : -1, t.width / 2, k * 0.37));
      }
    }
    if (mods.includes('crumble')) {
      const count = 7 + Math.round(p * 3), laps = t.closed ? Math.max(1, this.cfg.laps) : 1, len = Math.max(7, Math.round(18 / t.step)), near = (f: number, i: number) => f > i - 9 && f < i + len + 5, used = (i: number) => t.gaps.some((g) => i + len > g.i0 - 40 && i < g.i1 + 30)
        || [...this.shutters, ...this.gates, ...this.hazards].some((o) => near(o.idx, i)) || this.fieldIndices.some((f) => near(f, i)) || this.pads.some((q) => near(q.i0, i) || near(q.i1, i));
      for (let k = 0; k < count; k++) {
        let i = Math.round(t.n * (0.12 + 0.82 * k / count)); const end = Math.min(t.n - 34, i + Math.round(t.n * 0.62 / count));
        while (i < end && used(i)) i++;
        if (i < end) this.slabs.push(new CrumbleSlab(i, i + len, k % 2 ? 1 : -1, t.width / 2, k % 2 ? Math.min(1, laps - 1) : 0));
      }
      this.panels.push(...this.slabs);
    }
    if (mods.includes('crossing')) {
      const reach = CROSS.reach + 7, room = (i: number) => { // open road, level, with nothing of the circuit under the line
        if (busy(i) || t.features.some((f) => f.kind !== 'canyon' ? i > f.i0 - 8 && i < f.i1 + 8 : i > f.i0 - 20 && i < f.i1 + 20) || Math.abs(t.bank[i]) > 0.12 || this.panels.some((q) => i > q.i0 - 10 && i < q.i1 + 10)) return false;
        for (let j = 0; j < t.n; j += 2) { let k = Math.abs(j - i); if (t.closed) k = Math.min(k, t.n - k); if (k * t.step < 34) continue; const dx = t.x[j] - t.x[i], dz = t.z[j] - t.z[i], along = dx * t.tx[i] + dz * t.tz[i], across = -dx * t.tz[i] + dz * t.tx[i]; if (Math.abs(along) < 8 + t.width / 2 && Math.abs(across) < reach + t.width / 2) return false; }
        return true;
      };
      for (let k = 0; k < 2; k++) { const i0 = Math.round(t.n * (0.3 + 0.36 * k)), end = Math.min(t.n - 40, i0 + Math.round(t.n * 0.3)); let i = i0; while (i < end && !room(i)) i++; if (i < end) this.crossings.push(new Crossing(t, i, k * 3.7)); }
    }
    if (mods.includes('haulers')) {
      const count = 3 + Math.round(p * 2);
      for (let k = 0; k < count; k++) this.haulers.push(new Hauler(t.n * (0.12 + 0.86 * k / count), (k % 2 ? 1 : -1) * (t.width / 2 - 3.4), 21 + (k % 3) * 2.5));
    }
  }

  totalLaps() { return this.track.closed ? this.cfg.laps : 1; }
  readonly fieldIndices:number[] = [];
  private updateHazards(initial = false) {
    for (let i=0; i<this.fields.length; i++) {
      const f=this.fields[i], t=this.track;
      const d = Math.sin(this.time*(.55+.65*(this.cfg.pressure ?? 0))+i*2.4)*t.width*.24;
      trackPoint(t,this.fieldIndices[i],d,f);
    }
    for (const h of this.hazards) {
      if (!initial && !h.amp) continue;
      const d = h.amp ? Math.sin(this.time * h.w + h.phase) * h.amp : h.d; h.d = d; trackPoint(this.track, h.idx, d, pt); h.x = pt.x; h.y = pt.y; h.z = pt.z; } }

  step(dt: number, intent: RaceIntent) {
    // finished: freeze in place (prev = current), or the view keeps blending between the last two steps and everything shakes
    if (this.state !== 'active') { for (const r of this.racers) { r.px = r.x; r.py = r.y; r.pz = r.z; r.ph = r.h; } return; }
    this.time += dt; this.stats.time = this.time;
    if (this.gust.on) this.stepGust(dt); if (this.clock < Infinity && !this.player.finished) this.clock = Math.max(0, this.clock - dt);
    this.updateHazards(); while (this.walls.length && this.walls[0].until < this.time) this.walls.shift();
    for (const g of this.gates) g.flash = Math.max(0, g.flash - dt);
    for (const r of this.racers) { r.bumpCd = Math.max(0, r.bumpCd - dt); if (r.out) continue; if (r.downT > 0) { this.reform(r, dt); continue; } if (r.fallen) { this.recoverRider(r,dt,r.isPlayer ? intent : undefined); continue; } if (!r.isPlayer) this.drive(r, dt); this.stepRacer(r, r.isPlayer ? intent : r.intent, dt); }
    if (this.slabs.length || this.rout) this.stepBreakup(dt);
    if (this.jet) this.stepJet(dt); if (this.gunship) this.stepGunship(dt);
    for (const h of this.haulers) h.step(this.track, this.time, dt);
    if (this.discsOn) this.stepDiscs(dt);
    for (const r of this.racers) if (r.fallen && !r.out) this.checkRider(r);
    // rider contact
    for (let i = 0; i < this.racers.length; i++) for (let j = i + 1; j < this.racers.length; j++) {
      const a = this.racers[i], b = this.racers[j]; if (a.fallen || b.fallen || a.vaultTime > 0 || b.vaultTime > 0 || a.out || b.out || a.downT > 0 || b.downT > 0) continue;
      const dx = b.x - a.x, dz = b.z - a.z, dist = Math.hypot(dx, dz);
      const reach=2*RACER_R+(this.time>4 && (a.isPlayer || b.isPlayer) ? .16 : 0);
      if (dist < reach && dist > 1e-4 && Math.abs(a.y-b.y)<1.4) this.contact(a, b, dx / dist, dz / dist, (reach-dist)/2);
    }
    this.rank();
    this.rules(dt);
  }

  /** Sessions switch this on: a player thrown by a disc runs back, instead of the scripted return. A light wall never throws: it digitises. */ freeFoot = false;
  /** The last disc left the player in the saddle, so the next one may throw them. */ private heldOn = true;
  private unseat(r: Racer, cause: string, forward: number, sideways: number) {
    const t = this.track, i = r.idx, lim = t.width / 2 - 1.6, fx = Math.sin(r.h), fz = Math.cos(r.h);
    r.d = clamp(r.d, -lim, lim); trackPoint(t, i, r.d, pt); r.x = r.px = pt.x; r.y = r.py = pt.y; r.z = r.pz = pt.z;
    r.speed = r.vx = r.vz = r.wallT = r.shoveT = r.discKick = r.steer = r.slip = 0; r.boosting = r.drifting = r.air = false; r.vaultTime = 0; r.stun = 0.5;
    r.fallen = throwRider(r.x, r.y, r.z, fx * forward - t.tz[i] * sideways, fz * forward + t.tx[i] * sideways, i);
    this.stats.spills = (this.stats.spills ?? 0) + 1; this.events.push({ type: 'spill', id: r.id, player: r.isPlayer, cause, x: r.x, y: r.y, z: r.z });
  }
  /** A break in the road close by: nowhere to land, so the old re-form applies. */
  private nearGap(i: number) { return this.track.gaps.some((g) => i > g.i0 - 16 && i < g.i1 + 10); }
  private walkRider(r: Racer, dt: number, input?: FootInput) {
    const f = r.fallen!, w = f.walk!, t = this.track, lim = t.width / 2 - 0.6; r.px = r.x; r.py = r.y; r.pz = r.z; r.ph = r.h; r.stun = 0.5;
    const back = stepWalk(f, w, dt, input, { bike: r, place: (x, z) => {
      const i = nearestIdx(t, x, z, w.idx); let d = clamp(lateral(t, i, x, z), -lim, lim); if (gapAt(t, i)) return null; w.idx = i;
      for (const q of this.slabs) if (d * q.side > 0.3 && q.holds(i, q.side) && q.state(this.time) === 'open') d = 0.3 * q.side;
      const over = lateral(t, i, x, z) - d; return { x: x + t.tz[i] * over, y: surfaceY(t, i, d), z: z - t.tx[i] * over };
    } });
    if (!back) return;
    r.fallen = undefined; r.stun = 0; r.graceT = 2.5; r.wallCd = Math.max(r.wallCd, 3); r.h = r.ph = Math.atan2(t.tx[r.idx], t.tz[r.idx]);
    r.boost = Math.min(1, r.boost + 0.35); r.speed = r.veh.top * 0.8; r.vx = Math.sin(r.h) * r.speed; r.vz = Math.cos(r.h) * r.speed;
    this.events.push({ type: 'remount', id: r.id, x: r.x, y: r.y, z: r.z });
  }
  strafe: Strafe | null = null; private strafeT = 0; private strafeId = 0;
  /**
   * The gunship ('gunship' tiers) holds station up the road and fires back down one or two of three lanes, timed so the
   * player reaches the lanes as they burn. One lane is always clean.
   */
  private stepGunship(dt: number) {
    const t = this.track, P = this.player, s = this.strafe;
    if (!s) {
      this.strafeT -= dt; if (this.strafeT > 0 || P.fallen || P.downT > 0 || P.finished || P.speed < 16 || P.air) return;
      const v = Math.max(P.speed, 22), near = P.idx + Math.round((v * 1.7) / t.step), far = near + Math.round(58 / t.step);
      if ((!t.closed && far > t.n - 30) || t.gaps.some((g) => far > g.i0 - 24 && near < g.i1 + 12) || t.features.some((k) => k.kind === 'tunnel' && far > k.i0 - 6 && P.idx < k.i1)) { this.strafeT = 0.6; return; }
      const lane = t.width / 3, mine = clamp(Math.round(P.d / lane), -1, 1), open = this.rng.pick([-1, 0, 1].filter((l) => l !== mine)), two = this.cfg.hazardMul >= 1 && this.rng.chance(0.55);
      this.strafe = { id: ++this.strafeId, t: 0, warn: 1.15, fire: 0.5, burn: 1.5, hw: lane / 2 - 0.25, len: (far - near) * t.step, hit: new Set(), close: true,
        lanes: [-1, 0, 1].filter((l) => two ? l !== open : l === mine).map((l) => l * lane),
        path: (u, d, out) => trackPoint(t, Math.round(far + (near - far) * u), d, out) };
      this.strafeSpan = [near, far]; this.events.push({ type: 'strafeWarn', id: 0, lanes: this.strafe.lanes.length }); return;
    }
    const was = s.t; s.t += dt; if (was < s.warn && s.t >= s.warn) this.events.push({ type: 'strafeFire' });
    const [near, far] = this.strafeSpan;
    for (const r of this.racers) {
      if (r.out || r.finished || r.downT > 0 || r.vaultTime > 0 || s.hit.has(r.id)) continue;
      const w = r.fallen?.walk; let k = (w ? w.idx : r.idx) - near; if (t.closed) k = ((k % t.n) + t.n) % t.n; const u = 1 - k / (far - near), d = w ? lateral(t, w.idx, r.fallen!.x, r.fallen!.z) : r.d;
      if (r.fallen && !w) continue; if (!strafeHits(s, u, d)) continue; s.hit.add(r.id);
      if (w) { if (w.safe <= 0) knock(r.fallen!, w, t.tx[w.idx], t.tz[w.idx], 99); continue; }
      r.vx *= 0.45; r.vz *= 0.45; r.speed *= 0.45; r.stun = Math.max(r.stun, r.isPlayer ? 0.45 : 0.8); r.boost = Math.max(0, r.boost - 0.3); r.boosting = false;
      this.events.push({ type: 'strafeHit', id: r.id, player: r.isPlayer, x: r.x, y: r.y, z: r.z });
    }
    if (strafeOver(s)) {
      if (!s.hit.has(P.id) && !P.fallen && P.downT <= 0) { P.boost = Math.min(1, P.boost + 0.35); this.stats.strafes = (this.stats.strafes ?? 0) + 1; this.events.push({ type: 'strafeClear' }); }
      this.strafe = null; this.strafeT = this.rng.range(5, 8) / Math.max(0.7, this.cfg.hazardMul);
    }
  }
  private strafeSpan: [number, number] = [0, 0];

  /** Freeze the bike and move the rider across the banking until they remount. */
  private recoverRider(r:Racer, dt:number, input?:FootInput) {
    if (r.fallen!.walk) return this.walkRider(r, dt, input);
    const f=r.fallen!, t=this.track, i=r.idx;
    r.px=r.x; r.py=r.y; r.pz=r.z; r.ph=r.h;
    const limit=Math.max(.7,t.width/2-.55-r.d*f.side);
    const mounted=recover(f,dt,input,limit), offset=f.offset;
    r.stun=mounted ? 0 : Math.max(.1,REMOUNT_TIME-f.age);
    f.x=r.x-t.tz[i]*offset;
    f.z=r.z+t.tx[i]*offset;
    f.y=r.y+t.bank[i]*offset;
    if (!mounted) return;
    r.fallen=undefined;
    r.graceT=r.isPlayer && this.cfg.hazardMul<1 ? 3 : 1.5;
    if (r.isPlayer && this.cfg.hazardMul<1) this.discGuard=true;
    r.speed=r.veh.top*(r.isPlayer ? (this.cfg.hazardMul<1 ? .9 : .55) : .32);
    r.vx=Math.sin(r.h)*r.speed; r.vz=Math.cos(r.h)*r.speed;
    this.events.push({type:'remount',id:r.id,x:r.x,y:r.y,z:r.z});
  }

  private checkRider(r:Racer) {
    const f=r.fallen!;
    for (const bike of this.racers) {
      if (bike===r || bike.out || bike.finished || bike.downT>0 || bike.fallen || bike.vaultTime>0) continue;
      if (f.walk) {
        const hit = hitOnFoot(f, f.walk, bike, bike.y, bike.py, this.cfg.hazardMul < 1 ? 2 : 1);
        if (hit === 'none') continue;
        if (hit === 'dodged') { r.boost = Math.min(1, r.boost + .25); this.events.push({ type: 'footDodge', id: r.id }); continue; }
        if (hit === 'down') { this.events.push({ type: 'footHit', id: r.id, x: f.x, y: f.y, z: f.z }); break; }
      } else if (!riderHit(f,bike,bike.y,bike.py)) continue;
      this.takedown(r,'rider',bike.id);
      break;
    }
  }

  private takedown(r: Racer, cause: 'wall' | 'rail' | 'rider' | 'void' | 'train', by: number) {
    // In an elimination event the timed cut is the elimination mechanic; a wall or a rail only costs a rider the
    // places it takes to re-form. Making takedowns final as well used to empty the field inside the first lap and
    // then cut whoever was left at the back, whatever they had done.
    if (this.arches.length) this.runs[r.id-1].streak=0;
    if (r.isPlayer) this.linkUntil = this.overdriveUntil = 0;
    r.sink = cause === 'void' ? 1 : undefined;
    r.air = false; r.vaultTime = 0; r.downT = r.isPlayer ? REBUILD + (cause === 'void' ? 1.75 : 1.55) : 2.4; r.vx = r.vz = 0; r.speed = 0; r.wallT = 0; r.discKick = 0; r.shoveT = 0; r.stun = 0; r.boosting = false; r.drifting = false; if (by === this.player.id) this.stats.takedowns = (this.stats.takedowns ?? 0) + 1;
    const hit=r.fallen ?? r;
    r.fallen=undefined;
    this.events.push({ type: 'takedown', id: r.id, x: hit.x, y: hit.y, z: hit.z, by, cause });
  }
  /**
   * 🧬 Down to riding again. The player gets two beats: gone (the machine digitises where it hit), then REBUILD seconds
   * standing on the road while it re-materialises round them. Rivals re-form at speed in one step.
   */
  private reform(r: Racer, dt: number) {
    r.px = r.x; r.py = r.y; r.pz = r.z; r.ph = r.h; const was = r.downT, hold = r.isPlayer ? REBUILD : 0; r.downT -= dt;
    if (r.downT > hold) { if (r.sink) { r.sink = Math.min(16, r.sink + 11 * dt); r.y -= r.sink * dt; r.x += Math.sin(r.h) * 9 * dt; r.z += Math.cos(r.h) * 9 * dt; } return; }
    if (was > hold) { this.replace(r); if (hold) this.events.push({ type: 'rebuild', id: r.id, x: r.x, y: r.y, z: r.z }); }
    if (r.downT > 0) return;
    const v = r.veh.top * (r.isPlayer ? 0.6 : 0.85); r.vx = Math.sin(r.h) * v; r.vz = Math.cos(r.h) * v; r.speed = v; r.graceT = 3; r.downT = 0; r.wallCd = Math.max(r.wallCd, 4);
    this.events.push({ type: 'reform', id: r.id, x: r.x, y: r.y, z: r.z });
  }
  /** Puts a downed rider back on the middle of solid road, facing along it. */
  private replace(r: Racer) {
    r.sink = undefined; if (this.rout) { r.idx = this.rout.safeIdx(this.track, r.idx, r.isPlayer ? ROUT.reform : 24); r.progress = r.lap * this.track.n + r.idx; }
    const t = this.track; if (this.rout && r.isPlayer) while (r.cp < this.checkpoints.length - 1 && this.checkpoints[r.cp] <= r.idx) { r.cp++; this.stats.sections++; }
    const gap = t.gaps.find((g) => r.idx > g.i0 - 14 && r.idx < g.i1 + 4);
    if (gap) { r.idx = gap.i1 + 5; r.progress = r.lap * t.n + r.idx; } // the far deck: a missed jump costs time, never a loop of misses
    trackPoint(t, r.idx, 0, pt); r.x = r.px = pt.x; r.y = r.py = pt.y; r.z = r.pz = pt.z; r.d = 0; r.h = r.ph = Math.atan2(t.tx[r.idx], t.tz[r.idx]);
  }

  /**
   * Machine-on-machine contact. Riders separate, trade momentum along the contact normal and scrub speed in
   * proportion to how hard they met, so a glancing touch costs a tenth and a proper hit costs the corner. Where
   * ramming is live, the rider that arrived faster also shoves the other one bodily across the road.
   */
  private contact(a: Racer, b: Racer, nx: number, nz: number, push: number) {
    a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
    // How hard each rider is driving into the other: its own velocity into the contact, a steer held toward the other
    // machine, super speed, and any edge in pace. Two bikes side by side at the same speed meet with almost no closing
    // speed, so the steer is what makes a deliberate lean-in count as a ram.
    const da = this.ramDrive(a, b, nx, nz), db = this.ramDrive(b, a, -nx, -nz);
    // closing speed along the contact normal drives the momentum exchange
    const rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
    if (rel > 0) {
      // a mostly inelastic exchange: both are thrown apart sideways rather than passing through each other
      const j = rel * 0.62;
      a.vx -= j * nx; a.vz -= j * nz; b.vx += j * nx; b.vz += j * nz;
      // scrub costs the rider that closed the gap more than the one that was hit, so pack racing stays racing
      const scrub = Math.min(0.15, rel * 0.013);
      a.vx *= 1 - scrub; a.vz *= 1 - scrub; b.vx *= 1 - scrub * 0.6; b.vz *= 1 - scrub * 0.6;
      a.speed = Math.hypot(a.vx, a.vz); b.speed = Math.hypot(b.vx, b.vz);
      if (rel > 9) { const st = Math.min(0.45, rel * 0.03); a.stun = Math.max(a.stun, st * 0.4); b.stun = Math.max(b.stun, st); a.drifting = b.drifting = false; }
    }
    const P = this.player, involved = a === P || b === P;
    // one impact per touch: overlapping riders are separated every step, and a sound 120 times a second is no sound
    const fresh = a.bumpCd <= 0 && b.bumpCd <= 0; a.bumpCd = b.bumpCd = 0.3;
    if (involved && fresh) { const force = Math.max(rel, 0) + Math.max(da, db) * 0.6; this.events.push({ type: 'bump', x: (a.x + b.x) / 2, y: a.y, z: (a.z + b.z) / 2, force, hard: force > 5, mine: (a === P ? da : db) >= (a === P ? db : da) }); }
    if (this.time < 4) return;
    // only a side-on hit shoves: running into the back of someone slows you both, it does not throw them at a rail
    const t = this.track, i = a.idx, side = Math.abs(nx * -t.tz[i] + nz * t.tx[i]);
    if (side < .45) return;
    if (fresh && involved) {
      // A fairing strike kicks both riders apart even in events without rail takedowns.
      const kick=Math.min(6,2.6+.18*Math.max(0,rel)+.15*Math.max(da,db));
      a.vx-=nx*kick; a.vz-=nz*kick;
      b.vx+=nx*kick; b.vz+=nz*kick;
      a.speed=Math.hypot(a.vx,a.vz); b.speed=Math.hypot(b.vx,b.vz);
    }
    if (!this.ramming) return;
    const [s, v, f, sx, sz] = da >= db ? [a, b, da, nx, nz] as const : [b, a, db, -nx, -nz] as const;
    // the player shoves from a light lean; a rival needs a real swerve to shove the player, so rams reward the player's
    // driving without turning the pack into bullies
    if (f < (s.isPlayer ? 1.9 : 5.3)) return;
    this.shunt(s, v, sx, sz, f + Math.max(rel, 0));
  }
  /** How hard rider `s` is driving into rider `v`, which lies along (nx, nz) from it. */
  private ramDrive(s: Racer, v: Racer, nx: number, nz: number) {
    // speed across the track toward the other rider, measured on the road's own lateral axis so forward speed on a
    // bend never reads as a sideways hit
    const t = this.track, lx = -t.tz[s.idx], lz = t.tx[s.idx], toward = Math.sign(nx * lx + nz * lz) || 1;
    const into = Math.max(0, (s.vx * lx + s.vz * lz) * toward - Math.max(0, (v.vx * lx + v.vz * lz) * -toward));
    // positive steer turns right; the rider's right is (-cos h, sin h)
    const lean = s.steer * (-Math.cos(s.h) * nx + Math.sin(s.h) * nz);
    return into + Math.max(0, lean) * 5 + (s.boosting ? 6 : 0) + Math.max(0, s.speed - v.speed) * 0.5;
  }

  /** A faster rider shoves the one it hits bodily across the road, hard enough to put it into a rail. */
  private shunt(by: Racer, r: Racer, nx: number, nz: number, force: number) {
    if (r.shoveT > 0 || r.finished || r.graceT > 0) return; r.graceT = 4; const t = this.track, side = Math.sign(nx * -t.tz[r.idx] + nz * t.tx[r.idx]) || 1;
    // push straight across the track, toward whichever rail the contact points at, harder the bigger the mismatch
    const p = Math.min(32, 16 + force * 1.1);
    r.shx = -t.tz[r.idx] * side * p; r.shz = t.tx[r.idx] * side * p; r.shoveT = 1.2 + Math.min(0.8, force * 0.06); r.stun = Math.max(r.stun, 0.5 + Math.min(0.4, force * 0.025)); r.drifting = false;
    by.speed *= 0.94; by.vx *= 0.94; by.vz *= 0.94; // the hit costs the rider that made it a little pace too
    this.events.push({ type: 'shunt', id: r.id, by: by.id, player: r.isPlayer, x: r.x, y: r.y, z: r.z, force });
  }

  private stepRacer(r: Racer, it: RaceIntent, dt: number) {
    const t = this.track, V = r.veh;
    r.px = r.x; r.py = r.y; r.pz = r.z; r.ph = r.h;
    r.stun = Math.max(0, r.stun - dt); r.pulseCd = Math.max(0, r.pulseCd - dt);
    const fin = r.finished, accelIn = fin ? 0 : r.stun > 0 ? 0 : it.accel, brakeIn = fin ? 0.6 : it.brake;
    r.steer = approach(r.steer, r.stun > 0 ? 0 : clamp(it.steer, -1, 1), 7 * dt);
    let sp = Math.hypot(r.vx, r.vz);
    const frac = clamp(sp / V.top, 0, 1.4);
    // controlled drift: brake + steer at speed breaks traction; holding it charges a mini-boost
    if (!r.drifting && brakeIn > 0.3 && Math.abs(r.steer) > 0.45 && frac > 0.45) { r.drifting = true; r.driftT = 0; if (r.isPlayer) this.events.push({ type: 'drift', on: true }); }
    else if (r.drifting && (Math.abs(r.steer) < 0.2 || frac < 0.3 || r.scrape)) {
      r.drifting = false;
      if (r.driftT > .45 && !r.scrape) {
        r.boost = Math.min(1, r.boost + Math.min(.3, r.driftT*.16));
        sp += 3.5;
        if (r.isPlayer) {
          const recharge=this.discsOn && r.discCd>0 && r.driftT>=.75;
          if (recharge) r.discCd=Math.max(0,r.discCd-2);
          this.events.push({ type:'driftBoost', t:r.driftT, recharge });
        }
      }
      if (r.isPlayer) this.events.push({ type: 'drift', on: false });
    }
    if (r.drifting) { r.driftT += dt; if (r.isPlayer) this.stats.driftMeters += sp * dt; }
    const boosting = !fin && it.boost && r.boost > 0.02 && r.stun <= 0;
    if (boosting !== r.boosting) { r.boosting = boosting; this.events.push({ type: 'boost', id: r.id, on: boosting }); }
    if (r.isPlayer && this.time < this.overdriveUntil) r.boost = 1;
    else r.boost = boosting ? Math.max(0, r.boost - 0.34 * dt) : Math.min(1, r.boost + (r.isPlayer && this.cfg.modifiers.includes('capacitor') ? 0.032 : 0.02) * dt);
    // steering (positive steer = right = decreasing heading)
    const rate = V.handling * lerp(2.5, 1.2, clamp(frac, 0, 1)) * (r.drifting ? 1.5 : 1);
    r.h = wrapAngle(r.h - r.steer * rate * dt * clamp(sp / 7, 0, 1));
    const fx = Math.sin(r.h), fz = Math.cos(r.h);
    const top = V.top * r.pace * (boosting ? 1.27 : 1) * (r.slow ? 0.72 : 1) * (r.draft ? 1.05 : 1);
    sp += accelIn * V.accel * r.pace * (boosting ? 1.7 : 1) * Math.max(0, 1 - sp / top) * dt;
    sp -= (brakeIn * (r.drifting ? 14 : 40) + 1.2 + (sp > top ? (sp - top) * 1.6 : 0)) * dt;
    sp = Math.max(0, sp);
    // velocity direction eases toward heading by available grip
    let ux = sp > 0.5 ? r.vx / Math.hypot(r.vx, r.vz) : fx, uz = sp > 0.5 ? r.vz / Math.hypot(r.vx, r.vz) : fz;
    const g = 1 - Math.exp(-(r.drifting ? 2.4 : 9.5) * dt); ux += (fx - ux) * g; uz += (fz - uz) * g; const ul = Math.hypot(ux, uz) || 1; ux /= ul; uz /= ul;
    r.slip = ux * fz - uz * fx; sp -= Math.abs(r.slip) * sp * (r.drifting ? 0.35 : 0.9) * dt;
    r.vx = ux * sp; r.vz = uz * sp; r.x += r.vx * dt; r.z += r.vz * dt;
    if (this.gust.blow > 0 && !inFeature(t, r.idx, 'tunnel')) { const k = GUST.push * this.gust.blow * (r.isPlayer ? 1 : 0.6) * dt; r.x += this.gust.x * k; r.z += this.gust.z * k; }
    if (r.shoveT > 0) { r.shoveT -= dt; r.x += r.shx * dt; r.z += r.shz * dt; const k = Math.exp(-3.2 * dt); r.shx *= k; r.shz *= k; }
    if (r.discKick) {
      // Integrate a short lateral impulse independent of frame rate.
      const decay = Math.exp(-5 * dt), shift = r.discKick * (1 - decay) / 5;
      r.x -= t.tz[r.idx] * shift; r.z += t.tx[r.idx] * shift;
      r.discKick *= decay;
      if (Math.abs(r.discKick) < .1) r.discKick = 0;
    }
    // track constraint: energy rails at the ribbon edges are real geometry, never an invisible wall
    const prevIdx = r.idx; r.idx = nearestIdx(t, r.x, r.z, r.idx);
    r.d = lateral(t, r.idx, r.x, r.z); const lim = t.width / 2 - RACER_R; let scrape = false;
    if (Math.abs(r.d) > lim) {
      const sgn = Math.sign(r.d), nx = -t.tz[r.idx] * sgn, nz = t.tx[r.idx] * sgn, over = Math.abs(r.d) - lim; r.x -= nx * over; r.z -= nz * over; r.d = sgn * lim;
      if (r.discKick * sgn > 0) r.discKick = 0;
      // a shoved rival that reaches the rail is thrown off the road; the player takes a hard stall instead
      if (r.shoveT > 0 && r.shx * nx + r.shz * nz > 2) { r.shx = r.shz = 0; if (!r.isPlayer) { this.takedown(r, 'rail', this.player.id); return; } r.stun = Math.max(r.stun, 0.9); r.vx *= 0.35; r.vz *= 0.35; this.events.push({ type: 'slam', id: r.id, x: r.x, y: r.y, z: r.z, player: true }); }
      const vn = r.vx * nx + r.vz * nz; if (vn > 0) { r.vx -= vn * nx; r.vz -= vn * nz; const loss = clamp(vn / (sp + 0.01), 0, 1); const k = 1 - 0.55 * loss; r.vx *= k; r.vz *= k; if (vn > 5) { scrape = true; if (!r.scrape) this.events.push({ type: 'scrape', id: r.id, x: r.x, y: r.y, z: r.z, hard: vn > 12 }); } }
      const th = Math.atan2(t.tx[r.idx], t.tz[r.idx]); r.h = wrapAngle(r.h + wrapAngle(th - r.h) * Math.min(1, 5 * dt));
      r.vx *= 1 - 0.5 * dt; r.vz *= 1 - 0.5 * dt; scrape = scrape || over > 0.02;
    }
    if (scrape && !r.scrape && r.isPlayer) { this.stats.scrapes++; this.sectorClean = false; }
    r.scrape = scrape;
    r.speed = Math.hypot(r.vx, r.vz);
    // elevation follows the banked ribbon; a three-tap average keeps a rider from stepping between samples
    const jb = wrapIdx(t, r.idx + 1), ja = wrapIdx(t, r.idx - 1);
    r.y = (t.y[ja] + 2 * t.y[r.idx] + t.y[jb]) / 4 + t.bank[r.idx] * r.d;
    // lap / checkpoint bookkeeping
    if (t.closed) { if (prevIdx > t.n * 0.7 && r.idx < t.n * 0.3) r.lap++; else if (prevIdx < t.n * 0.3 && r.idx > t.n * 0.7) r.lap--; }
    r.progress = r.lap * t.n + r.idx;
    // Keep road progress continuous through the jump so laps and checkpoints still count.
    if (r.air || (t.gaps.length && gapAt(t, r.idx))) { if (this.fly(r, prevIdx, dt)) return; }
    else if (r.vaultTime > 0) {
      r.vaultTime = Math.max(0, r.vaultTime - dt);
      const u = r.vaultTime / 1.4;
      r.y += 4 * 3.6 * u * (1 - u);
    }
    if (this.arches.length && !r.finished) {
      const streak = this.runs[r.id-1].cross(this.arches,r.lap,prevIdx,r.idx,r.d,r.vaultTime<=0);
      if (streak !== undefined) {
        if (streak===3) r.boost=1;
        else if (streak && this.cfg.aiSkill>=0) r.boost=Math.min(1,r.boost+.24);
        if (r.isPlayer) {
          if (streak) this.stats.arches = (this.stats.arches ?? 0)+1;
          if (streak===3) this.overdriveUntil=Math.max(this.overdriveUntil,this.time+4);
          this.events.push({type:'slalom',streak});
        }
      }
    }
    this.zones(r, dt);
    if (this.crossings.length) { this.cross(r, prevIdx); if (r.downT > 0) return; }
    if (this.panels.length || this.haulers.length) { this.obstacles(r, prevIdx); if (r.downT > 0) return; }
    if (r.isPlayer && !r.finished) this.playerProgress(r, prevIdx);
    if (!r.finished && ((t.closed && r.lap >= this.cfg.laps) || (!t.closed && r.idx >= t.n - 4))) { r.finished = true; r.finishT = this.time; this.events.push({ type: 'finish', id: r.id, player: r.isPlayer, place: this.finishedCount() }); }
    if (this.lightwalls) this.stepWall(r, dt);
    if (r.isPlayer ? it.ability : r.intent.ability) { if (this.lightwalls) this.layWall(r); else this.pulse(r); }
    if (!r.isPlayer && r.intent.pulse) this.pulse(r);
    if (this.discsOn) { r.discCd = Math.max(0, r.discCd - dt); if (r.isPlayer) { if (it.disc) this.throwDisc(r); } else if (r.aimT || r.intent.disc) this.rivalAim(r, dt); }
  }

  /**
   * Ballistic flight over a break in the road. The kicker turns speed into height, so range comes from how fast the lip
   * was taken; the rider can still steer. Returns true when the jump falls short and the rider is lost to the void.
   */
  private fly(r: Racer, prevIdx: number, dt: number): boolean {
    const t = this.track, G = 20, road = r.y;
    if (!r.air) {
      const g = gapAt(t, r.idx)!, span = Math.max(1, Math.round(5 / t.step)), slope = (t.y[g.i0] - t.y[g.i0 - span]) / (span * t.step);
      r.air = true; r.airT = 0; r.vy = clamp(r.speed * slope, 1, 11.5);
      r.y = Math.max(r.py, t.y[Math.min(prevIdx, g.i0)]); this.events.push({ type: 'launch', id: r.id, player: r.isPlayer, x: r.x, y: r.y, z: r.z });
    } else r.y = r.py;
    r.airT = (r.airT ?? 0) + dt; r.vy = (r.vy ?? 0) - G * dt; r.y += r.vy * dt; r.vaultTime = 0.05;
    const over = gapAt(t, r.idx), floor = over ? t.y[over.i1] - 2.4 : road - 1.5;
    if (r.y < floor) {
      if (r.isPlayer) { this.sectorClean = false; if (this.cfg.format === 'gauntlet') { r.integrity--; this.events.push({ type: 'integrity', left: r.integrity }); } }
      this.takedown(r, 'void', 0); return true;
    }
    if (!over && r.y <= road) {
      const clean = Math.abs(r.steer) < 0.55; r.y = road; r.air = false; r.vaultTime = 0; r.graceT = Math.max(r.graceT, 0.6);
      if (clean) { r.boost = Math.min(1, r.boost + 0.22); if (r.speed < r.veh.top * 1.2) { r.vx *= 1.07; r.vz *= 1.07; } }
      if (r.isPlayer) this.stats.jumps = (this.stats.jumps ?? 0) + 1;
      this.events.push({ type: 'landing', id: r.id, player: r.isPlayer, clean, air: r.airT, x: r.x, y: r.y, z: r.z });
    }
    return false;
  }

  /** 🚆 Level crossings. Rivals brake for them; the player may try to beat the nose for a full reserve. */
  private cross(r: Racer, prevIdx: number) {
    const t = this.track;
    for (const c of this.crossings) {
      let k = c.idx - r.idx; if (t.closed) { if (k > t.n / 2) k -= t.n; else if (k < -t.n / 2) k += t.n; } const ahead = k * t.step;
      if (!r.isPlayer && ahead > 5 && ahead < 40 && r.vaultTime <= 0) { const at = this.time + Math.max(0, ahead - 4) / Math.max(9, r.speed); if (c.blocked(at, 3) || (ahead < 14 && c.blocked(this.time, 3))) { r.vx *= 0.984; r.vz *= 0.984; r.speed *= 0.984; } }
      const along = (r.x - c.x) * t.tx[c.idx] + (r.z - c.z) * t.tz[c.idx], d = (r.x - c.x) * c.ax + (r.z - c.z) * c.az; if (Math.abs(ahead) > 14 || r.vaultTime > 0 || r.air || r.finished) continue;
      if (r.isPlayer && prevIdx < c.idx && r.idx >= c.idx) { const eta = c.eta(this.time); if (eta > 0 && eta < 0.75) { r.boost = 1; this.events.push({ type: 'trainBeat', x: r.x, y: r.y, z: r.z }); } }
      if (Math.abs(along) > 2.5 || r.graceT > 0 || !c.covers(this.time, d)) continue;
      if (r.isPlayer) { this.sectorClean = false; if (this.cfg.format === 'gauntlet') { r.integrity--; this.events.push({ type: 'integrity', left: r.integrity }); } }
      this.takedown(r, 'train', 0); return;
    }
  }

  /** Dropping panels and freighters. A freighter's tail ramp throws you over it; its flanks push you aside. */
  private obstacles(r: Racer, prevIdx: number) {
    const t = this.track; if (r.vaultTime > 0 || r.finished) return;
    for (const p of this.panels) if (p.holds(r.idx, r.d) && p.state(this.time) === 'open' && r.graceT <= 0) {
      if (this.cfg.hazardMul < 1) { r.vx *= 0.6; r.vz *= 0.6; r.graceT = 1; this.events.push({ type: 'panelTrip', id: r.id, player: r.isPlayer, x: r.x, y: r.y, z: r.z }); continue; }
      if (r.isPlayer) { this.sectorClean = false; if (this.cfg.format === 'gauntlet') { r.integrity--; this.events.push({ type: 'integrity', left: r.integrity }); } }
      this.takedown(r, 'void', 0); return;
    }
    for (const h of this.haulers) {
      const ahead = h.ahead(t, r.idx), side = r.d - h.d; if (ahead > 1.2 || ahead < -HAULER_LENGTH || Math.abs(side) > 2.75) continue;
      if (ahead > -3 && Math.abs(side) < 1.9 && r.speed > h.v + 3) {
        r.vaultTime = 1.4; r.boost = Math.min(1, r.boost + 0.3); const k = Math.min(1.15, r.veh.top * 1.35 / Math.max(1, r.speed)); r.vx *= k; r.vz *= k;
        if (r.isPlayer) this.stats.jumps = (this.stats.jumps ?? 0) + 1;
        this.events.push({ type: 'rampJump', id: r.id, player: r.isPlayer, x: r.x, y: r.y, z: r.z }); return;
      }
      const sgn = Math.sign(side) || 1, push = 2.75 - Math.abs(side); r.x += -t.tz[r.idx] * sgn * push; r.z += t.tx[r.idx] * sgn * push; r.d += sgn * push; r.vx *= 0.985; r.vz *= 0.985;
      if (r.isPlayer && r.bumpCd <= 0) { r.bumpCd = 0.4; this.events.push({ type: 'scrape', id: r.id, x: r.x, y: r.y, z: r.z }); }
    }
    void prevIdx;
  }

  // ---------------------------------------------------------------- discs from the saddle
  /** The rider a disc from `r` goes for: the nearest one ahead within range (rivals only ever aim at the player). */
  private discTarget(r: Racer): Racer | null {
    const t = this.track; let best: Racer | null = null, bd = DISC_RANGE;
    for (const o of this.racers) { if (o === r || o.out || o.fallen || o.downT > 0 || (!r.isPlayer && !o.isPlayer)) continue; const ahead = (o.progress - r.progress) * t.step; if (ahead > 2 && ahead < bd) { bd = ahead; best = o; } }
    return best;
  }
  /** 📣 A rival calls its throw before it makes it, so the player hears it, sees it on the map, and has time to move. */
  private rivalAim(r: Racer, dt: number) {
    if (r.aimT) { r.aimT = Math.max(0, r.aimT - dt); if (r.fallen || r.downT > 0 || r.stun > 0.3) r.aimT = 0; else if (!r.aimT) this.throwDisc(r); return; }
    if (r.fallen || r.discCd > 0 || r.finished || r.stun > 0.3 || r.downT > 0 || this.rivalDiscT > 0 || this.player.fallen || this.discTarget(r) !== this.player || this.flying.some((d) => d.target === this.player.id) || this.racers.some((o) => o.aimT)) return;
    r.aimT = DISC_TELL; this.events.push({ type: 'discTell', id: r.id, x: r.x, y: r.y + 1, z: r.z });
  }
  throwDisc(r: Racer) {
    if (r.fallen || r.discCd > 0 || r.finished || r.stun > 0.3 || r.downT > 0) return; const tg = this.discTarget(r); if (!r.isPlayer && !tg) return;
    if (!r.isPlayer) { if (this.rivalDiscT > 0 || this.flying.some((d) => d.target === this.player.id)) return; this.rivalDiscT = this.discGap / Math.max(0.7, this.cfg.hazardMul); }
    r.discCd = r.isPlayer ? DISC_COOLDOWN : 7 + 4 * (1 - r.skill);
    const d: RaceDisc = { id: this.discId++, owner: r.id, target: tg?.id ?? 0, p: r.progress + 1.6 / this.track.step, d: r.d, v: Math.max(r.speed, 20) + 42, life: 2.4, x: r.x, y: r.y + 1, z: r.z };
    this.flying.push(d); this.events.push({ type: 'discThrow', id: r.id, disc: d.id, target: d.target, player: r.isPlayer, atPlayer: d.target === this.player.id, x: r.x, y: r.y + 1, z: r.z });
  }
  private stepDiscs(dt: number) {
    const t = this.track, hw = t.width / 2 - 0.4; this.rivalDiscT = Math.max(0, this.rivalDiscT - dt);
    for (const d of this.flying) {
      d.life -= dt; d.p += (d.v * dt) / t.step; const tg = d.target ? this.racers[d.target - 1] : null;
      // homing across the road only (3.5 m/s at the player, 6 m/s for the player's discs): a disc steers to a lane, never round a rider
      if (tg && !tg.out && tg.downT <= 0) { const rate = tg.isPlayer ? 3.5 : 6; d.d += Math.max(-rate * dt, Math.min(rate * dt, tg.d - d.d)); }
      if (Math.abs(d.d) > hw) d.d = Math.sign(d.d) * hw;
      // Progress is fractional. Interpolate both ends of the banked lane so
      // a projectile doesn't jump a whole track sample at a time.
      const i = Math.floor(d.p), u = d.p-i;
      trackPoint(t,i,d.d,d);
      trackPoint(t,i+1,d.d,pt);
      d.x=lerp(d.x,pt.x,u);
      d.y=lerp(d.y,pt.y,u)+1;
      d.z=lerp(d.z,pt.z,u);
      if (!t.closed && d.p >= t.n - 1) d.life = 0;
      for (const o of this.racers) {
        if (o.id === d.owner || o.vaultTime>0 || o.out || o.fallen || o.downT > 0 || o.finished) continue;
        if (Math.abs((o.progress - d.p) * t.step) < 1.5 && Math.abs(o.d - d.d) < 1.05) {
          if (o.isPlayer && this.discGuard) {
            this.discGuard = false;
            d.life = 0;
            this.events.push({type:'guard',x:o.x,y:o.y+1,z:o.z});
            break;
          }
          // The disc bites into the drive and kicks the bike away from the hit.
          // Keep this separate from ramming so a disc cannot earn a ram kill.
          d.life = 0;
          // Allow a long recovery between knock-offs on Apprentice.
          if (o.isPlayer && this.cfg.hazardMul<1) this.rivalDiscT=Math.max(this.rivalDiscT,45);
          const strength = o.isPlayer ? clamp(this.cfg.hazardMul, .65, 1.15) : 1;
          // 🎲 A disc may or may not unseat the player. It always costs speed; twice in a row it never throws.
          const thrown = o.isPlayer ? this.heldOn && this.rng.chance(THROW_ODDS) : (o.model!=='bulwark' && o.vaultTime<=0 && o.graceT<=0 &&
            (o.boosting || o.speed>=o.veh.top*.85));
          if (o.isPlayer) this.heldOn = !thrown;
          const retain = 1 - .7 * strength;
          o.vx *= retain; o.vz *= retain;
          o.speed = Math.hypot(o.vx, o.vz);
          o.stun = Math.max(o.stun, o.isPlayer ? 1.15 * strength : 1.55);
          o.boost = Math.max(0, o.boost - .3 * strength);
          o.drifting = o.boosting = false;
          o.driftT = 0;
          const side = Math.sign(o.d - d.d) || -Math.sign(o.d) || 1;
          o.discKick = side * 10 * strength;
          if (thrown) {
            const safeSide=Math.abs(o.d+side*3.2)<hw ? side : -side;
            if (this.freeFoot && o.isPlayer && !o.air && !this.nearGap(o.idx)) { this.unseat(o, 'disc', 7, safeSide * 7); o.graceT = 1; }
            else {
            o.fallen=eject(safeSide,o.x,o.y,o.z);
            o.stun=REMOUNT_TIME;
            o.speed=o.vx=o.vz=o.wallT=o.shoveT=o.discKick=o.steer=o.slip=0;
            }
          }
          if (d.owner === this.player.id) this.stats.discHits = (this.stats.discHits ?? 0) + 1;
          this.events.push({ type: 'discHit', thrown, id: o.id, by: d.owner, disc: d.id, player: o.isPlayer, x: o.x, y: o.y + 0.9, z: o.z }); break;
        }
      }
      if (d.life <= 0 && !this.events.some((e: any) => e.disc === d.id && e.type === 'discHit')) this.events.push({ type: 'discSpent', disc: d.id, x: d.x, y: d.y, z: d.z });
    }
    if (this.flying.some((d) => d.life <= 0)) this.flying = this.flying.filter((d) => d.life > 0);
  }

  private layWall(r: Racer) {
    if (r.wallCd > 0 || r.wallT > 0 || r.finished || r.stun > 0) return; r.wallT = WALL_LAY; r.wallCd = WALL_COOLDOWN;
    r.wx = r.x - Math.sin(r.h) * 1.4; r.wz = r.z - Math.cos(r.h) * 1.4; this.events.push({ type: 'wall', id: r.id, player: r.isPlayer });
  }
  private stepWall(r: Racer, dt: number) {
    r.wallCd = Math.max(0, r.wallCd - dt);
    if (r.wallT > 0 && r.air) { r.wallT -= dt; r.wx = r.x; r.wz = r.z; } // nothing to lay a wall on
    else if (r.wallT > 0) {
      r.wallT -= dt; const bx = r.x - Math.sin(r.h) * 1.4, bz = r.z - Math.cos(r.h) * 1.4;
      if (Math.hypot(bx - r.wx, bz - r.wz) > 1.5) { this.walls.push({ owner: r.id, x0: r.wx, z0: r.wz, x1: bx, z1: bz, y: r.y, until: this.time + WALL_LIFE }); r.wx = bx; r.wz = bz; }
    }
    r.graceT = Math.max(0, r.graceT - dt);
    if (r.vaultTime > 0 || r.finished || r.stun > 0.4 || r.graceT > 0) return;
    for (const w of this.walls) {
      if (w.owner === r.id || Math.abs(w.y - r.y) > 3) continue;
      const ex = w.x1 - w.x0, ez = w.z1 - w.z0, k = clamp(((r.x - w.x0) * ex + (r.z - w.z0) * ez) / (ex * ex + ez * ez || 1), 0, 1);
      if (Math.hypot(r.x - (w.x0 + ex * k), r.z - (w.z0 + ez * k)) > RACER_R + 0.15) continue;
      // a light wall derezzes whoever rides into it, player or rival: the rider re-forms on the road a few seconds later,
      // with the field gone past (in an elimination event a rival is out for good; the player still re-forms)
      if (r.isPlayer) {
        this.sectorClean = false; this.stats.scrapes++; this.events.push({ type: 'wallHit', id: r.id, player: true, x: r.x, y: r.y, z: r.z });
        if (this.cfg.format === 'gauntlet') { r.integrity--; this.events.push({ type: 'integrity', left: r.integrity }); }
      }
      this.takedown(r, 'wall', w.owner);
      return;
    }
  }

  /**
   * The interceptor shadows whoever is leading, then runs ahead and lays a barrier across part of the lane. It picks
   * the side with more room so the drop is always survivable: there is a way through, but only one.
   */
  private stepJet(dt: number) {
    const j = this.jet!, t = this.track;
    const live = this.racers.filter((r) => !r.out && !r.finished && r.downT <= 0);
    if (!live.length) return;
    // it hunts the leader, which keeps the pressure on whoever is winning rather than on whoever is struggling
    const lead = live.reduce((a, b) => (a.progress > b.progress ? a : b)); j.target = lead.id;
    const ahead = wrapIdx(t, lead.idx + Math.round(j.lead / t.step));
    trackPoint(t, ahead, j.d, pt); j.idx = ahead; j.x = pt.x; j.z = pt.z; j.y = pt.y + 16 + Math.sin(this.time * 0.8) * 2.5;
    j.cd -= dt;
    if (j.runT > 0) { j.runT -= dt; return; }
    if (j.cd > 0 || this.time < 9) return;
    // drop point: a barrier over roughly half the lane, on the side the leader is not using
    const side = lead.d > 0 ? -1 : 1, hw = t.width / 2;
    const d0 = side < 0 ? -hw + 0.4 : hw * 0.02, d1 = side < 0 ? -hw * 0.02 : hw - 0.4;
    const a = trackPoint(t, ahead, d0, { x: 0, y: 0, z: 0 }), b = trackPoint(t, ahead, d1, { x: 0, y: 0, z: 0 });
    this.walls.push({ owner: INTERCEPTOR_ID, x0: a.x, z0: a.z, x1: b.x, z1: b.z, y: a.y, until: this.time + 3.4 });
    j.cd = Math.max(5.5, 11 - this.cfg.aiSkill * 8); j.runT = 1.1; j.d = -j.d || (this.rng.chance(0.5) ? 4 : -4);
    this.events.push({ type: 'interceptorDrop', x: (a.x + b.x) / 2, y: a.y, z: (a.z + b.z) / 2, idx: ahead, side });
  }

  private finishedCount() { let n = 0; for (const r of this.racers) if (r.finished) n++; return n; }

  private zones(r: Racer, dt: number) {
    const t = this.track; const inRange = (i0: number, i1: number) => { let k = r.idx - i0; if (t.closed && k < 0) k += t.n; return k >= 0 && k <= i1 - i0; };
    for (const p of this.pads) if (inRange(p.i0, p.i1) && Math.abs(r.d - p.d) < p.hw) { if (r.speed < r.veh.top * 1.3) { const k = 1 + 16 * dt / Math.max(8, r.speed); r.vx *= k; r.vz *= k; } r.boost = Math.min(1, r.boost + 0.5 * dt); if (r.isPlayer && r.pulseCd >= 0) this.events.push({ type: 'pad' }); }
    if (this.vault && r.boosting && r.vaultTime <= 0 && r.speed > 18) {
      for (const g of this.gates) {
        if (!inRange(g.idx, g.idx + 1) || Math.abs(r.d - g.d) >= g.r - 0.6) continue;
        r.vaultTime = 1.4;
        if (r.isPlayer && this.gates.length > 1) {
          if (this.time < this.linkUntil && g.idx !== this.lastVault) {
            this.linkUntil = 0;
            this.overdriveUntil = this.time + 4;
            r.boost = 1;
          } else {
            this.lastVault = g.idx;
            this.linkUntil = this.time + 15;
            r.boost = Math.min(1, r.boost + .45);
          }
        }
        const gain = Math.min(1.24, r.veh.top * 1.4 / r.speed);
        r.vx *= gain; r.vz *= gain;
        g.flash = 0.6;
        this.events.push({ type: 'vault', id: r.id });
        break;
      }
    }
    if (this.lightwalls && r.wallCd > 0) for (const g of this.gates) if (inRange(g.idx, g.idx + 1) && Math.abs(r.d - g.d) < g.r - 0.6) { r.wallCd = 0; g.flash = 0.6; this.events.push({ type: 'charge', id: r.id, mine: r.isPlayer, idx: g.idx, d: g.d }); }
    if (r.vaultTime<=0) for (const gate of this.shutters) {
      if (Math.abs(gate.idx-r.idx)>4) continue;
      const result = gate.cross(r,this.time,r.isPlayer);
      if (!result) continue;
      if (result==='drag') { const drag = .82-.12*gate.pressure; r.vx*=drag; r.vz*=drag; }
      if (result==='perfect') {
        r.boost = 1;
        this.discGuard = this.discsOn;
      }
      if (r.isPlayer) this.events.push({type:'shutter',clean:result!=='drag',perfect:result==='perfect',guard:this.discGuard});
    }
    if (r.vaultTime <= 0) for (const f of this.fields) {
      if (Math.abs(f.y-r.y)>2) continue;
      const contact = f.touch(this.time,r);
      if (!contact) continue;
      const cut = contact === 'cut';
      // Apprentice teaches timing for points without changing the racing line.
      if (this.cfg.hazardMul < 1) {
        if (r.isPlayer && cut) {
          this.stats.breaches!++;
          this.events.push({ type:'flux', cut, training:true });
        }
        continue;
      }
      if (cut) {
        r.boost = Math.min(1,r.boost+.36);
        if (r.isPlayer || (r.id === 1 && (this.cfg.pressure ?? 0) >= .08)) {
          for (const other of this.racers) {
            if (other === r || other.finished || other.out || other.vaultTime>0 || other.downT>0) continue;
            if ((other.x-r.x)**2+(other.z-r.z)**2+(other.y-r.y)**2 < 16**2) {
              other.boost = Math.max(0,other.boost-.35);
              if (other.isPlayer) this.events.push({type:'jammed'});
            }
          }
          this.events.push({type:'discharge',id:r.id,x:r.x,y:r.y,z:r.z});
        }
      }
      else {
        const drag = 1 - (.15+.18*(this.cfg.pressure ?? 0))*this.cfg.hazardMul;
        r.vx *= drag; r.vz *= drag;
      }
      if (r.isPlayer) {
        if (cut) this.stats.breaches!++;
        this.events.push({ type:'flux', cut });
      }
    }
    let slow = false; for (const s of this.slows) if (inRange(s.i0, s.i1)) slow = true;
    if (r.vaultTime > 0) slow = false;
    if (slow !== r.slow) { r.slow = slow; if (r.isPlayer) this.events.push({ type: 'storm', on: slow }); }
    for (const h of this.hazards) {
      // Rearm only after leaving the track section. A sweeper can cross the
      // same rider multiple times while they brake, steer out or stand still.
      const delta = Math.abs(r.idx-h.idx);
      if ((t.closed ? Math.min(delta,t.n-delta) : delta)*t.step > 8) {
        h.contacts?.delete(r.id);
        continue;
      }
      if (r.vaultTime <= 0 && !h.contacts?.has(r.id) &&
          Math.hypot(h.x-r.x,h.z-r.z) < h.r+RACER_R) {
        (h.contacts ??= new Set()).add(r.id);
        // One speed penalty, retaining throttle and steering during recovery.
        const retainSpeed = r.isPlayer ? .62 : .35;
        // Rivals still yield the lane after a hit. The player can steer through.
        if (!r.isPlayer) r.stun = Math.max(r.stun, 1);
        r.vx *= retainSpeed;
        r.vz *= retainSpeed;
        if (r.isPlayer) r.speed = Math.hypot(r.vx,r.vz);
        r.drifting = false;
        this.events.push({ type: 'hazardHit', id: r.id, x: h.x, y: h.y, z: h.z, player: r.isPlayer });
        if (r.isPlayer) { this.sectorClean = false; this.stats.scrapes++; if (this.cfg.format === 'gauntlet') { r.integrity--; this.events.push({ type: 'integrity', left: r.integrity }); } }
      }
    }
    // slipstream behind another rider
    let draft = false;
    for (const o of this.racers) if (o !== r && !o.out) { const dp = o.progress - r.progress; if (dp > 1 && dp < 8 && Math.abs(o.d - r.d) < 1.6 && r.speed > 25) draft = true; }
    r.draft = draft; if (draft) r.boost = Math.min(1, r.boost + 0.07 * dt);
  }

  private playerProgress(r: Racer, prevIdx: number) {
    const t = this.track, target = this.checkpoints[r.cp % this.checkpoints.length];
    const crossed = target === 0 ? prevIdx > t.n * 0.7 && r.idx < t.n * 0.3 : prevIdx < target && r.idx >= target && r.idx - prevIdx < 40;
    if (!crossed) return;
    if (this.sectorClean && this.cfg.modifiers.includes('clean-run')) {
      r.wallCd = Math.max(0, r.wallCd - 3);
      r.discCd = Math.max(0, r.discCd - 2);
      r.pulseCd = Math.max(0, r.pulseCd - 3);
      this.events.push({ type: 'cleanSector' });
    }
    if (this.clock < Infinity) { this.clock += this.split; this.events.push({ type: 'extend', add: this.split }); }
    r.cp++; this.stats.sections++; if (this.sectorClean) this.stats.cleanSections++; this.sectorClean = true;
    const lapDone = t.closed && target === 0;
    if (lapDone) { const lt = this.time - this.lapStart; this.lapStart = this.time; if (!this.stats.bestLap || lt < this.stats.bestLap) this.stats.bestLap = lt; this.events.push({ type: 'lap', lap: r.lap, of: this.cfg.laps, time: lt, final: r.lap === this.cfg.laps - 1 }); }
    else this.events.push({ type: 'checkpoint', index: r.cp, time: this.time });
  }

  /** Calm, a warning that names the side, then a blow. The bearing is set square across the road the player is on. */
  private stepGust(dt: number) {
    const g = this.gust, t = this.track, P = this.player; g.t -= dt;
    if (g.phase === 'blow') g.blow = Math.sin(clamp(1 - g.t / GUST.blow, 0, 1) * Math.PI) ** 0.6;
    if (g.t > 0) return;
    if (g.phase === 'warn') { g.phase = 'blow'; g.t = GUST.blow; this.events.push({ type: 'gust' }); }
    else if (g.phase === 'blow') { g.phase = 'calm'; g.t = GUST.calm + this.rng.range(0, 2.5); g.blow = 0; }
    else if (inFeature(t, P.idx, 'tunnel')) g.t = 0.5;
    else { const ahead = wrapIdx(t, P.idx + Math.round((P.speed * (GUST.warn + 1)) / t.step)), s = this.rng.chance(0.5) ? 1 : -1; g.x = -t.tz[ahead] * s; g.z = t.tx[ahead] * s; g.phase = 'warn'; g.t = GUST.warn; this.events.push({ type: 'gustWarn', side: s }); }
  }
  private pulse(r: Racer) {
    if (r.pulseCd > 0 || r.finished) return; r.pulseCd = 10;
    this.events.push({ type: 'pulse', id: r.id, x: r.x, y: r.y, z: r.z });
    for (const o of this.racers) if (o !== r && !o.out && Math.abs(o.y - r.y) < 5 && Math.hypot(o.x - r.x, o.z - r.z) < 13) { o.stun = Math.max(o.stun, 0.6); o.vx *= 0.8; o.vz *= 0.8; }
  }

  private rank() {
    for (const r of this.racers) {
      let place = 1;
      for (const o of this.racers) { if (o === r) continue; if (r.out && !o.out) place++; else if (o.out) continue; else if (o.finished && (!r.finished || o.finishT < r.finishT)) place++; else if (!o.finished && !r.finished && o.progress > r.progress) place++; }
      r.place = place;
    }
    const p = this.player.place; if (p < this.lastPlace && this.time > 3) { this.stats.overtakes += this.lastPlace - p; this.events.push({ type: 'overtake', place: p }); }
    this.lastPlace = p; this.stats.place = p;
  }

  private rules(dt: number) {
    const f = this.cfg.format, P = this.player; let done: null | boolean = null;
    if (f === 'elimination') {
      this.elimT -= dt; const active = this.racers.filter((r) => !r.out);
      // the timed cut only fires while three or more are still running: once attrition (walls, rails) has thinned the
      // field to a head-to-head, it is settled at the line, not by the clock
      // nobody is cut until the leader has a lap in: an elimination decided on the opening lap is decided by the grid
      const opened = !this.track.closed || this.racers.some((r) => r.lap >= 1);
      if (this.elimT <= 0 && opened && active.length > 2) { this.elimT = this.elimEvery; const last = active.reduce((a, b) => (a.place > b.place ? a : b)); last.out = true; this.events.push({ type: 'eliminated', id: last.id, player: last.isPlayer, x: last.x, y: last.y, z: last.z, left: active.length - 1 }); }
      else if (this.elimT <= 0) this.elimT = opened ? this.elimEvery : 1;
      if (P.out) done = false; else if (this.racers.filter((r) => !r.out).length === 1 || P.finished) done = true;
    } else if (f === 'pursuit') {
      const tgt = this.racers[0];
      if (P.progress >= tgt.progress - 1 && this.time > 2) { done = true; this.events.push({ type: 'caught', x: tgt.x, y: tgt.y, z: tgt.z, id: tgt.id }); tgt.out = true; }
      else if (tgt.finished || P.finished) done = false;
    } else if (f === 'gauntlet') { if (P.integrity <= 0) done = false; else if (P.finished) done = true; }
    else if (f === 'timetrial') { if (P.finished) done = this.time <= this.parTime; else if (this.time > this.parTime * 1.6) done = false; }
    else {
      if (P.finished) done = P.place <= this.cfg.passPlace;
      else { const others = this.racers.filter((r) => !r.isPlayer); if (others.length && others.every((r) => r.finished)) { if (this.endT < 0) this.endT = this.time + 12; if (this.time > this.endT) done = false; } }
    }
    if (done === null && this.clock <= 0 && !P.finished) { done = false; this.events.push({ type: 'clockOut' }); }
    if (done !== null) { this.state = done ? 'won' : 'lost'; this.events.push({ type: done ? 'win' : 'lose' }); }
  }

  /** Rivals follow a curvature-derived racing line and brake for corners using the same physics as the player. */
  drive(r: Racer, dt: number) {
    const t = this.track, it = r.intent, sk = r.skill, hw = t.width / 2;
    const look = wrapIdx(t, r.idx + Math.round((7 + r.speed * 0.55) / t.step));
    let maxC = 1e-4; const span = Math.round((r.speed * 1.25 + 10) / t.step); for (let k = 0; k <= span; k += 2) maxC = Math.max(maxC, Math.abs(t.curv[wrapIdx(t, r.idx + k)]));
    const vmax = Math.sqrt((27 * r.veh.handling * (0.72 + 0.28 * sk)) / maxC);
    // catch-up pacing: a rival that has dropped behind the player finds more speed the further back it is, and one far
    // ahead eases a little. The race stays a race for all its laps instead of being settled in the first minute.
    const P = this.player, gap = (P.progress - r.progress) * t.step, band = clamp((this.cfg.aiSkill >= 0 ? 0.36 : 0.3) + this.cfg.aiSkill * 0.4, 0.16, 0.48) * (this.cfg.format === 'elimination' ? 0 : 1); // elimination already punishes being passed
    // far behind (past 80 m, so never in the player's sight) a rival finds a further margin, up to 0.25 more
    const far = clamp((gap - 80) / 200, 0, 1) * (band > 0 ? 0.25 : 0);
    const catchUp = this.cfg.aiSkill < 0 && this.cfg.modifiers.includes('elite') ? 0.4 : 1;
    const wantPace = r.isPlayer || P.finished || this.cfg.format === 'pursuit' ? 1 : gap > 0 ? 1 + catchUp * (clamp((gap - 6) / 30, 0, 1) * band + far) : 1 - clamp((-gap - 45) / 220, 0, 1) * 0.07;
    // On Apprentice, leave room to catch the pack after a forced stop.
    const recoveryGap = this.discsOn && this.cfg.hazardMul<1 && !r.isPlayer ? clamp((-gap-50)/100,0,1)*.2 : 0;
    r.pace = approach(r.pace, wantPace-recoveryGap, 0.35 * dt);
    // extra pace never takes a rider past what the tyres can hold: corner speed is capped at the full-skill limit
    // pace grows with skill: a top rival runs at the full limit of its machine (it was 0.84-1.0, which a clean player
    // out-paced on every straight and corner)
    const hard = this.cfg.aiSkill >= 0, sp = hard ? 0.8 + 0.24 * sk : 0.84 + 0.16 * sk; // Apprentice keeps the gentler curve
    const target = Math.min(r.veh.top * 1.3 * sp * r.pace, Math.min(vmax * sp * r.pace, Math.sqrt((27 * r.veh.handling) / maxC) * 0.98 * (1 + far * 0.5)));
    const c = t.curv[look]; let d = -Math.sign(c) * Math.min(1, Math.abs(c) * 45) * (hw - 2) * 0.7 * sk;
    d += Math.sin(r.id * 2.4 + r.progress * 0.004) * 1.4;
    // Apprentice drivers stick to the racing line. Faster rivals contest
    // the optional lane only when steering grip allows the approach.
    if (hard && maxC*r.speed*r.speed < 24*r.veh.handling) for (const gate of this.arches) {
      const ahead=(gate.idx-r.idx)*t.step;
      if (ahead>0 && ahead<10+r.speed*1.3 && sk>.32) {
        d += (gate.offset-d)*sk;
        break;
      }
    }
    for (const gate of this.shutters) {
      const ahead = (gate.idx-r.idx)*t.step;
      if (ahead>0 && ahead<12+r.speed*1.1 && sk>.32)
        d += (gate.opening(this.time + ahead / Math.max(8,r.speed))-d)*sk;
    }
    for (const h of this.hazards) {
      let k = h.idx - r.idx; if (t.closed && k < -t.n / 2) k += t.n;
      const gap = k * t.step; if (k <= 0 || gap > 30 + r.speed * 0.5 || sk <= 0.15) continue;
      // a sweeper is somewhere else by the time the rider gets there, so the line is planned against where it will
      // be, not where it is. Steering at its current position is why sweeper tiers used to be unsurvivable.
      const tta = gap / Math.max(8, r.speed);
      const hd = h.amp ? Math.sin((this.time + tta) * h.w + h.phase) * h.amp : h.d;
      if (Math.abs(hd - d) > 2.6) continue;
      const hw2 = t.width / 2 - 1.6, clear = 3 + 0.5 * sk;
      d = hd + clear <= hw2 && (hd - clear < -hw2 || hd > 0) ? hd + clear : hd - clear;
      d = clamp(d, -hw2, hw2);
    }
    // Passing. A rider held up behind another picks the side with more road, commits to it for a while (so a blocker
    // cannot simply mirror it), and goes for super speed to get by. One held up behind the player for more than a
    // second comes alongside and leans in, so sitting in front of the pack is defended by driving, not by position.
    let blocker: Racer | null = null, bdp = 1e9;
    for (const o of this.racers) if (o !== r && !o.out && o.downT <= 0) { const dp = (o.progress - r.progress) * t.step; if (dp > 0 && dp < 14 + r.speed * 0.1 && Math.abs(o.d - r.d) < 2.6 && dp < bdp) { bdp = dp; blocker = o; } }
    let passing = false, leanIn = false;
    if (this.cfg.aiSkill < 0) { // Apprentice: the original, easily blocked pass
      if (blocker && bdp < 12 && Math.abs(blocker.d - d) < 1.9 && blocker.speed < r.speed + 2) d = blocker.d + (blocker.d > 0 ? -2.3 : 2.3);
    } else if (blocker && blocker.speed < r.speed + 3) {
      r.stuckT += dt; passing = true; const room = hw - 1.6;
      if (!r.passSide || r.stuckT > 2.2 && Math.abs(blocker.d - r.d) < 1.2) { r.passSide = blocker.d > 0 ? -1 : blocker.d < 0 ? 1 : (r.id % 2 ? 1 : -1); if (Math.abs(blocker.d + r.passSide * 2.8) > room) r.passSide = -r.passSide; if (r.stuckT > 2.2) r.stuckT = 0.9; }
      d = clamp(blocker.d + r.passSide * 2.8, -room, room);
      if (blocker.isPlayer && this.cfg.aiSkill >= 0 && r.stuckT > 1.1 && sk > 0.35 && bdp < 4) { d = blocker.d + r.passSide * 1.1; leanIn = true; }
    } else { r.stuckT = Math.max(0, r.stuckT - dt * 2); if (r.stuckT <= 0) r.passSide = 0; }
    if (this.lightwalls) {
      // a rider steers round a wall it has noticed; whether it notices depends on its skill, decided once per wall
      const fx = Math.sin(r.h), fz = Math.cos(r.h), reach = 14 + r.speed * 1.1;
      for (const w of this.walls) {
        if (w.owner === r.id) continue; const mx = (w.x0 + w.x1) / 2 - r.x, mz = (w.z0 + w.z1) / 2 - r.z, ahead = mx * fx + mz * fz;
        // a barrier laid across the lane can be much wider than a rider's own trail, so the whole span is measured
        // and the line goes round the nearer end of it, not a fixed distance from its middle
        if (ahead < 0 || ahead > reach) continue;
        const wi = wrapIdx(t, r.idx + Math.round(ahead / t.step));
        const la = lateral(t, wi, w.x0, w.z0), lb = lateral(t, wi, w.x1, w.z1), lo = Math.min(la, lb), hi = Math.max(la, lb);
        if (d > hi + 2.4 || d < lo - 2.4) continue;                                  // the current line already clears it
        if (((w.owner * 7 + r.id * 13 + Math.floor(w.until)) % 10) / 10 > 0.6 + 0.45 * sk) continue;
        const hwl = t.width / 2 - 1.6, left = lo - 2.4, right = hi + 2.4;
        // take whichever side is on the road; if both are, take the one nearer the line being driven
        const leftOk = left >= -hwl, rightOk = right <= hwl;
        d = leftOk && rightOk ? (Math.abs(left - d) < Math.abs(right - d) ? left : right) : leftOk ? left : rightOk ? right : d;
        break;
      }
    }
    for (const p of this.panels) {
      const ahead = (p.i0 - r.idx) * t.step; if (ahead < -20 || ahead > 16 + r.speed * 1.3 || sk < 0.2) continue;
      if (p.state(this.time + Math.max(0, ahead) / Math.max(8, r.speed), 0.25) !== 'solid' && Math.sign(d || p.side) === p.side) d = -p.side * hw * 0.45;
    }
    // jumps: commit to the middle of the road and arrive fast
    const jump = t.gaps.find((g) => g.i0 > r.idx && (g.i0 - r.idx) * t.step < 95);
    if (jump && blocker === null) d *= 0.4;
    d = clamp(d, -(hw - 1.6), hw - 1.6);
    trackPoint(t, look, d, pt);
    const want = Math.atan2(pt.x - r.x, pt.z - r.z), err = wrapAngle(want - r.h);
    it.steer = clamp(-err * 2.6, -1, 1);
    it.accel = r.speed < target ? 1 : 0; it.brake = r.speed > target + 4 ? clamp((r.speed - target) / 12, 0.2, 1) : 0;
    it.boost = (r.boost > 0.45 && maxC < 0.012 && sk > 0.3 && Math.abs(err) < 0.2) || (passing && hard && r.boost > 0.15 && maxC < 0.02 && sk > 0.25 && Math.abs(err) < 0.35);
    if (jump) { it.accel = 1; it.brake = 0; if (r.speed < 40 && r.boost > 0.03) it.boost = true; }
    if (hard && r.id===1 && !r.isPlayer && (this.cfg.pressure ?? 0)>=.08 &&
        r.boost>.1 && maxC<.023 && Math.abs(err)<.26) {
      for (const f of this.fields) {
        if ((f.x-r.x)**2+(f.z-r.z)**2<14**2) it.boost=true;
      }
    }
    // leaning in: the steer is held hard toward the blocker, which is what the contact model reads as a ram
    if (leanIn) it.steer = clamp(it.steer * 1.8, -1, 1);
    it.ability = this.cfg.modifiers.includes('aggressive') && sk > 0.6 && r.pulseCd <= 0 && Math.abs(this.player.y - r.y) < 5 && Math.hypot(this.player.x - r.x, this.player.z - r.z) < 9 && this.time > 8;
    if (this.lightwalls) {
      // lay a wall when someone is close behind in the same lane; an aggressive rival still fires its pulse
      it.pulse = it.ability; it.ability = false;
      if (r.wallCd <= 0 && this.time > 7) for (const o of this.racers) { if (o === r || o.out || o.fallen || o.downT > 0) continue; const back = (r.progress - o.progress) * t.step; if (back > 4 && back < 18 && Math.abs(o.d - r.d) < 3 && this.time > this.rivalWallAt && this.rng.chance(dt * (0.14 + 0.45 * sk) * (this.cfg.modifiers.includes('aggressive') ? 0.5 : 1))) { it.ability = true; this.rivalWallAt = this.time + clamp(6 - this.cfg.aiSkill * 14, 3, 10); break; } }
    }
    if (this.discsOn && r.discCd <= 0 && this.time > 6) { const ahead = (this.player.progress - r.progress) * t.step; it.disc = ahead > 6 && ahead < 45 && this.player.downT <= 0; } else it.disc = false;
    void dt;
  }
}
