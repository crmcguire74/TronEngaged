import type { EnemySpawn, TierDefinition } from '../types';

type P = Record<string, number | string>;
const e = (type: string, count: number, difficulty: number): EnemySpawn => ({ type, count, difficulty });
const ENV = ['classic-stadium', 'vertical-chamber', 'data-core', 'fractured-lattice', 'corruption-zone', 'grand-colosseum', 'null-sector', 'ember-foundry', 'glacier', 'abyss', 'helios', 'crimson-dominion', 'event-horizon', 'monsoon', 'canopy', 'chronoworks', 'midnight-carnival'];
/** Past tier 120 the regions show their own scenery, and only these events board something that moves. */
const BOARDED: Record<number, 'storm' | 'express' | 'descent' | 'foundry' | 'topple' | 'orbit' | 'monoliths'> = { 122: 'storm', 125: 'express', 128: 'descent', 131: 'storm', 134: 'foundry', 137: 'topple', 140: 'orbit', 143: 'express' };
let n = 0, venue = 0, far = 0;
function tier(name: string, brief: string, enemies: EnemySpawn[], modifiers: string[], params: P, extra: Partial<TierDefinition> = {}): TierDefinition {
  n++;
  if ([1, 2, 3, 7, 12, 16, 21, 31, 39, 43, 48, 57, 67, 79].includes(n) && !modifiers.includes('amp')) {
    modifiers.push('pulse-ring');
    brief += ' Throw through gold for +30% speed, +60% damage and up to 18 shield.';
  }
  if (n>=12 && (modifiers.includes('amp') || modifiers.includes('pulse-ring'))) {
    modifiers.push('iris');
    brief += ' Red shutters return discs. Thread the gold opening as it narrows to charge a rail shot.';
  }
  if (modifiers.includes('roam')) brief = 'Follow cyan arrows. Dodge to vault low counters. Jump red rail sweeps or flank them. ' + brief;
  if ([11,16,19,24,29,33,40,41].includes(n)) {
    const i=enemies.findIndex(e => e.type==='sentinel' || e.type==='striker');
    if(i>=0) {
      const old=enemies[i];
      enemies.splice(i,1,e('specter',1,old.difficulty));
      if(old.count>1) enemies.push({...old,count:old.count-1});
      brief += ' Dodge the pink fan.';
    }
  }
  if ([4,7,12,17,21,27,31,37,44,49,51,56,63,68,74,79].includes(n)) {
    const idx=enemies.findIndex(e=>['sentinel','guardian','striker','ricochet','hunter'].includes(e.type));
    if (idx>=0) {
      const old=enemies[idx];
      enemies.splice(idx,1,e('prism',1,old.difficulty));
      if (old.count>1) enemies.splice(idx+1,0,{...old,count:old.count-1});
      brief += ' Bank around Prism’s violet shell or hit twice before it reforms.';
    }
  }
  if (n === 1) brief += ' Two hits charge a single guided Echo disc.';
  if (n > 1) modifiers = [...modifiers, 'hit-chain'];
  if (n === 2) brief += ' Chain three hits to charge your next throw.';
  if (n >= 9 && n <= 42) modifiers.push('adaptive');
  if (n === 9) brief = 'Rivals learn to bank around a held shield. ' + brief;
  if ([5, 10, 20, 25, 30, 36].includes(n)) modifiers.push('counterflow');
  if ([12, 19, 28, 35, 41].includes(n)) modifiers.push('rebound');
  // Introduce each counter alone before combining threats on the elite ladder.
  if ([8,12,17,20,23,26,33,35,38,41,44,46,49,52,54,56,59,61,64,66,68,71,73,75,78,80,82,84].includes(n)) {
    modifiers.push('siege');
    if (n >= 44) modifiers.push('salvo');
    if (n >= 61) modifiers.push('warden');
    brief = (n >= 61 ? 'Intercept gold Wardens to stun rivals. ' : n >= 44 ? 'Paired strikes. ' : '') + 'Leave red circles or shoot the drone to steal a rail shot. ' + brief;
  }
  if ([10,15,19,22,25,28,32,34,36,43,47,50,53,57,60,63,67,70,74,77,81,83].includes(n)) {
    modifiers.push('fins');
    brief += ' Time your shots between the rising fins.';
  }
  if ([13,16,22,24,28,32,37,39,43,46,51,55,59,62,65,68,71,75,81,83].includes(n)) {
    const i = enemies.findIndex(e => ['sentinel','hunter','striker','guardian'].includes(e.type));
    if (i >= 0) {
      const old = enemies[i];
      enemies.splice(i,1,e('siphon',1,old.difficulty));
      if (old.count > 1) enemies.push({...old,count:old.count-1});
      brief += ' Parry or dodge Siphon. Blocking heals it.';
    }
  }
  if (modifiers.includes('fins') || [3,8,20,33,49,64,78,84].includes(n)) modifiers.push('meridian');
  if ([1,2,5,6,7,11,12,14,23,27,44,46,52,59,67,72,80].includes(n)) {
    const high = [2,6,11,14,27,46,59,72].includes(n);
    modifiers.push(high ? 'skybridge' : 'icehouse');
    brief = (n >= 11 ? 'Bank off a moving blue target to guide your disc. ' : 'Bank off a blue target for a guided hit. ') + brief;
  }
  // Venues that move: every deck arena without its own building is a train duel, a storm convoy, a falling lift, a
  // collapsing tower or the open chamber,
  // and never the same one twice running.
  const open = !['roam', 'icehouse', 'skybridge', 'meridian', 'maze'].some(m => modifiers.includes(m));
  if (open && (n <= 120 || BOARDED[n])) {
    // two more buildings join the rotation once the first five have been seen
    const next = BOARDED[n] ?? (n < 16 ? (['express', 'storm', 'descent', 'topple', 'monoliths'] as const)[venue++ % 5] : (['orbit', 'express', 'foundry', 'storm', 'topple', 'orbit', 'monoliths', 'foundry', 'descent'] as const)[far++ % 9]);
    const kind = next === 'storm' && extra.boss ? 'descent' : next; // a boss is enough to fight without the wind
    if (kind) modifiers.push(kind);
    if (kind === 'express' && n > 20) modifiers.push('gantry-mix');
    if (kind === 'express') brief = (n > 20 ? 'Two trains at full speed. Jump the low beams. When a gate comes, stand in the blue half of the deck. ' : 'Two trains at full speed. When the horn sounds, jump the low beam as it reaches you. ') + brief;
    if (kind === 'orbit') brief = 'A station in low orbit. When the gravity cuts out rivals cannot shield, so throw. ' + brief;
    if (kind === 'foundry') brief = 'A furnace under every deck. When the lanes light up, stand in the blue one. ' + brief;
    if (kind === 'storm') brief = 'An airship convoy inside a storm. Crosswinds push you and bend every disc. ' + brief;
    if (kind === 'topple') brief = 'The tower is coming down with you on it. Jump each time it slams into the city. ' + brief;
    if (kind === 'monoliths') brief = 'Black towers stand over both sides. Hit one with a disc to drop it on them. ' + brief;
    if (kind === 'descent') brief = 'The arena is a lift, and it is falling. ' + brief;
  }
  if (modifiers.includes('roam')) {
    // a duelist walks every route: it wants to be close, and the staff racks are how you answer
    const duelist = e('duelist', 1, Math.min(.9, .3 + n * .008)), w = extra.waves;
    if (w?.length) extra = { ...extra, waves: w.map((g, i) => i === w.length - 1 ? [...g, duelist] : g) }; else enemies = [...enemies, duelist];
    brief = 'Take a light staff from the rack and fight up close. ' + brief;
  } else if (n >= 3 && n % 4 !== 1) { modifiers.push('armory'); brief += ' Weapon drops land on your decks: javelin, storm coil, maul, trident, vortex or cleaver.'; }
  // The original ladder ends in Null Sector. Elite events supply their own environment.
  return { id: n, mode: 'discs', name, brief, environment: ENV[Math.min(6, Math.floor((n - 1) / 5))], enemies, modifiers, objective: extra.boss ? 'defeat-boss' : 'eliminate-all-enemies', unlocks: [], params: { playerPlatforms: 1, enemyPlatforms: 1, heights: 'flat', maxAttackers: 1, discSpeed: 1, ...params }, scoreMul: 1 + (n - 1) * 0.08, ...extra };
}

/**
 * 144 authored Disc Arena tiers. Every fifth tier changes arena design, enemy behaviour or mechanics, and three
 * fight-changing systems rotate through the ladder so consecutive tiers ask for different things:
 *   rally   - momentum: clean exchanges make your throws faster and harder, a hit taken resets it
 *   core    - a second way to win: break a shielded core through its turning gap, and the rival side goes with it
 *   pickups - power nodes on your other decks, so standing still costs you something
 * City routes ('roam') replace the decks on tiers 9, 13, 18, 24 and the whole Open Grid
 * block (37-42). From tier 26, rival discs on most tiers also drag a cutting beam ('cutter'); rival discs change shape by band
 * (ring, triangle from 11, star from 21 and on bosses).
 */
export const DISC_TIERS: readonly TierDefinition[] = [
  tier('First Light', 'Drop the Sentinel, then face a Striker throwing in pairs. Parry just before impact to fire back.', [e('sentinel', 1, 0.1)], ['duel', 'rally', 'counterflow'], {}, { waves: [[e('striker', 1, 0.2)]] }),
  tier('Second Footing', 'Jump between decks. Dodge the pink Specter’s three-way fan. Its blades curve inward at half health.', [e('sentinel', 1, 0.15), e('specter', 1, 0.15)], [], { playerPlatforms: 2, enemyPlatforms: 2, heights: 'flat' }),
  tier('Quickdraw', 'A gold Striker: fast, evasive, throws in pairs. Raise your shield at the last instant to parry a disc straight back. Rally is live: every parry and hit makes your throws faster and harder, up to 1.6×. Take a hit and it resets.', [e('striker', 1, 0.22), e('sentinel', 1, 0.25)], ['rally'], { playerPlatforms: 2, enemyPlatforms: 2, heights: 'flat', discSpeed: 1.1 }),
  tier('Elevation', 'Platforms at different heights. Hop between them and aim up or down at a mixed pair. Gold amplifier rings hang over the gap: throw through one for a faster, harder hit.', [e('sentinel', 1, 0.35), e('striker', 1, 0.3)], ['amp'], { playerPlatforms: 2, enemyPlatforms: 3, heights: 'steps' }, { unlocks: ['trail:amber'] }),
  tier('First Guardian', 'A shield-bearer. Head-on throws are blocked: wait for it to throw, then strike, or flank it from your other platform.', [e('boss-guardian', 1, 0.45)], ['cover'], { playerPlatforms: 2, enemyPlatforms: 2, heights: 'flat' }, { boss: 'boss-guardian', unlocks: ['skin:cobalt'] }),

  tier('Reflection', 'A barrier blocks the direct line, and a green Ricochet Specialist knows it. Bank your disc off the angled panels and the chamber walls. A shielded core hangs behind their line: six hits through the turning gap in its shield derez the whole rival side.', [e('ricochet', 1, 0.3)], ['midwall', 'core'], {}),
  tier('Crossfire', 'Two rivals throwing at once. Keep moving. One wide deck a side, no hopping: room to move, so read the throws and strafe.', [e('sentinel', 2, 0.45)], ['crossfire', 'open-floor'], { playerPlatforms: 2, enemyPlatforms: 2, heights: 'steps', maxAttackers: 2 }),
  tier('Moving Grid', 'Rival platforms drift. Lead your throws. Power nodes appear on your other decks: hop over to take Split (two side shards), Pierce (through shields) or Mend.', [e('sentinel', 1, 0.5), e('striker', 1, 0.4)], ['moving-platforms', 'pickups'], { playerPlatforms: 2, enemyPlatforms: 3, heights: 'steps', maxAttackers: 2 }),
  tier('Homing Threat', 'Break sight behind a storefront to shake the Hunter’s tracking disc.', [e('hunter', 1, 0.5), e('sentinel', 1, 0.45)], ['homing', 'roam'], { playerPlatforms: 2, enemyPlatforms: 2, heights: 'steps', barriers: 2, maxAttackers: 2 }),
  tier('The Enforcer', 'Three phases. It calls reinforcements, then electrifies your platform.', [e('boss-enforcer', 1, 0.55)], ['cover'], { playerPlatforms: 2, enemyPlatforms: 3, heights: 'steps', maxAttackers: 2 }, { boss: 'boss-enforcer', unlocks: ['arena:vertical-chamber', 'trail:violet'] }),

  tier('Velocity', 'Strikers throw fast and in pairs. Dodge has brief immunity. Amplifier rings make it faster still — for both sides. Rally is live: every parry and hit makes your throws faster and harder, up to 1.6×. Take a hit and it resets.', [e('striker', 2, 0.55)], ['amp', 'rally'], { playerPlatforms: 2, enemyPlatforms: 3, heights: 'flat', maxAttackers: 2, discSpeed: 1.25 }),
  tier('Platform Collapse', 'Platforms drop out on a timer. Watch the warning and jump.', [e('sentinel', 2, 0.55), e('striker', 1, 0.5)], ['collapsing'], { playerPlatforms: 3, enemyPlatforms: 3, heights: 'flat', maxAttackers: 2 }),
  tier('Triad', 'Face a lone Sentinel before a Striker and a Ricochet Specialist team up.', [e('sentinel', 1, 0.6), e('striker', 1, 0.6), e('ricochet', 1, 0.55)], ['crossfire', 'roam'], { playerPlatforms: 3, enemyPlatforms: 3, heights: 'steps', maxAttackers: 2 }),
  tier('Ricochet Mastery', 'Nothing has a clear line. Everything is a bank shot. A shielded core hangs behind their line: six hits through the turning gap in its shield derez the whole rival side.', [e('ricochet', 2, 0.65)], ['midwall', 'cover', 'core'], { playerPlatforms: 2, enemyPlatforms: 3, heights: 'flat', maxAttackers: 2 }),
  tier('Guardian Core', 'Two Guardians behind rotating shields.', [e('guardian', 2, 0.62)], ['rotating-shields', 'cover'], { playerPlatforms: 3, enemyPlatforms: 3, heights: 'steps', rotating: 2, maxAttackers: 2 }, { unlocks: ['arena:data-core', 'skin:ivory'] }),

  tier('System Interference', 'A Disruptor jams platform transfers. Eliminate it first.', [e('disruptor', 1, 0.6), e('sentinel', 2, 0.6)], ['interference'], { playerPlatforms: 3, enemyPlatforms: 4, heights: 'steps', maxAttackers: 2 }),
  tier('Vertical Assault', 'A tall arena. Rivals attack from above and below. Power nodes appear on your other decks: hop over to take Split (two side shards), Pierce (through shields) or Mend.', [e('striker', 2, 0.65), e('ricochet', 1, 0.65)], ['amp', 'pickups'], { playerPlatforms: 3, enemyPlatforms: 5, heights: 'vertical', maxAttackers: 2 }),
  tier('Hunter Swarm', 'Three trackers patrol the streets. Dodge late or parry their discs.', [e('hunter', 3, 0.65)], ['homing', 'roam'], { playerPlatforms: 3, enemyPlatforms: 4, heights: 'steps', barriers: 2, maxAttackers: 2 }),
  tier('Shifting Arena', 'The layout re-forms mid-fight behind a rotating shield.', [e('striker', 1, 0.7), e('guardian', 1, 0.68), e('ricochet', 1, 0.68)], ['shifting', 'rotating-shields'], { playerPlatforms: 3, enemyPlatforms: 4, heights: 'steps', rotating: 1, maxAttackers: 2 }),
  tier('The Architect', 'It rebuilds the arena around you. Each phase changes the topology.', [e('boss-architect', 1, 0.7)], ['cover'], { playerPlatforms: 3, enemyPlatforms: 4, heights: 'steps', maxAttackers: 2, shiftCapable: 1, collapseLater: 1 }, { boss: 'boss-architect', unlocks: ['arena:fractured-lattice', 'trail:jade'] }),

  tier('Corrupted Grid', 'Volatile nodes and energy surges. Hazards hurt everyone. Rally is live: every parry and hit makes your throws faster and harder, up to 1.6×. Take a hit and it resets.', [e('striker', 2, 0.72), e('hunter', 1, 0.7)], ['energy-surge', 'volatile', 'rally'], { playerPlatforms: 3, enemyPlatforms: 4, heights: 'steps', volatile: 3, maxAttackers: 2 }),
  tier('Discipline', 'Two discs, less shield. Every throw must count. Three amplifier rings: throw through gold for +30% speed and +60% damage.', [e('guardian', 1, 0.75), e('striker', 2, 0.72)], ['amp', 'amp-3', 'discipline', 'cover'], { playerPlatforms: 3, enemyPlatforms: 4, heights: 'steps', maxAttackers: 2, playerDiscs: 2, shieldMul: 0.7 }),
  tier('Siege', 'Four coordinated opponents led by a Commander. A shielded core hangs behind their line: six hits through the turning gap in its shield derez the whole rival side. A techno maze: solid pillars on both decks, and rivals take cover between throws. Flush them out with bank shots or move to a new angle.', [e('commander', 1, 0.75), e('guardian', 1, 0.72), e('striker', 1, 0.75), e('ricochet', 1, 0.75)], ['crossfire', 'cover', 'core', 'maze'], { playerPlatforms: 3, enemyPlatforms: 5, heights: 'steps', maxAttackers: 3 }),
  tier('Chain Reaction', 'Hit the volatile nodes when rivals pass them to trigger a blast.', [e('sentinel', 2, 0.75), e('striker', 2, 0.75)], ['volatile', 'roam'], { playerPlatforms: 3, enemyPlatforms: 4, heights: 'flat', volatile: 4, barriers: 3, maxAttackers: 3 }),
  tier('The Overseer', 'Four phases: escorts, interference, a shifting arena, then a last stand.', [e('boss-overseer', 1, 0.8)], ['cover'], { playerPlatforms: 3, enemyPlatforms: 5, heights: 'steps', maxAttackers: 3, shiftCapable: 1 }, { boss: 'boss-overseer', unlocks: ['arena:corruption-zone', 'skin:crimson'] }),

  tier('Unstable Reality', 'The arena transforms mid-fight, repeatedly. Power nodes appear on your other decks: hop over to take Split (two side shards), Pierce (through shields) or Mend. Their discs now drag a cutting beam: crossing one costs you, so hop or dodge across it rather than walking through.', [e('hunter', 1, 0.8), e('striker', 1, 0.82), e('disruptor', 1, 0.78)], ['rapid-shift', 'collapsing', 'pickups', 'cutter'], { playerPlatforms: 3, enemyPlatforms: 5, heights: 'steps', maxAttackers: 2 }),
  tier('Elite Formation', 'Five specialists, each covering another\'s weakness. Rally is live: every parry and hit makes your throws faster and harder, up to 1.6×. Take a hit and it resets. A techno maze: solid pillars on both decks, and rivals take cover between throws. Flush them out with bank shots or move to a new angle.', [e('commander', 1, 0.85), e('guardian', 1, 0.82), e('striker', 1, 0.85), e('hunter', 1, 0.82), e('ricochet', 1, 0.85)], ['amp', 'crossfire', 'cover', 'rally', 'maze'], { playerPlatforms: 3, enemyPlatforms: 6, heights: 'vertical', maxAttackers: 3 }),
  tier('System Collapse', 'Rapid topology changes, collapsing platforms and surges together. Their discs now drag a cutting beam: crossing one costs you, so hop or dodge across it rather than walking through.', [e('striker', 2, 0.86), e('ricochet', 1, 0.86), e('disruptor', 1, 0.84)], ['rapid-shift', 'collapsing', 'energy-surge', 'cutter'], { playerPlatforms: 3, enemyPlatforms: 5, heights: 'steps', maxAttackers: 3 }),
  tier('Final Protocol', 'An elite gauntlet in three waves.', [e('striker', 2, 0.88), e('guardian', 1, 0.86)], ['crossfire', 'cover', 'rotating-shields'], { playerPlatforms: 3, enemyPlatforms: 6, heights: 'vertical', rotating: 1, maxAttackers: 3 }, { waves: [[e('hunter', 2, 0.88), e('ricochet', 1, 0.9), e('disruptor', 1, 0.86)], [e('commander', 1, 0.92), e('guardian', 1, 0.9), e('striker', 2, 0.9)]] }),
  tier('Prime Kernel', 'The Prime encounter. Five phases.', [e('boss-prime', 1, 0.92)], ['cover'], { playerPlatforms: 3, enemyPlatforms: 6, heights: 'steps', maxAttackers: 3, shiftCapable: 1 }, { boss: 'boss-prime', unlocks: ['arena:grand-colosseum', 'endless:discs', 'trail:prism'] }),

  // ---------------------------------------------------------------- Null Sector: breakable decks and armed rivals
  tier('Fracture Point', 'The decks are brittle here. Every disc that lands on one chips it, and a deck that fails is gone for the rest of the fight. Shoot the floor out from under them before they do it to you. A shielded core hangs behind their line: six hits through the turning gap in its shield derez the whole rival side.', [e('sentinel', 2, 0.78), e('striker', 1, 0.8)], ['fragile-platforms', 'core'], { playerPlatforms: 3, enemyPlatforms: 4, heights: 'steps', maxAttackers: 2, platformHp: 5 }),
  tier('Lance Protocol', 'Lancers throw straight bolts that go through a raised shield. The wind-up is long and obvious: move out of the line instead of blocking it. Power nodes appear on your other decks: hop over to take Split (two side shards), Pierce (through shields) or Mend.', [e('lancer', 2, 0.8), e('sentinel', 1, 0.78)], ['cover', 'pickups'], { playerPlatforms: 3, enemyPlatforms: 4, heights: 'steps', maxAttackers: 2 }),
  tier('Breakers', 'Arc blades: slow, heavy, and they take barriers and decks apart in one pass. Let them commit, then punish the recovery. Their discs now drag a cutting beam: crossing one costs you, so hop or dodge across it rather than walking through.', [e('breaker', 2, 0.82), e('striker', 1, 0.82)], ['fragile-platforms', 'barriers', 'cutter'], { playerPlatforms: 3, enemyPlatforms: 4, heights: 'steps', barriers: 3, maxAttackers: 2, platformHp: 4 }),
  tier('Re-Armament', 'Vanguards escalate as you wear them down: discs, then lances, then arc blades. Watch what each one is holding. Rally is live: every parry and hit makes your throws faster and harder, up to 1.6×. Take a hit and it resets.', [e('vanguard', 2, 0.84)], ['fragile-platforms', 'cover', 'rally'], { playerPlatforms: 3, enemyPlatforms: 5, heights: 'steps', maxAttackers: 2, platformHp: 5 }),
  tier('Collapse Field', 'Brittle decks, surges and a mixed squad. There will be less floor every minute. Their discs now drag a cutting beam: crossing one costs you, so hop or dodge across it rather than walking through.', [e('vanguard', 1, 0.86), e('breaker', 1, 0.86), e('lancer', 1, 0.86), e('hunter', 1, 0.84)], ['fragile-platforms', 'energy-surge', 'volatile', 'cutter'], { playerPlatforms: 3, enemyPlatforms: 5, heights: 'vertical', volatile: 3, maxAttackers: 3, platformHp: 4 }),
  tier('Null Kernel', 'Five phases over failing ground. It re-arms every time it loses a third of itself, and it breaks the deck you are standing on to make you move. Their discs now drag a cutting beam: crossing one costs you, so hop or dodge across it rather than walking through.', [e('boss-null', 1, 0.95)], ['fragile-platforms', 'cover', 'cutter'], { playerPlatforms: 3, enemyPlatforms: 6, heights: 'steps', maxAttackers: 3, shiftCapable: 1, platformHp: 6 }, { boss: 'boss-null', unlocks: ['arena:null-sector', 'trail:nullwave', 'cycle:argon', 'disc:identity'] }),

  // ---------------------------------------------------------------- The Open Grid: no decks, one floor, a hunt
  tier('Open Hunt', 'Watch for the Striker behind the patrol.', [e('sentinel', 2, 0.72), e('striker', 1, 0.7)], ['roam'], { maxAttackers: 2 }, { environment: 'classic-stadium' }),
  tier('Lance Line', 'A lance pierces your shield. Use the buildings for cover.', [e('lancer', 2, 0.78), e('striker', 1, 0.76)], ['roam', 'rally'], { maxAttackers: 2 }, { environment: 'data-core' }),
  tier('Blade Dance', 'Breakers carry arc blades and close the distance. Keep them at range, bank discs off the cover, and never let two of them corner you.', [e('breaker', 2, 0.8), e('sentinel', 1, 0.78)], ['roam', 'cutter'], { maxAttackers: 2 }, { environment: 'grand-colosseum' }),
  tier('Vanguard Sweep', 'Vanguards re-arm as you wear them down: disc, then lance, then blade. Watch what each one is carrying and change how you fight it.', [e('vanguard', 2, 0.84), e('hunter', 1, 0.8)], ['roam', 'homing'], { maxAttackers: 2 }, { environment: 'fractured-lattice' }),
  tier('Pack Hunt', 'Separate the pack and stay clear of the cutting beams.', [e('striker', 2, 0.86), e('lancer', 1, 0.84), e('breaker', 1, 0.84), e('hunter', 1, 0.84)], ['roam', 'cutter'], { maxAttackers: 3 }, { environment: 'corruption-zone' }),
  tier('Last Program Standing', 'Three patrols stand between you and the end of the Grid. Save your shield for the Commander.', [e('vanguard', 2, 0.88), e('lancer', 1, 0.86)], ['roam', 'cutter', 'rally'], { maxAttackers: 3 }, { environment: 'null-sector', waves: [[e('breaker', 2, 0.88), e('hunter', 1, 0.88)], [e('commander', 1, 0.9), e('striker', 2, 0.9), e('lancer', 1, 0.9)]] }),
  // The second circuit. Each sector ends with a phase fight.
  elite('Mirror Step', 'sentinel hunter', 'moving-both pickups', 'Track both moving lines. Hold your shield too long and the hunters will bank around it.'),
  elite('Twin Apertures', 'guardian ricochet striker', 'amp cover', 'Line up a gold ring with a gap in the cover.'),
  elite('Crack the Vault', 'lancer guardian', 'core rotating-shields', 'Pierce the turning gap or remove both guards.'),
  elite('Broken Cadence', 'breaker striker hunter', 'collapsing pickups', 'Collect a node before its deck drops.'),
  elite('Relay Station', 'ricochet hunter / vanguard sentinel', 'barriers rally', 'Bank through the first pair and carry your rally into the second.'),
  elite('The Glass Regent', 'boss-regent', 'amp moving-platforms', 'The Regent bends shots behind your guard. Parry late to earn Counterflow.', ['ability:counterflow']),

  elite('Riposte', 'striker striker guardian', 'cover rally', 'Parry to restore shield, then throw within three seconds for an amplified counter.'),
  elite('Fault Lines', 'lancer breaker', 'fragile-platforms amp', 'Break the footing of the slower rival first.'),
  elite('Slip Current', 'hunter ricochet sentinel', 'moving-both cutter', 'Move with the deck and jump across cutting trails.'),
  elite('Crossfire', 'commander guardian / lancer striker', 'energy-surge pickups', 'Save a split throw for the second wave.'),
  elite('Spiral Stair', 'vanguard hunter disruptor', 'shifting rotating-shields', 'Time your hops with the rotating cover.'),
  elite('Siege Engine', 'boss-architect', 'amp pickups', 'The Architect returns. Shoot through the rings between rebuilds.', ['skin:aurora']),

  elite('Shadow Run', 'lancer hunter striker', 'roam rally', 'Circle the storefronts to isolate the lancer.'),
  elite('Glass Labyrinth', 'vanguard hunter', 'maze cutter', 'Break sight before the cutting trails cross.'),
  elite('Rising Noise', 'disruptor commander guardian', 'interference pickups', 'Take nodes while the commander is recovering.'),
  elite('No Fixed Address', 'hunter hunter breaker', 'moving-both volatile', 'Use the moving deck to line up volatile blocks.'),
  elite('Return Path', 'guardian striker / ricochet ricochet / vanguard', 'rally amp', 'Keep your streak through three waves of return fire.'),
  elite('The Ferryman', 'boss-ferry', 'cover', 'Watch the floor as the Ferryman changes from heavy arcs to fast volleys.', ['ability:rebound']),

  elite('Dead Channel', 'lancer disruptor hunter', 'midwall pickups', 'Dodge a disc at the last instant to recover your dash faster.'),
  elite('Sundial', 'commander sentinel breaker', 'rotating-shields collapsing', 'Leave the red decks before the shield cuts off your line.'),
  elite('Low Orbit', 'vanguard ricochet guardian', 'moving-platforms core', 'Take the high angle on the core or duel the guards.'),
  elite('Cold Front', 'hunter lancer / striker breaker hunter', 'energy-surge amp', 'Jump the pulse and return fire through a ring.'),
  elite('Five Corners', 'guardian lancer striker ricochet hunter', 'roam rally', 'Draw the pack around a corner before turning to strike.'),
  elite('Martial Law', 'boss-overseer', 'moving-platforms', 'Deny the Overseer a full squad. Take the reinforcements early.'),

  elite('Loose Ends', 'lancer breaker vanguard', 'fragile-platforms pickups', 'Keep a spare deck available for the last exchange.'),
  elite('Overtone', 'hunter hunter commander', 'rapid-shift amp amp-3', 'The deck shifts every ten seconds. There are three rings in play.'),
  elite('The Narrows', 'guardian breaker / disruptor lancer striker', 'maze rally', 'Hold a corner and counter the second wave.'),
  elite('Double Helix', 'vanguard vanguard', 'moving-both rotating-shields cutter', 'Offset the two rearming cycles by focusing one rival.'),
  elite('Thin Ice', 'lancer guardian ricochet hunter', 'collapsing core', 'Time your core shots between falls.'),
  elite('Glass Rebellion', 'boss-regent', 'fragile-platforms pickups cutter', 'The Regent now fights over breakable decks. Cross the beams with a dodge.'),

  elite('Running Lights', 'breaker hunter / lancer striker / commander guardian', 'roam cutter', 'Three patrols guard the transit line. Keep cover on one side.'),
  elite('Polarity', 'disruptor ricochet vanguard', 'rapid-shift rally barriers', 'Break a firing lane through the barriers.'),
  elite('Power Sink', 'hunter guardian commander lancer', 'energy-surge pickups moving-platforms', 'Chase the healing node only after the surge.'),
  elite('Hard Reset', 'striker breaker / vanguard hunter lancer', 'volatile collapsing amp', 'Save the volatile blocks for the second squad.'),
  elite('Narrow Window', 'guardian disruptor vanguard', 'rotating-shields core cutter', 'The core offers a quick exit if the guardian closes in.'),
  elite('The Last Crossing', 'boss-ferry', 'moving-both amp cutter', 'Counter the Ferryman while both lines drift and the decks start to fall.', ['skin:solar']),

  elite('Black Tide', 'hunter hunter breaker commander', 'roam cutter rally', 'Separate the hunters from their commander.'),
  elite('Zero Margin', 'vanguard ricochet lancer', 'fragile-platforms energy-surge amp', 'Jump the surge and keep the central platform intact.'),
  elite('Infinite Regression', 'striker guardian / breaker hunter / vanguard lancer / commander ricochet', 'moving-both pickups', 'Four waves. Save the healing nodes until you need them.'),
  elite('Crown of Ash', 'boss-null', 'rally pickups', 'Use rally to keep pace with five weapon changes, and hop for the healing nodes between them.'),
  elite('Last Firewall', 'vanguard hunter commander disruptor', 'collapsing rapid-shift cutter pickups', 'The floor reforms. Move before the warning rings close.'),
  elite('Eclipse Protocol', 'boss-eclipse', 'amp rally', 'Five phases. Break the escort, read the shifts and save your counters for totality.', ['trail:eclipse']),

  // ---------------------------------------------------------------- Beyond the Eclipse: six new regions, 85-120
  elite('Open Flame', 'bombard', 'barriers', 'A ring on your deck marks where the shell lands. Step out of it, or shoot the shell down.'),
  elite('Turntable', 'striker guardian', 'carousel amp', 'Both sides ride turning decks. Lead your throws and hop with the spin.'),
  elite('Crossfire', 'bombard lancer', 'cover pickups', 'The shell moves you. The lance waits for you to move. Change deck, do not back up.'),
  elite('Pendulum', 'ricochet hunter', 'pulsar rally', 'A blade of light swings across your half. Jump as it reaches your feet.'),
  elite('Smelting Floor', 'bombard breaker / bombard striker', 'fragile-platforms rotating-shields', 'Fire denies ground and arcs break it. Keep a deck in reserve.'),
  elite('The Forge Marshal', 'boss-marshal', 'amp volatile', 'It pours fire, then hammers the deck. Shoot shells early to fill Focus.', ['ability:nova']),

  elite('Trip Line', 'weaver', 'counterflow', 'The tether skims at shin height. Jump it, or cut the beam with a disc.'),
  elite('Cold Orbit', 'weaver guardian', 'carousel', 'Jump the tether, but look first. Your deck has moved.'),
  elite('Thin Ice', 'weaver breaker', 'fragile-platforms cover', 'Two threats at your feet: one to jump, one to leave.'),
  elite('Metronome', 'weaver hunter', 'pulsar pickups', 'Tether and pendulum share one answer and never the same beat.'),
  elite('Hanging Garden', 'bombard weaver / weaver lancer', 'moving-both rally', 'Fire herds you into the line. Cut it before you need the jump.'),
  elite('The Loom', 'boss-loom', 'rotating-shields energy-surge', 'It weaves tethers, then a swarm, then both sides of the room. Cut every line you can reach.', ['skin:abyss']),

  elite('Swarm Logic', 'hive', 'cover counterflow', 'Three light seekers at once. Parry the first and Nova clears the rest, or put cover between you.'),
  elite('Blind Step', 'flicker', 'rally', 'Light gathers where it will land. Aim there, not at where it stands.'),
  elite('Undertow', 'hive flicker', 'carousel pickups', 'Seekers from one side, a sudden throw from the other. Spend Focus when both commit.'),
  elite('Pressure Hull', 'hive bombard', 'pulsar barriers', 'Hold still for nothing. The pendulum counts for you.'),
  elite('Lights Out', 'flicker weaver / flicker hive', 'interference amp', 'Hops fail while the systems jam. Fight from the deck you have.'),
  elite('Mirage', 'boss-mirage', 'amp cover', 'It throws, steps and throws again. Read the glow and have a disc in the air before it lands.', ['trail:mirage']),

  elite('Solar Tide', 'flicker lancer', 'carousel amp-3 amp', 'Three gold rings over a turning court. Thread one as your target steps in.'),
  elite('Collector Array', 'hive bombard', 'core rotating-shields', 'Six hits through the gap end it. Everything here exists to stop you standing still.'),
  elite('High Noon', 'bombard flicker / striker lancer', 'pulsar rally', 'Shoot the shells down to build Focus, then open up while the room is slow.'),
  elite('Glass Furnace', 'weaver hive', 'volatile moving-platforms', 'Volatile cells drift between the sides. Time a throw to take one with two rivals beside it.'),
  elite('Flare Season', 'bombard hive / weaver flicker', 'energy-surge pickups cutter', 'Trails cut, decks surge, shells burn. Keep moving and keep one disc back.'),
  elite('Chorus', 'boss-chorus', 'pulsar amp', 'It calls every voice at once. Focus on the call, not after it.', ['ability:overdrive']),

  elite('Shield Wall', 'bastion striker', 'rally', 'While Bastion stands its allies take less than half damage. Follow the red line and drop it first.'),
  elite('Chain of Command', 'bastion commander', 'carousel pickups', 'Bank behind the Bastion shield. Head-on throws only feed it time.'),
  elite('No Man\u2019s Land', 'bastion bombard lancer', 'fragile-platforms midwall', 'A wall through the middle and fire over the top of it. Use the side panels.'),
  elite('Execution Yard', 'bastion flicker / bombard weaver', 'pulsar barriers', 'Take the shield, then the ghost. The pendulum never stops.'),
  elite('Red Quarter', 'bastion hive / bastion breaker', 'collapsing pickups', 'Decks fall on a cycle. Grab a node on the way across.'),
  elite('Keystone', 'boss-keystone', 'rotating-shields volatile', 'It guards everything it summons. Hit it through the gaps and ignore the rest.', ['skin:dominion']),

  elite('Event Line', 'flicker hive lancer', 'carousel rally', 'Three rivals who punish three different habits. Break yours.'),
  elite('Slow Light', 'bombard weaver flicker', 'pulsar pickups', 'Ring, line, blade. Name each one and answer it in order.'),
  elite('Accretion', 'bastion hive / weaver bombard striker', 'cutter amp', 'Trails close the lanes. Focus opens them for three seconds.'),
  elite('Zero Horizon', 'flicker flicker', 'open-floor cutter rally', 'Two ghosts on one wide floor. There is no gap to hide behind.'),
  elite('Last Defence', 'bastion bombard / flicker weaver / hive lancer', 'fragile-platforms energy-surge pickups', 'Three waves with everything the outer regions taught you.'),
  elite('Helion', 'boss-helion', 'amp pulsar rally', 'Five phases, every weapon. Nothing here is new. All of it is faster.', ['trail:helion']),

  // ---------------------------------------------------------------- The far regions, 121-144
  elite('Neon Downpour', 'weaver striker', 'barriers amp', 'Rain on the glass and a tether at your ankles. Jump first, throw on the way down.'),
  elite('Gale Warning', 'flicker lancer', 'pickups', 'The wind bends your disc and theirs. Watch where the glow gathers, then aim upwind of it.'),
  elite('Billboard Alley', 'hive ricochet / bombard weaver', 'cover barriers', 'Seekers round the corners, shells over the top. Never use the same cover twice.'),
  elite('Overflow', 'bastion weaver', 'carousel volatile', 'The shield-bearer turns with the court. Break it as it comes round to your side.'),
  elite('Last Train Out', 'flicker hive / striker lancer', 'rally', 'Beams on the line and ghosts on the roof. Save your jump for the horn.'),
  elite('Undertide', 'boss-undertide', 'amp cover', 'It pulls the rain into tethers, then into blades. Clear the first and Focus through the second.', ['skin:monsoon']),

  elite('Understory', 'hive weaver', 'rally pickups', 'Light seeds drift in threes. Parry the first and Nova takes the rest.'),
  elite('Long Drop', 'flicker bombard', 'amp', 'Everything is falling, the shells included. Read the marker, not the shell.'),
  elite('Heartwood', 'bastion hive', 'core rotating-shields', 'A living core behind turning bark. Six clean hits end it.'),
  elite('Pollen Storm', 'hive hive / weaver flicker', 'volatile moving-platforms', 'Drifting cells and drifting decks. One good throw can clear half the sky.'),
  elite('Canopy Wind', 'lancer flicker / bombard hive', 'cutter', 'Gusts from the side, cut lines across the deck. Shield up to hold your ground.'),
  elite('Verdance', 'boss-verdance', 'carousel pickups', 'It grows a new guard each time you cut one down. Leave the guards and go for the root.', ['trail:verdance']),

  elite('Escapement', 'striker lancer', 'pulsar rally', 'Tick: the pendulum. Tock: the lance. Move on the beat and throw between.'),
  elite('Blast Hour', 'bombard weaver', 'pickups', 'The vents keep perfect time. Find the cold lane, then look up for the shell.'),
  elite('Gear Teeth', 'bastion ricochet / flicker striker', 'carousel barriers', 'Two wheels turning against each other. The gap comes round every few seconds.'),
  elite('Mainspring', 'hive lancer', 'core pulsar', 'Wind the core down before it winds you up.'),
  elite('Striking Twelve', 'flicker weaver / bastion bombard', 'amp', 'The tower comes down on the hour. Jump the slam, and hit whoever did not.'),
  elite('Meridian', 'boss-meridian', 'pulsar rotating-shields', 'Four hands, four weapons, one clock. Each phase is faster than the last.', ['cycle:chronos']),

  elite('Opening Night', 'striker flicker', 'amp-3 amp rally', 'Three gold hoops and a crowd that wants a show. Give them a triple.'),
  elite('Zero-G Waltz', 'hive weaver / flicker striker', 'pickups', 'The floor lets go of everyone at once. That is your cue.'),
  elite('Hall of Mirrors', 'flicker flicker ricochet', 'midwall rotating-shields', 'No straight lines and two that are never where they stand. Bank everything.'),
  elite('Knife Act', 'lancer lancer / weaver weaver', 'fragile-platforms pulsar', 'Decks that will not last, and nobody throwing soft.'),
  elite('Ghost Train', 'bastion hive / flicker bombard lancer', 'cutter', 'The last ride of the night. Two waves, every trick, no brakes.'),
  elite('Ringmaster', 'boss-ringmaster', 'amp pulsar rally', 'The final act. It calls the troupe, takes their weapons and then does it all alone.', ['trail:carnival']),
];

// A slash separates waves. The factory keeps enemy budgets and arena dimensions bounded.
function elite(name: string, roster: string, rules: string, brief: string, unlocks: string[] = []) {
  const region = Math.floor((n - 42) / 6), sector = Math.min(6, region), outer = n > 84;
  const skill = 0.8 + 0.025 * sector;
  const [enemies, ...waves] = roster.split(' / ').map(group => group.split(' ').map(type => e(type, 1, skill)));
  if (!outer && n%3 === 0 && enemies.length > 1) {
    const i = enemies.findIndex(e => ['striker','ricochet','hunter','sentinel'].includes(e.type));
    if (i>=0) { enemies[i] = e('specter',1,skill); brief += ' Watch for the Specter fan.'; }
  }
  const boss = roster.startsWith('boss-') ? roster : undefined;
  // Focus opens with the elite ladder: Recall with every disc in hand spends a full meter to slow the room
  const modifiers = ['adaptive', 'focus', ...rules.split(' ')];
  return tier(name, brief, enemies, modifiers, {
    playerPlatforms: 3, enemyPlatforms: boss ? 6 : Math.max(4, enemies.length + 1),
    heights: n % 3 === 0 ? 'vertical' : 'steps', maxAttackers: sector < 3 ? 2 : 3,
    discSpeed: 1 + sector * 0.012, platformHp: 6, rotating: 2,
    shiftCapable: boss ? 1 : 0, collapseLater: boss && boss !== 'boss-regent' ? 1 : 0,
  }, { boss, waves, environment: ENV[region], unlocks });
}
