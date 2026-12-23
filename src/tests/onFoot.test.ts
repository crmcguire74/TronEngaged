import { describe, expect, it } from 'vitest';
import { CombatSim, isGap, type CombatConfig, type CycleIntent } from '../games/cycles/combat';
import { RaceSim, type RaceIntent } from '../games/cycles/race';
import { buildCombatConfig, buildRaceConfig } from '../progression/build';
import { COMBAT_TIERS, RACE_TIERS } from '../progression/tiers/cycles';
import { runCombatBot, runRaceBot } from './bots';

const DT = 1 / 120;
const idle: CycleIntent = { turn: 0, accel: 0, boost: false, ability: false };
const ride: RaceIntent = { steer: 0, accel: 1, brake: 0, boost: false, ability: false };
/** An arena whose rivals are far away and riding straight. */
function arena(modifiers: string[] = [], hazardMul = 1) {
  const cfg: CombatConfig = { ...buildCombatConfig(COMBAT_TIERS[0], 'standard', 0), modifiers, hazardMul }, sim = new CombatSim(cfg); sim.freeFoot = true;
  const R = sim.cycles[1]; R.ai!.thinkT = 1e9; R.speed = 0; R.fallen = undefined; R.alive = true; return sim;
}
const run = (sim: CombatSim, s: number, it: Partial<CycleIntent> = {}) => { for (let i = 0; i < s / DT; i++) sim.step(DT, { ...idle, ...it }); };
function crashed() {
  const sim = arena(), P = sim.player; P.dir = 0; P.x = P.px = sim.half - 4; P.z = P.pz = 0; P.trail = [P.x, 0]; P.trailLvl = [0]; sim.cycles[1].x = sim.cycles[1].px = -60;
  while (!P.fallen && sim.time < 3) sim.step(DT, idle); return { sim, P };
}

describe('thrown off the bike', () => {
  it('a crash into the boundary throws the player clear, and the bike waits inside the arena', () => {
    const { sim, P } = crashed();
    expect(P.alive).toBe(true); expect(sim.state).toBe('active'); expect(Math.abs(P.x)).toBeLessThan(sim.half - 2);
    run(sim, 1); expect(Math.hypot(P.fallen!.x - P.x, P.fallen!.z - P.z)).toBeGreaterThan(3);
  });
  it('the player runs where they steer, relative to where they look', () => {
    const { sim, P } = crashed(); run(sim, 1.4); const x = P.fallen!.x, z = P.fallen!.z;
    run(sim, 0.6, { runY: 1, look: Math.PI }); expect(P.fallen!.z).toBeLessThan(z - 2.5); expect(Math.abs(P.fallen!.x - x)).toBeLessThan(0.6);
    const z2 = P.fallen!.z; run(sim, 0.8, { runY: 1, look: 0 }); expect(P.fallen!.z).toBeGreaterThan(z2 + 3);
  });
  it('reaching the bike remounts, facing open ground', () => {
    const { sim, P } = crashed(); run(sim, 7); expect(P.fallen).toBeUndefined(); expect(P.alive).toBe(true); expect(P.dir).not.toBe(0);
  });
  it('climbing back on never leads straight into another wall, in any combat tier', () => { // 🛡️
    const rough: string[] = []; let tried = 0;
    for (const [i, t] of COMBAT_TIERS.entries()) {
      const sim = new CombatSim(buildCombatConfig(t, 'standard', 0)); sim.freeFoot = true; sim.spills = 9; const P = sim.player; let back = -1;
      // ride straight into whatever comes first, then let the rider jog home and keep every hand off the controls
      for (let n = 0; n < 40 / DT && sim.state === 'active' && P.alive; n++) {
        sim.step(DT, idle); if (back < 0 && sim.events.some((e) => e.type === 'remount' && e.id === P.id)) { back = sim.time; tried++; }
        if (back >= 0 && P.fallen) { rough.push(`${i + 1}: ${(sim.time - back).toFixed(2)}s`); break; }
        if (back >= 0 && sim.time - back > 3) break;
      }
    }
    expect(tried).toBeGreaterThan(COMBAT_TIERS.length * 0.6); expect(rough).toEqual([]);
  });
  it('crashes are survivable only so many times', () => {
    const { sim, P } = crashed(); sim.spills = 0; P.fallen = undefined; P.speed = 20; P.dir = 0; run(sim, 2); expect(P.alive).toBe(false);
  });
  it('a roll dodges a bike, one hit knocks the rider down, the next ends it', () => {
    const { sim, P } = crashed(); run(sim, 2.4, { runY: 0.2, look: 0 }); const f = P.fallen!, R = sim.cycles[1];
    const cross = () => { R.px = f.x - 2; R.x = f.x + 2; R.z = R.pz = f.z; };
    f.flip = 0.5; cross(); sim.events.length = 0; (sim as any).stepCycle = () => {}; sim.step(DT, idle);
    expect(sim.events).toContainEqual(expect.objectContaining({ type: 'footDodge' }));
    f.flip = 0; f.walk!.safe = 0; cross(); sim.step(DT, idle); expect(f.walk!.hits).toBe(1); expect(P.alive).toBe(true);
    f.walk!.safe = 0; f.age = 3; cross(); sim.step(DT, idle); expect(P.alive).toBe(false);
  });
  it('a race wall throws the player and they get back into the race', () => {
    const sim = new RaceSim(buildRaceConfig(RACE_TIERS[2], 'standard', 'azure', 0)); sim.freeFoot = true; const P = sim.player;
    for (let i = 0; i < 6 / DT; i++) sim.step(DT, ride);
    (sim as any).takedown(P, 'wall', 2); expect(P.fallen?.walk).toBeDefined(); expect(P.downT).toBe(0);
    for (let i = 0; i < 9 / DT && P.fallen; i++) sim.step(DT, ride); expect(P.fallen).toBeUndefined(); expect(P.speed).toBeGreaterThan(10);
  });
});

describe('gunship', () => {
  it('marks a strip, burns it, cuts the walls in it and leaves the rest standing', () => {
    const sim = arena(['gunship']), P = sim.player, R = sim.cycles[1]; (sim as any).stepCycle = () => {}; (sim as any).strafeT = 0;
    P.x = P.px = 0; P.z = P.pz = 40; P.dir = 3; P.speed = 20; R.trail = [30, -50, 30, 50]; R.trailLvl = [0, 0]; R.x = R.px = 34; R.z = R.pz = 50; for (let z = -50; z < 50; z++) sim.grid[sim.cell(30, z)] = R.id;
    sim.step(DT, idle); const s = sim.strafe!; expect(s).toBeTruthy(); P.x = P.px = -40; P.z = P.pz = 60;
    run(sim, s.warn + s.fire + 0.1); expect(R.trail.some(isGap)).toBe(true); expect(R.trail.slice(0, 2)).toEqual([30, -50]);
    const at = (sim as any).strafeAt; expect(sim.solid(30, at)).toBe(false); expect(sim.solid(30, at - 8)).toBe(true); expect(sim.solid(30, at + 8)).toBe(true);
  });
  it('always leaves the player a clean lane', () => {
    const sim = new RaceSim(buildRaceConfig(RACE_TIERS.find((t) => t.modifiers.includes('gunship'))!, 'standard', 'azure', 0)); let runs = 0;
    for (let i = 0; i < 60 / DT && sim.state === 'active'; i++) { const had = !!sim.strafe; sim.drive(sim.player, DT); sim.step(DT, sim.player.intent); if (sim.strafe && !had) { runs++; expect(sim.strafe.lanes.length).toBeLessThan(3); } }
    expect(runs).toBeGreaterThan(1);
  });
  it('a player who steers for the dark lane once it lights up gets clear most of the time', () => {
    let hit = 0, clear = 0;
    for (const t of RACE_TIERS.filter((t) => t.modifiers.includes('gunship')).slice(0, 6)) {
      const sim = new RaceSim(buildRaceConfig(t, 'standard', 'azure', 0)); sim.freeFoot = true; const P = sim.player;
      for (let i = 0; i < 70 / DT && sim.state === 'active'; i++) {
        sim.drive(P, DT); const s = sim.strafe, it = { ...P.intent };
        if (s && s.t > 0.35) { // a third of a second to react, then steer for the middle of the nearest open lane
          const lane = sim.track.width / 3, open = [-1, 0, 1].map((l) => l * lane).filter((d) => s.lanes.every((l) => Math.abs(l - d) > 1)).sort((a, b) => Math.abs(a - P.d) - Math.abs(b - P.d))[0];
          const i1 = (P.idx + Math.round(Math.max(P.speed, 12) * 0.55 / sim.track.step)) % sim.track.n, x = sim.track.x[i1] - sim.track.tz[i1] * open, z = sim.track.z[i1] + sim.track.tx[i1] * open;
          const e = Math.atan2(x - P.x, z - P.z) - P.h; it.steer = Math.max(-1, Math.min(1, -3 * Math.atan2(Math.sin(e), Math.cos(e))));
        }
        sim.events.length = 0; sim.step(DT, it); for (const e of sim.events as any[]) { if (e.type === 'strafeHit' && e.player) hit++; if (e.type === 'strafeClear') clear++; }
      }
    }
    expect(clear, `${clear} clear, ${hit} hit`).toBeGreaterThan(hit * 1.5);
  }, 30000);
  it('tiers with a gunship stay winnable with the free-foot rules on', () => {
    for (const t of COMBAT_TIERS.filter((t) => t.modifiers.includes('gunship')).slice(0, 6)) { let won = false; for (let s = 0; s < 6 && !won; s++) { const sim = new CombatSim(buildCombatConfig(t, 'apprentice', s)); sim.freeFoot = true; won = runCombatBot(sim, 200) === 'won'; } expect(won, t.name).toBe(true); }
    for (const t of RACE_TIERS.filter((t) => t.modifiers.includes('gunship')).slice(0, 5)) { const sim = new RaceSim(buildRaceConfig(t, 'apprentice', 'azure', 0)); sim.freeFoot = true; expect(runRaceBot(sim, 300), t.name).toBe('won'); }
  }, 60000);
});
