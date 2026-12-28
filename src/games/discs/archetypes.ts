/** Data-driven rival definitions. Difficulty comes from tactics (banking, baiting, coordination), never hidden attacks: every throw keeps a visible wind-up tell. */
/**
 * What a fighter throws. `disc` ricochets and can be parried; `lance` is a fast straight bolt that spends itself on
 * the first surface and cannot be parried, but it is slow to wind up and easy to read; `arc` is a slow heavy blade
 * that cuts through barriers and breaks the deck it lands on. `mortar` lobs a marked round that leaves the deck burning,
 * `tether` skims a beam at shin height that has to be jumped, `swarm` sends three light homing blades.
 */
export type Weapon = 'disc' | 'lance' | 'arc' | 'mortar' | 'tether' | 'swarm';
/** A weapon and stat change a rival escalates to once its health drops past `hpAbove`. */
export interface Upgrade { hpAbove: number; name: string; weapon?: Weapon; over: Partial<Archetype> }

export interface Archetype {
  label: string; role: string;
  model: 'ivory' | 'crimson' | 'cobalt' | 'azure'; disc: 'ivory' | 'crimson' | 'azure'; tint: number; scale: number;
  hp: number; speed: number; throwSpeed: number; cooldown: [number, number]; windup: number;
  shieldUse: number; dodgeUse: number; bankShot: number; homing: number; burst: number;
  aimError: number; lead: number; discs: number; hopRate: number;
  special?: 'command' | 'disrupt' | 'blink' | 'ward';
  /** Every throw goes out as three blades. */ fan?: boolean;
  weapon?: Weapon;
  /** Fights hand to hand with a light staff. */ melee?: boolean;
  /** Escalation ladder, highest hpAbove first. Rivals with one re-arm as the fight wears on. */ upgrades?: Upgrade[];
  boss?: BossDef;
}
export interface BossPhase { hpAbove: number; name: string; over: Partial<Archetype>; onEnter: string[] }
export interface BossDef { title: string; phases: BossPhase[] }

const base: Archetype = { label: 'Sentinel', role: 'Direct shots, basic evasion', model: 'ivory', disc: 'ivory', tint: 0xdfeaff, scale: 1, hp: 60, speed: 3.2, throwSpeed: 19, cooldown: [2.6, 3.8], windup: 0.75, shieldUse: 0.34, dodgeUse: 0.15, bankShot: 0, homing: 0, burst: 1, aimError: 0.075, lead: 0.3, discs: 1, hopRate: 0.08 };

export const ARCHETYPES: Record<string, Archetype> = {
  duelist: {
    ...base, label: 'Duelist', role: 'Closes in with a light staff. Parry it late or step out of reach',
    model: 'crimson', disc: 'crimson', tint: 0xff3b6b, hp: 95, speed: 4.6, melee: true, discs: 0, shieldUse: 0.6, dodgeUse: 0.4, windup: 0.6,
  },
  siphon: {
    ...base, label:'Siphon', role:'Steals shield on blocks. Parry to stun it.',
    model:'crimson', tint:0xff412a, disc:'crimson', hp:80, windup:1.15,
    cooldown:[2.7,3.6], shieldUse:.1, bankShot:.18, lead:.65,
    upgrades:[{hpAbove:.5, name:'Bloodline', over:{homing:1.1, throwSpeed:17}}],
  },
  prism: {
    ...base, label:'Prism', role:'Break the violet shell, bank a shot or parry to bypass it',
    model:'crimson', disc:'crimson', tint:0xd46bff, hp:68, speed:3.5, windup:.89,
    cooldown:[2.9,3.6], bankShot:.48, shieldUse:0, dodgeUse:.27,
    upgrades:[{hpAbove:.4, name:'Refraction', over:{homing:1.15, windup:1.05}}],
  },
  specter: {
    ...base, label:'Specter', role:'Fans three blades out from a single wind-up',
    model:'crimson', disc:'crimson', tint:0xff3288, hp:65, speed:4.2, windup:1.1,
    cooldown:[3.3,4.1], dodgeUse:.48, shieldUse:.15, throwSpeed:18,
    upgrades:[{ hpAbove:.48, name:'Convergence', over:{ homing:.65, windup:.95 } }],
  },
  sentinel: { ...base, tint: 0xff7426, disc: 'crimson' },
  guardian: { ...base, label: 'Guardian', role: 'Blocks head-on throws — bank it or bait it', model: 'crimson', disc: 'crimson', tint: 0xff7a3c, hp: 90, speed: 2.6, shieldUse: 0.9, dodgeUse: 0.05, cooldown: [3, 4.2], windup: 0.8, aimError: 0.06 },
  striker: { ...base, label: 'Striker', role: 'Fast, dodges, throws in bursts', tint: 0xffe14a, shieldUse: 0.2, hp: 55, speed: 5.4, throwSpeed: 23, cooldown: [2.2, 3.2], windup: 0.6, dodgeUse: 0.75, burst: 2, discs: 2, hopRate: 0.35, aimError: 0.07, lead: 0.55 },
  ricochet: { ...base, label: 'Ricochet Specialist', role: 'Favours angled bank shots', tint: 0x7dffb0, hp: 60, bankShot: 0.85, cooldown: [2.4, 3.4], aimError: 0.05, lead: 0.4, throwSpeed: 21 },
  hunter: { ...base, label: 'Hunter', role: 'Tracking discs — break line of sight or dodge late', model: 'crimson', disc: 'crimson', tint: 0xff4fa0, hp: 65, homing: 1.5, cooldown: [3.2, 4.4], windup: 0.9, throwSpeed: 15, aimError: 0.1 },
  disruptor: { ...base, label: 'Disruptor', role: 'Jams platform systems', tint: 0xb77bff, hp: 55, special: 'disrupt', cooldown: [3, 4], dodgeUse: 0.4, shieldUse: 0.3 },
  // ----- armed rivals: these escalate through weapons as they take damage -----
  lancer: {
    ...base, label: 'Lancer', role: 'Straight bolts that cannot be parried — dodge, do not block', tint: 0x6cc4ff, hp: 65, speed: 3.6,
    weapon: 'lance', throwSpeed: 26, cooldown: [3.0, 4.0], windup: 1.05, aimError: 0.055, dodgeUse: 0.35,
    upgrades: [{ hpAbove: 0.45, name: 'Twin Lance', over: { burst: 2, cooldown: [2.5, 3.4], windup: 0.95 } }],
  },
  breaker: {
    ...base, label: 'Breaker', role: 'Arc blades that cut barriers and break the deck under you', model: 'crimson', disc: 'crimson', tint: 0xff8a3c,
    hp: 85, speed: 2.9, weapon: 'arc', throwSpeed: 15, cooldown: [3.4, 4.6], windup: 1.0, shieldUse: 0.5, aimError: 0.07,
    upgrades: [{ hpAbove: 0.4, name: 'Heavy Arc', over: { burst: 2, cooldown: [2.8, 3.6], throwSpeed: 17 } }],
  },
  vanguard: {
    ...base, label: 'Vanguard', role: 'Re-arms twice: disc, then lance, then arc', model: 'crimson', disc: 'crimson', tint: 0xffd166,
    hp: 120, speed: 3.4, shieldUse: 0.6, cooldown: [2.8, 3.8], aimError: 0.055, discs: 2,
    upgrades: [
      { hpAbove: 0.62, name: 'Lance Array', weapon: 'lance', over: { throwSpeed: 27, windup: 0.95, burst: 2, cooldown: [2.6, 3.4] } },
      { hpAbove: 0.3, name: 'Arc Blades', weapon: 'arc', over: { throwSpeed: 16, windup: 0.95, burst: 2, cooldown: [2.4, 3.2], homing: 0.6 } },
    ],
  },

  // ----- the outer regions (tiers 85+): each one asks for a different answer -----
  bombard: { ...base, label: 'Bombard', role: 'Lobs shells at your feet. Leave the ring, or shoot the shell down', model: 'crimson', disc: 'crimson', tint: 0xff9a3c, scale: 1.12, hp: 92, speed: 2.4, weapon: 'mortar', throwSpeed: 18, cooldown: [3.4, 4.4], windup: 0.95, shieldUse: 0.3, dodgeUse: 0.08,
    upgrades: [{ hpAbove: 0.45, name: 'Double Load', over: { burst: 2, discs: 2 } }] },
  weaver: { ...base, label: 'Weaver', role: 'Throws a shin-high tether. Jump it or cut it with a disc', tint: 0xa8f4ff, hp: 68, speed: 4, weapon: 'tether', throwSpeed: 12.5, cooldown: [3, 4], windup: 0.95, shieldUse: 0.15, dodgeUse: 0.45, hopRate: 0.2,
    upgrades: [{ hpAbove: 0.4, name: 'Taut Line', over: { throwSpeed: 15, cooldown: [2.4, 3.2] } }] },
  hive: { ...base, label: 'Hive', role: 'Looses three light seekers. Parry one or break their line behind cover', model: 'crimson', disc: 'crimson', tint: 0x54ffc4, hp: 78, speed: 3, weapon: 'swarm', throwSpeed: 14, cooldown: [3.8, 4.8], windup: 1.1, shieldUse: 0.35, aimError: 0.03 },
  flicker: { ...base, label: 'Flicker', role: 'Steps between decks in a blink. Watch where the light gathers', tint: 0xffe9a8, hp: 64, speed: 4.6, special: 'blink', throwSpeed: 23, cooldown: [2.3, 3.1], windup: 0.7, dodgeUse: 0.55, shieldUse: 0.1, lead: 0.6, aimError: 0.05 },
  bastion: { ...base, label: 'Bastion', role: 'Shields its allies while it stands. Take it down first', model: 'crimson', disc: 'crimson', tint: 0xff4a4a, scale: 1.16, hp: 105, speed: 2.4, special: 'ward', shieldUse: 0.75, dodgeUse: 0.05, cooldown: [3.4, 4.4], windup: 0.95 },

  commander: { ...base, label: 'Commander', role: 'Calls synchronised volleys', model: 'crimson', disc: 'crimson', tint: 0xffb62e, scale: 1.08, hp: 110, special: 'command', shieldUse: 0.68, cooldown: [2.8, 3.6], aimError: 0.05, lead: 0.6 },

  'boss-guardian': {
    ...base, label: 'First Guardian', role: 'Mini-boss', model: 'crimson', disc: 'crimson', tint: 0xff7a3c, scale: 1.18, hp: 170, speed: 3, shieldUse: 0.95, aimError: 0.055, discs: 2,
    boss: { title: 'FIRST GUARDIAN', phases: [
      { hpAbove: 0.5, name: 'Bulwark', over: {}, onEnter: [] },
      { hpAbove: 0, name: 'Counterstrike', over: { burst: 2, cooldown: [2, 2.8], bankShot: 0.3 }, onEnter: [] },
    ] },
  },
  'boss-enforcer': {
    ...base, label: 'The Enforcer', role: 'Multi-phase boss', model: 'crimson', disc: 'crimson', tint: 0xff3b30, scale: 1.25, hp: 260, speed: 3.6, throwSpeed: 22, shieldUse: 0.6, dodgeUse: 0.3, aimError: 0.05, discs: 3, lead: 0.6, hopRate: 0.2,
    boss: { title: 'THE ENFORCER', phases: [
      { hpAbove: 0.66, name: 'Judgement', over: { burst: 1 }, onEnter: [] },
      { hpAbove: 0.33, name: 'Suppression', over: { burst: 3, cooldown: [2.6, 3.2] }, onEnter: ['summon:sentinel:2'] },
      { hpAbove: 0, name: 'Execution', over: { burst: 2, homing: 1.1, cooldown: [2, 2.6], dodgeUse: 0.6 }, onEnter: ['surge:on'] },
    ] },
  },
  'boss-architect': {
    ...base, label: 'The Architect', role: 'Rewrites the arena', model: 'ivory', disc: 'ivory', tint: 0x9ad8ff, scale: 1.25, hp: 300, speed: 3.4, throwSpeed: 22, bankShot: 0.6, shieldUse: 0.4, aimError: 0.045, discs: 3, lead: 0.7, hopRate: 0.3,
    boss: { title: 'THE ARCHITECT', phases: [
      { hpAbove: 0.7, name: 'Blueprint', over: {}, onEnter: ['orbit:1'] },
      { hpAbove: 0.4, name: 'Restructure', over: { burst: 2 }, onEnter: ['shift', 'orbit:1', 'summon:ricochet:1'] },
      { hpAbove: 0, name: 'Demolition', over: { burst: 3, cooldown: [2.2, 2.8] }, onEnter: ['shift', 'collapse:on', 'summon:striker:1'] },
    ] },
  },
  'boss-overseer': {
    ...base, label: 'The Overseer', role: 'Elite commander', model: 'crimson', disc: 'crimson', tint: 0xff2d55, scale: 1.3, hp: 360, speed: 4, throwSpeed: 24, shieldUse: 0.7, dodgeUse: 0.5, bankShot: 0.4, aimError: 0.04, discs: 3, lead: 0.8, hopRate: 0.3, special: 'command',
    boss: { title: 'THE OVERSEER', phases: [
      { hpAbove: 0.75, name: 'Observation', over: {}, onEnter: ['summon:guardian:1'] },
      { hpAbove: 0.5, name: 'Intervention', over: { burst: 2, homing: 1.2 }, onEnter: ['summon:hunter:2', 'interfere'] },
      { hpAbove: 0.25, name: 'Domination', over: { burst: 3 }, onEnter: ['shift', 'surge:on', 'summon:striker:1'] },
      { hpAbove: 0, name: 'Last Directive', over: { burst: 3, cooldown: [1.9, 2.4], dodgeUse: 0.8 }, onEnter: ['orbit:2'] },
    ] },
  },
  'boss-null': {
    ...base, label: 'Null Kernel', role: 'Post-campaign boss: re-arms through every weapon', model: 'crimson', disc: 'crimson', tint: 0xff6a1f, scale: 1.42,
    hp: 500, speed: 4.2, throwSpeed: 24, shieldUse: 0.7, dodgeUse: 0.6, bankShot: 0.45, aimError: 0.035, discs: 3, lead: 0.9, hopRate: 0.34, special: 'command',
    boss: { title: 'NULL KERNEL', phases: [
      { hpAbove: 0.8, name: 'Cold Start', over: {}, onEnter: ['orbit:1'] },
      { hpAbove: 0.6, name: 'Lance Array', over: { weapon: 'lance', throwSpeed: 28, burst: 2, windup: 0.9, cooldown: [2.4, 3.2] }, onEnter: ['summon:lancer:2'] },
      { hpAbove: 0.4, name: 'Arc Cascade', over: { weapon: 'arc', throwSpeed: 17, burst: 2, cooldown: [2.4, 3.0], homing: 0.8 }, onEnter: ['shift', 'summon:breaker:1'] },
      { hpAbove: 0.2, name: 'Ground Zero', over: { weapon: 'arc', burst: 3, cooldown: [2.0, 2.6], dodgeUse: 0.8 }, onEnter: ['surge:on', 'summon:vanguard:1'] },
      { hpAbove: 0, name: 'Null State', over: { weapon: 'lance', throwSpeed: 30, burst: 4, cooldown: [1.8, 2.3], homing: 0 }, onEnter: ['orbit:2', 'shift'] },
    ] },
  },
  'boss-prime': {
    ...base, label: 'Prime Kernel', role: 'Final authored boss', model: 'crimson', disc: 'crimson', tint: 0xffffff, scale: 1.4, hp: 460, speed: 4.2, throwSpeed: 25, shieldUse: 0.75, dodgeUse: 0.55, bankShot: 0.5, aimError: 0.035, discs: 3, lead: 0.9, hopRate: 0.35, special: 'command',
    boss: { title: 'PRIME KERNEL', phases: [
      { hpAbove: 0.8, name: 'Handshake', over: {}, onEnter: ['orbit:1'] },
      { hpAbove: 0.6, name: 'Escalation', over: { burst: 2 }, onEnter: ['summon:guardian:1', 'summon:ricochet:1'] },
      { hpAbove: 0.4, name: 'Recompile', over: { burst: 2, homing: 1.3 }, onEnter: ['shift', 'surge:on', 'summon:hunter:2'] },
      { hpAbove: 0.2, name: 'Overclock', over: { burst: 3, cooldown: [2, 2.6] }, onEnter: ['shift', 'collapse:on', 'interfere', 'summon:striker:2'] },
      { hpAbove: 0, name: 'Kernel Panic', over: { burst: 4, cooldown: [1.8, 2.3], dodgeUse: 0.85 }, onEnter: ['orbit:2', 'summon:disruptor:1'] },
    ] },
  },
};

// Elite phase changes use the same telegraphs and recovery windows as the original bosses.
const court: Archetype = {
  ...base, label: 'Regent', role: 'Elite duelist', model: 'ivory', tint: 0xffaa44,
  scale: 1.3, hp: 350, discs: 3, speed: 4, throwSpeed: 23, aimError: 0.044,
  lead: 0.8, shieldUse: 0.62, dodgeUse: 0.48, hopRate: 0.28, bankShot: 0.6,
};
ARCHETYPES['boss-regent'] = {
  ...court, label: 'Glass Regent',
  boss: { title: 'GLASS REGENT', phases: [
    { hpAbove: 0.67, name: 'Refraction', over: { bankShot: 0.9 }, onEnter: ['orbit:1'] },
    { hpAbove: 0.34, name: 'Mirror Court', over: { burst: 2 }, onEnter: ['summon:ricochet:1', 'shift'] },
    { hpAbove: 0, name: 'Shattered Crown', over: { burst: 3, homing: 0.75 }, onEnter: ['interfere', 'orbit:1'] },
  ] },
};
ARCHETYPES['boss-ferry'] = {
  ...court, label: 'Ferryman', model: 'crimson', disc: 'crimson', tint: 0xff4466, hp: 400,
  boss: { title: 'THE FERRYMAN', phases: [
    { hpAbove: 0.75, name: 'Undertow', over: { weapon: 'arc', burst: 2 }, onEnter: ['shift'] },
    { hpAbove: 0.5, name: 'High Water', over: { weapon: 'lance', bankShot: 0, windup: 1 }, onEnter: ['collapse:on'] },
    { hpAbove: 0.25, name: 'Rip Current', over: { homing: 1.15, burst: 2 }, onEnter: ['summon:hunter:1'] },
    { hpAbove: 0, name: 'Flood', over: { burst: 3, cooldown: [2, 2.5] }, onEnter: ['surge:on', 'shift'] },
  ] },
};
ARCHETYPES['boss-eclipse'] = {
  ...court, label: 'Eclipse', tint: 0xc475ff, hp: 480, scale: 1.46, special: 'command',
  boss: { title: 'ECLIPSE', phases: [
    { hpAbove: 0.8, name: 'First Contact', over: {}, onEnter: ['summon:guardian:1'] },
    { hpAbove: 0.6, name: 'Penumbra', over: { burst: 2, weapon: 'arc' }, onEnter: ['orbit:1', 'interfere'] },
    { hpAbove: 0.4, name: 'Umbra', over: { weapon: 'lance', bankShot: 0, windup: 0.95 }, onEnter: ['collapse:on', 'shift'] },
    { hpAbove: 0.2, name: 'Corona', over: { burst: 2, homing: 1.1 }, onEnter: ['summon:breaker:1', 'surge:on'] },
    { hpAbove: 0, name: 'Totality', over: { burst: 3, cooldown: [1.8, 2.2], bankShot: 0.8 }, onEnter: ['orbit:1', 'shift', 'interfere'] },
  ] },
};

// The outer regions: one warden each. Every phase swaps the question the player has to answer.
ARCHETYPES['boss-marshal'] = {
  ...court, label: 'Forge Marshal', model: 'crimson', disc: 'crimson', tint: 0xff8a2c, hp: 430, scale: 1.44, speed: 3.2, dodgeUse: 0.2,
  boss: { title: 'FORGE MARSHAL', phases: [
    { hpAbove: 0.7, name: 'First Pour', over: { weapon: 'mortar', windup: 0.95 }, onEnter: [] },
    { hpAbove: 0.4, name: 'Hammerfall', over: { weapon: 'arc', burst: 2 }, onEnter: ['summon:bombard:1', 'orbit:1'] },
    { hpAbove: 0, name: 'Meltdown', over: { weapon: 'mortar', burst: 3, cooldown: [2.4, 3] }, onEnter: ['surge:on', 'shift'] },
  ] },
};
ARCHETYPES['boss-loom'] = {
  ...court, label: 'The Loom', tint: 0xb8f6ff, hp: 440, scale: 1.4, speed: 4.2,
  boss: { title: 'THE LOOM', phases: [
    { hpAbove: 0.7, name: 'Warp', over: { weapon: 'tether', throwSpeed: 13, windup: 0.9 }, onEnter: [] },
    { hpAbove: 0.4, name: 'Weft', over: { weapon: 'swarm', throwSpeed: 15, windup: 1 }, onEnter: ['summon:weaver:1', 'shift'] },
    { hpAbove: 0, name: 'Shroud', over: { weapon: 'tether', throwSpeed: 15.5, burst: 2, cooldown: [2.2, 2.9], shieldUse: 0.35 }, onEnter: ['interfere', 'orbit:1'] },
  ] },
};
ARCHETYPES['boss-mirage'] = {
  ...court, label: 'Mirage', tint: 0x5affd2, hp: 420, scale: 1.34, speed: 4.6, special: 'blink', shieldUse: 0.35,
  boss: { title: 'MIRAGE', phases: [
    { hpAbove: 0.7, name: 'Afterimage', over: {}, onEnter: [] },
    { hpAbove: 0.4, name: 'Refraction', over: { fan: true, windup: 0.95 }, onEnter: ['summon:flicker:1'] },
    { hpAbove: 0, name: 'Everywhere', over: { fan: true, burst: 2, homing: 0.6, cooldown: [2.2, 2.8] }, onEnter: ['shift', 'collapse:on'] },
  ] },
};
ARCHETYPES['boss-chorus'] = {
  ...court, label: 'Chorus', model: 'crimson', disc: 'crimson', tint: 0xffd98a, hp: 450, scale: 1.42, special: 'command',
  boss: { title: 'CHORUS', phases: [
    { hpAbove: 0.75, name: 'Prelude', over: {}, onEnter: ['summon:hive:1'] },
    { hpAbove: 0.45, name: 'Canon', over: { weapon: 'swarm', throwSpeed: 15.5, windup: 1 }, onEnter: ['summon:striker:1', 'orbit:1'] },
    { hpAbove: 0, name: 'Crescendo', over: { weapon: 'lance', burst: 2, bankShot: 0, windup: 0.95 }, onEnter: ['summon:hive:1', 'surge:on'] },
  ] },
};
ARCHETYPES['boss-keystone'] = {
  ...court, label: 'Keystone', model: 'crimson', disc: 'crimson', tint: 0xff3a3a, hp: 480, scale: 1.52, speed: 3, special: 'ward', shieldUse: 0.8, dodgeUse: 0.1,
  boss: { title: 'KEYSTONE', phases: [
    { hpAbove: 0.7, name: 'Foundation', over: {}, onEnter: ['summon:guardian:1', 'orbit:1'] },
    { hpAbove: 0.4, name: 'Buttress', over: { weapon: 'arc', burst: 2 }, onEnter: ['summon:bombard:1', 'shift'] },
    { hpAbove: 0, name: 'Cornerstone', over: { weapon: 'mortar', burst: 2, cooldown: [2.4, 3] }, onEnter: ['summon:lancer:1', 'orbit:1', 'surge:on'] },
  ] },
};
// The far regions: each boss is built on the place it lives in.
ARCHETYPES['boss-undertide'] = {
  ...court, label: 'Undertide', model: 'crimson', disc: 'crimson', tint: 0xff5fc0, hp: 470, scale: 1.42, speed: 4.4, dodgeUse: 0.35,
  boss: { title: 'UNDERTIDE', phases: [
    { hpAbove: 0.7, name: 'First Rain', over: { weapon: 'tether', throwSpeed: 13.5, windup: 0.95 }, onEnter: [] },
    { hpAbove: 0.4, name: 'Flash Flood', over: { fan: true, windup: 1 }, onEnter: ['summon:weaver:1', 'shift'] },
    { hpAbove: 0, name: 'Eye of the Storm', over: { weapon: 'swarm', throwSpeed: 15.5, burst: 2, cooldown: [2.3, 2.9] }, onEnter: ['surge:on', 'orbit:1'] },
  ] },
};
ARCHETYPES['boss-verdance'] = {
  ...court, label: 'Verdance', tint: 0x7dffb0, hp: 400, scale: 1.5, speed: 3.2, special: 'ward', shieldUse: 0.3, dodgeUse: 0.12,
  boss: { title: 'VERDANCE', phases: [
    { hpAbove: 0.72, name: 'Seedfall', over: { weapon: 'swarm', throwSpeed: 14.5, windup: 1 }, onEnter: [] },
    { hpAbove: 0.4, name: 'Bramble', over: { bankShot: 0.8, burst: 2 }, onEnter: ['summon:hive:1', 'orbit:1'] },
    { hpAbove: 0, name: 'Overgrowth', over: { weapon: 'arc', burst: 2, cooldown: [2.3, 2.9] }, onEnter: ['summon:striker:1', 'collapse:on'] },
  ] },
};
ARCHETYPES['boss-meridian'] = {
  ...court, label: 'Meridian', model: 'crimson', disc: 'crimson', tint: 0xffc070, hp: 510, scale: 1.5, speed: 3.6, aimError: 0.04,
  boss: { title: 'MERIDIAN', phases: [
    { hpAbove: 0.76, name: 'First Hand', over: { weapon: 'lance', bankShot: 0, windup: 1.05 }, onEnter: [] },
    { hpAbove: 0.52, name: 'Second Hand', over: { weapon: 'arc', burst: 2 }, onEnter: ['orbit:1'] },
    { hpAbove: 0.26, name: 'Alarm', over: { weapon: 'mortar', burst: 2 }, onEnter: ['summon:striker:1', 'interfere'] },
    { hpAbove: 0, name: 'Midnight', over: { burst: 3, homing: 0.7, cooldown: [2, 2.5] }, onEnter: ['shift', 'surge:on'] },
  ] },
};
ARCHETYPES['boss-ringmaster'] = {
  ...court, label: 'Ringmaster', model: 'crimson', disc: 'crimson', tint: 0xffc83c, hp: 590, scale: 1.55, speed: 4.4, special: 'command', aimError: 0.038,
  boss: { title: 'RINGMASTER', phases: [
    { hpAbove: 0.82, name: 'Overture', over: {}, onEnter: ['summon:striker:1'] },
    { hpAbove: 0.62, name: 'The Knives', over: { fan: true, windup: 1 }, onEnter: ['orbit:1'] },
    { hpAbove: 0.42, name: 'The Cannon', over: { weapon: 'mortar', burst: 2 }, onEnter: ['summon:flicker:1', 'shift'] },
    { hpAbove: 0.2, name: 'The High Wire', over: { weapon: 'tether', throwSpeed: 15, burst: 2 }, onEnter: ['interfere', 'surge:on'] },
    { hpAbove: 0, name: 'Grand Finale', over: { special: 'blink', fan: true, burst: 2, cooldown: [2.1, 2.6], windup: 0.95 }, onEnter: ['orbit:1', 'collapse:on', 'shift'] },
  ] },
};
ARCHETYPES['boss-helion'] = {
  ...court, label: 'Helion', tint: 0xd9c4ff, hp: 560, scale: 1.55, speed: 4.4, aimError: 0.038,
  boss: { title: 'HELION', phases: [
    { hpAbove: 0.82, name: 'Dawn', over: {}, onEnter: ['orbit:1'] },
    { hpAbove: 0.64, name: 'Zenith', over: { weapon: 'mortar', burst: 2 }, onEnter: ['summon:weaver:1'] },
    { hpAbove: 0.46, name: 'Dusk', over: { special: 'blink', fan: true, windup: 0.95 }, onEnter: ['shift', 'interfere'] },
    { hpAbove: 0.24, name: 'Midnight', over: { weapon: 'tether', throwSpeed: 15, burst: 2 }, onEnter: ['summon:hive:1', 'surge:on'] },
    { hpAbove: 0, name: 'Last Light', over: { special: 'blink', weapon: 'swarm', throwSpeed: 16, burst: 2, cooldown: [2.2, 2.7], windup: 0.95 }, onEnter: ['orbit:1', 'collapse:on', 'shift'] },
  ] },
};
