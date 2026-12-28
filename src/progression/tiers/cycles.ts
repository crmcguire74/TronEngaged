import type { EnemySpawn, TierDefinition } from '../types';

type P = Record<string, number | string>;
const r = (type: string, count: number, difficulty: number): EnemySpawn => ({ type, count, difficulty });
let n = 0;
function combat(name: string, brief: string, enemies: EnemySpawn[], modifiers: string[], params: P, env: string, unlocks: string[] = []): TierDefinition {
  n++;
  if ([7, 11, 13, 17, 19, 23, 25, 31, 43, 49, 57, 65, 75].includes(n)
      && !params.pillars && !modifiers.some(m => ['two-level', 'decks', 'survival', 'pits'].includes(m))) {
    modifiers.push('relay');
    if (n > 1) modifiers.push('relay-four');
    brief = 'Claim all gold beacons or outlast every rival. Each beacon recharges boost. ' + brief;
  }
  if (n >= 3 && n <= 42) {
    modifiers = [...modifiers, 'close-call'];
    if (enemies.some(e => e.type === 'champion')) modifiers.push('adaptive');
    if (n === 3) brief += ' Two close turns within ten seconds earn a phase charge.';
    if ([5, 21, 33].includes(n)) {
      const seconds = n === 5 ? 25 : n === 21 ? 35 : 45;
      modifiers.push('survival');
      params = { ...params, seconds };
      brief = `Survive ${seconds}s or clear the field. ${brief}`;
    }
  }
  if ([17,19,29,33,47,55,59,63,67,71,75,79,83].includes(n)) {
    modifiers.push('breach');
    params = {...params,pillars:params.pillars || 3};
    brief = 'Shoot the orange pillars to open a route and refill boost. ' + brief;
  }
  if (n >= 5 && (n - 1) % 6 === 4 && !['two-level', 'decks', 'pits'].some((m) => modifiers.includes(m))) { modifiers = [...modifiers, 'freight']; brief = 'A freight line crosses the arena. When the horn sounds, clear the rails: the train cuts every wall in its way. ' + brief; }
  if ([15, 27, 41, 53, 69, 73, 87, 95, 101, 109, 115, 123, 133, 143].includes(n) && !modifiers.includes('survival') && !modifiers.includes('relay')) { modifiers = [...modifiers, 'bounty']; brief = 'One rider carries the core, lit gold. Derez it and the event is over. ' + brief; }
  return { id: n, mode: 'cycle-combat', name, brief, environment: env, enemies, modifiers, objective: modifiers.includes('survival') ? 'survival' : 'last-rider-standing', unlocks, params: { half: 70, speed: 24, pillars: 0, ...params }, scoreMul: 1 + (n - 1) * 0.08 };
}
function race(name: string, brief: string, rivals: number, skill: number, modifiers: string[], params: P, env: string, unlocks: string[] = []): TierDefinition {
  n++;
  if (n <= 42) {
    modifiers = [...modifiers, 'clean-run'];
    if ([6, 16, 20, 28, 34, 36].includes(n)) {
      modifiers.push('vault');
      brief = 'Boost through gold gates to fly over obstacles. ' + brief;
    }
  }
  if (modifiers.includes('vault')) {
    if (!modifiers.includes('charge-gates')) modifiers.push('charge-gates');
    brief += ' Vault two different gates in 15 seconds for four seconds of free boost.';
  }
  if ([4,8,12,16,22,26,30,34,38,42,44,48,52,56,60,64,68,72,76,80,84,86,92,98,104,106,110,116,120,122,132,140].includes(n)) {
    modifiers.push('slalom');
    brief = 'Thread three cyan arches in a row for free boost. ' + brief;
  }
  if (n > 2 && (n / 2) % 3 !== 1 && !['timetrial', 'gauntlet'].includes(String(params.format)) && !modifiers.includes('interceptor')) { modifiers = [...modifiers, 'gunship']; brief = 'A gunship strafes the road: when lanes light up red, get into the dark one. ' + brief; }
  if ([4, 26, 48, 62, 88, 104, 138].includes(n)) { modifiers = [...modifiers, 'breakaway']; brief = 'The road is falling away behind you. Keep your speed up or go down with it. ' + brief; }
  if ([8, 14, 20, 28, 38, 44, 58, 70, 78, 94, 110, 126, 134].includes(n)) { modifiers = [...modifiers, 'crumble']; brief = 'Slabs of road shake, then drop for good, so the lap gets narrower as you go. ' + brief; }
  if (n >= 6 && (n / 2) % 5 === 3 && !modifiers.includes('town')) { modifiers = [...modifiers, 'crossing']; brief = 'Freight trains cross the road. Read the countdown: beat the train or let it pass. ' + brief; }
  const format = String(params.format ?? 'circuit');
  if ([18, 32, 46, 54, 66, 74, 82, 90, 100, 108, 118, 128, 130, 142].includes(n) && !modifiers.includes('town') && !modifiers.includes('storm')) { modifiers = [...modifiers, 'gusts']; brief = 'Crosswinds hit the open road. The arrow shows which way you will be pushed: steer into it. ' + brief; }
  if ([22, 36, 50, 60, 72, 86, 94, 106, 114, 122].includes(n) && ['circuit', 'sprint'].includes(format) && !modifiers.includes('breakaway')) { modifiers = [...modifiers, 'rush']; brief = 'Checkpoint rush: the clock runs down, and each gate buys more time. Run dry and the race is over. ' + brief; }
  return { id: n, mode: 'cycle-race', name, brief, environment: env, enemies: [r('racer', rivals, skill)], modifiers, objective: format, unlocks, params: { format: 'circuit', laps: 2, radius: 190, wobble: 0.3, elevation: 0, width: 16, knots: 9, hazards: 0, pads: 3, passPlace: 3, stages: 1, seed: 1000 + n * 37, ...params }, scoreMul: 1 + (n - 1) * 0.08 };
}

/** 144 Cycle tiers alternating Combat and Racing. Combat and Racing also keep independent unlock progress. */
export const CYCLE_TIERS: readonly TierDefinition[] = [
  combat('First Circuit', 'One rival. Turn at right angles to trap it with your trail. Leave room to escape.', [r('evader', 1, 0.06)], [], { half: 72, speed: 15 }, 'classic-grid'),
  race('Skyline Rush', 'Finish in the top two. Boost through the gold hoops to go airborne and recharge your light wall.', 2, 0.3, ['vault', 'charge-gates', 'charge-gates-4', 'launch-gate'], { laps: 2, wobble: 0.22, width: 18, passPlace: 2, lobes: 2, depth: 0.26, hills: 3.5, hillCount: 2, bank: 0.05, canyons: 1 }, 'neon-circuit'),
  combat('Twin Pursuit', 'Two rivals. Use speed control: slow down to let them overshoot.', [r('aggressor', 1, 0.19), r('evader', 1, 0.16)], [], { half: 72, speed: 18 }, 'classic-grid'),
  race('Skyway Sprint', 'Point-to-point over the skyway: long crests, two suspension spans and boost pads on the descents.', 3, 0.38, [], { format: 'sprint', length: 2000, knots: 11, wobble: 0.55, elevation: 3, hills: 9, hillCount: 4, pads: 5, passPlace: 2, bridges: 2, bank: 0.05 }, 'skyway', ['cycle:jade']),
  combat('Survival Protocol', 'Two rivals and two solid pillars. Use the pillars to close a trap.', [r('aggressor', 1, 0.3), r('evader', 1, 0.28)], [], { half: 74, speed: 21, pillars: 2 }, 'classic-grid', ['trail:amber']),

  race('Neon Circuit', 'Light-wall race. Your ability lays a wall behind you: rivals that ride into it are derezzed and lose places. Theirs will derez you. Gold charge gates recharge your wall the moment you ride through.', 4, 0.46, ['charge-gates', 'lightwalls'], { laps: 3, wobble: 0.34, passPlace: 3, lobes: 3, depth: 0.33, hills: 5, hillCount: 3, bank: 0.09, tunnels: 1, canyons: 1 }, 'neon-circuit'),
  combat('Confinement', 'Three riders. Watch the moving gate and boost through pink fields.', [r('aggressor', 2, 0.45), r('opportunist', 1, 0.45)], [], { half: 50, speed: 27 }, 'data-tunnel'),
  race('Digital Metropolis', 'A digital town: a street circuit round the city blocks, right-angle corners at every junction, towers on both sides and sky-bridges overhead. You carry a disc for the first time: hurl it at the rider ahead to stall them. Ramming is live too: ride alongside a rival and lean into it to shove it into a rail.', 4, 0.52, ['discs-lite'], { laps: 3, width: 15, hazards: 5, pads: 4, passPlace: 3, town: 110, hills: 1.5, hillCount: 2, bank: 0.05, canyons: 5 }, 'metropolis'),
  combat('Trap Formation', 'Rivals coordinate to box you in. Break the formation early.', [r('container', 3, 0.5)], [], { half: 66, speed: 26, pillars: 3 }, 'classic-grid'),
  race('Sector Championship', 'Two-stage championship with light walls and discs live. Points decide it.', 5, 0.5, ['lightwalls', 'discs-lite'], { laps: 3, wobble: 0.4, passPlace: 3, stages: 2, hazards: 4, hills: 6, hillCount: 3, bank: 0.08, bridges: 1, tunnels: 1, canyons: 1 }, 'championship', ['cycle:ember', 'arena:metropolis']),

  combat('Adaptive Grid', 'The boundary closes in. Space is the resource.', [r('aggressor', 1, 0.55), r('container', 2, 0.55)], ['shrink'], { half: 70, speed: 26 }, 'core-reactor'),
  race('Tunnel Rush', 'Time trial, most of it underground. Four bores, banked corners between them. Precision over power.', 0, 0.5, [], { format: 'timetrial', laps: 2, width: 12, wobble: 0.5, knots: 11, lobes: 4, depth: 0.36, hills: 5, hillCount: 4, bank: 0.12, tunnels: 4 }, 'data-tunnel'),
  combat('Hunter Cycles', 'Aggressive pursuit AI that cuts across your path. Gold ion lanes cross the grid: ride along one for speed and boost.', [r('aggressor', 3, 0.62)], ['ion-lanes'], { half: 66, speed: 28, pillars: 4 }, 'classic-grid'),
  race('Fractured Skyway', 'Elimination over a broken skyway: three suspension spans, big crests between them, and last place cut at intervals. Discs are live on both sides now: watch the alarm and steer out of the lane of any thrown at you.', 5, 0.55, ['discs'], { format: 'elimination', laps: 4, elevation: 3, hills: 13, hillCount: 3, wobble: 0.45, knots: 10, pads: 5, lobes: 3, depth: 0.38, bank: 0.1, bridges: 3, canyons: 1 }, 'skyway'),
  combat('Arena Dominance', 'An elite squad: a champion with a containment team. Jump ramps stand round the centre: ride the boost arrows up one to fly over walls, leaving a gap in your own.', [r('champion', 1, 0.7), r('container', 2, 0.62), r('opportunist', 1, 0.62)], ['ion-lanes', 'ramps'], { half: 72, speed: 27, pillars: 4 }, 'championship', ['skin:ivory', 'trail:violet']),

  race('Data Storm', 'Storm cells cut visibility and speed, and every rider carries a light wall. Pick your line early.', 5, 0.6, ['charge-gates', 'storm', 'lightwalls'], { laps: 3, wobble: 0.42, hazards: 5, passPlace: 3, lobes: 3, depth: 0.35, hills: 6, hillCount: 4, bank: 0.08, tunnels: 2, canyons: 1 }, 'core-reactor'),
  combat('Power Grid', 'Power-ups on the floor: Phase, Purge, Shock, Boost. Press ability to use. Discs are live: hurl one straight down your line, and turn off the line of any thrown at you.', [r('aggressor', 2, 0.65), r('opportunist', 2, 0.65)], ['power-ups', 'discs'], { half: 72, speed: 27, pillars: 3 }, 'classic-grid'),
  race('Red Sector', 'High-speed rivals on a tighter track. They will pulse you. Discs are live: hurl one at the rider ahead to stall them, and steer out of the lane of any disc thrown at you.', 5, 0.7, ['aggressive', 'discs'], { laps: 3, width: 13, wobble: 0.46, pads: 4, passPlace: 3, lobes: 4, depth: 0.4, hills: 7, hillCount: 4, bank: 0.13, tunnels: 2, bridges: 1 }, 'red-sector'),
  combat('Double Encirclement', 'Four coordinated riders closing from two sides. Four ion lanes box the centre — so do they. Discs are live: hurl one straight down your line (it kills the rider it reaches, and walls stop it), and turn off the line of any thrown at you.', [r('container', 4, 0.7)], ['ion-lanes', 'ion-grid', 'discs'], { half: 70, speed: 27, pillars: 2 }, 'core-reactor'),
  race('Grand Prix', 'Three-stage event across changing circuits, light walls and discs live. Charge gates on every circuit.', 6, 0.68, ['charge-gates', 'lightwalls', 'discs'], { laps: 2, wobble: 0.44, hazards: 5, pads: 4, passPlace: 3, stages: 3, hills: 8, hillCount: 3, bank: 0.1, tunnels: 1, bridges: 1, canyons: 2 }, 'championship', ['cycle:violet', 'arena:core-reactor']),

  combat('Collapse Protocol', 'Floor sections fall away and the boundary shrinks.', [r('aggressor', 2, 0.72), r('container', 2, 0.72)], ['collapse', 'shrink'], { half: 74, speed: 27 }, 'fractured-grid'),
  race('Skyline Pursuit', 'Catch the runner ahead before it finishes. Huge crests and three spans over the gap. Discs are live: hurl one at the rider ahead to stall them, and steer out of the lane of any disc thrown at you.', 1, 0.72, ['discs'], { format: 'pursuit', laps: 3, elevation: 3, hills: 17, hillCount: 3, wobble: 0.45, knots: 11, pads: 6, lobes: 3, depth: 0.36, bank: 0.09, bridges: 3, canyons: 1 }, 'skyway'),
  combat('Elite Swarm', 'Five advanced cycles. Jump ramps stand in a pinwheel round the centre: ride up one to fly over walls, leaving a gap in your own, but land clean.', [r('aggressor', 2, 0.76), r('container', 2, 0.76), r('opportunist', 1, 0.76)], ['power-ups', 'ramps'], { half: 76, speed: 28, pillars: 4 }, 'classic-grid'),
  race('Oblivion Circuit', 'Solo gauntlet: sweeping hazards, limited integrity.', 0, 0.7, ['sweepers'], { format: 'gauntlet', laps: 2, wobble: 0.5, knots: 12, radius: 240, hazards: 13, pads: 6, lobes: 3, depth: 0.32, hills: 7, hillCount: 4, bank: 0.08, tunnels: 2, bridges: 1 }, 'fractured-grid'),
  combat('Master Grid', 'The champion. It plans several moves ahead. A raised deck stands in the middle: jump onto it from the inward ramps. Walls on the deck and on the grid never touch, and riding off its edge drops you back down.', [r('champion', 1, 0.95), r('container', 2, 0.74)], ['ion-lanes', 'ion-grid', 'decks'], { half: 66, speed: 29, pillars: 3 }, 'championship', ['skin:crimson', 'trail:jade']),

  race('Hypervelocity', 'A flat-out run with no light walls on either side. Nothing to hide behind: it is decided on handling and on how late you lift. Discs are live: hurl one at the rider ahead to stall them, and steer out of the lane of any disc thrown at you.', 5, 0.85, ['no-walls', 'discs'], { format: 'sprint', length: 2600, knots: 13, wobble: 0.5, elevation: 2, hills: 11, hillCount: 5, pads: 9, width: 15, passPlace: 2, bank: 0.11, bridges: 2, tunnels: 1, canyons: 1 }, 'red-sector'),
  combat('Grid Anomaly', 'Pillars rise from the floor after a warning. Geometry is unpredictable. Jump ramps stand in a pinwheel round the centre: ride up one to fly over walls, leaving a gap in your own, but land clean. Discs are live: hurl one straight down your line (it kills the rider it reaches, and walls stop it), and turn off the line of any thrown at you.', [r('aggressor', 2, 0.82), r('opportunist', 2, 0.82)], ['anomaly', 'power-ups', 'ramps', 'discs'], { half: 72, speed: 28 }, 'fractured-grid'),
  race('Infinite Highway', 'Three-stage endurance championship, light walls live. Four charge gates per lap: wall early, wall often.', 6, 0.85, ['charge-gates', 'charge-gates-4', 'lightwalls'], { laps: 3, wobble: 0.46, radius: 220, hazards: 6, pads: 5, passPlace: 3, stages: 3, lobes: 4, depth: 0.38, hills: 9, hillCount: 4, bank: 0.1, tunnels: 2, bridges: 2, canyons: 2 }, 'infinite-grid'),
  combat('Last Runner', 'Top-tier survival gauntlet: six riders, shrinking arena. Jump ramps stand in a pinwheel round the centre: ride up one to fly over walls, leaving a gap in your own, but land clean. Discs are live: hurl one straight down your line (it kills the rider it reaches, and walls stop it), and turn off the line of any thrown at you.', [r('champion', 1, 0.9), r('aggressor', 2, 0.86), r('container', 2, 0.86), r('opportunist', 1, 0.86)], ['shrink', 'power-ups', 'ramps', 'discs'], { half: 78, speed: 29, pillars: 4 }, 'championship'),
  race('Apex Protocol', 'Final event: elimination through storm cells and sweepers, over bridges and through the bores. Discs are live: hurl one at the rider ahead to stall them, and steer out of the lane of any disc thrown at you.', 6, 0.92, ['storm', 'sweepers', 'aggressive', 'discs'], { format: 'elimination', laps: 5, wobble: 0.48, knots: 11, radius: 225, hazards: 6, pads: 7, lobes: 3, depth: 0.36, hills: 10, hillCount: 4, bank: 0.13, tunnels: 2, bridges: 2, canyons: 2 }, 'championship', ['trail:prism']),

  // ---------------------------------------------------------------- Override: the Outlands, with air cover
  combat('Outland Breach', 'Beyond the city wall. Six riders, no boundary lights, and pillars that rise without warning. Jump ramps stand in a pinwheel round the centre: ride up one to fly over walls, leaving a gap in your own, but land clean. A raised deck stands in the middle: jump onto it from the inward ramps. Walls on the deck and on the grid never touch, and riding off its edge drops you back down.', [r('champion', 1, 0.9), r('aggressor', 2, 0.88), r('container', 2, 0.88)], ['anomaly', 'power-ups', 'ion-lanes', 'ramps', 'decks'], { half: 80, speed: 29 }, 'outlands'),
  race('Air Cover', 'An interceptor shadows the leader and drops hardlight barriers across the lane ahead of it. There is always a way through — find the gap before you are on it.', 4, 0.8, ['interceptor', 'lightwalls'], { laps: 3, wobble: 0.4, passPlace: 3, lobes: 3, depth: 0.34, hills: 8, hillCount: 3, bank: 0.1, bridges: 1, tunnels: 1, canyons: 1 }, 'outlands', ['cycle:moto']),
  combat('Null Lattice', 'A shrinking arena that collapses in sections, with an elite squad inside it. Jump ramps stand in a pinwheel round the centre: ride up one to fly over walls, leaving a gap in your own, but land clean. Discs are live: hurl one straight down your line (it kills the rider it reaches, and walls stop it), and turn off the line of any thrown at you.', [r('champion', 1, 0.92), r('aggressor', 2, 0.9), r('opportunist', 2, 0.9)], ['shrink', 'collapse', 'power-ups', 'ramps', 'discs'], { half: 82, speed: 30, pillars: 4 }, 'outlands'),
  race('Canyon Run', 'A tower canyon at full speed, with two bores and a span. The interceptor is up there too. Discs are live: hurl one at the rider ahead to stall them, and steer out of the lane of any disc thrown at you.', 5, 0.85, ['interceptor', 'charge-gates', 'lightwalls', 'discs'], { laps: 3, wobble: 0.46, width: 14, passPlace: 3, lobes: 4, depth: 0.36, hills: 7, hillCount: 4, bank: 0.12, canyons: 3, tunnels: 2, bridges: 1, hazards: 5, pads: 5 }, 'outlands'),
  combat('Last Lattice', 'Seven riders. Shrinking floor, collapsing sections, ion lanes and power-ups. Nothing is held back. Jump ramps stand in a pinwheel round the centre: ride up one to fly over walls, leaving a gap in your own, but land clean. A raised deck stands in the middle: jump onto it from the inward ramps. Walls on the deck and on the grid never touch, and riding off its edge drops you back down.', [r('champion', 2, 0.95), r('aggressor', 2, 0.92), r('container', 2, 0.92)], ['shrink', 'collapse', 'ion-lanes', 'ion-grid', 'power-ups', 'ramps', 'decks'], { half: 84, speed: 30, pillars: 5 }, 'outlands'),
  race('Override', 'The last event. Elimination through the Outlands under air cover: storms, sweepers, bores, spans and a canyon, with the interceptor hunting whoever leads. Discs are live: hurl one at the rider ahead to stall them, and steer out of the lane of any disc thrown at you.', 6, 0.94, ['interceptor', 'storm', 'sweepers', 'charge-gates', 'charge-gates-4', 'lightwalls', 'discs'], { format: 'elimination', laps: 4, wobble: 0.48, knots: 12, radius: 235, hazards: 6, pads: 7, lobes: 3, depth: 0.36, hills: 11, hillCount: 4, bank: 0.13, tunnels: 2, bridges: 2, canyons: 2 }, 'outlands', ['endless:cycle-combat', 'endless:cycle-race', 'trail:nullwave']),

  // ---------------------------------------------------------------- Grid City: two-level arenas and digital towns
  combat('Twin Decks', 'Two levels. A raised deck runs down each side of the arena, with the grid beneath and between them. Fight on either level, ride under a deck, drop off an edge, or take a ramp up: two in the centre strip launch you outward onto the decks, two at the edges launch you inward.', [r('aggressor', 2, 0.82), r('container', 2, 0.8)], ['two-level'], { half: 72, speed: 27, pillars: 0 }, 'classic-grid'),
  race('Downtown Loop', 'A digital town at night: right-angle street corners round the blocks, towers close on both sides and sky-bridges overhead. Brake late, turn in hard, and keep the wall for the junctions.', 6, 0.88, ['lightwalls', 'discs'], { laps: 3, width: 14, town: 105, hazards: 4, pads: 5, passPlace: 3, hills: 1.5, hillCount: 2, bank: 0.05, canyons: 5 }, 'metropolis', ['cycle:monolith']),
  combat('Overpass', 'Two levels with discs live: a rider on a deck can throw down its line at riders on the same deck, and a wall only stops riders on its own level. Use the decks to break line, and the ramps to change level behind a rival.', [r('aggressor', 2, 0.86), r('container', 2, 0.84), r('opportunist', 1, 0.84)], ['two-level', 'discs'], { half: 74, speed: 28, pillars: 0 }, 'core-reactor'),
  race('Neon Blocks', 'A second town, tighter: narrow streets, short blocks and a junction every few seconds, with a storm rolling through. Every corner is a chance to pass, and to be passed.', 6, 0.9, ['lightwalls', 'discs', 'storm', 'aggressive'], { laps: 3, width: 13, town: 92, hazards: 4, pads: 4, passPlace: 3, hills: 2, hillCount: 3, bank: 0.04, canyons: 6 }, 'neon-circuit'),
  combat('Skyline Duel', 'The champion, on two levels, with jump ramps round the centre and power-ups on the floor. It changes level to cut you off: watch where it lands.', [r('champion', 1, 0.97), r('container', 2, 0.86), r('aggressor', 1, 0.86)], ['two-level', 'power-ups'], { half: 76, speed: 29, pillars: 0 }, 'championship'),
  race('Grid City Grand Prix', 'City elimination through the whole city, block by block, under air cover. The interceptor drops barriers at the junctions; the last rider at each cut is gone.', 7, 0.95, ['lightwalls', 'discs', 'interceptor', 'aggressive'], { format: 'elimination', laps: 4, width: 14, town: 115, hazards: 5, pads: 6, hills: 2, hillCount: 3, bank: 0.05, canyons: 6 }, 'metropolis'),
  duel('Reading the Grid', 'classic-grid', 'ramps power-ups', 'Change your turning pattern. Champions anticipate repeated turns.'),
  run('High Road', 'skyway', 'circuit', 'vault', 'Boost through a gold gate to jump the next stretch and clear low obstacles.', ['cycle:agile']),
  duel('Holding Pattern', 'data-tunnel', 'survival ion-lanes', 'Ride the ion lanes to outrun the hunters.'),
  run('Intercept Course', 'outlands', 'pursuit', 'discs', 'Stall the runner and catch up before the line.'),
  duel('Strata', 'fractured-grid', 'two-level discs', 'Use the lower route to break a line of fire.'),
  run('Viaduct', 'skyway', 'sprint', 'vault sweepers', 'Choose the airborne shortcut or time a pass between the sweepers.'),

  duel('Pressure Vessel', 'core-reactor', 'shrink power-ups discs', 'Save the middle lane for the closing boundary.', ['ability:capacitor']),
  run('Conservation', 'metropolis', 'circuit', 'town discs', 'Brake at the junctions. The capacitor recovers boost while coasting.'),
  duel('Sky Trap', 'championship', 'decks ramps survival', 'Hold the central platform or drop to the grid when surrounded.'),
  run('Stratosphere', 'skyway', 'timetrial', 'vault spans gusts', 'Three long spans in a crosswind. It moves you in the air too, so line up early and leave the edge upwind.'),
  duel('Open Season', 'outlands', 'anomaly ion-lanes power-ups', 'Watch the pillar warnings and leave yourself an exit.'),
  run('Last Exit', 'neon-circuit', 'elimination', 'vault aggressive', 'Avoid last place at each cut. The final pair race to the line.'),

  duel('Dead Reckoning', 'classic-grid', 'collapse discs ramps', 'Use the ramps to escape falling sectors.'),
  run('Razor Ridge', 'outlands', 'gauntlet', 'sweepers crumble', 'The ridge is coming apart. Slabs that shake on one lap are holes on the next, so learn the road as you lose it.'),
  duel('Pincer', 'data-tunnel', 'two-level survival power-ups', 'Switch levels when the champions converge.'),
  run('The Long Way', 'championship', 'circuit', 'endurance storm discs', 'Five laps. Draft on the straights and keep a boost for the final climb.', ['cycle:wraith']),
  duel('Blind Corner', 'fractured-grid', 'anomaly discs shrink', 'Draw the pack into the rising pillars.'),
  run('Freight Line', 'metropolis', 'pursuit', 'town discs haulers', 'The runner is hiding in downtown freight. Draft a hauler, then cut inside it at the junction.'),

  duel('Aftershock', 'core-reactor', 'collapse survival ion-lanes', 'Keep moving between the surviving lanes.'),
  run('Cloudbreak', 'skyway', 'sprint', 'vault interceptor discs', 'The interceptor tracks the leader. Spend your boost at a gate.'),
  duel('Double Bind', 'championship', 'two-level discs power-ups', 'Stock a power on the lower level and strike from above.'),
  run('Red Meridian', 'red-sector', 'circuit', 'series phase-road vault', 'Two stages on blinking road. Half the lane is light panels: ride them while they are solid, or fly the lot at a gate. Average a podium score.'),
  duel('Cascade', 'outlands', 'decks ramps anomaly discs', 'Cut a wall over the ramps, then change elevation.'),
  run('Night Shift', 'metropolis', 'elimination', 'town storm aggressive discs', 'Avoid the cut on wet corners between the towers.'),

  duel('Ignition Well', 'core-reactor', 'shrink ion-lanes survival discs', 'Avoid the boundary and keep a line open for a late turn.'),
  run('Terminal Speed', 'neon-circuit', 'timetrial', 'bores haulers', 'Flat out through four bores with freight in them. Tuck in behind a hauler, let the draft build, and slingshot past before the mouth.'),
  duel('Deep Cut', 'fractured-grid', 'collapse shrink ramps power-ups', 'The safe area closes from the edges and breaks apart inside.'),
  run('Running Target', 'red-sector', 'pursuit', 'vault discs storm', 'Choose between firing down the lane and taking the high route.'),
  duel('Counterweight', 'championship', 'two-level power-ups ion-lanes discs', 'Draw a champion toward the outside ramp and reverse the trap.'),
  run('Black Diamond', 'outlands', 'gauntlet', 'vault phase-road gusts', 'Panels blink out on one side while the wind pushes you to the other. Wait for the lull, then commit.', ['cycle:flynn']),

  duel('Lockstep', 'data-tunnel', 'anomaly survival discs power-ups', 'Hold your line until the last moment to bait a turn.'),
  run('Long Exposure', 'metropolis', 'circuit', 'town endurance aggressive discs', 'Five laps through tight blocks. Keep a reserve for the junctions.'),
  duel('Event Horizon', 'core-reactor', 'shrink decks ramps discs', 'Leave the deck before the boundary catches you.'),
  run('Double Vision', 'skyway', 'elimination', 'vault interceptor phase-road', 'Barriers from above, blinking road below. The leader draws the interceptor, so choose when to lead.'),
  duel('Lost Signal', 'outlands', 'collapse ion-lanes survival ramps discs', 'Jump out of closing lanes before they disappear.'),
  run('Orbital Cup', 'championship', 'circuit', 'vault series discs aggressive', 'Three stages. Bank podium points before the hardest course.'),

  duel('Vanishing Point', 'fractured-grid', 'shrink collapse power-ups discs ramps', 'Take the first safe opening before the arena fractures.'),
  run('Shadow Chase', 'red-sector', 'pursuit', 'spans crumble discs', 'The champion takes the short line over failing slabs and wide gaps. Follow close, or lose the road it used.'),
  duel('Thin Air', 'championship', 'two-level survival discs power-ups', 'Keep changing levels as the pack reads your turns.'),
  run('No Reserves', 'outlands', 'circuit', 'vault endurance storm interceptor', 'Endure five laps under air cover. Lead only when you can defend.'),
  duel('Crown Lattice', 'championship', 'two-level shrink discs power-ups ion-lanes', 'Beat the final pack across two levels as the boundary closes.'),
  run('Zenith Grand Prix', 'championship', 'elimination', 'vault aggressive discs interceptor haulers', 'Freight on the road and an interceptor over it. Survive every cut across the elevated circuit and reach the finish.', ['trail:zenith']),

  // ---------------------------------------------------------------- Beyond the Zenith: six new regions, 85-120
  duel('Slag Gate', 'ember-foundry', 'portals discs power-ups', 'Ride through a lit gate to leave by its twin, still facing the same way. Your wall breaks at the gate.'),
  run('Smelter Run', 'ember-foundry', 'circuit', 'vault phase-road discs', 'Solid light panels fill half the road, then drop. Take the open side or wait for the blink.'),
  duel('Crucible', 'ember-foundry', 'seekers ramps discs', 'Seeker mines hunt the nearest machine. Lead one into a wall, or into a rival.'),
  run('Pour Line', 'ember-foundry', 'sprint', 'vault haulers', 'Slow freighters hold a lane each. Read the gap early and tuck in behind one for the draft.'),
  duel('Clean Sweep', 'ember-foundry', 'grid-wipe two-level discs', 'Every wall in the arena clears on the pulse. Build your trap to close before the count ends.'),
  run('Foundry Grand Prix', 'ember-foundry', 'elimination', 'vault haulers phase-road aggressive discs', 'Freight and phase panels on one course. Last place goes at every cut.', ['cycle:halberd']),

  duel('White Silence', 'glacier', 'portals ion-lanes survival', 'Use the gates to break a chase. Hunters follow you through.'),
  run('Icefall', 'glacier', 'timetrial', 'vault phase-road', 'The panels run on a fixed clock. Learn the beat and carry speed through it.'),
  duel('Cold Pursuit', 'glacier', 'seekers shrink discs', 'Less room every second and mines inside it.'),
  run('Black Ice', 'glacier', 'pursuit', 'vault gusts discs', 'Crosswind on a road that keeps losing slabs. Steer into it, stay in the draft, then throw in the lull.'),
  duel('Shear', 'glacier', 'grid-wipe collapse power-ups discs', 'Walls clear and the floor falls. Hold open ground when the count reaches zero.'),
  run('Whiteout', 'glacier', 'gauntlet', 'vault sweepers phase-road storm', 'A crowded road in poor light. Keep your integrity and pick one line.'),

  duel('Undertow', 'abyss', 'portals seekers discs', 'Mines ride the gates too. Watch both ends before you cross.'),
  run('Trench Line', 'abyss', 'circuit', 'vault bores haulers discs', 'Four tunnels with freight inside. Choose a lane before the mouth.'),
  duel('Pressure Drop', 'abyss', 'grid-wipe shrink ramps discs', 'Fly the last wall before the pulse clears the rest.'),
  run('Lantern Road', 'abyss', 'elimination', 'vault bores phase-road discs', 'Panels blink inside the bores. Do not follow the rider ahead blindly.'),
  duel('Leviathan', 'abyss', 'two-level portals survival discs', 'Gates on the grid, decks above. Keep a route open on both.'),
  run('Deep Endurance', 'abyss', 'circuit', 'vault endurance bores haulers aggressive', 'Five laps underground. Save a boost for the exits.', ['cycle:solstice']),

  duel('Perihelion', 'helios', 'grid-wipe ion-lanes discs power-ups', 'Bank boost on the lanes and spend it as the walls clear.'),
  run('Corona Sprint', 'helios', 'sprint', 'vault spans haulers phase-road', 'Long spans over open space. The breaks in the road are wider here, so arrive with speed.'),
  duel('Solar Wind', 'helios', 'seekers ramps survival power-ups', 'A mine cannot follow you over a wall. Jump to lose one, or shock a mine at close range and it dies with the pulse.'),
  run('Collector Row', 'helios', 'pursuit', 'vault spans phase-road discs', 'Catch the champion on the panels, where the road is half as wide.'),
  duel('Eclipse Court', 'helios', 'decks ramps seekers grid-wipe', 'Take the deck when a mine locks on. It cannot climb.'),
  run('Solar Series', 'helios', 'circuit', 'vault series spans haulers discs', 'Three stages over the array. Bank podium points in the first two.'),

  duel('Iron Verdict', 'crimson-dominion', 'portals shrink discs seekers', 'The boundary closes on the gates. Leave them before it arrives.'),
  run('Red Mile', 'crimson-dominion', 'circuit', 'vault haulers sweepers interceptor discs', 'Freight below, interceptor above. Do not lead into the second gap.'),
  duel('No Quarter', 'crimson-dominion', 'two-level grid-wipe discs power-ups', 'Champions change level before the pulse. Follow them.'),
  run('Curfew', 'crimson-dominion', 'elimination', 'town haulers phase-road aggressive discs', 'Street corners, freight and panels. Brake late and stay off the wall.'),
  duel('Last Warrant', 'crimson-dominion', 'seekers collapse ramps discs survival', 'Three mines, a failing floor and the pack behind you.'),
  run('Dominion Run', 'crimson-dominion', 'gauntlet', 'vault sweepers haulers phase-road storm', 'Every road hazard on one course. Finish with something left.'),

  duel('Edge of Light', 'event-horizon', 'portals grid-wipe seekers discs', 'Gates, mines and the pulse together. Keep your turns short.'),
  run('Spiral Road', 'event-horizon', 'timetrial', 'vault spans phase-road haulers', 'Chain the gates to fly the freight and beat par.'),
  duel('Fold', 'event-horizon', 'two-level portals shrink discs power-ups', 'Two levels linked by gates. Lose the pack on one and trap it on the other.'),
  run('Singularity Cup', 'event-horizon', 'circuit', 'vault series bores haulers phase-road discs', 'Three stages. The last is the longest road in the ladder.'),
  duel('Final Lattice', 'event-horizon', 'two-level shrink seekers grid-wipe discs', 'Every rider here is a champion. Survive the pulse, then strike first.'),
  run('The Infinite Mile', 'event-horizon', 'elimination', 'vault bores spans haulers phase-road interceptor aggressive discs', 'The last race. Cuts, freight, panels, bores and the widest gaps on the grid.', ['trail:singularity']),

  // ---------------------------------------------------------------- The far regions, 121-144
  duel('Red Light District', 'monsoon', 'portals ion-lanes discs', 'Wet floors, bright gates. Leave by the twin before the pack reads the sign.'),
  run('Rainline', 'monsoon', 'circuit', 'vault phase-road storm discs', 'Rain on the visor and panels that blink in it. Trust the count, not your eyes.'),
  duel('Blackout', 'monsoon', 'grid-wipe seekers power-ups', 'Every sign goes dark on the pulse, and every wall with it. Be moving when they come back.'),
  run('Night Courier', 'monsoon', 'pursuit', 'town discs haulers', 'One runner, wet streets and late freight. Cut the corners it cannot.'),
  duel('Rooftops', 'monsoon', 'decks ramps discs seekers', 'The mines own the street. Take the roofs and drop your walls from above.'),
  run('Monsoon Grand Prix', 'monsoon', 'elimination', 'vault bores sweepers aggressive discs', 'Flooded tunnels, sweepers at the mouth. Last place goes at every cut.', ['trail:monsoon']),

  duel('Root Maze', 'canopy', 'collapse ion-lanes power-ups discs', 'The forest floor gives way in rings. Ride the lit roots and keep to the middle.'),
  run('Lightfall', 'canopy', 'sprint', 'vault spans haulers', 'A long drop through the branches. Every gap is wider than it looks.'),
  duel('Fireflies', 'canopy', 'seekers survival portals', 'Small lights that follow you. Take a gate and they take the next.'),
  run('Canopy Run', 'canopy', 'timetrial', 'vault spans sweepers', 'No rivals, only the clock and the high road.'),
  duel('Overgrowth', 'canopy', 'two-level shrink ramps discs', 'The ground closes in, the branches do not. Know when to climb.'),
  run('Heartwood Series', 'canopy', 'circuit', 'vault series spans phase-road discs', 'Three stages, each deeper in. Win early and coast the roots.', ['trail:canopy']),

  duel('Counterweight', 'chronoworks', 'grid-wipe ramps discs power-ups', 'The clock strikes, the walls clear. Be in the air when it does.'),
  run('Second Hand', 'chronoworks', 'circuit', 'vault sweepers phase-road discs', 'Arms sweep and panels turn on one clock. Learn a lap and ride the next one flat out.'),
  duel('Clockwork Hunt', 'chronoworks', 'seekers portals shrink', 'Mines, gates and a closing ring, all to the same beat.'),
  run('Iron Schedule', 'chronoworks', 'gauntlet', 'vault haulers bores sweepers', 'Freight runs to the minute. So must you.'),
  duel('Tension Wheel', 'chronoworks', 'two-level collapse discs seekers', 'The lower ring drops out tooth by tooth. The upper one is crowded.'),
  run('Twelve Bells', 'chronoworks', 'circuit', 'vault endurance haulers phase-road aggressive', 'Five laps under the great wheel. Save a boost for the last bell.', ['skin:chrono']),

  duel('House Rules', 'midnight-carnival', 'power-ups ramps portals discs', 'Everything on the floor is a prize or a trick. Take the prizes.'),
  run('Ghost Coaster', 'midnight-carnival', 'sprint', 'vault bores spans discs', 'Through the mountain, over the drop, no brakes. Hold on.'),
  duel('Wheel of Fortune', 'midnight-carnival', 'grid-wipe portals survival ion-lanes', 'Round and round until the pulse stops it. Outlast the crowd.'),
  run('Parade Route', 'midnight-carnival', 'elimination', 'town haulers sweepers discs', 'Floats in the street and one place fewer every lap.'),
  duel('Last Ride', 'midnight-carnival', 'decks shrink seekers discs power-ups', 'A field of champions, one ring, and it is closing time.'),
  run('The Grand Finale', 'midnight-carnival', 'circuit', 'vault series spans bores haulers phase-road interceptor aggressive discs', 'Three stages and every trick in the show. Take a bow.', ['cycle:carousel']),
];
export const COMBAT_TIERS = CYCLE_TIERS.filter((t) => t.mode === 'cycle-combat');
export const RACE_TIERS = CYCLE_TIERS.filter((t) => t.mode === 'cycle-race');

// Sectors of three duels and three races. Each course also receives a unique seed. Rival skill, field size and arena
// speed stop growing after the seventh sector: past tier 84 the challenge comes from new rules, not bigger numbers.
function duel(name: string, env: string, rules: string, brief: string, unlocks: string[] = []) {
  const k = (n - 42) / 2, sector = Math.min(6, Math.floor(k / 3)), skill = 0.78 + sector * 0.026;
  const mods = ['adaptive', 'close-call', ...rules.split(' ')];
  const seconds = mods.includes('survival') ? 25 + sector * 4 : 0;
  const enemies = [r('champion', sector >= 4 ? 2 : 1, skill + 0.05),
    r(k % 2 ? 'container' : 'aggressor', 2, skill),
    r(k % 3 ? 'opportunist' : 'evader', sector >= 2 ? 2 : 1, skill)];
  return combat(name, seconds ? `Survive ${seconds}s or clear the field. ${brief}` : brief, enemies, mods,
    { half: 74 + (k % 4) * 3, speed: 26 + sector * 0.6, seconds }, env, unlocks);
}

function run(name: string, env: string, format: string, rules: string, brief: string, unlocks: string[] = []) {
  const k = (n - 43) / 2, sector = Math.min(6, Math.floor(k / 3)), late = n >= 85, span = Math.min(k, 21);
  const mods = ['elite', 'clean-run', ...rules.split(' ')], town = mods.includes('town'), solo = ['gauntlet', 'timetrial'].includes(format);
  const rivals = solo ? 0 : format === 'pursuit' ? 1 : 4 + Math.floor(sector / 2);
  if (mods.includes('vault')) mods.push('charge-gates', 'charge-gates-4');
  if (!solo) mods.push('lightwalls');
  return race(name, brief, rivals, late ? 0.82 : 0.76 + sector * 0.028, mods, {
    // Course variants selected during the Apprentice playthrough.
    seed: 1000 + (n + 1) * 37 + ([48, 62, 82, 132].includes(n + 1) ? 1 : 0),
    format, laps: mods.includes('endurance') ? 5 : format === 'elimination' ? 4 : format === 'sprint' ? 1 : 2 + k % 2,
    stages: mods.includes('series') ? (sector < 4 ? 2 : 3) : 1,
    width: 16 - k % 3, radius: 186 + 4 * (k % 8), length: 1900 + span * 32,
    town: town ? 102 + span : 0, lobes: 2 + k % 3, depth: 0.28 + 0.012 * sector,
    hills: town ? 2 : 7 + k % 6, hillCount: town ? 2 : 3 + k % 2, bank: town ? 0.04 : 0.105,
    bridges: town ? 0 : mods.includes('spans') ? 3 : 2, tunnels: town ? 0 : mods.includes('bores') ? 4 : late ? 2 : 1, canyons: town ? 5 : 1,
    hazards: format === 'gauntlet' ? 12 : 3 + Math.floor(sector / 2), pads: 5 + k % 3,
  }, env, unlocks);
}
