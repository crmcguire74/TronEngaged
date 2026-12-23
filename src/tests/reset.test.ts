import { describe, expect, it } from 'vitest';
import { defaultSave, type SaveData } from '../persistence/store';
import { ACHIEVEMENTS, COSMETICS, DEFAULT_UNLOCKS, TRACKS, isComplete, tierKey, unlockedCount } from '../progression/rewards';
import { resetEverything, resetProgress, resetTrack } from '../progression/reset';

/** 🏁 A save with every tier cleared, everything unlocked and a changed setting. */
function finished(): SaveData {
  const d = defaultSave(), rec = { best: 9, difficulty: 'master' as const, time: 1, clears: 1, scoring: 1, stars: 3 };
  const s: SaveData = { ...d, completed: Object.fromEntries([...TRACKS.discs.tiers, ...TRACKS.cycles.tiers].map((t) => [tierKey(t), rec])),
    unlocks: COSMETICS.map((c) => c.id), endless: Object.fromEntries((['discs', 'cycle-combat', 'cycle-race'] as const).map((m) => [m, { bestWave: 12, bestScore: 5, seed: 1 }])),
    totals: { parries: 99, ricochets: 99, traps: 99, raceWins: 99, shattered: 99, playSeconds: 99 }, last: { game: 'cycles', track: 'race', tier: RACE },
    scores: (['discs', 'cycle-combat', 'cycle-race'] as const).map((mode) => ({ mode, tier: 1, name: 'x', score: 1, difficulty: 'standard' as const, date: 0 })),
    settings: { ...d.settings, cycle: 'solstice', skin: 'dominion', sensitivity: 2 } };
  return { ...s, achievements: ACHIEVEMENTS.map((a) => a.id) };
}
const RACE = TRACKS.race.tiers[0].id;

describe('Resetting progress', () => {
  it('sends one ladder back to its first tier and leaves the others alone', () => {
    for (const [track, others] of [['discs', ['combat', 'race']], ['combat', ['discs', 'race']], ['race', ['discs', 'combat']], ['cycles', ['discs']]] as const) {
      const s = finished(), before = JSON.stringify(s), r = resetTrack(s, track);
      expect(JSON.stringify(s), 'the input is not changed').toBe(before);
      expect(unlockedCount(r, track)).toBe(1); expect(TRACKS[track].tiers.some((t) => isComplete(r, t))).toBe(false);
      for (const o of others) expect(TRACKS[o].tiers.every((t) => isComplete(r, t)), `${track} keeps ${o}`).toBe(true);
      for (const m of TRACKS[track].endless) { expect(r.endless[m]).toBeUndefined(); expect(r.scores.some((x) => x.mode === m)).toBe(false); }
      expect(r.scores.length).toBe(3 - TRACKS[track].endless.length); expect(r.settings.sensitivity).toBe(2);
      for (const a of ACHIEVEMENTS) if (r.achievements.includes(a.id)) expect(a.test(r), a.id).toBe(true);
    }
  });
  it('takes back the rewards the ladder granted, and unequips them', () => {
    const r = resetTrack(finished(), 'cycles');
    for (const u of TRACKS.cycles.tiers.flatMap((t) => t.unlocks)) if (!DEFAULT_UNLOCKS.includes(u) && !TRACKS.discs.tiers.some((t) => t.unlocks.includes(u))) expect(r.unlocks).not.toContain(u);
    for (const k of ['skin', 'cycle', 'trail', 'disc'] as const) expect(r.unlocks).toContain(`${k}:${r.settings[k]}`);
    expect(r.last).toBeNull(); expect(resetTrack(finished(), 'discs').last).not.toBeNull();
  });
  it('clears all progress but keeps settings, and a factory reset clears both', () => {
    const r = resetProgress(finished());
    expect([r.completed, r.endless, r.scores, r.achievements, r.last]).toEqual([{}, {}, [], [], null]); expect(r.unlocks).toEqual(DEFAULT_UNLOCKS);
    expect(Object.values(r.totals).every((v) => v === 0)).toBe(true); expect(r.settings).toMatchObject({ sensitivity: 2, cycle: 'blade', skin: 'azure' });
    expect(resetEverything()).toEqual({ ...defaultSave(), seenSplash: true });
  });
});
