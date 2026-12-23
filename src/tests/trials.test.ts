import { expect, test } from 'vitest';
import { TRIALS, CAMPAIGN_SIZE } from '../progression/trials';
import { withAbilities } from '../progression/rewards';
import { buildCombatConfig, buildDiscConfig, buildRaceConfig } from '../progression/build';
import { CombatSim } from '../games/cycles/combat';
import { RaceSim } from '../games/cycles/race';
import { DiscSim } from '../games/discs/sim';
import { runCombatBot, runDiscBot, runRaceBot } from './bots';
import { concourse } from '../engine/concourse';

test('arcade loans are available on a fresh save and never stack with earned abilities', () => {
  expect(CAMPAIGN_SIZE).toBe(240);
  expect(TRIALS.map(t => t.mode)).toEqual(['cycle-race', 'cycle-combat', 'discs']);
  for (const t of TRIALS) {
    expect(t.unlocks).toEqual([]);
    expect(withAbilities(t, ['ability:capacitor', 'ability:counterflow', 'ability:rebound'])).toEqual(t);
  }
});

test('all three trial layouts can be cleared on Apprentice', () => {
  const [sprint, survival, boss] = TRIALS;
  const race = new RaceSim(buildRaceConfig(sprint, 'apprentice', 'blade'));
  expect(race.gates.length).toBeGreaterThan(0);
  expect(runRaceBot(race, 150)).toBe('won');
  const duel = new CombatSim(buildCombatConfig(survival, 'apprentice'));
  expect(duel.cfg.survivalSeconds).toBe(30);
  expect(runCombatBot(duel, 35)).toBe('won');
  expect(boss.boss).toBe('boss-eclipse');
  const sim = new DiscSim(buildDiscConfig(boss, 'apprentice'));
  expect(runDiscBot(sim, 300)).toBe('won');
}, 30000);

test('concourse architecture stays within three batches', () => {
  const plaza = concourse(29, -9, 0x55ddff);
  expect(plaza.children).toHaveLength(3);
});
