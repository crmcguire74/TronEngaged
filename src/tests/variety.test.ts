import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CombatSim } from '../games/cycles/combat';
import { SHIFT } from '../games/cycles/floors';
import { RaceSim } from '../games/cycles/race';
import { validateTrack } from '../games/cycles/track';
import { courierBeacon, windView } from '../games/cycles/arenaView';
import { bladeCluster, dashSkin } from '../games/cycles/cockpitKit';
import { DiscSim } from '../games/discs/sim';
import { ARMS, WELL, type ArmsKind } from '../games/discs/melee';
import { buildCombatConfig, buildDiscConfig, buildRaceConfig, floorFor, layoutFor } from '../progression/build';
import { COMBAT_TIERS, RACE_TIERS } from '../progression/tiers/cycles';
import { DISC_TIERS } from '../progression/tiers/discs';

const DT = 1 / 120, idle = { turn: 0, accel: 0, boost: false, ability: false } as any, coast = { steer: 0, accel: 0, brake: 0, boost: false, ability: false } as any;
const run = (s: { step: (dt: number, i: any) => void; events: any[] }, sec: number, it: any) => Array.from({ length: Math.round(sec / DT) }, () => { s.step(DT, it); return s.events.splice(0); }).flat();
const arena = (mod: string) => { const s = new CombatSim(buildCombatConfig(COMBAT_TIERS.find((t) => t.modifiers.includes(mod))!, 'standard')); s.state = 'active'; return s; };
const race = (mod: string) => new RaceSim(buildRaceConfig(RACE_TIERS.find((t) => t.modifiers.includes(mod))!, 'standard', 'blade'));

describe('variety across the ladders', () => { // 🗺️
  it('races never run the same shape more than four times in a row and use at least eight shapes', () => {
    const shapes = RACE_TIERS.map((t) => layoutFor(t)); expect(new Set(shapes).size).toBeGreaterThanOrEqual(8);
    const longest = shapes.reduce((a, s, i) => { const n = s === shapes[i - 1] ? a.n + 1 : 1; return { n, max: Math.max(a.max, n) }; }, { n: 0, max: 0 }).max; expect(longest).toBeLessThanOrEqual(4);
  });
  it('combat uses every floor plan', () => { expect(new Set(COMBAT_TIERS.map(floorFor))).toEqual(new Set(['open', 'cross', 'avenues', 'keep', 'pinwheel', 'colonnade', 'shift'])); });
  it('every race tier builds a valid road', () => { for (const t of RACE_TIERS) expect(validateTrack(new RaceSim(buildRaceConfig(t, 'standard', 'blade')).track), `race ${t.id}`).toEqual([]); });
});

describe('race events', () => { // 🌬️
  it('a crosswind is called before it blows', () => {
    const s = race('gusts'); s.state = 'active' as any; const ev = run(s, 16, coast).map((e) => e.type); expect(ev).toContain('gustWarn'); expect(ev.indexOf('gust')).toBeGreaterThan(ev.indexOf('gustWarn'));
  });
  it('the checkpoint clock runs down and ends the race for a rider who stops', () => {
    const s = race('rush'); expect(s.clock).toBeLessThan(Infinity); const t0 = s.clock; s.state = 'active' as any; run(s, 2, coast); expect(s.clock).toBeLessThan(t0); s.clock = 0.05; expect(run(s, 0.5, coast).some((e) => e.type === 'clockOut')).toBe(true);
  });
});

describe('combat events', () => { // 🧱
  it('moving walls warn for three seconds before they trade places', () => {
    const s = new CombatSim(buildCombatConfig(COMBAT_TIERS.find((t) => floorFor(t) === 'shift' && !t.modifiers.includes('bounty'))!, 'standard')), up = () => s.obstacles.filter((o) => o.set !== undefined && o.state === 'solid').map((o) => o.set);
    const before = up()[0]; let warned = -1, moved = -1; for (let i = 0; i < (SHIFT.every + SHIFT.warn + 4) / DT && moved < 0; i++) { s.time = i * DT; s.shift!.step(DT); for (const e of s.events.splice(0)) { if (e.type === 'shiftWarn') warned = i * DT; if (e.type === 'shift') moved = i * DT; } }
    expect(warned).toBeGreaterThan(0); expect(moved - warned).toBeCloseTo(SHIFT.warn, 0); expect(up()[0]).not.toBe(before);
  });
  it('the courier going down wins the event with rivals still riding', () => {
    const s = arena('bounty'); expect(s.courier).toBeGreaterThan(0); (s as any).crash(s.cycles[s.courier - 1], 'trail', 1); const ev = run(s, 0.2, idle); expect(ev.some((e) => e.type === 'bounty')).toBe(true); expect(s.aliveRivals()).toBeGreaterThan(0);
  });
});

describe('new weapons', () => { // ☄️
  const armed = (kind: ArmsKind) => { const s = new DiscSim(buildDiscConfig(DISC_TIERS[4], 'standard')), P = s.player; run(s, 0.1, still); P.spawnT = 0; P.hp = 1e6; P.arms = { kind, ammo: ARMS[kind].ammo } as any; return s; };
  const still = { mx: 0, mz: 0, ax: 0, ay: 0, az: -1, shield: false, throwHeld: false, dodge: false, jump: false, recall: false } as any;
  it.each(['maul', 'vortex'] as const)('%s spends a charge when thrown', (kind) => { const s = armed(kind); run(s, 0.8, { ...still, throwHeld: true }); run(s, 0.3, still); expect(s.player.arms?.ammo ?? 0).toBe(ARMS[kind].ammo - 1); });
  it('a vortex reaches further than it is safe to stand', () => { expect(WELL.reach).toBeGreaterThan(5); expect(WELL.life).toBeGreaterThan(WELL.tick); });
});

describe('dressing stays inside the headset budget', () => { // 🥽
  const draws = (o: THREE.Object3D) => { let n = 0; o.traverse((c) => { n += +!!(c as THREE.Mesh).isMesh; }); return n; };
  it('beacon, wind and the Blade housing are a handful of draws', () => {
    const g = new THREE.Group(); windView(g, 40); expect(draws(g)).toBeLessThanOrEqual(2); expect(draws(courierBeacon().group)).toBeLessThanOrEqual(4); expect(draws(bladeCluster(0x5fe6ff))).toBeLessThanOrEqual(6);
  });
  it('every dash layout is ridden by some machine', () => { expect(new Set(['blade', 'azure', 'jade', 'ember', 'violet', 'monolith', 'wraith', 'bulwark', 'argon', 'moto', 'agile', 'flynn', 'halberd', 'solstice'].map((m) => dashSkin(m, 0x5fe6ff).style)).size).toBe(4); });
});

describe('🧬 the ladder does not repeat itself', () => {
  const ALWAYS = ['clean-run', 'close-call', 'adaptive', 'elite', 'charge-gates', 'charge-gates-4', 'lightwalls'];
  const rules = (t: { modifiers: readonly string[]; params: Readonly<Record<string, unknown>> }) => new Set([...t.modifiers.filter((m) => !ALWAYS.includes(m)), String(t.params.format)]);
  const alike = (a: Set<string>, b: Set<string>) => [...a].filter((x) => b.has(x)).length / new Set([...a, ...b]).size;
  it('gives each race past tier 42 a different set of rules from the three before it', () => {
    const late = RACE_TIERS.filter((t) => t.id > 42);
    late.forEach((t, i) => late.slice(Math.max(0, i - 3), i).forEach((q) => expect(alike(rules(t), rules(q)), `${q.id} ${q.name} / ${t.id} ${t.name}`).toBeLessThan(0.7)));
  });
  it('puts freight on the Freight Line', () => { expect(RACE_TIERS.find((t) => t.name === 'Freight Line')!.modifiers).toContain('haulers'); });
});
