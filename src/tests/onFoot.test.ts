import { describe, expect, it } from 'vitest';
import { CombatSim, type CombatConfig, type CycleIntent } from '../games/cycles/combat';
import { RaceSim, REBUILD, type RaceIntent } from '../games/cycles/race';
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
/** 💿 The player, knocked off by a disc close to the boundary. */
function crashed() {
  const sim = arena(), P = sim.player; P.dir = 0; P.x = P.px = sim.half - 4; P.z = P.pz = 0; P.trail = [P.x, 0]; P.trailLvl = [0]; sim.cycles[1].x = sim.cycles[1].px = -60;
  (sim as any).unseat(P, 2, -0.5, 1); return { sim, P };
}

describe('thrown off the bike', () => {
  it('a disc throws the player clear, and the bike waits inside the arena', () => {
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
      const sim = new CombatSim(buildCombatConfig(t, 'standard', 0)); sim.freeFoot = true; const P = sim.player; let back = -1;
      // knocked off after two seconds, then the rider jogs home and keeps every hand off the controls
      for (let n = 0; n < 14 / DT && sim.state === 'active' && P.alive; n++) {
        if (n === 240 && !P.lvl && P.airT <= 0) (sim as any).unseat(P, 2, 1, 0);
        sim.step(DT, idle); if (back < 0 && sim.events.some((e) => e.type === 'remount' && e.id === P.id)) { back = sim.time; tried++; }
        if (back >= 0 && sim.time - back > 1.5) break;
      }
      if (back >= 0 && !P.alive && sim.time - back < 1.5) rough.push(`${i + 1}: ${(sim.time - back).toFixed(2)}s`);
    }
    expect(tried).toBeGreaterThan(COMBAT_TIERS.length * 0.6); expect(rough).toEqual([]);
  }, 30000);
  it('🧱 every wall ends the run at once: no bounce, no second life', () => {
    for (const hit of ['boundary', 'trail', 'just remounted'] as const) {
      const sim = arena(), P = sim.player, R = sim.cycles[1]; P.dir = 0; P.speed = 20; P.z = P.pz = 0; P.x = P.px = hit === 'trail' ? 0 : sim.half - 6; P.trail = [P.x, 0]; P.trailLvl = [0]; R.x = R.px = -60;
      if (hit === 'trail') { R.trail = [6, -6, 6, 6, NaN, NaN, -60, 0]; R.trailLvl = [0, 0, 0, 0]; }
      if (hit === 'just remounted') P.guardT = 3;
      let off = false; for (let i = 0; i < 1.5 / DT && P.alive; i++) { sim.step(DT, idle); off ||= !!P.fallen; }
      expect([hit, P.alive, off, sim.state]).toEqual([hit, false, false, 'lost']);
    }
  });
  it('no combat tier has a gunship', () => expect(COMBAT_TIERS.some((t) => t.modifiers.includes('gunship'))).toBe(false));
  it('a roll dodges a bike, one hit knocks the rider down, the next ends it', () => {
    const { sim, P } = crashed(); run(sim, 2.4, { runY: 0.2, look: 0 }); const f = P.fallen!, R = sim.cycles[1];
    const cross = () => { R.px = f.x - 2; R.x = f.x + 2; R.z = R.pz = f.z; };
    f.flip = 0.5; cross(); sim.events.length = 0; (sim as any).stepCycle = () => {}; sim.step(DT, idle);
    expect(sim.events).toContainEqual(expect.objectContaining({ type: 'footDodge' }));
    f.flip = 0; f.walk!.safe = 0; cross(); sim.step(DT, idle); expect(f.walk!.hits).toBe(1); expect(P.alive).toBe(true);
    f.walk!.safe = 0; f.age = 3; cross(); sim.step(DT, idle); expect(P.alive).toBe(false);
  });
  it('a race wall derezzes the player where they hit, then rebuilds them on the road before letting go', () => {
    const sim = new RaceSim(buildRaceConfig(RACE_TIERS[2], 'standard', 'azure', 0)); sim.freeFoot = true; const P = sim.player;
    for (let i = 0; i < 6 / DT; i++) sim.step(DT, ride);
    const at = { x: P.x, z: P.z }; (sim as any).takedown(P, 'wall', 2); expect(P.fallen).toBeUndefined(); expect(P.downT).toBeGreaterThan(REBUILD + 1);
    const seen: string[] = []; let rebuiltAt = 0, goneAt = 0;
    for (let i = 0; i < 4 / DT && P.downT > 0; i++) {
      sim.events.length = 0; sim.step(DT, ride); for (const e of sim.events as any[]) if (e.id === P.id && ['rebuild', 'reform', 'spill'].includes(e.type)) { seen.push(e.type); if (e.type === 'rebuild') rebuiltAt = sim.time; else goneAt = sim.time; }
      if (!seen.length) expect(Math.hypot(P.x - at.x, P.z - at.z)).toBeLessThan(0.01); // it dissolves where it stands
      else if (P.downT > 0) { expect(P.speed).toBe(0); expect(P.d).toBe(0); }
    }
    expect(seen).toEqual(['rebuild', 'reform']); expect(goneAt - rebuiltAt).toBeCloseTo(REBUILD, 1); expect(P.speed).toBeGreaterThan(10); expect(P.graceT).toBeGreaterThan(2);
  });
  it('a disc always costs the player speed, throws them some of the time and never twice running', () => {
    const sim = new RaceSim(buildRaceConfig(RACE_TIERS.find((t) => t.modifiers.includes('discs'))!, 'standard', 'azure', 0)); sim.freeFoot = true; const P = sim.player; const log: boolean[] = [];
    for (let i = 0; i < 6 / DT; i++) sim.step(DT, ride);
    for (let n = 0; n < 40; n++) {
      P.fallen = undefined; P.downT = P.graceT = P.vaultTime = P.stun = 0; P.air = false; const v = P.veh.top * .8; P.vx = Math.sin(P.h) * v; P.vz = Math.cos(P.h) * v; P.speed = v; (sim as any).discGuard = false;
      sim.events.length = 0; (sim as any).flying = [{ id: 900 + n, owner: 2, target: P.id, p: P.progress - .2, d: P.d, x: P.x, y: P.y + 1, z: P.z, v: 60, life: 3 }];
      for (let k = 0; k < 20 && !(sim.events as any[]).some((e) => e.type === 'discHit'); k++) (sim as any).stepDiscs(DT);
      const hit = (sim.events as any[]).find((e) => e.type === 'discHit'); expect(hit, `disc ${n}`).toBeDefined(); log.push(hit.thrown); expect(P.speed).toBeLessThan(v * .6); expect(!!P.fallen).toBe(hit.thrown);
    }
    const thrown = log.filter(Boolean).length; expect(thrown).toBeGreaterThan(5); expect(thrown).toBeLessThan(25); expect(log.some((t, i) => t && log[i + 1])).toBe(false);
  });
});

describe('gunship', () => {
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
    for (const t of RACE_TIERS.filter((t) => t.modifiers.includes('gunship')).slice(0, 5)) { const sim = new RaceSim(buildRaceConfig(t, 'apprentice', 'azure', 0)); sim.freeFoot = true; expect(runRaceBot(sim, 300), t.name).toBe('won'); }
  }, 60000);
});
