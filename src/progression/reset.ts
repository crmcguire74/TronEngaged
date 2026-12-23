import { defaultSave, type SaveData } from '../persistence/store';
import { ACHIEVEMENTS, COSMETICS, DEFAULT_UNLOCKS, TRACKS, tierKey, type TrackId } from './rewards';

/**
 * 🧹 Returns a copy of the save with one ladder back at its first tier: clears, stars, scores, Endless bests and
 * lifetime counts for those modes go, and so do the rewards its tiers granted. The other ladders and all settings stay.
 */
export function resetTrack(save: SaveData, track: TrackId): SaveData {
  const { tiers, endless: modes } = TRACKS[track], gone = new Set(tiers.map(tierKey)), hit = (...m: string[]) => modes.some((x) => m.includes(x));
  const completed = Object.fromEntries(Object.entries(save.completed).filter(([k]) => !gone.has(k)));
  const endless = Object.fromEntries(Object.entries(save.endless).filter(([m]) => !(modes as string[]).includes(m)));
  // a reward goes only when this ladder granted it and no tier that is still cleared grants it too
  const kept = new Set([...DEFAULT_UNLOCKS, ...[...TRACKS.discs.tiers, ...TRACKS.cycles.tiers].filter((t) => completed[tierKey(t)]).flatMap((t) => t.unlocks)]);
  const granted = new Set(tiers.flatMap((t) => t.unlocks)), unlocks = save.unlocks.filter((u) => kept.has(u) || !granted.has(u));
  const totals = { ...save.totals, ...(hit('discs') ? { parries: 0, ricochets: 0, shattered: 0 } : {}), ...(hit('cycle-combat') ? { traps: 0 } : {}), ...(hit('cycle-race') ? { raceWins: 0 } : {}) };
  const last = save.last && gone.has(`${save.last.game}:${save.last.tier}`) ? null : save.last;
  const next: SaveData = { ...save, completed, endless, unlocks, totals, last, scores: save.scores.filter((s) => !modes.includes(s.mode)) };
  return { ...next, settings: ownedLoadout(next), achievements: save.achievements.filter((id) => ACHIEVEMENTS.find((a) => a.id === id)?.test(next)) };
}

/** 🧼 Every ladder, score, reward and achievement goes. Settings, controls and comfort options stay. */
export function resetProgress(save: SaveData): SaveData {
  const next: SaveData = { ...defaultSave(), settings: save.settings, seenSplash: true };
  return { ...next, settings: ownedLoadout(next) };
}

/** 💣 Progress and settings both go back to a first launch. */
export const resetEverything = (): SaveData => ({ ...defaultSave(), seenSplash: true });

/** Equipment that is no longer unlocked goes back to the starting item. */
function ownedLoadout(s: SaveData): SaveData['settings'] {
  const base = defaultSave().settings, own = (kind: 'skin' | 'cycle' | 'trail' | 'disc') => {
    const id = `${kind}:${s.settings[kind]}`; return COSMETICS.some((c) => c.id === id) && !s.unlocks.includes(id) ? base[kind] : s.settings[kind]; };
  return { ...s.settings, skin: own('skin'), cycle: own('cycle'), trail: own('trail'), disc: own('disc') };
}
