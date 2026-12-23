import { Rng, TAU } from '../../engine/math';

export interface PlatformDef {
  x: number; y: number; z: number; r: number;
  /** 0 = player side, 1 = rival side. Fighters only traverse platforms of their own side. */
  side: 0 | 1;
  move?: { ax: number; ay: number; az: number; period: number; phase: number };
  /** Carousel decks: this deck rides a circle about (cx, cz). x and z are where it starts. */
  ring?: { cx: number; cz: number; r: number; speed: number; phase: number };
  collapse?: { interval: number; down: number; phase: number };
  /** Alternate anchor used by topology shifts. */
  alt?: { x: number; y: number; z: number };
  /** Free-roam floors: where this side spawns, relative to the platform centre (default: the centre). */
  spawn?: { x: number; z: number };
  /** A collision copy of a shared floor for the other side: walked on, never drawn. */
  ghost?: boolean;
}
export interface BarrierDef {
  /** Side glass with a stationary or travelling bank target. */
  glass?: 'fixed' | 'moving';
  x: number; y: number; z: number; hx: number; hy: number; hz: number; yaw: number;
  /** 0 = indestructible. */
  hp: number;
  /** A maze pillar: solid to bodies as well as discs (other barriers hang over the gaps and only stop discs). */ pillar?: boolean;
  volatile?: boolean;
  street?: 'tower' | 'divider' | 'cover' | 'gate';
  /** Street cover is always a recognisable object: which one, and which way its front faces. */ prop?: StreetProp; face?: number;
  orbit?: { r: number; speed: number; phase: number };
  spin?: number;
  lift?: { phase: number; speed: number };
}
export type StreetProp = 'cargo-pod' | 'parked-flyer' | 'kiosk' | 'vending' | 'tram' | 'reactor' | 'light-tree' | 'monument' | 'dj-booth' | 'crash-rail';
export const ZONES = ['hangar', 'market', 'transit', 'plaza', 'reactor', 'garden', 'club'] as const;
export type Zone = (typeof ZONES)[number];
export interface District {
  zone: Zone;
  /** Floor hazards that glow, then fire: reactor vents and club dance pads. */ pads?: { x: number; z: number; r: number; phase: number }[];
  /** Garden trees: standing beside one refills your shield. */ trees?: { x: number; z: number }[];
  name: string;
  z: number;
  gate: number;
  fork: number;
}
export interface ArenaDef {
  /** District the player reaches by falling: the road before it collapses. */ sinkhole?: number;
  /** Light staff racks along a street. */ racks?: { x: number; z: number }[];
  districts?: District[];
  sides: number; radius: number; ceiling: number; floor: number;
  platforms: PlatformDef[]; barriers: BarrierDef[];
}
export interface ArenaSpec {
  duel?: boolean;
  districtCount?: number;
  playerPlatforms: number; enemyPlatforms: number;
  heights: 'flat' | 'steps' | 'vertical';
  moving?: boolean; movingBoth?: boolean; collapsing?: boolean; shifting?: boolean;
  barriers?: number; rotating?: number; volatile?: number; cover?: number; midwall?: boolean;
  sides?: number; /** three decks a side, each trio turning about its own hub */ carousel?: boolean;
  /** 'decks' (floating discs, the default), 'open' (one wide deck per side), 'maze' (wide decks full of pillars) or 'roam' (a continuous city route). */ layout?: 'decks' | 'open' | 'maze' | 'roam';
}

export const HOP_GAP = 6.5;
export const HOP_RISE = 3.7;

const H: Record<string, number[]> = { flat: [0, 0, 0, 0, 0, 0], steps: [0, 1.4, 0, 2.6, 1.4, 2.6], vertical: [0, 3, 1.5, 5.2, 3, 6] };

/** Assembles a playable disc arena from validated reusable components (PRD 8.4). */
export function buildArena(spec: ArenaSpec, rng: Rng): ArenaDef {
  if (spec.layout === 'roam') return roamArena(spec, rng);
  if (spec.layout === 'open' || spec.layout === 'maze') return wideArena(spec, rng);
  const platforms: PlatformDef[] = [];
  const pr = 4.6, er = 4.1, arcR = spec.duel ? 7.7 : 11.5;
  const arc = (n: number, r: number, radius: number, centre: number) => {
    const chord = 2 * r + 2.6; const step = 2 * Math.asin(Math.min(0.95, chord / (2 * radius)));
    const out: [number, number][] = [];
    for (let i = 0; i < n; i++) { const a = centre + (i - (n - 1) / 2) * step; out.push([Math.cos(a) * radius, Math.sin(a) * radius]); }
    return out;
  };
  const hs = H[spec.heights];
  const np = Math.max(1, Math.min(3, spec.playerPlatforms));
  arc(np, pr, arcR, Math.PI / 2).forEach(([x, z], i) => platforms.push({ x, y: spec.heights === 'flat' ? 0 : hs[(i * 2) % hs.length] * 0.5, z, r: pr, side: 0 }));
  const ne = Math.max(1, Math.min(6, spec.enemyPlatforms));
  const front = Math.min(3, ne), back = ne - front;
  arc(front, er, arcR, -Math.PI / 2).forEach(([x, z], i) => platforms.push({ x, y: hs[i % hs.length], z, r: er, side: 1 }));
  arc(back, er, arcR + 9.6, -Math.PI / 2).forEach(([x, z], i) => platforms.push({ x, y: hs[(i + 3) % hs.length] + (spec.heights === 'flat' ? 0 : 0.8), z, r: er, side: 1 }));

  if (spec.carousel) {
    platforms.length = 0;
    for (const side of [0, 1] as const) for (let i = 0; i < 3; i++) {
      const cz = side ? -14.6 : 14.2, r = side ? 6.3 : 6.6, phase = i * Math.PI * 2 / 3 + (side ? Math.PI / 2 : -Math.PI / 2);
      platforms.push({ x: Math.cos(phase) * r, y: spec.heights === 'flat' ? 0 : i * 0.7, z: cz + Math.sin(phase) * r, r: side ? er : pr, side, ring: { cx: 0, cz, r, speed: side ? -0.2 : 0.17, phase } });
    }
  }
  if (spec.moving) for (const p of platforms) if (p.side === 1 || spec.movingBoth) p.move = { ax: p.side === 1 ? 3.2 : 2.2, ay: 0, az: 0, period: p.side === 1 ? 9 : 11, phase: p.side * 0.5 };
  if (spec.collapsing) {
    for (const side of [0, 1] as const) {
      const list = platforms.filter((p) => p.side === side);
      if (list.length < 2) continue;
      list.forEach((p, i) => { p.collapse = { interval: 6.5 * list.length, down: 4, phase: (i / list.length) }; });
    }
  }
  if (spec.shifting) for (const p of platforms) p.alt = { x: p.x + (p.side === 0 ? -4 : 4), y: Math.max(0, p.y + (p.side === 0 ? 1.2 : -0.8) + (Math.abs(p.x) > 1 ? 1 : 0)), z: p.z * 0.92 };

  const barriers: BarrierDef[] = [];
  const nb = spec.barriers ?? 0;
  for (let i = 0; i < nb; i++) {
    const x = nb === 1 ? 0 : (i - (nb - 1) / 2) * 7;
    barriers.push({ x, y: 2.2 + (i % 2) * 1.2, z: (i % 2 ? -1.6 : 1.6), hx: 2.4, hy: 1.5, hz: 0.25, yaw: rng.range(-0.25, 0.25), hp: 3 });
  }
  // a blocking wall plus two angled deflector panels: short, learnable bank shots around it
  if (spec.midwall) { barriers.push({ x: 0, y: 2.4, z: 0, hx: 5.2, hy: 2.6, hz: 0.3, yaw: 0, hp: 0 }); for (const sx of [-1, 1]) barriers.push({ x: sx * 12.5, y: 2.3, z: 0, hx: 3.6, hy: 2.3, hz: 0.25, yaw: Math.PI / 2, hp: 0 }); }
  for (let i = 0; i < (spec.cover ?? 0); i++) {
    const x = (i - ((spec.cover ?? 1) - 1) / 2) * 9;
    barriers.push({ x, y: 1.6, z: 5.6, hx: 1.6, hy: 1.1, hz: 0.22, yaw: 0, hp: 0 });
  }
  for (let i = 0; i < (spec.rotating ?? 0); i++) barriers.push({ x: 0, y: 2.4 + i * 1.3, z: 0, hx: 2.6, hy: 1.3, hz: 0.22, yaw: 0, hp: 0, orbit: { r: 5.5 + i * 2.2, speed: (i % 2 ? -0.5 : 0.62), phase: i * 2.1 } });
  for (let i = 0; i < (spec.volatile ?? 0); i++) {
    const nv = spec.volatile ?? 1, x = nv === 1 ? 0 : (i - (nv - 1) / 2) * 5;
    barriers.push({ x: x + rng.range(-0.4, 0.4), y: 1.8 + (i % 2) * 1.1, z: -1.4 + (i % 2) * 2.8, hx: 0.8, hy: 0.8, hz: 0.8, yaw: Math.PI / 4, hp: 1, volatile: true, spin: 0.7 });
  }
  return { sides: spec.sides ?? 8, radius: 29, ceiling: 18, floor: -9, platforms, barriers };
}

/**
 * Wide arenas: one broad deck per side across a narrow void, instead of a chain of floating discs. 'open' is a flat
 * duel with room to move; 'maze' studs both decks with solid pillars to hide behind (they stop bodies and discs), so
 * a fight becomes hunting and flushing out rather than trading throws across a gap.
 */
function wideArena(spec: ArenaSpec, rng: Rng): ArenaDef {
  const R = 11, platforms: PlatformDef[] = [{ x: 0, y: 0, z: 13.2, r: R, side: 0 }, { x: 0, y: 0, z: -13.2, r: R, side: 1 }];
  const barriers: BarrierDef[] = [];
  if (spec.layout === 'maze') for (const p of platforms) {
    // a ring of five pillars and one at the centre-front, jittered so no two maze tiers are identical; the spawn
    // point at the deck centre and the front edge stay clear
    const front = p.side === 0 ? -1 : 1;
    const spots: [number, number][] = [[-6.2, 0.5], [6.2, 0.5], [-3.2, 4.6], [3.2, 4.6], [0, -4.2], [0, 6.8]];
    for (const [sx, sz] of spots) barriers.push({ x: p.x + sx + rng.range(-0.5, 0.5), y: p.y + 1.4, z: p.z + sz * front * -1 + rng.range(-0.4, 0.4), hx: 0.75, hy: 1.4, hz: 0.75, yaw: rng.range(-0.3, 0.3), hp: 0, pillar: true });
  }
  for (let i = 0; i < (spec.barriers ?? 0); i++) { const x = (i - ((spec.barriers ?? 1) - 1) / 2) * 7; barriers.push({ x, y: 2.4, z: 0, hx: 2.4, hy: 1.5, hz: 0.25, yaw: rng.range(-0.25, 0.25), hp: 3 }); }
  for (let i = 0; i < (spec.volatile ?? 0); i++) barriers.push({ x: (i - ((spec.volatile ?? 1) - 1) / 2) * 5, y: 2, z: 0, hx: 0.8, hy: 0.8, hz: 0.8, yaw: Math.PI / 4, hp: 1, volatile: true, spin: 0.7 });
  return { sides: spec.sides ?? 8, radius: 29, ceiling: 18, floor: -9, platforms, barriers };
}

// The floor is shared for simulation purposes only. Streets and buildings are
// defined once here for collision, navigation, the HUD and the rendered city.
export const STREET_HALF = 19, BLOCK = 52, CONTACT = 14;

/** Half extents and height of every street prop, matching scripts/blender/build_props.py with its front to +Z. */
const PROP: Readonly<Record<StreetProp, readonly [number, number, number]>> = {
  'cargo-pod': [2.1, 1.6, 3], 'parked-flyer': [2.1, 1.85, 1.9], kiosk: [3, 1.6, 3.1], vending: [1.65, 0.65, 2.7], tram: [1.1, 4.3, 3.3],
  reactor: [1.5, 1.5, 4.7], 'light-tree': [1.1, 1.1, 3.2], monument: [2.1, 2.1, 7.2], 'dj-booth': [3, 1.3, 3.7], 'crash-rail': [3, 0.48, 0.88],
};
const ZONE_NAMES: Readonly<Record<Zone, readonly string[]>> = {
  hangar: ['Launch Apron', 'Flight Deck Nine'], market: ['Lantern Market', 'Night Kitchen Row'], transit: ['Interchange Hall', 'Terminal East'], plaza: ['Founders Plaza', 'Champion Steps'],
  reactor: ['Reactor Row', 'Coolant Works'], garden: ['Glass Garden', 'Orchard of Light'], club: ['Pulse District', 'The Undertone'],
};
/** [prop, x, z offset from the district centre, quarter turns]. The centre lane and the patrol's marks stay clear. */
type Placed = readonly [StreetProp, number, number, number?];
const LAYOUTS: Readonly<Record<Zone, readonly Placed[]>> = {
  hangar: [['parked-flyer', 11, 4, 1], ['parked-flyer', -11.5, -5, 3], ['cargo-pod', -10.5, 7], ['cargo-pod', -15.5, 5, 1], ['cargo-pod', 14.5, -8], ['crash-rail', 0, 2]],
  market: [['kiosk', 13.6, 5, 3], ['kiosk', -13.6, -2, 1], ['crash-rail', 7, 4], ['crash-rail', -7, 7], ['vending', -17.2, 7, 1], ['vending', 16.8, -6, 3], ['cargo-pod', -10.5, -11]],
  transit: [['tram', 12.6, 3], ['tram', -12.6, -3], ['vending', -16.8, 9, 1], ['vending', 16.8, -9, 3], ['crash-rail', 0, 9]],
  plaza: [['monument', 0, 4], ['light-tree', 11, 9], ['light-tree', -11, 9], ['light-tree', 12, -8], ['light-tree', -12, -8], ['crash-rail', 12, 1, 1], ['crash-rail', -12, 1, 1]],
  reactor: [['reactor', 7.5, 6], ['reactor', -7.5, 2], ['reactor', 12.5, -4], ['reactor', -12.5, -8], ['cargo-pod', 15, 8, 1], ['cargo-pod', -15, 8, 1], ['crash-rail', 0, 9]],
  garden: [['light-tree', 6.5, 7], ['light-tree', -8, 4], ['light-tree', 13, 0], ['light-tree', -14, -4], ['light-tree', 9.5, -7], ['light-tree', -11, 11], ['crash-rail', 0, 1.5], ['crash-rail', -11, -11]],
  club: [['dj-booth', 0, -12.4], ['vending', 16.8, 6, 3], ['vending', -16.8, 6, 1], ['crash-rail', 12, -1, 1], ['crash-rail', -12, -1, 1], ['cargo-pod', 14.5, -9, 1], ['cargo-pod', -14.5, -9, 1]],
};
/** Districts open to the skyline instead of walled in by buildings. */
export const openZone = (z: Zone) => z === 'plaza' || z === 'garden';

function roamArena(spec: ArenaSpec, rng: Rng): ArenaDef {
  const count = spec.districtCount ?? 3;
  const start = BLOCK * (count - 1) / 2;
  const radius = start + 38;
  const platforms: PlatformDef[] = [
    { x: 0, y: 0, z: 0, r: radius, side: 0, spawn: { x: 0, z: start + 26 } },
    { x: 0, y: 0, z: 0, r: radius, side: 1, spawn: { x: 0, z: start - 4 }, ghost: true },
  ];
  const barriers: BarrierDef[] = [], districts: District[] = [], racks: { x: number; z: number }[] = [];
  const block = (street: BarrierDef['street'], x: number, z: number, hx: number, hz: number, height: number, more: Partial<BarrierDef> = {}) =>
    barriers.push({ street, x, z, hx, hz, y: height / 2, hy: height / 2, yaw: 0, hp: 0, pillar: true, ...more }) - 1;
  const put = (prop: StreetProp, x: number, z: number, turn = 0) => { const [w, d, h] = PROP[prop], side = turn % 2 === 1; block('cover', x, z, side ? d : w, side ? w : d, h, { prop, face: turn * Math.PI / 2 }); };
  const first = rng.int(0, ZONES.length - 1), mirror = rng.next() < .5 ? 1 : -1;
  for (let i = 0; i < count; i++) {
    const z = start - i * BLOCK, flip = i % 2 ? -mirror : mirror, zone = ZONES[(first + i * 3) % ZONES.length];
    const gate = block('gate', 0, z - 15, STREET_HALF, .32, 6), names = ZONE_NAMES[zone];
    const layout = LAYOUTS[zone].map(([p, x, dz, turn = 0]) => [p, x * flip, dz, turn && flip < 0 ? 4 - turn : turn] as const);
    for (const [p, x, dz, turn] of layout) put(p, x, z + dz, turn);
    const at = (list: readonly (readonly [number, number, number])[]) => list.map(([x, dz, phase], k, all) => ({ x: x * flip, z: z + dz, r: zone === 'club' ? 4.1 : 2.2, phase: phase || k / all.length }));
    districts.push({
      z, gate, zone, name: names[Math.floor(i / ZONES.length + rng.next() * names.length) % names.length], fork: flip * rng.range(1, 4),
      pads: zone === 'club' ? at([[-5, 6, 0], [5, 6, 0], [5, -5, 0], [-5, -5, 0]]) : zone === 'reactor' ? at([[0, 4, 0], [3.5, -2, 0], [-3.5, -7, 0], [9, 0, 0], [-10, -3, 0]]) : undefined,
      trees: zone === 'garden' || zone === 'plaza' ? layout.filter(([p]) => p === 'light-tree').map(([, x, dz]) => ({ x, z: z + dz })) : undefined,
    });
    // one staff where the walk begins, one before the duelist at the end
    if (i === 0 || i === count - 1) racks.push({ x: flip * 4.2, z: z + 12.4 });
    // buildings stand flush with the kerb; open districts end at a balustrade you see over
    for (const s of [-1, 1]) block('tower', s * (STREET_HALF + 5), z, 5, BLOCK / 2, openZone(zone) ? 1.1 : 20);
    if (i < count - 1) {
      // The street forks round an island block of shops, or a pair of trams laid up between districts.
      const { fork } = districts[i];
      if (i % 2) for (const s of [-1, 1]) block('divider', fork + s * 2.1, z - BLOCK / 2, 1.1, 4.3, 3.3, { prop: 'tram' });
      else block('divider', fork, z - BLOCK / 2, 5, 7, 9);
      for (const s of [-1, 1]) block('tower', s * 17, z - BLOCK / 2, 2, 6, 11);
    }
  }
  for (const s of [-1, 1]) {
    block('tower', s * (STREET_HALF + 5), start + 29, 5, 3, 16);
    block('tower', 0, s * (start + 33), STREET_HALF + 1, 1, 14);
  }
  for (let i = 0; i < (spec.volatile ?? 0); i++) {
    const d = districts[i % count];
    barriers.push({ x: (i % 2 ? 1 : -1) * (5 + Math.floor(i / count) * 2), y: 1.5, z: d.z - 1,
      hx: .8, hy: .8, hz: .8, yaw: 0, hp: 1, volatile: true, spin: .7 });
  }
  return { sides: 8, radius: radius + 2, ceiling: 48, floor: 0, platforms, barriers, districts, racks, sinkhole: count > 1 ? 1 + first % (count - 1) : undefined };
}
function gapOk(a: PlatformDef, b: PlatformDef, ax = a.x, ay = a.y, az = a.z, bx = b.x, by = b.y, bz = b.z) {
  return Math.hypot(ax - bx, az - bz) - a.r - b.r <= HOP_GAP && Math.abs(ay - by) <= HOP_RISE;
}

/** A generated arena must pass this before the player enters it: reachability, clearance and safe spawns. */
export function validateArena(a: ArenaDef): string[] {
  const issues: string[] = [];
  for (const side of [0, 1] as const) {
    const list = a.platforms.filter((p) => p.side === side);
    if (!list.length) { issues.push(`side ${side} has no platform`); continue; }
    for (const useAlt of [false, true]) {
      const pos = (p: PlatformDef) => (useAlt && p.alt ? p.alt : p);
      const seen = new Set<number>([0]); const q = [0];
      while (q.length) { const i = q.pop()!; for (let j = 0; j < list.length; j++) if (!seen.has(j)) { const A = pos(list[i]), B = pos(list[j]); if (gapOk(list[i], list[j], A.x, A.y, A.z, B.x, B.y, B.z)) { seen.add(j); q.push(j); } } }
      if (seen.size !== list.length) issues.push(`side ${side} platforms not all reachable${useAlt ? ' (shifted)' : ''}`);
    }
  }
  for (let i = 0; i < a.platforms.length; i++) for (let j = i + 1; j < a.platforms.length; j++) {
    const p = a.platforms[i], q = a.platforms[j];
    if (p.ghost || q.ghost) continue; // a shared floor's collision copy sits on the floor by design
    if (Math.hypot(p.x - q.x, p.z - q.z) < p.r + q.r + 0.3 && Math.abs(p.y - q.y) < 1) issues.push(`platforms ${i}/${j} overlap`);
  }
  const apothemLimit = a.radius - 1.5;
  for (const p of a.platforms) { const m = p.move; if (Math.hypot(Math.abs(p.x) + (m?.ax ?? 0), Math.abs(p.z) + (m?.az ?? 0)) + p.r > apothemLimit) issues.push('platform outside arena bounds'); }
  for (const b of a.barriers) for (const p of a.platforms) {
    // maze pillars stand on decks by design: they only have to leave the spawn point at the centre clear
    if (b.pillar) { const sx = p.x + (p.spawn?.x ?? 0), sz = p.z + (p.spawn?.z ?? 0); if (Math.hypot(b.x - sx, b.z - sz) < 2.4 && Math.abs(b.y - p.y) < 3) issues.push('pillar on a spawn point'); continue; }
    // a free-roam floor carries its hazards on purpose; only its spawn points have to stay clear
    if (p.spawn) { if (!b.orbit && Math.hypot(b.x - p.x - p.spawn.x, b.z - p.z - p.spawn.z) < 3.5 && b.y - b.hy < p.y + 2) issues.push('barrier on a roam spawn'); continue; }
    if (!b.orbit && Math.hypot(b.x - p.x, b.z - p.z) < p.r - 1 && b.y - b.hy < p.y + 2 && b.y + b.hy > p.y) issues.push('barrier blocks a spawn platform');
  }
  if (a.sides < 4 || a.sides > 12) issues.push('unsupported wall count');
  return issues;
}

/** Inward wall planes of the regular-polygon chamber: outward normal (nx,nz) at distance `radius`. */
export function wallNormals(a: ArenaDef): { nx: number; nz: number }[] {
  const out = [];
  for (let i = 0; i < a.sides; i++) { const ang = ((i + 0.5) / a.sides) * TAU; out.push({ nx: Math.cos(ang), nz: Math.sin(ang) }); }
  return out;
}
