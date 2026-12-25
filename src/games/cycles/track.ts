import { Rng, TAU, wrapAngle } from '../../engine/math';
import { layoutKnots, type Layout } from './layouts';

/** Built sections of trackside world. The simulation ignores them; they drive what gets built around the ribbon. */
export type FeatureKind = 'tunnel' | 'bridge' | 'canyon';
export interface TrackFeature { kind: FeatureKind; i0: number; i1: number }
/** A break in the road: a kicker lifts riders off at sample i0 and the landing deck starts at i1. The simulation knows about these. */
export interface Gap { i0: number; i1: number }
export const KICKER = 18, KICKER_RISE = 2.1;

export interface TrackSpec { seed: number; closed: boolean; radius: number; wobble: number; elevation: number; width: number; knots: number; length?: number;
  /** Closed circuits: number of inward bends (0 = plain oval), how deep they cut (0..0.5), and how far the loop is stretched. */ lobes?: number; depth?: number; stretch?: number;
  /** Rolling terrain: crest-to-dip height in metres and how many crests the lap carries. Smooth, unlike `elevation`. */ hills?: number; hillCount?: number;
  /** Trackside sections to build: enclosed tunnels, elevated bridge spans, and city canyons walled by towers. */ tunnels?: number; bridges?: number; canyons?: number;
  /** Corner banking: peak cross-slope (rise per metre of lateral offset) the outside of a corner is lifted by. */ bank?: number;
  /** Jumps to cut into the straightest parts of the lap, and how wide each break is in metres. */ jumps?: number; gapLength?: number;
  /** Digital town: a street circuit traced round a carved grid of city blocks (right-angle corners), `town` = block size in metres. */ town?: number;
  /** A named course plan (see layouts.ts). Left out, or 'loop', gives the wobbled oval. */ layout?: Layout }
export interface Track {
  spec: TrackSpec; closed: boolean; n: number; step: number; length: number; width: number;
  x: Float32Array; y: Float32Array; z: Float32Array; tx: Float32Array; tz: Float32Array; curv: Float32Array;
  /** Cross-slope at each sample: the surface height at lateral offset d is y[i] + bank[i] * d. */ bank: Float32Array;
  features: TrackFeature[]; gaps: Gap[];
  /** 1 where another part of the course passes close by or over: nothing solid is built there. Only set for named plans. */ close?: Uint8Array;
}
/** True where the course runs beside, over or under itself. */
export const crowded = (t: Track, a: number, b = a) => { if (!t.close) return false; for (let i = Math.floor(a); i <= b; i++) if (t.close[((i % t.n) + t.n) % t.n]) return true; return false; };
/** The break sample i falls inside, if any. */
export function gapAt(t: Track, i: number): Gap | undefined { for (const g of t.gaps) if (i > g.i0 && i < g.i1) return g; return undefined; }
/** Surface height at a lateral offset, with the corner's cross-slope applied. */
export function surfaceY(t: Track, i: number, d: number) { return t.y[i] + t.bank[i] * d; }
/** True where sample i sits inside a built section of the given kind. */
export function inFeature(t: Track, i: number, kind: FeatureKind) {
  for (const f of t.features) if (f.kind === kind && ((i >= f.i0 && i <= f.i1) || (f.i1 >= t.n && i + t.n >= f.i0 && i + t.n <= f.i1))) return true;
  return false;
}

function catmull(p0: number, p1: number, p2: number, p3: number, t: number) { const t2 = t * t, t3 = t2 * t; return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3); }

function generate(spec: TrackSpec, wobble: number, relax = 1): Track {
  const rng = new Rng(spec.seed), lobes = spec.closed ? spec.lobes ?? 0 : 0, depth = (spec.depth ?? 0) * relax; let K = Math.max(spec.knots, lobes * 5); const cx: number[] = [], cy: number[] = [], cz: number[] = [];
  const plan = spec.layout && !spec.town ? layoutKnots(spec.layout, spec.closed, rng, spec.closed ? spec.radius * TAU * 1.08 : spec.length ?? 1400, 1 + (1 - relax) * 0.55) : null;
  if (plan) { for (const [x, z, y] of plan) { cx.push(x); cz.push(z); cy.push(y ?? 0); } }
  else if (spec.closed && spec.town) townLoop(spec, rng, cx, cy, cz);
  else if (spec.closed) {
    // lobes pull the loop inward at intervals, giving hairpins, esses and straights instead of one long bend
    const stretch = spec.stretch ?? 1, sx = rng.range(0.85, 1.3) * stretch, sz = rng.range(0.85, 1.3) / Math.sqrt(stretch), phase = rng.range(0, TAU);
    for (let i = 0; i < K; i++) {
      const a = ((i + rng.range(-0.22, 0.22) * (lobes ? 0.5 : 1)) / K) * TAU, r = spec.radius * (1 + depth * Math.cos(lobes * a + phase)) * (1 + wobble * rng.range(-0.5, 0.5) * (lobes ? 0.5 : 1));
      cx.push(Math.cos(a) * r * sx); cz.push(Math.sin(a) * r * sz); cy.push(spec.elevation * rng.range(-1, 1));
    }
    cy[0] = 0; cy[1] *= 0.3; cy[K - 1] *= 0.3; // gentle start straight
  } else {
    const L = spec.length ?? 1400, seg = L / (K - 1); let x = 0;
    for (let i = 0; i < K; i++) { if (i > 1) x += rng.range(-1, 1) * seg * wobble * 1.1; cx.push(x); cz.push(i * seg); cy.push(i < 2 ? 0 : spec.elevation * rng.range(-1, 1)); }
  }
  if (plan || (spec.closed && spec.town)) K = cx.length;
  // dense sampling, then resample at an even ~2 m arc-length spacing
  const dense: number[] = []; const segs = spec.closed ? K : K - 1, SUB = 40;
  const at = (i: number) => (spec.closed ? (i + K) % K : Math.max(0, Math.min(K - 1, i)));
  for (let s = 0; s < segs; s++) for (let j = 0; j < SUB; j++) { const t = j / SUB; dense.push(catmull(cx[at(s - 1)], cx[at(s)], cx[at(s + 1)], cx[at(s + 2)], t), catmull(cy[at(s - 1)], cy[at(s)], cy[at(s + 1)], cy[at(s + 2)], t), catmull(cz[at(s - 1)], cz[at(s)], cz[at(s + 1)], cz[at(s + 2)], t)); }
  if (!spec.closed) dense.push(cx[K - 1], cy[K - 1], cz[K - 1]);
  const m = dense.length / 3; const acc = [0];
  for (let i = 1; i <= (spec.closed ? m : m - 1); i++) { const a = (i - 1) * 3, b = (i % m) * 3; acc.push(acc[i - 1] + Math.hypot(dense[b] - dense[a], dense[b + 2] - dense[a + 2])); }
  const length = acc[acc.length - 1]; const n = Math.max(32, Math.round(length / 2)); const step = length / (spec.closed ? n : n - 1);
  const t: Track = { spec, closed: spec.closed, n, step, length, width: spec.width, x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), tx: new Float32Array(n), tz: new Float32Array(n), curv: new Float32Array(n), bank: new Float32Array(n), features: [], gaps: [] };
  let k = 0;
  for (let i = 0; i < n; i++) {
    const d = Math.min(length - 1e-4, i * step); while (k < acc.length - 2 && acc[k + 1] < d) k++;
    const f = (d - acc[k]) / Math.max(1e-6, acc[k + 1] - acc[k]), a = k * 3, b = ((k + 1) % m) * 3;
    t.x[i] = dense[a] + (dense[b] - dense[a]) * f; t.y[i] = dense[a + 1] + (dense[b + 1] - dense[a + 1]) * f; t.z[i] = dense[a + 2] + (dense[b + 2] - dense[a + 2]) * f;
  }
  const idx = (i: number) => (spec.closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i)));
  for (let i = 0; i < n; i++) { const a = idx(i - 1), b = idx(i + 1); const dx = t.x[b] - t.x[a], dz = t.z[b] - t.z[a], l = Math.hypot(dx, dz) || 1; t.tx[i] = dx / l; t.tz[i] = dz / l; }
  for (let i = 0; i < n; i++) { const a = idx(i - 1), b = idx(i + 1); t.curv[i] = wrapAngle(Math.atan2(t.tx[b], t.tz[b]) - Math.atan2(t.tx[a], t.tz[a])) / (2 * step); }
  // Rolling terrain: a long sine profile gives crests and dips a rider can read and commit to, where the knot noise
  // above only ever gave bumps. Two harmonics keep a lap from feeling like one repeated hump.
  // a plan that crosses itself keeps its levels apart, so the rolling ground under it is gentler
  const hills = (spec.hills ?? 0) * relax * (plan ? 0.3 : 1);
  if (hills > 0.01) {
    const hc = Math.max(1, Math.round(spec.hillCount ?? 3)), ph = rng.range(0, TAU), ph2 = rng.range(0, TAU);
    for (let i = 0; i < n; i++) {
      // open courses run the profile along distance; a closed lap must come back to its own start height
      const u = spec.closed ? (i / n) * TAU : (i / (n - 1)) * TAU * hc * 0.5;
      const a = spec.closed ? hc * u : u, b = spec.closed ? hc * 2 * u : u * 2;
      let h = Math.sin(a + ph) * 0.68 + Math.sin(b + ph2) * 0.32;
      if (!spec.closed) h -= Math.sin(ph) * 0.68 + Math.sin(ph2) * 0.32; // a sprint starts level
      t.y[i] += h * hills;
    }
    // a closed lap uses whole harmonics of the loop, so the profile meets its own start height exactly
  }
  // smooth elevation so ramps stay rideable; rougher profiles get more passes so nothing turns into judder underwheel
  const passes = 6 + Math.round(Math.min(10, spec.elevation * 0.5));
  for (let pass = 0; pass < passes; pass++) { const c = t.y.slice(); for (let i = 0; i < n; i++) t.y[i] = (c[idx(i - 2)] + c[idx(i - 1)] + c[i] + c[idx(i + 1)] + c[idx(i + 2)]) / 5; }
  // corner banking: the outside of a bend is lifted, so a committed line through it is rewarded instead of punished
  const bank = (spec.bank ?? 0) * relax;
  if (bank > 0.001) {
    for (let i = 0; i < n; i++) t.bank[i] = Math.max(-bank, Math.min(bank, t.curv[i] * bank * 70));
    for (let pass = 0; pass < 8; pass++) { const c = t.bank.slice(); for (let i = 0; i < n; i++) t.bank[i] = (c[idx(i - 2)] + c[idx(i - 1)] + c[i] + c[idx(i + 1)] + c[idx(i + 2)]) / 5; }
    // a banked lap must still meet itself level at the line
    if (spec.closed) { const ramp = Math.min(n / 5, Math.round(70 / step)); for (let k = 0; k < ramp; k++) { const w = k / ramp; t.bank[k] *= w; t.bank[idx(-1 - k)] *= w; } }
  }
  if (plan) t.close = selfClose(t);
  t.features = placeFeatures(t, spec, rng);
  if (spec.jumps) cutGaps(t, spec);
  return t;
}

/**
 * Cuts jumps into the lap. Each one takes the straightest stretch in its share of the course (clear of the grid, the
 * finish and the bores), so a rider always sees the lip coming and lands with road ahead. No random numbers are drawn:
 * a course keeps the plan its seed gave it.
 */
function cutGaps(t: Track, spec: TrackSpec) {
  const m = (metres: number) => Math.round(metres / t.step), len = m(spec.gapLength ?? 22), up = m(KICKER), run = m(48), out = m(62);
  const lo = m(150), hi = t.n - m(130), jumps = spec.jumps!, share = (hi - lo) / jumps;
  if (share < run + len + out) return;
  const bore = (a: number, b: number) => t.features.some((f) => f.kind === 'tunnel' && b > f.i0 - m(12) && a < f.i1 + m(12));
  for (let k = 0; k < jumps; k++) {
    let best = -1, bend = 0.018;
    const after = t.gaps.length ? t.gaps[t.gaps.length - 1].i1 + run + out : 0;
    for (let i = Math.max(after, Math.round(lo + share * k)); i < lo + share * (k + 1) - len; i += 2) {
      if (bore(i - up, i + len + m(70)) || crowded(t, i - up, i + len + m(40))) continue; // a big jump would meet the crown of a bore
      let c = 0; for (let j = i - run; j <= i + len + out; j += 2) c = Math.max(c, Math.abs(t.curv[j]));
      if (c < bend) { bend = c; best = i; }
    }
    if (best < 0) continue;
    const i0 = best, i1 = best + len, a = i0 - run, b = i1 + out, ya = t.y[a], yb = t.y[b];
    // level the approach and the landing onto one straight grade, blended into the terrain at both ends
    const ease = (u: number) => u * u * (3 - 2 * u);
    for (let j = a; j <= b; j++) {
      const w = ease(Math.min(1, (j - a) / m(24), (b - j) / m(30)));
      t.y[j] += (ya + (yb - ya) * (j - a) / (b - a) - t.y[j]) * w; t.bank[j] *= 1 - w;
    }
    for (let j = i0 - up; j <= i0; j++) { const u = (j - i0 + up) / up; t.y[j] += KICKER_RISE * u * u; }
    t.gaps.push({ i0, i1 });
  }
}

/**
 * Lays out the built sections round a lap: enclosed tunnels, elevated bridge spans and tower-walled city canyons.
 * They never overlap, never sit on the start straight, and are only placed where the ribbon has room for them.
 */
/**
 * Street circuit for a digital town: a 4x3 grid of blocks with two to four cells carved out of its edge (only cells
 * that keep the shape in one piece), and the loop traced round what is left, so every corner is a right angle at a
 * street junction. Corners are chamfered by a few metres so the spline rounds them into a rideable turn rather than
 * overshooting, and long straights carry intermediate points so they stay straight.
 */
function townLoop(spec: TrackSpec, rng: Rng, cx: number[], cy: number[], cz: number[]) {
  const B = spec.town!, NX = 4, NZ = 3, on: boolean[][] = Array.from({ length: NX }, () => Array(NZ).fill(true));
  const connected = () => { const seen = new Set<string>(); let start: [number, number] | null = null; let count = 0; for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) if (on[i][j]) { count++; start ??= [i, j]; }
    if (!start) return false; const q = [start]; seen.add(start.join()); while (q.length) { const [i, j] = q.pop()!; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = i + a, v = j + b; if (u >= 0 && v >= 0 && u < NX && v < NZ && on[u][v] && !seen.has(u + ',' + v)) { seen.add(u + ',' + v); q.push([u, v]); } } } return seen.size === count; };
  // the outline must stay a simple loop: a removal is kept only if the rest is one piece with no holes (edge cells only)
  const carve = rng.int(2, 4);
  for (let k = 0, tries = 0; k < carve && tries < 60; tries++) { const i = rng.int(0, NX - 1), j = rng.int(0, NZ - 1); if (!on[i][j] || (i > 0 && i < NX - 1 && j > 0 && j < NZ - 1)) continue; on[i][j] = false; if (!connected() || on.flat().filter(Boolean).length < 6) { on[i][j] = true; continue; } k++; }
  // directed boundary edges (counter-clockwise round the filled cells), chained into a polygon
  const edges = new Map<string, [number, number]>();
  for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) if (on[i][j]) {
    const f = (u: number, v: number) => u >= 0 && v >= 0 && u < NX && v < NZ && on[u][v];
    if (!f(i, j - 1)) edges.set(`${i},${j}`, [i + 1, j]); if (!f(i + 1, j)) edges.set(`${i + 1},${j}`, [i + 1, j + 1]);
    if (!f(i, j + 1)) edges.set(`${i + 1},${j + 1}`, [i, j + 1]); if (!f(i - 1, j)) edges.set(`${i},${j + 1}`, [i, j]);
  }
  const first = edges.keys().next().value as string; const poly: [number, number][] = []; let cur = first;
  for (let g = 0; g < 64; g++) { const [a, b] = cur.split(',').map(Number); poly.push([a, b]); const nxt = edges.get(cur)!; cur = nxt.join(','); if (cur === first) break; }
  // keep only real corners, then chamfer each one and fill long sides
  const pts = poly.filter((p, i) => { const a = poly[(i - 1 + poly.length) % poly.length], b = poly[(i + 1) % poly.length]; return (p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]) !== 0; });
  const ox = (NX * B) / 2, oz = (NZ * B) / 2, ch = Math.min(26, B * 0.24), L = pts.length;
  for (let i = 0; i < L; i++) {
    const p = pts[i], q = pts[(i + 1) % L], px = p[0] * B - ox, pz = p[1] * B - oz, qx = q[0] * B - ox, qz = q[1] * B - oz, len = Math.hypot(qx - px, qz - pz), ux = (qx - px) / len, uz = (qz - pz) / len;
    const n = Math.max(1, Math.round((len - 2 * ch) / 48));
    for (let k = 0; k <= n; k++) { const d = ch + ((len - 2 * ch) * k) / n; cx.push(px + ux * d); cz.push(pz + uz * d); cy.push(0); }
  }
}

/** Marks every sample with another stretch of the course within a building's width of it, at any height. */
function selfClose(t: Track): Uint8Array {
  const out = new Uint8Array(t.n), reach = t.width * 0.5 + 34, skip = Math.round(90 / t.step);
  for (let i = 0; i < t.n; i += 2) for (let j = i + skip; j < t.n; j += 2) { if (t.closed && t.n - j + i < skip) continue; if (Math.abs(t.x[i] - t.x[j]) < reach && Math.hypot(t.x[i] - t.x[j], t.z[i] - t.z[j]) < reach) out[i] = out[j] = out[Math.min(t.n - 1, i + 1)] = out[Math.min(t.n - 1, j + 1)] = 1; }
  return out;
}

function placeFeatures(t: Track, spec: TrackSpec, rng: Rng): TrackFeature[] {
  const out: TrackFeature[] = []; const n = t.n, step = t.step;
  const want: [FeatureKind, number, number][] = [ // kind, count, length in metres
    ['tunnel', Math.round(spec.tunnels ?? 0), 110],
    ['bridge', Math.round(spec.bridges ?? 0), 150],
    ['canyon', Math.round(spec.canyons ?? 0), 210],
  ];
  const total = want.reduce((s, w) => s + w[1], 0); if (!total) return out;
  // keep the start straight clear so a rider can see the grid, the gantry and the first corner
  const lo = Math.round(55 / step), hi = n - Math.round(45 / step);
  const usable = hi - lo; if (usable < 40) return out;
  // round-robin the kinds so a lap alternates rather than running three tunnels back to back
  const queues = want.filter((w) => w[1] > 0).map(([kind, count, metres]) => ({ kind, left: count, len: Math.max(16, Math.round(metres / step)) }));
  const woven: { kind: FeatureKind; len: number }[] = [];
  while (queues.some((q) => q.left > 0)) for (const q of queues) if (q.left > 0) { q.left--; woven.push({ kind: q.kind, len: q.len }); }
  const gap = Math.round(60 / step), need = woven.reduce((s, w) => s + w.len + gap, 0);
  const scale = need > usable ? usable / need : 1;
  let cursor = lo + Math.round(rng.range(0, 20));
  for (const s of woven) {
    const len = Math.max(14, Math.round(s.len * scale)); while (cursor + len <= hi && crowded(t, cursor, cursor + len)) cursor += 4; // clear of any flyover
    const i0 = cursor, i1 = i0 + len;
    if (i1 > hi) break;
    out.push({ kind: s.kind, i0, i1 }); cursor = i1 + Math.max(10, Math.round(gap * scale));
  }
  return out;
}

/** Navigability checks: corners wide enough for the ribbon and no near self-overlap. */
export function validateTrack(t: Track): string[] {
  const issues: string[] = []; let maxC = 0; for (let i = 0; i < t.n; i++) maxC = Math.max(maxC, Math.abs(t.curv[i]));
  if (maxC > 1 / (t.width * 0.62)) issues.push('corner tighter than track width allows');
  const gap = Math.ceil((t.width * 2.2) / t.step), minD = t.width + 3;
  outer: for (let i = 0; i < t.n; i += 3) for (let j = i + gap; j < t.n; j += 3) {
    if (t.closed && t.n - j + i < gap) continue;
    if (Math.hypot(t.x[i] - t.x[j], t.z[i] - t.z[j]) < minD && Math.abs(t.y[i] - t.y[j]) < 6) { issues.push('track overlaps itself'); break outer; }
  }
  if (t.length < 300) issues.push('track too short');
  return issues;
}

/** Builds a track and relaxes it until it validates, so no generated circuit reaches the player unchecked. */
export function buildTrack(spec: TrackSpec): Track {
  let w = spec.wobble, k = 1, t = generate(spec, w, k);
  for (let i = 0; i < 12 && validateTrack(t).length; i++) { w *= 0.8; k *= 0.86; t = generate(spec, w, k); }
  return t;
}

export function wrapIdx(t: Track, i: number) { return t.closed ? ((i % t.n) + t.n) % t.n : Math.max(0, Math.min(t.n - 1, i)); }
/** Nearest centre-line sample, searched in a window around a hint index. */
export function nearestIdx(t: Track, x: number, z: number, hint: number, window = 14): number {
  let best = hint, bd = Infinity;
  for (let k = -window; k <= window; k++) { const i = wrapIdx(t, hint + k); const d = (t.x[i] - x) ** 2 + (t.z[i] - z) ** 2; if (d < bd) { bd = d; best = i; } }
  return best;
}
/** Lateral offset (right positive) relative to the centre line at sample i. */
export function lateral(t: Track, i: number, x: number, z: number) { return (x - t.x[i]) * -t.tz[i] + (z - t.z[i]) * t.tx[i]; }
export function trackPoint(t: Track, i: number, d: number, out: { x: number; y: number; z: number }) { i = wrapIdx(t, i); out.x = t.x[i] - t.tz[i] * d; out.y = t.y[i] + t.bank[i] * d; out.z = t.z[i] + t.tx[i] * d; return out; }
