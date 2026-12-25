import { type Rng, TAU } from '../../engine/math';

/** 🗺️ Course plans. A plain 'loop' is a wobbled oval; the rest have a shape you could draw from memory. */
export type Layout = 'loop' | 'eight' | 'trefoil' | 'switchback' | 'hex' | 'dragway' | 'corkscrew' | 'serpent' | 'helix' | 'cliff' | 'terraces';
export const LAYOUT_NAME: Readonly<Record<Layout, string>> = {
  loop: 'CIRCUIT', eight: 'FIGURE EIGHT', trefoil: 'TRIPLE KNOT', switchback: 'SWITCHBACK CLIMB', hex: 'HEX STREETS', dragway: 'TWIN DRAGWAY', corkscrew: 'CORKSCREW PIT',
  serpent: 'SERPENT RUN', helix: 'HELIX DROP', cliff: 'CLIFF DESCENT', terraces: 'FREEFALL TERRACES',
};
/** One line on how each plan is ridden. */
export const LAYOUT_NOTE: Readonly<Record<Layout, string>> = {
  loop: 'Sweeping bends and short straights.', eight: 'The course flies over itself in the middle. Riders you see below are on your lap.', trefoil: 'Three flyovers tied in a knot. It never stops turning, so hold one long line.',
  switchback: 'Hairpins stacked up a hillside, then a flat-out dive back to the line. Brake hard, turn in late, boost out.', hex: 'Streets between hexagon blocks. Every corner is the same 60 degree cut, so find the rhythm.', dragway: 'Two huge straights and two tight ends. Save the boost, draft, and out-brake them.',
  corkscrew: 'Wind down into the pit, then climb out underneath everything you rode.', serpent: 'Left, right, left, each one tighter than the last.', helix: 'A tower with a road round it. Drop two and a half turns, and do not drift wide.', cliff: 'Zigzag down the face. Every hairpin is a place to pass.', terraces: 'Flat shelves with steep drops between. Pick your line before the edge.',
};
export const CLOSED_LAYOUTS: readonly Layout[] = ['eight', 'hex', 'switchback', 'trefoil', 'dragway', 'loop', 'corkscrew'];
export const SPRINT_LAYOUTS: readonly Layout[] = ['serpent', 'helix', 'terraces', 'cliff', 'loop'];

type Knot = readonly [x: number, z: number, y?: number];
/** Metres between levels wherever a course crosses itself. */ const LIFT = 13;
const lengthOf = (k: readonly Knot[], closed: boolean) => k.reduce((s, p, i) => (i || closed ? s + Math.hypot(p[0] - k[(i - 1 + k.length) % k.length][0], p[1] - k[(i - 1 + k.length) % k.length][1]) : s), 0);
const round = (n: number, f: (t: number) => Knot): Knot[] => Array.from({ length: n }, (_, i) => f((i / n) * TAU));
/** Straight runs joined by arcs: walks a list of [metres, turn in degrees, turn radius, height at the end] legs. */
function walk(legs: readonly (readonly [run: number, turn: number, radius: number, y: number])[]): Knot[] {
  const out: Knot[] = []; let x = 0, z = 0, h = 0, y = 0;
  for (const [run, turn, radius, end] of legs) {
    const n = Math.max(1, Math.round(run / 48)), arc = Math.abs(turn) * Math.PI / 180, total = run + arc * radius, y0 = y; let gone = 0; const lift = (d: number) => y0 + (end - y0) * (d / Math.max(1, total));
    for (let k = 0; k < n && run > 0; k++) { x += Math.sin(h) * run / n; z += Math.cos(h) * run / n; gone += run / n; out.push([x, z, lift(gone)]); }
    if (turn) { const s = Math.sign(turn), m = Math.max(2, Math.ceil(arc / 0.5)), cx = x + Math.cos(h) * radius * s, cz = z - Math.sin(h) * radius * s; for (let k = 1; k <= m; k++) { const a = h + s * arc * k / m; x = cx - Math.cos(a) * radius * s; z = cz + Math.sin(a) * radius * s; out.push([x, z, lift(gone + arc * radius * k / m)]); } h += s * arc; }
    y = end;
  }
  return out;
}

/** How much the hexagon blocks are drawn out along one axis: gives the streets some real straights. */ const LONG = 1;
/** The outline of a clump of hexagon blocks, corners cut so the road can take them. */
function hexStreets(rng: Rng): Knot[] {
  const all: [number, number][] = []; for (let q = -1; q <= 1; q++) for (let r = -1; r <= 1; r++) if (Math.abs(q + r) <= 1) all.push([q, r]);
  const key = (x: number, z: number) => `${Math.round(x * 100)},${Math.round(z * 100)}`, corner = (q: number, r: number, k: number): [number, number] => { const a = (k * 60 + 30) * Math.PI / 180, cx = Math.sqrt(3) * (q + r / 2), cz = (1.5 + LONG) * r; return [cx + Math.cos(a), cz + Math.sin(a) + Math.sign(Math.sin(a)) * LONG / 2]; };
  const outline = (cells: readonly [number, number][]) => {
    const edges = new Map<string, { a: [number, number]; b: [number, number] }>(); for (const [q, r] of cells) for (let k = 0; k < 6; k++) { const a = corner(q, r, k), b = corner(q, r, (k + 1) % 6), back = key(...b) + '|' + key(...a); if (edges.has(back)) edges.delete(back); else edges.set(key(...a) + '|' + key(...b), { a, b }); }
    const from = new Map([...edges.values()].map((e) => [key(...e.a), e])); if (from.size !== edges.size) return null; const first = [...edges.values()][0], loop: [number, number][] = []; let e = first;
    do { loop.push(e.a); const next = from.get(key(...e.b)); if (!next) return null; e = next; } while (e !== first && loop.length < 99); return loop.length === edges.size ? loop : null;
  };
  let cells = all, best = outline(all)!; for (let k = 0, tries = 0; k < 3 && tries < 40; tries++) { const drop = rng.int(0, cells.length - 1), rest = cells.filter((_, i) => i !== drop), o = outline(rest); if (o && rest.length >= 4) { cells = rest; best = o; k++; } }
  // each side keeps a straight middle; the corners between are rounded by the spline
  return best.flatMap((p, i) => { const q = best[(i + 1) % best.length]; return [0.24, 0.5, 0.76].map((u): Knot => [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, 0]); });
}

const CLOSED: Readonly<Record<string, (rng: Rng) => { knots: Knot[]; scale: boolean; long?: number }>> = {
  eight: (rng) => { const w = rng.range(0.72, 0.95); return { scale: true, knots: round(26, (t) => [Math.sin(t) * 1.55, Math.sin(2 * t) * w, Math.cos(t) * LIFT / 2]) }; },
  trefoil: () => ({ scale: true, knots: round(36, (t) => [Math.sin(t) + 2 * Math.sin(2 * t), Math.cos(t) - 2 * Math.cos(2 * t), -Math.sin(3 * t) * LIFT * 0.55]) }),
  hex: (rng) => ({ scale: true, long: 1.16, knots: hexStreets(rng) }),
  dragway: (rng) => { const k = rng.range(0.12, 0.2); return { scale: true, knots: [...[-1.7, -1.1, -0.4, 0.4, 1.1, 1.7].map((x): Knot => [x, -0.42 + (Math.abs(x) < 0.5 ? k * Math.sign(x) * 0.6 : 0), 0]), [2.05, -0.27, 0], [2.18, 0, 0], [2.05, 0.27, 0], ...[1.7, 1.1, 0.4, -0.4, -1.1, -1.7].map((x): Knot => [x, 0.42, Math.abs(x) < 1.2 ? 7 : 1]), [-2.05, 0.27, 0], [-2.18, 0, 0], [-2.05, -0.27, 0]] }; },
  switchback: (rng) => {
    // rows of road stacked up a slope, closed by one long dive down the side
    const row = rng.range(170, 205), R = 28, legs: [number, number, number, number][] = [[row, 180, R, 4], [row, -180, R, 8], [row, 180, R, 12], [row, -180, R, 16], [row, 180, R, 20]], up = walk(legs), [x0, z0] = up[up.length - 1];
    // out past the start of the rows, down the outside, and back in underneath to the grid
    return { scale: false, knots: [...up, [x0, z0 - 60, 20], [x0, z0 - 120, 18], [x0, -30, 14], [x0 - 9, -66, 12], [x0 - 34, -94, 10], [x0 - 74, -106, 8], [x0 * 0.45, -108, 5], [64, -106, 3], [28, -94, 1.6], [6, -66, 0.6], [0, -30, 0]] };
  },
  corkscrew: () => {
    // two turns down into the pit, then out along the floor beneath the coils and back up round the outside
    const N = 24, knots: Knot[] = Array.from({ length: N + 1 }, (_, i) => { const u = i / N, a = u * TAU * 2, r = 150 - 82 * u; return [Math.cos(a) * r, Math.sin(a) * r, -30 * u]; });
    return { scale: false, knots: [...knots, [66, 46, -31], [65, 96, -32], [65, 146, -32], [76, 188, -30], [108, 212, -27], [148, 206, -23], [180, 176, -18], [200, 126, -13], [210, 70, -9], [213, 12, -6], [212, -44, -3], [203, -76, -1.5], [182, -90, -.8], [160, -78, -.3], [151, -46, 0]] };
  },
};
const OPEN: Readonly<Record<string, (rng: Rng, length: number) => Knot[]>> = {
  serpent: (rng, L) => { const s = rng.chance(0.5) ? 1 : -1, legs: [number, number, number, number][] = [[110, 0, 0, 0]]; let used = 110, k = 0, y = 0; while (used < L - 220) { const tight = 78 - 40 * Math.min(1, used / L), turn = (k % 2 ? -1 : 1) * s * (k ? 116 : 58), run = 62 + (k % 3) * 34; y -= 1.6; legs.push([run, turn, tight, y]); used += run + Math.abs(turn) * Math.PI / 180 * tight; k++; } legs.push([160, 0, 0, y]); return walk(legs); },
  helix: (rng, L) => { const s = rng.chance(0.5) ? 1 : -1, R = 88, drop = LIFT, lead = Math.max(160, (L - R * TAU * 2.5) / 2 - 40), legs: [number, number, number, number][] = [[lead * 0.6, -28 * s, 120, 6], [lead * 0.4, 28 * s, 120, 6]]; let y = 6; for (let k = 0; k < 10; k++) { y -= drop / 4; legs.push([0, 90 * s, R, y]); } legs.push([lead * 0.5, -40 * s, 110, y - 2], [lead * 0.5, 0, 0, y - 2]); return walk(legs); },
  cliff: (rng, L) => { const s = rng.chance(0.5) ? 1 : -1, legs: [number, number, number, number][] = [[130, 90 * s, 46, -2]]; let used = 200, k = 0, y = -2; while (used < L - 260) { const run = 150 + (k % 3) * 36, R = 30 + (k % 2) * 6; y -= 6; legs.push([run, (k % 2 ? 1 : -1) * 180 * s, R, y]); used += run + Math.PI * R; k++; } legs.push([90, (k % 2 ? 1 : -1) * 90 * s, 46, y - 3], [150, 0, 0, y - 3]); return walk(legs); },
  terraces: (rng, L) => { const s = rng.chance(0.5) ? 1 : -1, legs: [number, number, number, number][] = [[120, 0, 0, 0]]; let used = 120, k = 0, y = 0; while (used < L - 240) { const turn = (k % 2 ? -1 : 1) * s * (34 + (k % 3) * 14); legs.push([70, turn, 120, y]); y -= 11; legs.push([62, 0, 0, y], [58, 0, 0, y]); used += 190 + Math.abs(turn) * Math.PI / 180 * 120; k++; } legs.push([140, 0, 0, y]); return walk(legs); },
};

/**
 * Control points for a named plan, or null for the plain loop. `ease` grows the plan when a course fails validation, which
 * opens every corner and widens every gap between neighbouring roads without changing the shape.
 */
export function layoutKnots(layout: Layout, closed: boolean, rng: Rng, metres: number, ease: number): Knot[] | null {
  if (closed) {
    const made = CLOSED[layout]?.(rng); if (!made) return null;
    const k = (made.scale ? metres * (made.long ?? 1) / lengthOf(made.knots, true) : Math.max(0.95, Math.min(1.25, metres / lengthOf(made.knots, true)))) * ease, flip = rng.chance(0.5) ? -1 : 1, turn = rng.range(0, TAU), c = Math.cos(turn), s = Math.sin(turn);
    return made.knots.map(([x, z, y]) => { const a = x * k * flip, b = z * k; return [a * c - b * s, a * s + b * c, y ?? 0]; });
  }
  return OPEN[layout]?.(rng, metres / ease)?.map(([x, z, y]) => [x * ease, z * ease, y ?? 0]) ?? null;
}
