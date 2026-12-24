// 🧱 Surfaces and printed textures, all generated in code
import * as THREE from 'three';
import {rand, mix} from './clock.js';

export const loadFonts = async (url) => {
  const list = [['Outfit', 'Outfit-Regular', 400], ['Outfit', 'Outfit-Medium', 500], ['Outfit', 'Outfit-SemiBold', 600], ['Cormorant', 'Cormorant-Medium', 500], ['Cormorant', 'Cormorant-SemiBold', 600], ['Montserrat', 'Montserrat-Regular', 400]];
  const faces = await Promise.all(list.map(([f, n, weight]) => new FontFace(f, `url(${url(`fonts/${n}.ttf`)})`, {weight: String(weight)}).load()));
  faces.forEach((f) => document.fonts.add(f));
};

export const canvasTex = (w, h, draw, {srgb = true, repeat = false, aniso = 8} = {}) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.anisotropy = aniso; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};

// 〰️ Hairline scratches and soft smudges, the detail that stops metal looking computer-made
export const scratches = (seed = 1, along = 1, base = 118) => canvasTex(1024, 1024, (x, w, h) => {
  x.fillStyle = `rgb(${base},${base},${base})`; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) { const r = 60 + 200 * rand(i, seed), g = x.createRadialGradient(0, 0, 0, 0, 0, r); const a = .05 + .07 * rand(i, seed + 1); g.addColorStop(0, `rgba(${rand(i, 9) > .5 ? 255 : 0},${rand(i, 9) > .5 ? 255 : 0},${rand(i, 9) > .5 ? 255 : 0},${a})`); g.addColorStop(1, 'rgba(128,128,128,0)'); x.save(); x.translate(rand(i, seed + 2) * w, rand(i, seed + 3) * h); x.fillStyle = g; x.fillRect(-r, -r, 2 * r, 2 * r); x.restore(); }
  for (let i = 0; i < 2600; i++) { const v = rand(i, seed + 4) > .5 ? 210 : 40; x.strokeStyle = `rgba(${v},${v},${v},${.05 + .16 * rand(i, seed + 5)})`; x.lineWidth = .4 + rand(i, seed + 6) * .9; const px = rand(i, seed + 7) * w, py = rand(i, seed + 8) * h, L = 30 + 260 * rand(i, seed + 9), a = along ? (rand(i, seed + 10) - .5) * .16 : rand(i, seed + 10) * 6.28; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * L, py + Math.sin(a) * L); x.stroke(); }
}, {srgb: false, repeat: true});

export const GOLD = 0xffdc97, GOLD_DEEP = 0xe8b160, VIOLET = 0x7c3aed, BRIGHT = 0x9c5bff;

// 📄 Printed pages. Fictional people, fictional numbers.
const INK = '#1b1330', SOFT = '#6d6286', RULE = '#cfc7e0', PURPLE = '#5b2bc4';
const money = (n) => n.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2});
const say = (x, s, px, py, size, {w = 400, f = 'Outfit', c = INK, a = 'left'} = {}) => { x.font = `${w} ${size}px ${f}`; x.fillStyle = c; x.textAlign = a; x.fillText(s, px, py); };
const rule = (x, y, c = RULE, h = 2, a = 80, b = 944) => { x.fillStyle = c; x.fillRect(a, y, b - a, h); };
const paperBase = (x, w, h, tint = '#f6f2ea') => {
  x.fillStyle = tint; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(${rand(i, 3) > .5 ? '255,255,255' : '90,70,60'},${.02 + .035 * rand(i, 4)})`; const s = 1 + 5 * rand(i, 5); x.fillRect(rand(i, 1) * w, rand(i, 2) * h, s * (1 + 5 * rand(i, 6)), s * .5); }
};
const PAGES = {
  bank: (x) => {
    say(x, 'Bank Statement', 80, 150, 74, {f: 'Cormorant', w: 600}); say(x, 'Account ending 2210', 80, 205, 28, {c: SOFT}); say(x, 'Jan 1 to Dec 31', 944, 205, 28, {c: SOFT, a: 'right'});
    x.fillStyle = PURPLE; x.fillRect(80, 236, 864, 8);
    ['Date', 'Description', 'Amount'].forEach((s, i) => say(x, s, [80, 250, 944][i], 302, 24, {w: 600, c: SOFT, a: i === 2 ? 'right' : 'left'}));
    const d = ['Payroll deposit', 'Transfer out', 'Mortgage payment', 'Client payment', 'Cash App transfer', 'Insurance', 'Card payment', 'Transfer to 7304', 'Utilities', 'Deposit'];
    for (let i = 0; i < 21; i++) { const y = 350 + i * 37, amt = 120 + rand(i, 11) * 8200, neg = ![0, 3, 9].includes(Math.floor(rand(i, 14) * 10)); if (i % 2) { x.fillStyle = 'rgba(124,58,237,.055)'; x.fillRect(66, y - 27, 892, 37); } say(x, `${String(1 + (i >> 1)).padStart(2, '0')}/${String(1 + Math.floor(rand(i, 13) * 28)).padStart(2, '0')}`, 80, y, 23, {c: SOFT}); say(x, d[Math.floor(rand(i, 14) * d.length)], 250, y, 23); say(x, `${neg ? '−' : ''}$${money(amt)}`, 944, y, 23, {w: 500, a: 'right'}); }
    rule(x, 1140, INK, 3); say(x, 'Total deposits, own transfers excluded', 80, 1196, 30, {w: 600}); say(x, '$160,000.00', 944, 1196, 36, {w: 600, a: 'right'}); say(x, 'Page 12 of 12', 944, 1262, 22, {c: SOFT, a: 'right'});
  },
  tax: (x) => {
    x.fillStyle = INK; x.fillRect(80, 90, 864, 5); say(x, 'Income Tax Return', 80, 178, 74, {f: 'Cormorant', w: 600}); say(x, 'Filing summary, joint', 80, 226, 28, {c: SOFT}); rule(x, 252, INK, 3);
    const r = ['Wages and salary', 'Taxable interest', 'Business income', 'Capital gains', 'Rental income', 'Other income', 'Total income', 'Adjustments', 'Adjusted gross income', 'Deductions', 'Taxable income', 'Tax', 'Credits', 'Payments', 'Refund'];
    r.forEach((s, i) => { const y = 318 + i * 62; say(x, String(i + 1), 80, y, 24, {w: 600}); say(x, s, 140, y, 27, {w: s.includes('otal') || s.includes('gross') ? 600 : 400}); x.strokeStyle = '#8d82a8'; x.lineWidth = 2; x.strokeRect(700, y - 34, 244, 46); say(x, money([71400, 380, 24600, 0, 3620, 0, 100000, 4200, 95800, 27700, 68100, 7750, 2000, 6400, 650][i]), 930, y, 26, {w: 500, a: 'right'}); for (let k = 520 + (i % 3) * 20; k < 690; k += 14) { x.fillStyle = '#b9b0cd'; x.fillRect(k, y - 4, 3, 3); } });
  },
  affidavit: (x) => {
    say(x, 'Financial Affidavit', 512, 170, 80, {f: 'Cormorant', w: 600, a: 'center'}); say(x, 'Sworn statement of income, expenses, assets and debts', 512, 222, 27, {c: SOFT, a: 'center'}); rule(x, 256, INK, 2); rule(x, 262, INK, 2);
    say(x, 'Annual income', 80, 340, 32, {w: 600}); say(x, '$100,000.00', 944, 340, 36, {w: 600, a: 'right'}); rule(x, 366);
    for (let i = 0; i < 17; i++) { const y = 420 + i * 40; if (i % 6 === 0) say(x, ['Assets', 'Debts', 'Monthly expenses'][i / 6], 80, y, 28, {w: 600}); else { x.fillStyle = '#a79dbd'; x.fillRect(80, y - 12, 260 + rand(i, 31) * 260, 9); say(x, `$${money(200 + rand(i, 32) * 90000)}`, 944, y, 24, {a: 'right'}); } }
    rule(x, 1200, INK, 2, 80, 470); x.strokeStyle = '#2b2a6b'; x.lineWidth = 4; x.beginPath(); x.moveTo(100, 1185); for (let i = 0; i < 40; i++) x.lineTo(100 + i * 8, 1168 + Math.sin(i * 1.3) * 22 * (1 - i / 55) + Math.sin(i * .5) * 9); x.stroke(); say(x, 'Signature', 80, 1236, 22, {c: SOFT});
  },
  ledger: (x) => {
    say(x, 'Business Ledger', 80, 150, 74, {f: 'Cormorant', w: 600}); rule(x, 190, PURPLE, 6); for (let i = 0; i < 27; i++) { const y = 246 + i * 38; rule(x, y + 10, '#ddd5ea', 1.5); [80, 300, 520, 740].forEach((q, k) => say(x, k ? money(rand(i * 4 + k, 41) * 9000) : `Entry ${1000 + i * 7}`, k ? q + 200 : q, y, 23, {a: k ? 'right' : 'left', c: k === 3 ? INK : SOFT})); } [300, 520, 740].forEach((q) => { x.fillStyle = '#ddd5ea'; x.fillRect(q, 200, 2, 1040); });
  },
  letter: (x) => { say(x, 'Loan Agreement', 80, 150, 74, {f: 'Cormorant', w: 600}); rule(x, 184); for (let i = 0; i < 27; i++) { if (i % 7 === 6) continue; x.fillStyle = '#9d93b4'; x.fillRect(80, 236 + i * 37, i % 7 === 5 ? 430 : 800 + rand(i, 51) * 64, 9); } },
  cash: (x) => { x.fillStyle = PURPLE; x.fillRect(0, 0, 1024, 196); say(x, 'Payment App History', 80, 130, 70, {f: 'Cormorant', w: 600, c: '#fff'}); for (let i = 0; i < 15; i++) { const y = 280 + i * 66; x.fillStyle = `rgba(124,58,237,${.2 + .4 * rand(i, 61)})`; x.beginPath(); x.arc(108, y - 9, 22, 0, 7); x.fill(); say(x, ['Received', 'Sent', 'Cash out', 'Received'][i % 4], 156, y, 28, {w: 500}); say(x, `${i % 4 === 0 || i % 4 === 3 ? '+' : '−'}$${money(40 + rand(i, 62) * 2400)}`, 944, y, 28, {w: 600, a: 'right'}); rule(x, y + 24, '#e2dbee', 2); } },
};
export const PAGE_KEYS = Object.freeze(['bank', 'tax', 'affidavit', 'ledger', 'letter', 'cash']);
// Rows the scanner stops on, as [page, pixel row]: transfers to 7304, business income, total income, sworn income
export const FLAGS = Object.freeze([...Array.from({length: 25}, (_, i) => i).filter((i) => Math.floor(rand(i, 14) * 10) === 7).map((i) => [0, 341.5 + i * 37]), [1, 431], [1, 679], [2, 329]]);
export const pageTex = (k) => canvasTex(1024, 1328, (x, w, h) => { paperBase(x, w, h); PAGES[k](x); }, {aniso: 8});
export const pageAtlas = () => canvasTex(3072, 2656, (x) => PAGE_KEYS.forEach((k, i) => { x.save(); x.translate((i % 3) * 1024, Math.floor(i / 3) * 1328); x.beginPath(); x.rect(0, 0, 1024, 1328); x.clip(); paperBase(x, 1024, 1328); PAGES[k](x); x.restore(); }), {aniso: 8});

export const requestPage = (reveal) => (x, w, h) => {
  paperBase(x, w, h); say(x, 'Request for Production', 512, 180, 80, {f: 'Cormorant', w: 600, a: 'center'}); rule(x, 222, INK, 2); rule(x, 228, INK, 2);
  const lines = [['Please produce the following:', 500], ['1.  All statements for the account ending 4471', 600], ['     January 2023 to present', 400], ['2.  Records of every transfer into that account', 600], ['     including the $18,500 transfer in March', 400], ['3.  Account opening documents and signatories', 600]];
  let left = reveal * lines.reduce((s, l) => s + l[0].length, 0);
  lines.forEach(([s, weight], i) => { say(x, s.slice(0, Math.max(0, Math.floor(left))), 80, 330 + i * 72, 36, {w: weight, c: weight === 400 ? SOFT : INK}); left -= s.length; });
};

// 🍃 Paper that bends. Curl comes from the vertex shader, light passes through the sheet.
export const bendPaper = (mat, {instanced = true} = {}) => {
  const decl = instanced ? 'attribute vec4 aBend; attribute float aPage;' : 'uniform vec4 uBend; uniform float uPage;';
  const [B, P] = instanced ? ['aBend', 'aPage'] : ['uBend', 'uPage'];
  const fn = `${decl} varying vec2 vPg; varying float vCell;
    vec3 bendP(vec3 p, vec4 b){ vec2 d = normalize(b.xy + 1e-5); float s = dot(p.xy, d) - b.w, k = b.z; if (abs(k) < 1e-3) return p; vec3 q = p; q.xy -= d * (s - sin(k * s) / k); q.z += (1. - cos(k * s)) / k; return q; }
    vec3 bendN(vec3 p, vec4 b){ vec2 d = normalize(b.xy + 1e-5); float s = dot(p.xy, d) - b.w; float a = b.z * s; return vec3(-d * sin(a), cos(a)); }`;
  const patch = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${fn}`)
      .replace('#include <beginnormal_vertex>', `vec3 objectNormal = bendN(position, ${B});`)
      .replace('#include <begin_vertex>', `vec3 transformed = bendP(position, ${B}); vPg = uv; vCell = ${P};`);
  };
  return patch;
};
