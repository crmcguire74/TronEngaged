// ⏱️ One clock for picture and sound. Voice phrases are placed one by one in vo.json.
import vo from './vo.json';
export const FPS = 30;
export const DURATION = 30;
const LINE = Object.freeze(Object.fromEntries(vo.lines.map((l) => [l.id, l])));
// Word time in vo.mp3 -> film time
const T = (id, s) => LINE[id].at + s - LINE[id].from;

// 🥁 Hits in the score that the picture lands on
export const HIT = Object.freeze({title: 4.5, missing: 13.56, logo: 24.82, last: 27.07});

export const CUE = Object.freeze({
  decisions: T('asks', 1.5), half: T('half', 2.62), whole: HIT.title,
  thrive: T('place', 5.2), brings: T('place', 6.08), assets: T('place', 6.48), debts: T('place', 7.04), one: T('place', 7.68),
  tracks: T('missing', 8.84), requested: T('missing', 9.28), missing: HIT.missing,
  links: T('source', 11.52), finding: T('source', 12.0), record: T('source', 12.64), behind: T('source', 13.0),
  shows: T('keeps', 14.36), side: T('keeps', 14.88), keeps: T('keeps', 15.2), sign: T('keeps', 16.32),
  organized: LINE.organized.at, informed: LINE.informed.at, ready: LINE.ready.at,
});

// 🎬 Shot boundaries
export const SHOT = Object.freeze({title: 0, place: 6, missing: 11, source: 15.4, balance: 19.3, close: HIT.logo - .05, end: 30});

// 📐 Easing
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a, b, u) => a + (b - a) * u;
export const prog = (t, a, b) => clamp((t - a) / (b - a));
export const smooth = (u) => u * u * u * (u * (u * 6 - 15) + 10);
export const outCubic = (u) => 1 - (1 - u) ** 3;
export const outExpo = (u) => (u >= 1 ? 1 : 1 - 2 ** (-10 * u));
export const inCubic = (u) => u ** 3;
export const seg = (t, a, b, e = smooth) => e(prog(t, a, b));
export const back = (u, k = 1.4) => 1 + (k + 1) * (u - 1) ** 3 + k * (u - 1) ** 2;
export const damp = (t, f = 2.2, d = 3.2) => (t <= 0 ? 0 : Math.exp(-d * t) * Math.sin(t * f * Math.PI * 2));

// 🎲 Deterministic noise, so every frame can be rendered alone
export const rand = (i, s = 0) => {
  const x = Math.sin(i * 127.1 + s * 311.7 + 74.7) * 43758.5453;
  return x - Math.floor(x);
};
// 🎥 Smooth keyframes: [[t, ...values], ...], Catmull-Rom in time so camera moves never kink
export const track = (keys, t) => {
  const n = keys.length;
  if (t <= keys[0][0]) return keys[0].slice(1);
  if (t >= keys[n - 1][0]) return keys[n - 1].slice(1);
  const i = keys.findIndex((k) => k[0] > t) - 1;
  const [p1, p2] = [keys[i], keys[i + 1]];
  const p0 = keys[i - 1] ?? p1, p3 = keys[i + 2] ?? p2;
  const h = p2[0] - p1[0], u = (t - p1[0]) / h;
  const slope = (a, b, j) => (b[0] === a[0] ? 0 : (b[j] - a[j]) / (b[0] - a[0]));
  return p1.slice(1).map((_, k) => {
    const j = k + 1;
    const m1 = i === 0 ? 0 : slope(p0, p2, j) * h, m2 = i + 2 >= n ? 0 : slope(p1, p3, j) * h;
    return (2 * u ** 3 - 3 * u ** 2 + 1) * p1[j] + (u ** 3 - 2 * u ** 2 + u) * m1 + (-2 * u ** 3 + 3 * u ** 2) * p2[j] + (u ** 3 - u ** 2) * m2;
  });
};
