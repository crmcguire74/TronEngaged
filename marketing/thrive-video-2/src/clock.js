// ⏱️ One clock for picture and sound. Source seconds in vo.mp3 -> film seconds.
export const FPS = 30;
export const DURATION = 30;
export const VO = Object.freeze({start: 1.1, tempo: 1.08, cut: 24.76, gap: 0.5});
export const T = (s) => VO.start + s / VO.tempo + (s >= VO.cut ? VO.gap : 0);

export const CUE = Object.freeze({
  half: T(2.24), ask: T(3.2), what: T(3.68),
  thrive: T(4.56), statements: T(6.16), tax: T(6.84), affidavits: T(7.84),
  reported: T(8.96), hundred: T(10.24), deposits: T(11.56), sixtyK: T(12.44),
  sixty: T(13.88), unresolved: T(15.28),
  follows: T(16.48), transfers: T(17.16), account: T(17.96), nobody: T(18.32), drafts: T(19.64), request: T(20.2),
  then: T(21.08), split: T(21.92), same: T(22.76), different: T(23.84), debt: T(24.08),
  know: T(24.8), find: T(26.12), understand: T(27.4), end: T(29.04),
});

// 🎬 Shot boundaries
export const SHOT = Object.freeze({
  macro: 0, ring: 52 / 30, papers: 5.42, stacks: 9.36, trace: 16.3, scale: 20.62, dawn: 24.45, end: 30,
});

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
