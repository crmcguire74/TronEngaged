import type { AudioEngine } from '../engine/audio';

/**
 * 📣 What the announcer says when something happens to a rider. Every list is dealt from a shuffled bag, so a line is
 * not heard again until the rest of its list has been, and each list only holds lines that fit the cause.
 */
export const LINES = {
  takedown: ['Trapped like a rat.', 'Rival erased.', 'They never saw it coming.', 'Clean kill. Keep riding.', 'One less light on the grid.', 'That lane is yours.', 'Another one in pieces.', 'Lights out.', 'Folded like paper.', 'Somebody sweep that up.'],
  wallKill: ['Trapped like a rat.', 'Your wall, your rules.', 'Boxed in.', 'Nowhere left to turn.', 'Rival erased.', 'They never saw it coming.', 'One less light on the grid.'],
  derezWall: ['Derezzed. Rebuilding.', 'You found the wall.', 'Pattern lost. Stand by.', 'Dust and light. Try again.', 'The wall always wins.'],
  derezVoid: ['Long way down.', 'Mind the edge.', 'Pattern lost. Stand by.'],
  derezTrain: ['The train does not stop.'],
  derez: ['Cycle destroyed. Rebuilding.', 'Pattern lost. Stand by.', 'Derezzed. Rebuilding.'],
  reform: ['Back on the grid.', 'Restored. Make it count.', 'Reloaded. Ride.', 'You are solid again. Go.', 'Reassembled. Try the road this time.'],
  held: ['Still in the saddle.', 'Hit taken. Hold on.'],
  thrown: ['Off the cycle. Run!', 'Get back to your cycle!'],
  raceWon: ['First across the line.', 'Nobody caught your light.', 'The grid has a new name.', 'That was never close.'],
  racePlaced: ['Event complete.', 'You win.', 'Good enough. Barely.', 'On the board.'],
  raceLost: ['Event failed. What a shocker.', 'They left you in the dark.', 'Not fast enough.', 'Too slow.', 'Loser.', 'The grid was faster.', 'You raced their taillights.'],
  arenaWon: ['Arena cleared.', 'Nothing left standing.', 'This arena is yours.', 'The grid has a new name.', 'Nobody caught your light.', 'They fall. You stand.'],
  lostWall: ['The wall always wins.', 'You found the wall.', 'Boxed in.', 'Flatlined.', 'Nowhere left to turn.'],
  lostTrail: ['Ribbon cut.', 'Shattered on the light.', 'Boxed in.', 'Flatlined.', 'Recompile and return.', 'Wrong side of the light.'],
  lostOwn: ['You turned into it.', 'Your own line ended you.', 'Trapped like a rat.', 'Boxed in.', 'Nowhere left to turn.'],
  lostFoot: ['Run down on foot.', 'Flatlined.', 'Not fast enough.'],
  lostTrain: ['The train does not stop.', 'Flatlined.'],
  lostVoid: ['Long way down.', 'Mind the edge.', 'The grid keeps what it takes.'],
  lost: ['Too slow.', 'Flatlined.', 'Recompile and return.', 'Loser.', 'The grid keeps what it takes.', 'Game over.', 'Get up. Again.'],
  discLost: ['Runner offline.', 'Get up. Again.', 'Swept off the grid.', 'You dropped your guard.', 'Flatlined.', 'The grid keeps what it takes.', 'Loser.'],
  discWon: ['Sector complete.', 'Nothing left standing.', 'This arena is yours.', 'They fall. You stand.', 'You win.', 'The grid has a new name.'],
  flawless: ['Flawless victory.', 'Not a scratch on you.', 'Perfect. Do it again.', 'They will tell that story.'],
  wave: ['Reinforcements inbound.', 'More of them. Good.', 'Here comes the next wave.', 'Fresh ones. Break them.', 'Doors open. Company.'],
  lastRival: ['Final opponent remaining.', 'One left. Finish it.', 'Last one is sweating.'],
  // 🌪️ what the venue is doing to everybody
  floorShift: ['The floor has other ideas.', 'Walls are moving.', 'New map. Adapt.'],
  crosswind: ['Crosswind. Lean into it.', 'Wind on the road.', 'Hold your line.'],
  clockLow: ['Five seconds.', 'Time is bleeding out.', 'Make the gate.'],
  bounty: ['Core secured.', 'The courier is down.'],
  weightless: ['Gravity is optional here.', 'Weightless. Watch your footing.'],
  furnace: ['Mind the fire.', 'The furnace is hungry.'],
  express: ['All aboard.', 'Jump it or lose your legs.'],
  street: ['Street rules. They hit back.', 'Staff in hand. Get close.'],
  streetOpen: ['Block is clear. Keep walking.'],
  armed: ['Something heavy. Use it.', 'Now you are armed.'],
  hurt: ['That left a mark.', 'You are running on fumes.', 'One more hit will do it.'],
  leadTaken: ['You have the lead.', 'Nobody ahead of you.'],
  leadLost: ['You lost the lead.'],
} as const satisfies Record<string, readonly string[]>;
export type LineSet = keyof typeof LINES;

/** Older recordings whose file name is not what is spoken on them. */
export const RECORDED_AS: Readonly<Record<string, string>> = {
  'Trapped like a rat.': 'trap_confirmed', 'Ribbon cut.': 'ribbon_severed_try_again', 'Event failed. What a shocker.': 'event_failed',
};
export const lineKey = (line: string) => RECORDED_AS[line] ?? line.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

let clearAt = 0;
/** Speaks the next line of a set. Lines during play keep out of each other's way; `final` ones, at the end, always play. */
export function speak(audio: AudioEngine, set: LineSet, final = false) {
  const now = performance.now(); if (!final && now < clearAt) return;
  clearAt = now + 2600; const line = audio.deal('line:' + set, LINES[set]); audio.vo(lineKey(line), line);
}

/** Which list fits the way an arena run ended. */
export const lostSet = (cause: string, own = false): LineSet =>
  cause === 'trail' ? own ? 'lostOwn' : 'lostTrail' : ({ wall: 'lostWall', rider: 'lostFoot', train: 'lostTrain', void: 'lostVoid', fall: 'lostVoid' } as Record<string, LineSet>)[cause] ?? 'lost';
