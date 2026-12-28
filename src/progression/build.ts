import { rank } from './contracts';
import { Rng, clamp, hashSeed } from '../engine/math';
import { buildArena, validateArena, type ArenaDef } from '../games/discs/arena';
import type { DiscSimConfig } from '../games/discs/sim';
import type { CombatConfig, RivalDef } from '../games/cycles/combat';
import type { RaceConfig, RaceFormat } from '../games/cycles/race';
import { CLOSED_LAYOUTS, SPRINT_LAYOUTS, type Layout } from '../games/cycles/layouts';
import { FLOOR_PLANS, type FloorPlan } from '../games/cycles/floors';
import { buildTrack } from '../games/cycles/track';
import { DIFFICULTIES, type DifficultyId, type TierDefinition, type EnemySpawn } from './types';

const num = (t: TierDefinition, k: string, d = 0) => (typeof t.params[k] === 'number' ? (t.params[k] as number) : d);
const has = (t: TierDefinition, m: string) => t.modifiers.includes(m);

// Preserve authored groups of reinforcements. Split a single open-floor mob
// into successive patrols, keeping every rival and its difficulty.
function streetPatrols(t: TierDefinition): EnemySpawn[][] {
  if (t.waves?.length) return [t.enemies, ...t.waves].map(w => [...w]);
  const roster = t.enemies.flatMap(e => Array.from({ length: e.count }, () => ({ ...e, count: 1 })));
  const patrols = [roster.slice(0, 1)];
  for (let i = 1; i < roster.length; i += 2) patrols.push(roster.slice(i, i + 2));
  return patrols;
}

export function buildDiscArena(t: TierDefinition, seed: number, districtCount?: number): ArenaDef {
  const mk = (relax: number) => {
    const arena = buildArena({
      playerPlatforms: num(t, 'playerPlatforms', 1), enemyPlatforms: num(t, 'enemyPlatforms', 1), heights: (relax > 1 ? 'flat' : (t.params.heights as any)) ?? 'flat',
      duel: has(t, 'duel'), districtCount: has(t, 'roam') ? districtCount ?? streetPatrols(t).length : undefined,
      moving: has(t, 'moving-platforms') || has(t, 'moving-both'), movingBoth: has(t, 'moving-both'),
      collapsing: has(t, 'collapsing') || !!t.params.collapseLater, shifting: (has(t, 'shifting') || has(t, 'rapid-shift') || !!t.params.shiftCapable) && relax < 1,
      barriers: has(t, 'barriers') ? num(t, 'barriers', 2) : 0, rotating: has(t, 'rotating-shields') ? num(t, 'rotating', 1) : 0,
      volatile: has(t, 'volatile') ? num(t, 'volatile', 2) : 0, cover: has(t, 'cover') ? 1 : 0, midwall: has(t, 'midwall'),
      carousel: has(t, 'carousel'),
      layout: has(t, 'roam') ? 'roam' : has(t, 'maze') ? 'maze' : has(t, 'open-floor') ? 'open' : 'decks',
    }, new Rng(seed));
    if (has(t,'icehouse') || has(t,'skybridge')) {
      arena.floor = -26;
      const width = Math.max(...arena.platforms.map(p => Math.abs(p.x) + p.r)) + 1.9;
      const length = Math.max(...arena.platforms.map(p => Math.abs(p.z) + p.r)) + 1.6;
      const height = Math.max(...arena.platforms.map(p => p.y)) + 6.8;
      // Replace the old short reflectors flanking the centre baffle with full-length glass.
      if (has(t,'midwall')) arena.barriers = arena.barriers.filter(b => b.yaw !== Math.PI/2);
      for (const sign of [-1,1]) arena.barriers.push({
        glass:t.id>=11 ? 'moving' : 'fixed', x:sign*width, y:height/2, z:0,
        hx:length, hy:height/2, hz:.07, yaw:Math.PI/2, hp:0,
      });
    }
    if (has(t,'orbit')) { arena.sides = 8; arena.floor = -44; }
    // the foundry's decks ride hydraulic columns, so they heave a little out of step with each other
    if (has(t,'foundry')) { arena.sides = 8; arena.floor = -20; if (relax < 1) arena.platforms = arena.platforms.map((p, i) => p.move || p.ring ? p : { ...p, move: { ax: 0, ay: .5, az: 0, period: 7.5, phase: i * .27 } }); }
    if (has(t,'descent') || has(t,'topple')) { arena.sides = 8; arena.floor = -60; }
    if (has(t,'storm')) arena.floor = -26;
    if (has(t,'meridian')) {
      arena.sides=12;
      arena.floor=-23;
    }
    if (has(t,'fins')) for (const side of [-1,1]) arena.barriers.push({
      x:side*3.15, y:2, z:side*.8, hx:2.85, hy:2.15, hz:.22,
      yaw:side*.19, hp:0, lift:{phase:side*Math.PI/2, speed:.85 + .65*rank(t)},
    });
    return arena;
  };
  // validated before the player enters; relax decorative complexity if a generated layout fails
  for (let relax = 0; relax < 3; relax++) { const a = mk(relax); if (!validateArena(a).length) return a; }
  return mk(2);
}

export function buildDiscConfig(t: TierDefinition, diff: DifficultyId, seedSalt = 0): DiscSimConfig {
  const D = DIFFICULTIES[diff], seed = hashSeed('discs', t.id, t.name, seedSalt), hard = diff !== 'apprentice';
  const mods = t.params.collapseLater ? [...t.modifiers, 'collapse-later'] : t.modifiers;
  const waves = has(t, 'roam') ? streetPatrols(t) : [t.enemies, ...(t.waves ?? [])];
  if (hard && !t.endless && t.id >= 12 && !t.waves?.length && !t.boss) {
    const e = t.enemies[0];
    waves.push([{ ...e, count: Math.min(2, e.count), difficulty: Math.min(1, e.difficulty + .05) }]);
  }
  return {
    arena: buildDiscArena(t, seed, waves.length), seed, waves, modifiers: mods,
    playerHp: Math.round(100 * D.resources), playerShield: Math.round(100 * D.resources * num(t, 'shieldMul', 1)), playerDiscs: num(t, 'playerDiscs', 3),
    // From Standard up rivals are sharper (+0.1 skill), take a quarter more to bring down, and their discs fly 6%
    // faster: players cleared the whole ladder at the original tuning. Apprentice keeps it. (More simultaneous
    // attackers made it easier: every rival winding up is a rival with its shield down.)
    aiSkill: D.aiSkill + (hard ? 0.1 + .09 * rank(t) : 0), hazardMul: D.hazards, maxAttackers: num(t, 'maxAttackers', 1), discSpeedMul: num(t, 'discSpeed', 1) * (hard ? 1.06 + .07 * rank(t) : 1), platformHp: num(t, 'platformHp', 4), enemyHpMul: hard ? 1.25 : 1, enemyDmgMul: hard ? 1.2 : 1,
  };
}

/** The outer regions field the new machines first. */
const OUTER = ['halberd', 'solstice', 'monolith', 'wraith', 'bulwark', 'agile', 'argon', 'moto', 'violet', 'flynn', 'ember'];
/** The far regions, past tier 120, put their own two on the grid ahead of those. */
const FAR = ['chronos', 'carousel', ...OUTER];
const MODELS = ['ember', 'monolith', 'wraith', 'jade', 'bulwark', 'violet', 'agile', 'argon', 'flynn', 'moto'];
/** Machines a Combat tier fields, in the order riders are assigned them. */
export function combatRivalModels(t: TierDefinition): string[] {
  const pool = t.id > 120 ? FAR : t.id > 84 ? OUTER : MODELS, out: string[] = []; for (const e of t.enemies) for (let i = 0; i < e.count; i++) out.push(pool[out.length % pool.length]);
  return out;
}
const RACE_POOL = ['ember', 'monolith', 'agile', 'argon', 'wraith', 'flynn', 'moto', 'jade', 'bulwark', 'violet', 'azure'];
/**
 * Machines a Race tier fields. The roster is large enough now that preloading all of it on every event would cost
 * tens of megabytes, so the sessions ask for exactly the models that will be on the grid.
 */
export function raceRivalModels(t: TierDefinition, playerModel: string): string[] {
  const e = t.enemies[0], others = (t.id > 120 ? FAR : t.id > 84 ? OUTER : RACE_POOL).filter((m) => m !== playerModel), out: string[] = [];
  for (let i = 0; i < (e?.count ?? 0); i++) out.push(others[i % others.length]);
  return out;
}
/** 🧱 The arena's floor plan. The first tiers and the raised-deck tiers stay open; after that no two combat events in a row share one. */
export function floorFor(t: TierDefinition): FloorPlan {
  if (t.params.floor) return t.params.floor as FloorPlan; if ((t.id < 9 && !t.endless) || ['two-level', 'decks'].some((m) => has(t, m)) || num(t, 'half', 70) < 56) return 'open';
  return FLOOR_PLANS[((t.endless ? t.id : t.id >> 1)) % FLOOR_PLANS.length];
}
export function buildCombatConfig(t: TierDefinition, diff: DifficultyId, seedSalt = 0): CombatConfig {
  const D = DIFFICULTIES[diff]; const rivals: RivalDef[] = [];
  const models = combatRivalModels(t);
  for (const e of t.enemies) for (let i = 0; i < e.count; i++) rivals.push({ profile: e.type as RivalDef['profile'], skill: e.difficulty, model: models[rivals.length] });
  if (diff !== 'apprentice' && t.id>=7 && rivals.length>1) rivals[0].profile='vesper';
  return { survivalSeconds: has(t, 'survival') ? num(t, 'seconds', 30) : undefined, half: num(t, 'half', 70), seed: hashSeed('combat', t.id, t.name, seedSalt), speed: num(t, 'speed', 24) * (diff === 'apprentice' ? 0.9 : 1), rivals, modifiers: t.modifiers, pillars: num(t, 'pillars'), floor: floorFor(t), pressure: rank(t), aiSkill: D.aiSkill + (diff === 'apprentice' ? 0 : rank(t) * .11), hazardMul: D.hazards, resources: D.resources };
}

/** Breaks in the road arrive at tier 8 and grow more frequent. Street circuits turn too often to carry one. */
export const autoJumps = (t: TierDefinition) => (t.endless ? 2 : t.id < 8 || num(t, 'town') ? 0 : t.id < 20 ? 1 : t.id < 56 ? 2 : 3);

/**
 * 🗺️ The course plan for an event. The first races stay on simple loops; from tier 6 on, consecutive events never share a
 * plan, and the stages of a championship each get their own.
 */
export function layoutFor(t: TierDefinition, stage = 0): Layout {
  if (t.params.layout) return t.params.layout as Layout; if (num(t, 'town') || (t.id < 6 && !t.endless)) return 'loop';
  const set = t.params.format === 'sprint' ? SPRINT_LAYOUTS : CLOSED_LAYOUTS; return set[((t.endless ? num(t, 'seed', t.id) : t.id >> 1) + stage * 2) % set.length];
}

export function buildRaceConfig(t: TierDefinition, diff: DifficultyId, playerModel: string, stage = 0, seedSalt = 0): RaceConfig {
  const D = DIFFICULTIES[diff], format = String(t.params.format ?? 'circuit') as RaceFormat, sprint = format === 'sprint';
  const seed = hashSeed('race', num(t, 'seed', t.id), stage, seedSalt);
  const track = buildTrack({ seed, closed: !sprint, radius: num(t, 'radius', 190) * (1 + stage * 0.06), wobble: num(t, 'wobble', 0.3), elevation: num(t, 'elevation'), width: num(t, 'width', 16), knots: num(t, 'knots', 9) + stage, length: num(t, 'length', 1600),
    // every circuit gets a distinct plan: two to four inward bends, cut deeper on later tiers
    lobes: num(t, 'lobes', 2 + ((t.id + stage) % 3)), depth: num(t, 'depth', 0.3 + Math.min(0.12, t.id * 0.006)), stretch: num(t, 'stretch', 1 + ((t.id * 7 + stage * 3) % 5) * 0.14),
    // terrain and built sections: rolling crests, banked corners, and tunnels / bridges / city canyons round the lap
    hills: num(t, 'hills'), hillCount: num(t, 'hillCount', 3) + (stage % 2), bank: num(t, 'bank'),
    jumps: num(t, 'jumps', autoJumps(t)), gapLength: num(t, 'gapLength', 19 + 10 * rank(t) + (has(t, 'spans') ? 7 : 0)),
    tunnels: num(t, 'tunnels'), bridges: num(t, 'bridges'), canyons: num(t, 'canyons'), town: num(t, 'town') || undefined, layout: layoutFor(t, stage) });
  const e = t.enemies[0]; const rivals = []; const models = raceRivalModels(t, playerModel);
  // the early tiers (to 14) had rivals that a player could lap after one light wall: their skill gets a floor that
  // fades out by tier 14, so the first races are still beatable but are races
  // (and every tier gets +0.08 on top: players cleared the whole ladder without a contest)
  // From Standard up, every tier also gets +0.08, and the middle of the ladder (tiers 4-16, where players reported
  // lapping the field) a further bump of up to 0.1. Apprentice keeps the original curve.
  const mid = clamp(1 - Math.abs(t.id - 10) / 7, 0, 1) * 0.1;
  const floor = t.endless ? 0 : diff === 'apprentice' && has(t, 'elite') ? -0.12 : clamp((15 - t.id) / 13, 0, 1) * 0.22 + (diff === 'apprentice' ? 0 : 0.08 + mid);
  for (let i = 0; i < models.length; i++) rivals.push({ skill: Math.min(1, (e.difficulty + floor) * (1 - 0.06 * ((i * 7) % 4))), model: models[i] });
  // from the fourth tier on, riders can be rammed off the road
  return { track, seed, laps: num(t, 'laps', 2), format, rivals, modifiers: t.id >= 4 ? [...t.modifiers, 'ramming'] : t.modifiers, pressure: rank(t), aiSkill: D.aiSkill + (diff === 'apprentice' ? 0 : rank(t) * .11), hazardMul: D.hazards, resources: D.resources, passPlace: num(t, 'passPlace', 3), playerModel, hazards: num(t, 'hazards'), pads: num(t, 'pads', 3) };
}
