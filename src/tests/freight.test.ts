import { describe, expect, it } from 'vitest';
import { CombatSim, DIRS, type CombatConfig, type CycleIntent } from '../games/cycles/combat';
import { RaceSim } from '../games/cycles/race';
import { CROSS, TRAIN } from '../games/cycles/freight';
import { DISC_TELL, sideOf, worst } from '../games/cycles/discAlarm';
import { DiscSim } from '../games/discs/sim';
import { MONOLITH, Monoliths } from '../games/discs/monoliths';
import { KINDS } from '../games/discs/melee';
import { buildCombatConfig, buildDiscConfig, buildRaceConfig } from '../progression/build';
import { COMBAT_TIERS, RACE_TIERS } from '../progression/tiers/cycles';
import { DISC_TIERS } from '../progression/tiers/discs';
import { DT } from './bots';

const base = (over: Partial<CombatConfig> = {}): CombatConfig => ({ ...buildCombatConfig(COMBAT_TIERS[0], 'standard', 3), half: 60, rivals: [{ profile: 'evader', skill: 0.5, model: 'ember' }], modifiers: [], pillars: 0, ...over });
const idle: CycleIntent = { turn: 0, accel: 0, boost: false, ability: false };
/** 🅿️ Hold both bikes where they are put, so only the train moves. */
const hold = (s: CombatSim, x: number, z: number) => { const [p, r] = s.cycles; p.x = p.px = x; p.z = p.pz = z; p.speed = 0; r.x = r.px = -40; r.z = r.pz = -40; r.speed = 0; };

describe('🚆 arena freight line', () => {
  it('sounds its horn before it runs, and derezzes whoever stays on the rails', () => {
    const s = new CombatSim(base({ modifiers: ['freight'] })), f = s.freight!; let horn = -1, hit = -1;
    for (let i = 0; i < 16 / DT && hit < 0; i++) { hold(s, 5, f.z); s.step(DT, idle); for (const e of s.events) { if (e.type === 'trainHorn') horn = s.time; if (e.type === 'crash' && e.id === 1) { hit = s.time; expect(e.kind).toBe('train'); } } s.events.length = 0; }
    expect(horn).toBeGreaterThan(0); expect(hit - horn).toBeGreaterThan(TRAIN.warn - 0.1);
  });
  it('leaves riders beside the rails and in the air alone', () => {
    for (const air of [false, true]) { const s = new CombatSim(base({ modifiers: ['freight'] })), f = s.freight!; for (let i = 0; i < 14 / DT; i++) { hold(s, 5, air ? f.z : f.z + 6); if (air) s.player.airT = 0.5; s.step(DT, idle); s.events.length = 0; } expect(s.player.alive).toBe(true); }
  });
  it('cuts every light wall on the line and leaves the rest', () => {
    const s = new CombatSim(base({ modifiers: ['freight'] })), P = s.player, [dx, dz] = DIRS[P.dir], at = (d: number) => s.solid(P.x - dx * d, P.z - dz * d);
    for (let i = 0; i < 1.4 / DT; i++) s.step(DT, idle); expect(at(6)).toBe(true);
    (s as any).eraseWalls(P.x - dx * 6, P.z - dz * 6, 3, 3); expect(at(6)).toBe(false); expect(at(12)).toBe(true);
  });
  it('is on several tiers, always visible, and clear of pillars and spawns', () => {
    const tiers = COMBAT_TIERS.filter((t) => t.modifiers.includes('freight')); expect(tiers.length).toBeGreaterThan(5);
    for (const t of tiers) { const s = new CombatSim(buildCombatConfig(t, 'standard', 1)), f = s.freight!; expect(f, t.name).toBeTruthy(); for (const o of s.obstacles) expect(Math.abs(o.z - f.z) - o.hz, t.name).toBeGreaterThan(TRAIN.half + 1); for (const c of s.cycles) expect(f.near(c.z, 2), t.name).toBe(false); expect(Math.abs(f.z), t.name).toBeLessThan(s.half0 - 10); }
  });
});

describe('⤴ leap power', () => {
  const run = (leap: boolean) => {
    const s = new CombatSim(base()), P = s.player; s.time = 4; const [dx, dz] = DIRS[P.dir], lx = P.x + dx * 14, lz = P.z + dz * 14; const R = s.cycles[1], px = dx ? 0 : 9, pz = dx ? 9 : 0; for (let k = -9; k <= 9; k++) (s as any).grid[s.cell(lx + (dx ? 0 : k), lz + (dx ? k : 0))] = 2; R.x = R.px = lx + px; R.z = R.pz = lz + pz; R.speed = 0; R.trail = [lx - px, lz - pz]; R.trailLvl = [0]; P.power = 'leap';
    for (let i = 0; i < 1.2 / DT; i++) { const near = Math.hypot(lx - P.x, lz - P.z) < 7; s.step(DT, { ...idle, ability: leap && near }); s.cycles[1].speed = 0; } return P;
  };
  it('carries a rider over a light wall that would otherwise end the run', () => { expect(run(false).alive).toBe(false); const P = run(true); expect(P.alive).toBe(true); expect(P.power).toBe(null); });
});

describe('🚧 level crossings', () => {
  const tiers = RACE_TIERS.filter((t) => t.modifiers.includes('crossing')), first = () => { const s = new RaceSim(buildRaceConfig(tiers.find((t) => new RaceSim(buildRaceConfig(t, 'standard', 'blade', 0, 1)).crossings.length)!, 'standard', 'blade', 0, 1)); return { s, c: s.crossings[0] }; };
  it('exists on the tiers that promise one', () => { expect(tiers.length).toBeGreaterThan(5); for (const t of tiers) for (const seed of [0, 1]) expect(new RaceSim(buildRaceConfig(t, 'standard', 'blade', 0, seed)).crossings.length, `${t.id} ${t.name}`).toBeGreaterThan(0); });
  it('counts down truthfully, and is open more than half of the time', () => {
    const { c } = first(); let open = 0; const n = 850;
    for (let i = 0; i < n; i++) { const t = i * CROSS.period / n, eta = c.eta(t); if (!c.blocked(t)) { open++; expect(c.blocked(t + eta + 0.02)).toBe(true); expect(c.blocked(t + eta - 0.05)).toBe(eta <= 0.05 ? c.blocked(t + eta - 0.05) : false); } }
    expect(open / n).toBeGreaterThan(0.55);
  });
  it('takes down a rider under the train, never one who jumps it', () => {
    for (const vault of [false, true]) {
      const { s, c } = first(); s.time = 20; let hit = false; const P = s.player;
      for (let i = 0; i < CROSS.period / DT && !hit; i++) { P.idx = c.idx; P.x = P.px = c.x; P.z = P.pz = c.z; P.y = c.y; P.vx = P.vz = P.speed = 0; P.vaultTime = vault ? 1 : 0; (s as any).time += DT; (s as any).cross(P, c.idx); hit = s.events.some((e) => e.type === 'takedown' || e.type === 'spill' || e.type === 'derez') || P.downT > 0; }
      expect(hit).toBe(!vault);
    }
  });
});

describe('🚨 incoming disc warning', () => {
  it('is called before the throw, and leaving the line spoils it', () => {
    for (const leave of [false, true]) {
      const s = new CombatSim(base({ modifiers: ['discs'] })), [P, R] = s.cycles; s.time = 6; let told = -1, thrown = -1, spoiled = false;
      for (let i = 0; i < 6 / DT && thrown < 0 && !spoiled; i++) {
        const [dx, dz] = DIRS[R.dir]; R.x = R.px = 0; R.z = R.pz = 0; R.speed = 0; R.discCd = Math.min(R.discCd, 0.5); (s as any).rivalDiscT = 0; const side = leave && told >= 0 ? 15 : 0; P.x = P.px = dx * 20 + dz * side; P.z = P.pz = dz * 20 + dx * side; P.speed = 0;
        s.step(DT, idle); for (const e of s.events) { if (e.type === 'cdiscTell') told = s.time; if (e.type === 'cdiscThrow') thrown = s.time; if (e.type === 'cdiscSpoiled') spoiled = true; } s.events.length = 0; if (told < 0 && s.time > 6) s.time = Math.min(s.time, 60);
      }
      expect(told).toBeGreaterThan(0); expect(spoiled).toBe(leave); if (!leave) expect(thrown - told).toBeGreaterThan(DISC_TELL - 0.05);
    }
  });
  it('names the right side and picks the nearest threat', () => {
    const o = { x: 0, z: 0 }; expect(sideOf(o, 0, { x: 0, z: 9 })).toBe('AHEAD'); expect(sideOf(o, 0, { x: 0, z: -9 })).toBe('BEHIND'); expect(sideOf(o, 0, { x: -9, z: 0 })).toBe('RIGHT'); expect(sideOf(o, 0, { x: 9, z: 0 })).toBe('LEFT');
    const t = (eta: number, aiming: boolean) => ({ x: 0, y: 0, z: 0, dist: 5, eta, aiming }); expect(worst([t(Infinity, true), t(1.2, false), t(0.4, false)])!.eta).toBe(0.4); expect(worst([])).toBe(null);
  });
});

describe('🗿 falling towers', () => {
  const tiers = DISC_TIERS.filter((t) => t.modifiers.includes('monoliths')), still = { mx: 0, mz: 0, ax: 0, ay: 0, az: -1, shield: false, throwHeld: false, dodge: false, jump: false, recall: false } as any;
  const make = (t = tiers[0]) => { const s = new DiscSim(buildDiscConfig(t, 'standard', 0)); for (const f of s.fighters) if (!f.isPlayer) f.spawnT = 0; return s; };
  it('stand on both sides of every tower tier', () => { expect(tiers.length).toBeGreaterThan(5); for (const t of tiers) { const m = make(t).monoliths!; expect(m.list.filter((q) => q.side === 1).length, t.name).toBeGreaterThan(0); expect(m.list.filter((q) => q.side === 0).length, t.name).toBe(1); } });
  it('a disc drops one on the rival beneath it, and it grows back', () => {
    const s = make(), m = s.monoliths!.list.find((q) => q.side === 1)!, foe = s.fighters.find((f) => f.team === 1)!; for (const f of s.fighters) f.stagger = 99; const hp = foe.hp; const park = () => { foe.x = foe.px = m.x + m.dx * 5; foe.z = foe.pz = m.z + m.dz * 5; foe.invuln = 0; };
    park(); expect(s.monoliths!.strike({ x: m.x, y: m.y + 3, z: m.z + 4 } as any, m.x, m.y + 3, m.z - 4)).toBe(true); expect(s.monoliths!.strike({ x: m.x, y: m.y + 3, z: m.z + 4 } as any, m.x, m.y + 3, m.z - 4)).toBe(false);
    for (let i = 0; i < (MONOLITH.fall + 0.1) / DT; i++) { park(); s.monoliths!.step(DT); } expect(foe.hp).toBeLessThan(hp);
    for (let i = 0; i < (MONOLITH.lie + MONOLITH.gone + MONOLITH.rise + 0.2) / DT; i++) s.monoliths!.step(DT); expect(m.state).toBe('stand');
  });
  it('gives the player time to step out of the strip', () => {
    for (const step of [false, true]) {
      const s = make(), ms = s.monoliths!, P = s.player; let hurt = false, warned = 0; const x = P.x, z = P.z;
      for (let i = 0; i < 12 / DT && !hurt; i++) { ms.step(DT); const q = ms.threat; if (q) { warned += DT; if (step) { P.x = x + q.m.dz * 3; P.z = z - q.m.dx * 3; } } hurt = s.events.some((e) => e.type === 'monolithCrush' && e.id === P.id); s.events.length = 0; }
      expect(hurt).toBe(!step); expect(warned).toBeGreaterThan(MONOLITH.warn); expect(Monoliths.offLine(ms.list[0], 999, 999)).toBeGreaterThan(MONOLITH.crush);
    }
    void still;
  });
});

describe('⚡ storm coil', () => {
  it('is in the drops and runs on to the nearest rivals', () => {
    expect(KINDS).toContain('coil'); expect(KINDS).toContain('cleaver');
    const s = new DiscSim(buildDiscConfig(DISC_TIERS.find((t) => t.modifiers.includes('armory'))!, 'standard', 0)); const at = (x: number) => { s.spawnEnemy('sentinel', 0.2); const f = s.fighters.at(-1)!; f.spawnT = 0; f.x = x; f.y = 0; f.z = -300; return f; };
    const [a, b, c, d] = [0, 8, 14, 90].map(at), hp = (f: any) => f.hp; const was = [a, b, c, d].map(hp); s.melee.arcFrom(a); expect(hp(b)).toBeLessThan(was[1]); expect(hp(c)).toBeLessThan(was[2]); expect(hp(d)).toBe(was[3]);
  });
});
