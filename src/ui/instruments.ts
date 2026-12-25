import { fmtTime } from '../app/context';

/**
 * 🎛️ The live screen in the cockpit. Every machine family has its own cluster: swept light arcs, an analogue dial with a
 * needle, a stepped power ladder, or a sunburst round the speed. All four show the same readings at the same sizes, so
 * changing machine never means learning the dash again.
 */
export type ClusterStyle = 'arc' | 'needle' | 'bars' | 'rays';
export interface DashSkin { readonly style: ClusterStyle; /** the rider's light */ readonly tint: string; /** the machine's own second light */ readonly accent: string }
type Ctx = CanvasRenderingContext2D;
type Data = Record<string, any>;

export const DEFAULT_SKIN: DashSkin = { style: 'arc', tint: '#5fe6ff', accent: '#d8fbff' };
const W = 1024, H = 512, WHITE = '#f8feff', GOLD = '#ffc05e', RED = '#ff3b4e', MINT = '#59ffc4', TAU = Math.PI * 2;
/** 📐 Where each cluster puts its three instruments: speed, standings and map. */
const PLAN = {
  arc: { speed: [196, 208, 164], stats: 408, map: [842, 206, 322], round: true },
  needle: { speed: [196, 208, 164], stats: 408, map: [842, 206, 322], round: false },
  bars: { speed: [206, 176, 170], stats: 436, map: [842, 206, 322], round: false },
  rays: { speed: [474, 208, 160], stats: 34, map: [842, 206, 322], round: true },
} as const satisfies Record<ClusterStyle, { speed: readonly [number, number, number]; stats: number; map: readonly [number, number, number]; round: boolean }>;
const TOP_SPEED = { combat: 180, race: 300 } as const;
const SWEEP = { from: Math.PI * .78, span: Math.PI * 1.44 } as const;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v || 0));

/** '#rrggbb' at an opacity. */
const at = (hex: string, a: number) => hex + Math.round(clamp01(a) * 255).toString(16).padStart(2, '0');
const poly = (c: Ctx, pts: readonly (readonly [number, number])[]) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); };
const bevelled = (x: number, y: number, w: number, h: number, k: number) => [[x + k, y], [x + w, y], [x + w, y + h - k], [x + w - k, y + h], [x, y + h], [x, y + k]] as const;
const arc = (c: Ctx, x: number, y: number, r: number, a0: number, a1: number, w: number, col: string) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.arc(x, y, r, a0, a1); c.stroke(); };
/** ✨ A lit line: a wide faint pass under a bright core. Far cheaper in a headset than a canvas blur. */
const glowArc = (c: Ctx, x: number, y: number, r: number, a0: number, a1: number, w: number, col: string) => { arc(c, x, y, r, a0, a1, w * 2.6, at(col, .13)); arc(c, x, y, r, a0, a1, w * 1.6, at(col, .24)); arc(c, x, y, r, a0, a1, w, col); };
const ray = (c: Ctx, x: number, y: number, a: number, r0: number, r1: number, w: number, col: string) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0); c.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1); c.stroke(); };
const text = (c: Ctx, v: string, x: number, y: number, size: number, max: number, col = WHITE, align: CanvasTextAlign = 'left', weight = 700) => {
  c.fillStyle = col; c.textAlign = align; c.font = `${weight} ${size}px "Saira Condensed", sans-serif`; c.fillText(v, x, y, max);
};

const plates = new Map<string, HTMLCanvasElement>();
/** 🖼️ Everything that never changes, drawn once per machine: glass, cells, bezels, scales. */
function plate(skin: DashSkin, combat: boolean) {
  const key = [skin.style, skin.tint, skin.accent, combat].join(), had = plates.get(key); if (had) return had;
  if (plates.size > 6) plates.clear();
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d')!, { tint, accent, style } = skin, p = PLAN[style], [sx, sy, sr] = p.speed, [mx, my, ms] = p.map;
  // deep glass, lit from behind each instrument
  const base = c.createLinearGradient(0, 0, 0, H); base.addColorStop(0, '#0b1a26'); base.addColorStop(.5, '#040a11'); base.addColorStop(1, '#0a1621'); c.fillStyle = base; c.fillRect(0, 0, W, H);
  for (const [x, y, r, col, a] of [[sx, sy, 330, tint, .34], [mx, my, 270, tint, .2], [W / 2, H + 60, 420, accent, .16]] as const) { const g = c.createRadialGradient(x, y, 10, x, y, r); g.addColorStop(0, at(col, a)); g.addColorStop(1, at(col, 0)); c.fillStyle = g; c.fillRect(0, 0, W, H); }
  // etched cell mesh, fading towards the middle of the glass
  c.lineWidth = 1; const s = 13, dx = s * Math.sqrt(3); for (let j = -1; j * s * 1.5 < H; j++) for (let i = -1; i * dx < W; i++) { const x = i * dx + (j % 2 ? dx / 2 : 0), y = j * s * 1.5, k = Math.abs(x - W / 2) / (W / 2); c.strokeStyle = at(tint, .025 + .075 * k * k); poly(c, Array.from({ length: 6 }, (_, q) => [x + Math.sin(q * TAU / 6) * s * .92, y + Math.cos(q * TAU / 6) * s * .92] as const)); c.stroke(); }
  // instrument wells
  const well = (x: number, y: number, r: number) => { const g = c.createRadialGradient(x, y - r * .3, r * .1, x, y, r); g.addColorStop(0, '#0d2230'); g.addColorStop(.75, '#040a10'); g.addColorStop(1, '#010305'); c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); };
  if (style !== 'bars') {
    well(sx, sy, sr + 8); const rim = c.createLinearGradient(sx - sr, sy - sr, sx + sr, sy + sr); rim.addColorStop(0, '#d9ecf6'); rim.addColorStop(.35, '#31485a'); rim.addColorStop(.7, '#101c26'); rim.addColorStop(1, '#8fb3c6'); c.strokeStyle = rim; c.lineWidth = 6; c.beginPath(); c.arc(sx, sy, sr + 8, 0, TAU); c.stroke(); arc(c, sx, sy, sr + 13, 0, TAU, 1.5, at(tint, .6));
  }
  if (style === 'arc') { for (let i = 0; i <= 60; i++) ray(c, sx, sy, SWEEP.from + SWEEP.span * i / 60, i % 10 ? sr - 34 : sr - 40, sr - 26, i % 10 ? 1.5 : 3.5, at(tint, i % 10 ? .4 : .95)); arc(c, sx, sy, sr - 10, SWEEP.from, SWEEP.from + SWEEP.span, 20, at(tint, .1)); }
  if (style === 'needle') {
    const top = combat ? TOP_SPEED.combat : TOP_SPEED.race, major = combat ? 30 : 50, n = top / major;
    for (let i = 0; i <= n * 5; i++) { const k = i / (n * 5), a = SWEEP.from + SWEEP.span * k, hot = k > .82; ray(c, sx, sy, a, i % 5 ? sr - 14 : sr - 26, sr - 2, i % 5 ? 2.5 : 6, hot ? RED : i % 5 ? at(WHITE, .5) : WHITE); if (i % 5 === 0) text(c, String(i / 5 * major), sx + Math.cos(a) * (sr - 46), sy + Math.sin(a) * (sr - 46), 26, 60, hot ? RED : '#c6d9e4', 'center', 600); }
    arc(c, sx, sy, sr + 1, SWEEP.from + SWEEP.span * .82, SWEEP.from + SWEEP.span, 5, RED);
  }
  if (style === 'rays') for (let i = 0; i < 72; i++) ray(c, sx, sy, i / 72 * TAU, sr - 44, sr - 4, 4, at(tint, .13));
  if (style === 'bars') { c.fillStyle = '#050c13'; poly(c, bevelled(24, 40, 372, 330, 26)); c.fill(); c.strokeStyle = at(tint, .5); c.lineWidth = 2; c.stroke(); }
  // standings: two trays with a lit shoulder
  const sw = style === 'bars' ? 214 : 236; for (const [y, h, col] of [[44, 152, GOLD], [214, 152, tint]] as const) { const g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#15293899'); g.addColorStop(1, '#050b1199'); c.fillStyle = g; poly(c, bevelled(p.stats, y, sw, h, 18)); c.fill(); c.strokeStyle = at(col, .34); c.lineWidth = 1.5; c.stroke(); c.fillStyle = col; c.fillRect(p.stats, y + 22, 5, h - 22); }
  // map well
  c.fillStyle = '#02060a'; if (p.round) { well(mx, my, ms / 2 + 5); } else { poly(c, bevelled(mx - ms / 2, my - ms / 2, ms, ms, 30)); c.fill(); }
  // message channel
  const g = c.createLinearGradient(0, 388, 0, 454); g.addColorStop(0, at(tint, .2)); g.addColorStop(1, at(tint, .05)); c.fillStyle = g; poly(c, [[30, 388], [W - 30, 388], [W - 8, 421], [W - 30, 454], [30, 454], [8, 421]]); c.fill(); c.strokeStyle = at(tint, .5); c.lineWidth = 2; c.stroke();
  plates.set(key, cv); return cv;
}
/** 🪞 One soft band of light across the finished glass. */
const sheen = (c: Ctx) => { const g = c.createLinearGradient(0, 0, 420, 420); g.addColorStop(.3, '#ffffff00'); g.addColorStop(.42, '#ffffff0d'); g.addColorStop(.52, '#ffffff05'); g.addColorStop(.6, '#ffffff00'); c.fillStyle = g; c.fillRect(0, 0, W, H); };

const DIAL: Readonly<Record<ClusterStyle, (c: Ctx, v: number, b: number, d: Data, k: DashSkin) => void>> = {
  arc: (c, v, b, d, { tint, accent }) => {
    const [x, y, r] = PLAN.arc.speed, end = SWEEP.from + SWEEP.span * v; if (v > .01) { glowArc(c, x, y, r - 10, SWEEP.from, end, 17, tint); ray(c, x, y, end, r - 24, r + 3, 8, WHITE); }
    arc(c, x, y, r - 52, SWEEP.from, SWEEP.from + SWEEP.span, 9, at(accent, .13)); if (b > .01) glowArc(c, x, y, r - 52, SWEEP.from, SWEEP.from + SWEEP.span * b, 9, d.boosting ? WHITE : accent);
  },
  needle: (c, v, b, d, { tint, accent }) => {
    const [x, y, r] = PLAN.needle.speed, a = SWEEP.from + SWEEP.span * v; arc(c, x, y, r - 72, SWEEP.from, SWEEP.from + SWEEP.span, 9, at(tint, .13)); if (b > .01) glowArc(c, x, y, r - 72, SWEEP.from, SWEEP.from + SWEEP.span * b, 9, d.boosting ? WHITE : tint);
    ray(c, x, y, a, r - 66, r - 3, 16, at(accent, .25)); ray(c, x, y, a, r - 66, r - 3, 8, accent); ray(c, x, y, a, r - 26, r - 3, 4, WHITE);
  },
  bars: (c, v, b, d, { tint, accent }) => {
    // a ladder that climbs left to right: each step is taller than the last
    for (let i = 0; i < 18; i++) { const on = i < Math.round(v * 18), h = 34 + i * 4.6, x = 44 + i * 18.6, col = i > 14 ? RED : i > 10 ? accent : tint; if (on) { c.fillStyle = at(col, .22); c.fillRect(x - 3, 172 - h, 20, h + 4); } c.fillStyle = on ? col : at(tint, .13); poly(c, [[x + 4, 172 - h], [x + 15, 172 - h], [x + 12, 172], [x + 1, 172]]); c.fill(); }
    c.fillStyle = at(accent, .14); c.fillRect(44, 344, 334, 13); c.fillStyle = d.boosting ? WHITE : accent; c.fillRect(44, 344, 334 * b, 13);
  },
  rays: (c, v, b, d, { tint, accent }) => {
    const [x, y, r] = PLAN.rays.speed; for (let i = 0; i < 72; i++) { const k = i / 72, lit = k < v; if (!lit) break; const a = Math.PI / 2 + k * TAU; ray(c, x, y, a, r - 46, r - 2, 9, at(tint, .22)); ray(c, x, y, a, r - 44 + (i % 3 ? 10 : 0), r - 4, 4.5, k > .84 ? accent : tint); }
    arc(c, x, y, r - 58, 0, TAU, 8, at(accent, .13)); if (b > .01) glowArc(c, x, y, r - 58, Math.PI / 2, Math.PI / 2 + TAU * b, 8, d.boosting ? WHITE : accent);
  },
};

const mode = (d: Data) => (d.boosting ? 'SURGE' : d.grind ? 'WALL RIDE' : d.drift ? 'DRIFT' : d.draft ? 'DRAFT' : 'BOOST');
/** 🚨 The one thing that matters most right now, or an empty string. */
const warningOf = (d: Data, combat: boolean): string => {
  const near = combat && d.wall < 12;
  if (near) return 'TURN NOW';
  if (d.incoming) return d.incoming;
  if (combat) return d.wall < 28 ? 'WALL AHEAD' : d.shrinking ? 'BOUNDARY CLOSING' : '';
  if (d.clock !== undefined && d.clock < 10) return `CLOCK ${d.clock.toFixed(1)}s`;
  return d.elim !== undefined ? `CUT IN ${Math.ceil(d.elim)}s${d.place === d.active ? ' · LAST' : ''}` : d.storm ? 'STORM CELL' : '';
};
/** 🔋 What the ability button does now, and how charged it is. */
const abilityOf = (d: Data): { label: string; k: number; ready: boolean } =>
  d.power ? { label: String(d.power).toUpperCase(), k: 1, ready: true }
    : d.wallMax ? { label: `${d.abilityKey} · LIGHT WALL ${d.wallOn > 0 ? 'ON' : d.pulse <= 0 ? 'READY' : Math.ceil(d.pulse) + 's'}`, k: d.wallOn > 0 ? d.wallOn / (d.wallLay || 1) : 1 - clamp01(d.pulse / d.wallMax), ready: d.pulse <= 0 || d.wallOn > 0 }
      : d.integrity !== undefined ? { label: 'INTEGRITY ' + d.integrity, k: clamp01(d.integrity / 3), ready: d.integrity > 1 } : { label: d.abilityName ?? '', k: d.pulse > 0 ? 0 : 1, ready: !(d.pulse > 0) };

export function instruments(c: Ctx, d: Data, combat: boolean, radar: HTMLCanvasElement, message: string, menu: string, skin: DashSkin = DEFAULT_SKIN, now = performance.now()) {
  const p = PLAN[skin.style], [sx, sy, sr] = p.speed, [mx, my, ms] = p.map, { tint, accent } = skin, kmh = Math.round(d.speed * 3.6), v = clamp01(kmh / TOP_SPEED[combat ? 'combat' : 'race']), b = clamp01(d.boost);
  c.save(); c.textBaseline = 'middle'; c.lineCap = 'butt'; c.drawImage(plate(skin, combat), 0, 0);
  // 🚦 shift lights along the brow: they fill from both ends and meet as the machine tops out
  const lit = Math.round(v * 14); for (let i = 0; i < 14; i++) { const on = i < lit, col = i > 11 ? RED : i > 8 ? GOLD : tint; for (const s of [-1, 1]) { const x = W / 2 + s * (W / 2 - 34 - i * 34.5); if (on) { c.fillStyle = at(col, .25); c.fillRect(x - 16, 5, 32, 22); } c.fillStyle = on ? (d.boosting ? WHITE : col) : at(tint, .14); c.fillRect(x - 13, 10, 26, 11); } }
  // 🏁 speed and boost
  DIAL[skin.style](c, v, b, d, skin);
  if (skin.style === 'bars') { c.save(); c.transform(1, 0, -.1, 1, 0, 0); text(c, String(kmh).padStart(3, '0'), 72, 250, 168, 250); c.restore(); text(c, 'KM/H', 304, 216, 34, 80, tint); text(c, mode(d), 382, 318, 34, 150, d.boosting ? WHITE : accent, 'right'); text(c, Math.round(b * 100) + '%', 44, 318, 34, 90, accent); }
  else { const small = skin.style === 'needle'; text(c, String(kmh), sx, sy - 4, small ? 108 : 122, small ? 150 : 172, WHITE, 'center'); text(c, 'KM/H', sx, sy + 58, 27, 90, tint, 'center', 600); c.fillStyle = d.boosting ? WHITE : '#061019'; poly(c, bevelled(sx - 76, sy + sr - 36, 152, 38, 10)); c.fill(); c.strokeStyle = at(accent, .8); c.lineWidth = 2; c.stroke(); text(c, `${mode(d)} ${mode(d).length < 6 ? Math.round(b * 100) + '%' : ''}`, sx, sy + sr - 16, 30, 140, d.boosting ? '#04121b' : accent, 'center'); }
  // 🥇 standings
  const x = p.stats + 20, w = (skin.style === 'bars' ? 214 : 236) - 32, clock = d.clock !== undefined;
  const place = combat ? String(d.rivals) : d.solo ? fmtTime(d.time) : `P${d.place}`; text(c, combat ? 'RIVALS LEFT' : d.solo ? 'TIME' : 'POSITION', x, 68, 29, w, GOLD, 'left', 600); text(c, place, x, 136, 116, d.solo ? w : w * .62, WHITE); if (!combat && !d.solo) text(c, '/ ' + d.field, x + w, 156, 52, w * .34, GOLD, 'right', 600);
  const lap = String(d.lapLabel ?? ''), low = combat ? d.wall < 20 : clock && d.clock < 8; text(c, combat ? 'WALL AHEAD' : clock ? 'CLOCK' : lap.startsWith('LAP') ? 'LAP' : 'PROGRESS', x, 238, 29, w, tint, 'left', 600);
  if (!combat) text(c, clock ? lap : d.solo ? '' : fmtTime(d.time), x + w, 238, 29, w * .55, at(WHITE, .75), 'right', 600);
  text(c, combat ? (d.wall < 60 ? Math.round(d.wall) + ' M' : 'CLEAR') : clock ? d.clock.toFixed(1) : lap.replace('LAP ', ''), x, 306, 100, w, low ? RED : WHITE);
  // 🗺️ map, seated in its own lens
  c.save(); if (p.round) { c.beginPath(); c.arc(mx, my, ms / 2, 0, TAU); } else poly(c, bevelled(mx - ms / 2, my - ms / 2, ms, ms, 30)); c.clip(); c.drawImage(radar, mx - ms / 2 - 2, my - ms / 2 - 2, ms + 4, ms + 4); c.restore();
  if (p.round) { arc(c, mx, my, ms / 2 + 1, 0, TAU, 7, '#22384a'); arc(c, mx, my, ms / 2 + 5, 0, TAU, 2, at(tint, .85)); for (let i = 0; i < 24; i++) ray(c, mx, my, i / 24 * TAU, ms / 2 - 8, ms / 2 - 1, i % 6 ? 2 : 5, i % 6 ? at(tint, .6) : WHITE); } else { poly(c, bevelled(mx - ms / 2, my - ms / 2, ms, ms, 30)); c.strokeStyle = '#22384a'; c.lineWidth = 8; c.stroke(); c.strokeStyle = at(tint, .85); c.lineWidth = 2; c.stroke(); }
  // 💬 message channel: a warning takes it over, then the coach, then the contract
  const mission = d.contract, goal = mission ? (mission.done ? 'WIN TO BANK +' + mission.goal.bonus : `${mission.goal.label.toUpperCase()} ${mission.value}/${mission.goal.target}`) : '', warning = warningOf(d, combat), line = warning || message || goal;
  if (warning) { const tw = 118; c.fillStyle = '#b5162c'; poly(c, [[30, 388], [W - 30, 388], [W - 8, 421], [W - 30, 454], [30, 454], [8, 421]]); c.fill(); c.save(); c.clip(); c.fillStyle = '#ffd23c'; for (const s of [0, 1]) for (let i = 0; i < 4; i++) { const q = s ? W - tw + i * 34 : i * 34 - 10; poly(c, [[q + 16, 388], [q + 32, 388], [q + 16, 454], [q, 454]]); c.fill(); } c.restore(); }
  text(c, line, W / 2, 422, 54, warning ? 740 : 940, WHITE, 'center');
  // 🔋 ability cell on the left, then the contract and the menu hint in turn
  const ab = abilityOf(d), col = ab.ready ? MINT : tint; if (ab.label) { c.fillStyle = '#061019'; poly(c, bevelled(24, 463, 396, 42, 12)); c.fill(); c.save(); c.clip(); c.fillStyle = at(col, .3); c.fillRect(24, 463, 396 * ab.k, 42); c.restore(); c.strokeStyle = at(col, .8); c.lineWidth = 2; c.stroke(); text(c, ab.label, 222, 485, 34, 370, ab.ready ? MINT : WHITE, 'center'); }
  const notes = [line === goal ? '' : goal, menu].filter(Boolean); if (notes.length) text(c, notes[Math.floor(now / 4200) % notes.length], ab.label ? 720 : W / 2, 485, 34, ab.label ? 560 : 940, at(WHITE, .86), 'center', 600);
  sheen(c); c.restore();
}
