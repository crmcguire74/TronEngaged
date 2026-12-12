import { expect, test } from 'vitest';
import { DISC_TIERS } from '../progression/tiers/discs';
import { COMBAT_TIERS, RACE_TIERS } from '../progression/tiers/cycles';
import { buildDiscConfig, buildRaceConfig, buildCombatConfig } from '../progression/build';
import { RACE_PLACE_POINTS } from '../progression/scoring';
import { endlessUnlocked, tierKey, unlockedCount, withAbilities } from '../progression/rewards';
import { defaultSave } from '../persistence/store';
import { CombatSim } from '../games/cycles/combat';
import { RaceSim } from '../games/cycles/race';
import { DiscSim, emptyIntent } from '../games/discs/sim';
import { runRaceBot, DT } from './bots';

test('original clears retain Endless and unlock the first elite tier in each track', () => {
  const s = defaultSave();
  for (const track of [DISC_TIERS, COMBAT_TIERS, RACE_TIERS]) {
    const original = track.filter(t => t.id <= 42);
    for (const t of original) {
      expect(endlessUnlocked(s, t.mode)).toBe(false);
      s.completed[tierKey(t)] = { best: 99, time: 30, clears: 1, difficulty: 'standard', scoring: 1 };
    }
    expect(endlessUnlocked(s, track[0].mode)).toBe(true);
  }
  expect(unlockedCount(s, 'cycles')).toBe(43);
  expect(unlockedCount(s, 'discs')).toBe(43);
});

test('earned abilities apply only to the appropriate elite event', () => {
  const unlocked = ['ability:counterflow', 'ability:capacitor'];
  expect(withAbilities(DISC_TIERS[0], unlocked)).toBe(DISC_TIERS[0]);
  const t = DISC_TIERS[48], equipped = withAbilities(t, unlocked);
  expect(equipped.modifiers).toContain('counterflow');
  expect(equipped.modifiers).not.toContain('capacitor');
  expect(t.modifiers).not.toContain('counterflow');
  expect(withAbilities(RACE_TIERS[25], unlocked).modifiers).toContain('capacitor');
});

test('adaptive aim responds to a held shield and decays after release', () => {
  const sim = new DiscSim(buildDiscConfig(DISC_TIERS[42], 'standard'));
  const it = emptyIntent();
  it.shield = true;
  for (let i = 0; i < 120; i++) sim.step(DT, it);
  const peak = sim.guardHabit;
  expect(peak).toBeGreaterThan(0.2);
  it.shield = false;
  for (let i = 0; i < 120; i++) sim.step(DT, it);
  expect(sim.guardHabit).toBeLessThan(peak);
});

test('survival can end with rivals on the grid', () => {
  const t = COMBAT_TIERS.find(t => t.objective === 'survival')!;
  const sim = new CombatSim(buildCombatConfig(t, 'standard'));
  sim.time = Number(t.params.seconds) - DT / 2;
  sim.step(DT, { turn: 0, boost: false, accel: 0, ability: false });
  expect(sim.aliveRivals()).toBeGreaterThan(0);
  expect(sim.state).toBe('won');
});

test('boosting through a gate launches a single vault and clears a hazard', () => {
  for (const t of RACE_TIERS.filter(t => t.modifiers.includes('vault'))) {
    const sim = new RaceSim(buildRaceConfig(t, 'standard', 'azure'));
    expect(sim.gates.length, t.name).toBeGreaterThan(0);
    const g = sim.gates[0], p = sim.player;
    p.idx = g.idx; p.d = g.d; p.speed = 35; p.boosting = true;
    sim.hazards.push({ idx: p.idx, d: p.d, x: p.x, y: p.y, z: p.z, amp: 0, phase: 0, r: 1, w: 0 });
    sim['zones'](p, DT);
    sim['zones'](p, DT);
    expect(p.vaultTime).toBeGreaterThan(0);
    expect(p.stun).toBe(0);
    expect(sim.events.filter(e => e.type === 'vault')).toHaveLength(1);
  }
});

test('championships can be won on aggregate across all stages', () => {
  for (const t of RACE_TIERS.filter(t => Number(t.params.stages) > 1)) {
    const stages = Number(t.params.stages);
    let score = 0;
    for (let i = 0; i < stages; i++) {
      const sim = new RaceSim(buildRaceConfig(t, 'apprentice', 'azure', i));
      expect(runRaceBot(sim, 600)).not.toBe('active');
      score += RACE_PLACE_POINTS[sim.player.place - 1];
    }
    expect(score, t.name).toBeGreaterThanOrEqual(stages * RACE_PLACE_POINTS[Number(t.params.passPlace) - 1]);
  }
}, 120000);

test('a close-call pair grants a phase power without overwriting an existing pickup', () => {
  const sim = new CombatSim(buildCombatConfig(COMBAT_TIERS[1], 'standard'));
  const p = sim.player;
  p.x = sim.half - 1; p.z = 0;
  sim['noteTurn'](p, 0);
  expect(p.power).toBeNull();
  sim['nearCd'] = 0;
  sim.time += 2;
  sim['noteTurn'](p, 0);
  expect(p.power).toBe('phase');
  p.power = 'shock';
  sim['nearCd'] = 0;
  sim['noteTurn'](p, 0);
  expect(p.power).toBe('shock');
});

test('Counterflow amplifies one follow-up and Rebound rewards a timed dodge', () => {
  const config = buildDiscConfig(DISC_TIERS[0], 'standard');
  const sim = new DiscSim({ ...config, modifiers: ['counterflow', 'rebound'] });
  const p = sim.player, rival = sim.fighters[1];
  p.ax = 0; p.az = -1; p.shieldUp = true; p.shieldT = 0.1;
  const incoming = sim.disc(rival.discIds[0])!;
  incoming.vz = 10;
  sim['hitFighter'](incoming, p);
  expect(sim.counterUntil).toBe(3);
  sim.throwDisc(p, 1);
  sim.throwDisc(p, 1);
  expect(sim.disc(p.discIds[0])!.amped).toBe(true);
  expect(sim.disc(p.discIds[1])!.amped).toBe(false);
  p.shield = 50; p.dodgeCd = 0.8; p.dodgeT = p.invuln = 0.15;
  sim['hitFighter'](incoming, p);
  expect(p.dodgeCd).toBe(0.35);
  expect(p.shield).toBe(60);
});

test('the original campaign rewards a third hit and clean racing sectors', () => {
  const sim = new DiscSim(buildDiscConfig(DISC_TIERS[1], 'standard'));
  const enemy = sim.fighters[1];
  enemy.hp = 500; enemy.invuln = 0;
  for (const id of sim.player.discIds) sim['hitFighter'](sim.disc(id)!, enemy);
  expect(sim.counterUntil).toBe(4);
  const race = new RaceSim(buildRaceConfig(RACE_TIERS[0], 'standard', 'azure'));
  const p = race.player;
  p.wallCd = 6; p.idx = race.checkpoints[0];
  race['playerProgress'](p, p.idx - 1);
  expect(p.wallCd).toBe(3);
  race['sectorClean'] = false; p.idx = race.checkpoints[1];
  race['playerProgress'](p, p.idx - 1);
  expect(p.wallCd).toBe(3);
});
