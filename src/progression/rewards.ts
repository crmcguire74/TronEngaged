import { DISC_TIERS } from './tiers/discs';
import { COMBAT_TIERS, CYCLE_TIERS, RACE_TIERS } from './tiers/cycles';
import type { GameMode, TierDefinition } from './types';
import type { SaveData } from '../persistence/store';

export type TrackId = 'discs' | 'cycles' | 'combat' | 'race';
export const TRACKS: Record<TrackId, { label: string; tiers: readonly TierDefinition[]; endless: GameMode[] }> = {
  discs: { label: 'Disc Arena', tiers: DISC_TIERS, endless: ['discs'] },
  cycles: { label: 'Cycle Campaign', tiers: CYCLE_TIERS, endless: ['cycle-combat', 'cycle-race'] },
  combat: { label: 'Cycle Combat', tiers: COMBAT_TIERS, endless: ['cycle-combat'] },
  race: { label: 'Cycle Racing', tiers: RACE_TIERS, endless: ['cycle-race'] },
};
const key = (t: TierDefinition) => `${t.mode === 'discs' ? 'discs' : 'cycles'}:${t.id}`;
export const tierKey = key;
export const isComplete = (s: SaveData, t: TierDefinition) => !!s.completed[key(t)];
/** Number of tiers selectable in a track: everything up to and including the first incomplete one. */
export function unlockedCount(s: SaveData, track: TrackId): number {
  const list = TRACKS[track].tiers; let i = 0; while (i < list.length && isComplete(s, list[i])) i++; return Math.min(list.length, i + 1);
}
export const trackComplete = (s: SaveData, track: TrackId) => TRACKS[track].tiers.every((t) => isComplete(s, t));
// Preserve the original unlock boundary for returning players and new saves alike.
export const ORIGINAL_TIERS = 42;
export function endlessUnlocked(s: SaveData, mode: GameMode) {
  const track = mode === 'discs' ? 'discs' : mode === 'cycle-combat' ? 'combat' : 'race';
  return TRACKS[track].tiers.every(t => t.id > ORIGINAL_TIERS || isComplete(s, t));
}

export const abilities = [
  { id: 'counterflow', label: 'Counterflow', effect: 'Parry, then throw within 3s for an amplified hit', discs: true },
  { id: 'rebound', label: 'Rebound', effect: 'Perfect dodge restores 10 shield and cuts dash recovery', discs: true },
  { id: 'nova', label: 'Nova', effect: 'A perfect parry clears hostile fire near you and breaks wind-ups', discs: true },
  { id: 'overdrive', label: 'Overdrive', effect: 'Focus fills 40% faster', discs: true },
  { id: 'capacitor', label: 'Capacitor', effect: 'Faster boost recovery while riding without boost', discs: false },
];
export function withAbilities(t: TierDefinition, unlocks: readonly string[]): TierDefinition {
  // Leave original and seeded competition rules intact.
  if (t.endless || t.id <= ORIGINAL_TIERS) return t;
  const perks = abilities.filter(a => a.discs === (t.mode === 'discs') && !t.modifiers.includes(a.id) && unlocks.includes('ability:' + a.id));
  return perks.length ? { ...t, modifiers: [...t.modifiers, ...perks.map(a => a.id)] } : t;
}

export interface Cosmetic { id: string; kind: 'ability' | 'skin' | 'cycle' | 'trail' | 'disc' | 'arena' | 'endless'; label: string; color?: number }
export const COSMETICS: Cosmetic[] = [
  ...abilities.map(a => ({ id: 'ability:' + a.id, kind: 'ability' as const, label: a.label })),
  { id: 'skin:aurora', kind: 'skin', label: 'Aurora Runner' },
  { id: 'skin:solar', kind: 'skin', label: 'Solar Runner' },
  { id: 'cycle:wraith', kind: 'cycle', label: 'Wraith' },
  { id: 'trail:eclipse', kind: 'trail', label: 'Eclipse', color: 0xd766ff },
  { id: 'trail:zenith', kind: 'trail', label: 'Zenith', color: 0x88ffcf },
  { id: 'skin:abyss', kind: 'skin', label: 'Abyssal Runner' }, { id: 'skin:dominion', kind: 'skin', label: 'Dominion Runner' },
  { id: 'skin:monsoon', kind: 'skin', label: 'Monsoon Runner' }, { id: 'skin:chrono', kind: 'skin', label: 'Chrono Runner' },
  { id: 'trail:mirage', kind: 'trail', label: 'Mirage', color: 0x5affd2 },
  { id: 'trail:singularity', kind: 'trail', label: 'Singularity', color: 0xcdbcff }, { id: 'trail:helion', kind: 'trail', label: 'Helion', color: 0xffe2a0 },
  { id: 'trail:monsoon', kind: 'trail', label: 'Monsoon', color: 0xff5fc0 }, { id: 'trail:canopy', kind: 'trail', label: 'Canopy', color: 0x3dffa6 },
  { id: 'trail:verdance', kind: 'trail', label: 'Verdance', color: 0xa8ff5c }, { id: 'trail:carnival', kind: 'trail', label: 'Carnival', color: 0xffc83c },
  { id: 'cycle:halberd', kind: 'cycle', label: 'Halberd' }, { id: 'cycle:solstice', kind: 'cycle', label: 'Solstice' },
  { id: 'cycle:chronos', kind: 'cycle', label: 'Chronos' }, { id: 'cycle:carousel', kind: 'cycle', label: 'Carousel' },
  { id: 'skin:azure', kind: 'skin', label: 'Azure Runner' }, { id: 'skin:cobalt', kind: 'skin', label: 'Cobalt Runner' }, { id: 'skin:ivory', kind: 'skin', label: 'Ivory Runner' }, { id: 'skin:crimson', kind: 'skin', label: 'Crimson Runner' },
  { id: 'cycle:blade', kind: 'cycle', label: 'Blade' }, { id: 'cycle:azure', kind: 'cycle', label: 'Azure Mk I' }, { id: 'cycle:jade', kind: 'cycle', label: 'Jade Lancer' }, { id: 'cycle:ember', kind: 'cycle', label: 'Ember Rush' }, { id: 'cycle:violet', kind: 'cycle', label: 'Violet Apex' }, { id: 'cycle:argon', kind: 'cycle', label: 'Argon Runner' }, { id: 'cycle:moto', kind: 'cycle', label: 'Moto Bulk' }, { id: 'cycle:agile', kind: 'cycle', label: 'Agile' }, { id: 'cycle:monolith', kind: 'cycle', label: 'Monolith' }, { id: 'cycle:flynn', kind: 'cycle', label: "Flynn's" },
  { id: 'disc:azure', kind: 'disc', label: 'Standard Disc' }, { id: 'disc:identity', kind: 'disc', label: 'Identity Disc' },
  { id: 'trail:ion', kind: 'trail', label: 'Ion', color: 0x4fe3ff }, { id: 'trail:amber', kind: 'trail', label: 'Amber', color: 0xffb62e }, { id: 'trail:violet', kind: 'trail', label: 'Violet', color: 0xb56bff }, { id: 'trail:jade', kind: 'trail', label: 'Jade', color: 0x45ff9a }, { id: 'trail:prism', kind: 'trail', label: 'Prism', color: 0xffffff }, { id: 'trail:nullwave', kind: 'trail', label: 'Nullwave', color: 0xff6a1f },
];
export const DEFAULT_UNLOCKS = ['skin:azure', 'cycle:blade', 'cycle:azure', 'trail:ion', 'disc:azure'];
export const cosmetic = (id: string) => COSMETICS.find((c) => c.id === id);

export interface Achievement { id: string; label: string; hint: string; test: (s: SaveData) => boolean }
const done = (s: SaveData, track: TrackId, n: number) => TRACKS[track].tiers.filter((t) => isComplete(s, t)).length >= n;
export const ACHIEVEMENTS: Achievement[] = [
  { id: 'regent', label: 'Kingslayer', hint: 'Defeat the Glass Regent', test: s => !!s.completed['discs:48'] },
  { id: 'long-haul', label: 'Long Haul', hint: 'Clear all three endurance races', test: s => RACE_TIERS.filter(t => t.modifiers.includes('endurance')).every(t => isComplete(s, t)) },
  { id: 'survivor', label: 'Unbroken', hint: 'Clear every survival arena', test: s => COMBAT_TIERS.filter(t => t.objective === 'survival').every(t => isComplete(s, t)) },
  { id: 'eclipse', label: 'Totality', hint: 'Clear the first 84 Disc tiers', test: s => DISC_TIERS.every((t) => t.id > 84 || isComplete(s, t)) },
  { id: 'zenith', label: 'Zenith', hint: 'Clear the first 84 Cycle tiers', test: s => CYCLE_TIERS.every((t) => t.id > 84 || isComplete(s, t)) },
  { id: 'helion', label: 'Outlast the Sun', hint: 'Clear the first 120 Disc tiers', test: s => DISC_TIERS.every((t) => t.id > 120 || isComplete(s, t)) },
  { id: 'infinite', label: 'The Infinite Mile', hint: 'Clear the first 120 Cycle tiers', test: s => CYCLE_TIERS.every((t) => t.id > 120 || isComplete(s, t)) },
  { id: 'curtain', label: 'Curtain Call', hint: 'Clear all 144 Disc tiers', test: s => trackComplete(s, 'discs') },
  { id: 'finale', label: 'The Grand Finale', hint: 'Clear all 144 Cycle tiers', test: s => trackComplete(s, 'cycles') },
  { id: 'marshal', label: 'Cold Iron', hint: 'Defeat the Forge Marshal', test: s => !!s.completed['discs:90'] },
  { id: 'first-disc', label: 'First Throw', hint: 'Clear a Disc Arena tier', test: (s) => done(s, 'discs', 1) },
  { id: 'first-cycle', label: 'First Ribbon', hint: 'Clear a Cycle tier', test: (s) => done(s, 'cycles', 1) },
  { id: 'guardian', label: 'Shieldbreaker', hint: 'Defeat the First Guardian', test: (s) => done(s, 'discs', 5) },
  { id: 'disc-10', label: 'Enforced', hint: 'Clear Disc tier 10', test: (s) => done(s, 'discs', 10) },
  { id: 'disc-30', label: 'Kernel Panic', hint: 'Clear Disc tier 30', test: (s) => done(s, 'discs', 30) },
  { id: 'disc-42', label: 'Last Program Standing', hint: 'Clear the first 42 Disc tiers', test: (s) => done(s, 'discs', 42) },
  { id: 'cycle-30', label: 'Apex Rider', hint: 'Clear 30 Cycle tiers', test: (s) => done(s, 'cycles', 30) },
  { id: 'parry-25', label: 'Return to Sender', hint: 'Parry 25 discs', test: (s) => s.totals.parries >= 25 },
  { id: 'bank-25', label: 'Geometer', hint: 'Land 25 ricochet hits', test: (s) => s.totals.ricochets >= 25 },
  { id: 'trap-25', label: 'Boxed In', hint: 'Trap 25 rivals with your ribbon', test: (s) => s.totals.traps >= 25 },
  { id: 'podium-10', label: 'Podium Regular', hint: 'Win 10 races', test: (s) => s.totals.raceWins >= 10 },
  { id: 'endless-10', label: 'No Final Tier', hint: 'Reach endless wave 10 in any mode', test: (s) => Object.values(s.endless).some((e) => e.bestWave >= 10) },
  { id: 'master', label: 'Master Class', hint: 'Clear any tier on Master', test: (s) => Object.values(s.completed).some((c) => c.difficulty === 'master') },
];
