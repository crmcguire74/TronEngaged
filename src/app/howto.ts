import type { App } from './app';
import type { Item, Screen } from '../ui/menu';
import type { TierDefinition } from '../progression/types';
import { autoJumps, floorFor, layoutFor } from '../progression/build';
import { FLOOR_NOTE, SHIFT } from '../games/cycles/floors';
import { LAYOUT_NAME, LAYOUT_NOTE } from '../games/cycles/layouts';

type Row = [string, string];
/**
 * "How to play" for a tier: the goal, how it is won and lost, the controls for the device in the player's hands, and
 * what this tier's modifiers mean. One source for the briefing, the pause menu and the home screen.
 */
export function howToScreen(app: App, tier: TierDefinition): Screen {
  const dev = app.xr.presenting ? 'xr' : app.input.lastPad ? 'pad' : 'kbm', L = app.xr.labels, mode = tier.mode, has = (m: string) => tier.modifiers.includes(m);
  const pick = (kbm: string, pad: string, xr: string) => (dev === 'xr' ? xr : dev === 'pad' ? pad : kbm);
  let goal = '', win = '', lose = ''; const controls: Row[] = [], know: Row[] = [];
  if (mode !== 'discs' && tier.id>=3 && app.store.data.settings.difficulty!=='apprentice')
    know.push(['Moving gates','Green restores boost. Cross the gold strip for full boost and, in disc events, a guard against the next disc.']);
  if (has('warden')) know.push(['Warden','Hit the second drone with the gold crown to stun active rivals for 1.6 seconds and steal a rail shot.']);
  if (mode !== 'discs') {
    controls.push(['On foot: run / dodge', pick('W A S D / Space, mouse to look', 'Left stick / A, right stick to look', `${L.move} / ${L.jump}, look with your head`)]);
    know.push(['Thrown off', mode === 'cycle-combat' ? 'Any wall you hit derezzes you. A rival\'s disc knocks you off instead: run back to the light beam over your cycle.' : 'A rival\'s disc always costs you speed, and sometimes throws you clear. If it does, run back to the light beam over your cycle and you are off again. You are never thrown by two discs running.'],
      ['Bikes while on foot', 'Roll as one reaches you and you vault it, with boost for the trick. The first hit knocks you flat. Get hit again and you derez.']);
  }
  if (has('gunship')) know.push(['Gunship', 'Red lanes light up ahead, then the beams come down them. One lane is always dark: be in it for a boost refill.']);
  if (has('slalom')) know.push(['Slalom','Pass between the cyan posts on the road. Three in a row grant four seconds of free boost. Missing or jumping over one resets the chain.']);
  if (has('breach')) know.push(['Breach','A disc breaks an orange pillar and refills your boost. Keep the pillar as cover or break it to open a lane.']);
  if (has('siege')) know.push(['Siege', 'The drone marks a circle on your deck and counts down. Only the blast at zero hurts: step out of the circle, hold your shield, or shoot the drone first. Your next shot cuts through guards, enemies and breakable cover.']);
  if (has('fins')) know.push(['Fins','The red panels rise and fall in opposite directions. Bank off them or wait for a gap.']);
  if (has('hit-chain')) know.push(['Hit chain', 'Every third combo hit amplifies your next throw for four seconds.']);
  if (has('close-call')) know.push(['Close calls', 'Turn twice within two metres of a wall in ten seconds to earn a phase charge. Use it to pass through trails.']);
  if (has('clean-run')) know.push(['Clean sector', 'Reach a checkpoint without scraping a rail or taking a hazard hit to shorten power cooldowns.']);
  if (has('adaptive')) know.push(['Adaptive rivals', mode === 'discs' ? 'Frequent shielding encourages bank shots. Mix in dodges.' : 'Champions anticipate your preferred turn. Alternate directions.']);
  if (has('counterflow')) know.push(['Counterflow', 'Parry and throw within three seconds to amplify the next shot.']);
  if (has('rebound')) know.push(['Rebound', 'Dodge through an incoming disc for 10 shield and a faster second dash.']);
  if (has('capacitor')) know.push(['Capacitor', 'Your reserve recharges faster whenever boost is off.']);
  if (has('vault')) know.push(['Vault', 'Boost through a gold hoop at speed to fly over walls, storm cells and hazards for 1.4 seconds. Keep steering.']);
  if (mode === 'discs') {
    goal = 'Hit every rival with your disc until they break apart.'; win = 'All rivals (and every wave) defeated.'; lose = 'Your integrity reaches zero, or you run out of platforms.';
    controls.push(
      ['Move', pick('W A S D', 'Left stick', L.move)],
      ['Throw', pick('Aim with the mouse, hold then release left click', 'Aim right stick, hold then release RT', `Close your ${L.throwHand} hand (trigger or grip), swing or point, open it`)],
      ['Shield / parry', pick('Hold right click; raise it just before impact to parry', 'Hold LT; raise it late to parry', `Hold the ${L.shieldHand} trigger; the shield is on that forearm and blocks where it faces`)],
      ['Hop to another platform', pick('Space while moving toward it', 'A while pushing toward it', `Look at it and press ${L.jump}`)],
      ['Dodge', pick('Shift', 'B', L.dodge)], ['Recall your discs', pick('R', 'RB', `Close your empty ${L.throwHand} hand`)]);
    know.push(['Shields', 'Nobody can shield while winding up a throw or for a moment after one. That is when to strike.'], ['Discs', 'They bounce off walls, panels and platforms and come back to you.']);
    if (has('collapsing') || tier.params.collapseLater) know.push(['Flashing red platform', 'It cracks and shakes first: that is your chance to hop off. Then it drops, and you go down with it.']);
    if (has('storm')) know.push(['Crosswind', 'Arrows and a horn call the gust. Lean into it or raise your shield to hold your ground. Every disc in the air bends downwind, yours too, so aim upwind.']);
    if (has('topple')) know.push(['Falling tower', 'The tower slams into the city again and again. Jump just before it lands. Rivals who stay on their feet are stunned: that is your opening.']);
    if (has('orbit')) know.push(['Zero gravity', 'When the station cuts its gravity, you slide and your jumps hang. Rivals cannot raise a shield until it comes back: throw everything. Raise your own shield to grip the deck.']);
    if (has('foundry')) know.push(['Furnace vents', 'Each deck has three lanes. When they light up, two are about to fire and the blue one is cold. Stand in it. Rivals who get caught are stunned.']);
    if (has('monoliths')) know.push(['Towers', 'Hit a tower behind your rivals with a disc and it falls on the nearest one. The tower on your side falls too: a red strip shows where, so step out of it.']);
    if (has('roam')) know.push(['Collapse', 'One street on every route is cracked. When it shakes, run for the blue line and dash: outrun it for a bonus and a full shield. Or step back behind the gate and wait for the bridge. If it takes you, you drop into the next district unhurt.']);
    if (has('express')) know.push(['Express', 'You are on the roof of a moving train, and the horn means something is coming down the line. A striped beam at shin height: jump as it reaches you, twice if there are two. A tall gate covers half the deck: step into the half that lights up blue.']);
    if (has('armory')) know.push(['Weapon drops', 'Glowing pods land on your decks. Walk into one and that weapon replaces the disc in your hand for a few throws: javelin (4, goes through shields), trident (3, throws three blades), cleaver (3, heavy hit, cuts cover), storm coil (3, lightning jumps to the next rival), meteor maul (2, a blast that throws everyone near it), vortex (2, drags rivals together and drops their shields). The count is on your display. Then your discs come back.']);
    if (has('roam')) know.push(['Light staff', `Walk over the rack to take it. It stays in your hand for 12 charges and dims as it drains. ${pick('Left click', 'RT', 'Swing your hand')} to strike and to bat discs back: a hit costs 1, a miss costs nothing. ${pick('Hold left click and let go', 'Hold RT and let go', 'Hold the trigger, then swing')} to throw a blade of light for 2. ${pick('Q', 'Y', 'Tap ' + L.menu)} swaps with your discs.`], ['They fight back', 'Get close and the nearest rival drops its throw and comes at you. A ring closes on it before it swings: block as it closes to stagger it, dodge, or step back, then hit it while it recovers.'], ['Duelist', 'The rival at the end of the route carries a staff too. Block late to parry, then hit it just after it swings.']);
    if (has('roam')) know.push(['Staff moves', pick('R throws the staff and it returns. Jump then click: ground slam. Dodge then click: spin. Shield up and click: thrust, which goes through shields.', 'RB throws the staff and it returns. Jump then RT: ground slam. Dodge then RT: spin. Shield up and RT: thrust, which goes through shields.', `Hold the grip, swing and let go to throw the staff; it returns. ${L.jump} then swing: ground slam. ${L.dodge} then swing: spin. Stab forward: thrust, which goes through shields.`)]);
    if (has('energy-surge')) know.push(['Yellow pulsing platform', 'A surge is coming. Jump as it fires.']);
    if (has('icehouse') || has('skybridge')) know.push(['Blue targets','Hit a blue circle on your first bounce to guide the disc toward a rival. The path from the circle must be clear.']);
    if (has('homing')) know.push(['Pink discs', 'They track you. Dodge late or put a barrier between you.']);
    if (has('interference')) know.push(['Violet platform ring', 'Hops are jammed. Defeat the Disruptor first.']);
    if (has('midwall')) know.push(['Centre barrier', 'There is no direct line. Bank your disc off the angled panels or the chamber walls.']);
    if (has('amp')) know.push(['Gold rings', 'Throw through one and your disc speeds up and hits much harder. Rival discs that pass through are amplified too.']);
    const foes = [tier.enemies, ...(tier.waves ?? [])].flat().map((e) => e.type), foe = (...k: string[]) => foes.some((t) => k.includes(t));
    if (has('focus')) know.push(['Focus', `Parries, close dodges and hits fill the meter. When it is full, ${pick('press R with every disc in hand', 'press RB with every disc in hand', 'hold the shield up and squeeze your empty hand')}: rivals, discs and shells slow down for three seconds and you do not.`]);
    if (has('nova')) know.push(['Nova', 'A parry clears every shell, tether and side shard near you and staggers rivals in the middle of a throw.']);
    if (foe('bombard', 'boss-marshal', 'boss-chorus', 'boss-helion', 'boss-meridian', 'boss-ringmaster')) know.push(['Shells', 'A ring on your deck marks the landing. Leave it, and stay off the fire it leaves behind. Hitting the shell in the air scores and fills Focus.']);
    if (foe('weaver', 'boss-loom', 'boss-helion', 'boss-undertide', 'boss-ringmaster')) know.push(['Tethers', 'A beam between two weights skims your deck. Jump it, or cut the beam with a disc.']);
    if (foe('hive', 'boss-loom', 'boss-chorus', 'boss-undertide', 'boss-verdance')) know.push(['Swarm', 'Three small seekers at once. Put cover between you or dodge across their path.']);
    if (foe('flicker', 'boss-mirage', 'boss-ringmaster')) know.push(['Blink', 'Light gathers on the deck where it will reappear. Throw there.']);
    if (foe('bastion', 'boss-keystone', 'boss-verdance')) know.push(['Bastion', 'While it stands, its allies take less than half damage. Red lines lead back to it.']);
    if (has('pulsar')) know.push(['Pendulum', 'A blade of light swings across your side at knee height. Jump as it reaches you.']);
    if (has('carousel')) know.push(['Carousel', 'The rival decks turn about a hub. Lead the throw.']);
    know.push(['Taking a hit', 'You hear the impact and a grunt, the screen edge flashes toward the thrower and the disc is shown striking you. Falling off a deck is a different death: a long fall, and a scream.']);
    if (has('rally')) know.push(['Rally', 'Every hit and parry makes your throws faster and harder, up to 1.6×. The meter resets when you are hit.']);
    if (has('pickups')) know.push(['Power nodes', 'Glowing nodes appear on your other decks. Hop over and walk into one: Split adds two side shards, Pierce goes through shields, Mend heals you.']);
    if (has('core')) know.push(['Rival core', 'A spinning core guards the back of the rival side. Thread a disc through the gap in its shell six times and every rival goes down with it.']);
    if (has('cutter')) know.push(['Cutter beams', 'Rival discs drag a blade of light. Crossing it cuts you. Shields do not stop it: move, dodge or hop.']);
    if (has('open-floor')) know.push(['Open floor', 'One wide deck a side and no hopping. Strafe to read the throws.']);
    if (has('roam')) know.push(['Open Grid', 'No decks: one floor shared with the rivals, full of solid cover. Walk anywhere, use the pillars to break line of sight, flank, and be the last one standing. Bodies block each other, so do not let two of them corner you.']);
    if (has('maze')) know.push(['Techno maze', 'Pillars break up the floor and rivals hide behind them. Bank throws off the pillars, and use them as cover yourself.']);
  } else if (mode === 'cycle-combat') {
    goal = 'Be the last rider running. Every cycle leaves a solid light wall behind it.'; win = 'Every rival has crashed.'; lose = 'You hit a light wall, the arena boundary, an obstacle or a rival head-on.';
    if (has('survival')) { goal = `Stay alive for ${tier.params.seconds} seconds.`; win = 'Reach the timer or clear every rival first.'; }
    controls.push(['Turn 90°', pick('A / D or ← →', 'Left stick or d-pad ◄ ►', 'Flick either stick ◄ ►')], ['Faster', pick('W', 'RT', 'Any trigger or grip')], ['Slower', pick('S', 'LT', `Pull the ${L.move.toLowerCase()} back`)],
      ['Super speed', pick('Shift', 'A', L.surge)], ['Use a collected power', pick('E', 'B', L.ability)], ['Cockpit / chase view', pick('C', 'RB', L.view)]);
    know.push(['Trapping', 'Cut across a rival so their only way forward is your wall.'], ['Boost reserve', 'Refills slowly, faster when you ride close alongside a wall.'], ['The map', 'Shows every wall and rider from above. Move or hide it under Settings.']);
    if (has('bounty')) { goal = 'One rider carries the core, lit gold on the grid and on your map. Derez it to win on the spot.'; win = 'The gold courier crashes, or every rival does.'; know.unshift(['The courier', 'It runs from you, and the others guard it. Do not chase its tail: get ahead and close a wall across its line.']); }
    const floor = floorFor(tier); if (floor !== 'open') know.push(['This floor', FLOOR_NOTE[floor] + (floor === 'shift' ? ` They trade places every ${SHIFT.every} seconds, with ${SHIFT.warn} seconds of warning.` : '')]);
    if (has('shrink')) know.push(['Closing boundary', 'The edge of the floor falls away, row by row. Keep space in the middle.']);
    if (has('collapse')) know.push(['Floor pits', 'Tiles glow and shake, then drop. Riding into the hole counts as a crash.']);
    if (has('freight')) know.push(['Freight line', 'The rails across the arena are safe until the horn. Then you have about four seconds. The train derezzes any rider it meets and cuts every wall on the line. Cross close in front of it for a full boost.']);
    if (has('power-ups')) know.push(['Leap', 'The green power jumps you over a light wall. Save it for a trap. It does not clear pillars.']);
    if (has('ion-lanes')) know.push(['Gold ion lanes', 'Ride along one (not across) for extra speed and a fast boost refill. Rivals get it too.']);
    if (has('discs')) { controls.push(['Throw a disc', pick('Q', 'Y', `Tap ${L.menu} or reach back with your ${L.throwHand} hand, grip and release`)]); know.push(['Discs', 'Your disc flies straight down your line and crashes the first rider it reaches. Walls stop discs, so a wall is also a shield. An alarm sounds when a rival disc is on your line: turn off it. Wall ride for 18 m without a break to cut three seconds off your disc cooldown.']); }
    if (has('ramps') || has('decks')) know.push(['Jump ramps', 'Ride up a ramp to fly over walls. Gold boost arrows before a ramp throw you faster and further. Your wall has a gap where you flew.']);
    if (has('two-level')) know.push(['Two levels', 'A raised deck runs down each side, with the grid beneath and between them. Ride on either level or under a deck. Ramps in the centre strip launch you outward onto a deck, ramps at the edges launch you inward. Walls only stop riders on their own level; ride off an edge to drop back down.']);
    if (has('portals')) know.push(['Paired gates', 'Ride into a gate and you leave by its twin on the same heading, airborne for a moment. Twins share a colour.']);
    if (has('grid-wipe')) know.push(['Grid pulse', 'Every 16 seconds a pulse erases all walls. The floor warns three seconds ahead. Plan the trap for just after it.']);
    if (has('seekers')) know.push(['Hunting mines', 'They chase the nearest rider and stall whoever they touch. They die on any wall, so lead one into yours, or into a rival.']);
    if (has('decks')) know.push(['Raised deck', 'Jump onto the deck from an inward ramp. Walls on the deck and on the grid never touch. Ride off the edge and you drop back to the grid.']);
  } else {
    const f = String(tier.params.format ?? 'circuit');
    goal = f === 'timetrial' ? 'Beat the par time.' : f === 'pursuit' ? 'Catch the runner ahead before it finishes.' : f === 'gauntlet' ? 'Reach the finish with integrity left.' : f === 'elimination' ? 'Do not be last when the timer cuts a rider.' : `Finish in the top ${tier.params.passPlace ?? 3}.`;
    win = 'Meet the goal above when you cross the line.'; lose = f === 'elimination' ? 'You are cut in last place.' : 'You finish outside the target, or run out of time or integrity.';
    controls.push(['Steer', pick('A / D', 'Left stick', 'Either stick')], ['Throttle', pick('W', 'RT', 'Any trigger or grip')], ['Brake / drift', pick('S (with steering to drift)', 'LT (with steering to drift)', `Pull the ${L.move.toLowerCase()} back (with steering to drift)`)],
      ['Super speed', pick('Shift', 'A', L.surge)], ['Light wall', pick('E', 'B', L.ability)], ['Cockpit / chase view', pick('C', 'RB', L.view)]);
    if (f !== 'timetrial' && f !== 'gauntlet') know.push(['Light wall', 'Lays a wall behind you for two seconds. Anyone who rides into a light wall, you included, breaks up into light and is rebuilt on the road a few seconds later, behind the pack. The dash shows when yours is on, ready or charging.'], ['Ramming', 'Ride alongside a rival and steer into it. A firm lean, a side swipe or super speed shoves it across the road; shoved into a rail, it is derezzed. Rivals can ram you too, but need a harder hit.']);
    const layout = layoutFor(tier); if (!Number(tier.params.town)) know.unshift([`Course: ${LAYOUT_NAME[layout].toLowerCase()}`, LAYOUT_NOTE[layout]]);
    if (has('rush')) { goal = 'Reach every gate before the clock runs out. ' + goal; lose = 'The checkpoint clock hits zero, or you finish outside the target.'; know.unshift(['Checkpoint clock', 'The clock never stops. Each checkpoint adds time, so save boost for the long stretch between gates.']); }
    if (has('gusts')) know.push(['Crosswinds', 'A banner calls the side three seconds ahead, then the wind shoves you across the road. Steer into it. Tunnels are sheltered.']);
    know.push(['Drift boost', 'Hold a drift through a corner to bank extra boost.'], ['Slipstream', 'Sit behind a rider to gain speed and boost.']);
    if (Number(tier.params.jumps ?? autoJumps(tier)) > 0) know.push(['Jumps', 'The road breaks at a gold kicker. Speed carries you across; the strip before it helps. Land straight for a boost refill. Fall short and you re-form behind the pack.']);
    if (has('breakaway')) know.push(['Road collapse', 'The road breaks up behind the field. It hangs back while you keep your speed up, and catches you when you do not.']);
    if (has('crumble')) know.push(['Crumbling slabs', 'Amber outlines mark half-road slabs that will fail. They shake first, then fall and stay gone. The other half holds.']);
    if (has('phase-road')) know.push(['Drop-out panels', 'Half the road flashes, then opens. The other half always holds.']);
    if (has('crossing')) know.push(['Level crossing', 'Trains cross the road on a clock. The display counts down and says go or hold. Slip through just ahead of one for a full boost.']);
    if (has('haulers')) know.push(['Freighters', 'Slow, wide and in your lane. Hit the gold tail ramp to fly over, or pass on the open side.']);
    if (has('storm')) know.push(['Storm cells', 'Cut your speed and visibility while you are inside one.']);
    if (Number(tier.params.hazards)>0) know.push(['Red plates','Steer around the red crosses. Contact costs speed and, in Gauntlet, one integrity point.']);
    if (has('charge-gates') && !['timetrial', 'gauntlet'].includes(f)) know.push(['Gold hoops', 'Charge gates. Ride through the middle of one and your light wall is ready again at once.']);
    if (has('discs') || has('discs-lite')) { controls.push(['Throw a disc', pick('Q', 'Y', `Tap ${L.menu} or reach back with your ${L.throwHand} hand, grip and release`)]); know.push(['Discs', 'Your disc locks onto the nearest rider ahead within 70 m and stalls them; it recharges in 4 seconds. Exit a clean drift of at least 0.75 seconds to cut that wait by two seconds. When a rival disc locks onto you, an alarm beeps faster as it closes and it shows on the map: steer out of its lane.']); }
  }
  const row = (r: Row): Item => ({ kind: 'row', label: r[0], value: r[1] });
  return { id: 'howto', kicker: 'How to play', title: tier.name, wide: true, text: goal,
    items: [{ kind: 'title', label: 'Winning and losing' }, row(['You win when', win]), row(['You lose when', lose]),
      { kind: 'title', label: dev === 'xr' ? 'Controls · headset' : dev === 'pad' ? 'Controls · gamepad' : 'Controls · keyboard and mouse' }, ...controls.map(row),
      ...(dev === 'xr' ? [row(['Menu', `Hold ${L.menu} for a moment`])] : [row(['Menu', pick('Esc', 'Start', '')])]),
      { kind: 'title', label: 'Good to know' }, ...know.map(row)] };
}
