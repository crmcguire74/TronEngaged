// Builds the machines of the outer and far regions straight to runtime GLB, no Blender needed:
//   Halberd   an axe-nosed two-wheeler, open spine, twin splitter blades ahead of an enclosed front wheel
//   Solstice  a low body slung through one oversized hubless ring at the back, small ring in front
//   Chronos   exposed clockwork: a toothed escape wheel turned round each tyre, a glazed spine and a mainspring at the flank
//   Carousel  a fairground racer: crested tail, big-wheel spokes, sweeping scroll fenders and bulbs along every edge
// Original designs. Nose is +Z, metres, tyres on y = 0. Material and node names (Trim, WheelF, WheelR) are the ones the game looks up.
//   node scripts/build-machines.mjs
import path from 'node:path';
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Document, NodeIO } from '@gltf-transform/core';
import { weld } from '@gltf-transform/functions';

const OUT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/%20/g, ' ')), '..', 'public/game-assets/vehicles/enemies');
const SEG = 20;
/** Smooth loft: sections are [z, x, y, halfWidth, halfHeight, squareness 0..1], tail to nose, interpolated with a spline. */
function hull(sections, steps = 44) {
  const curve = (k) => new THREE.CatmullRomCurve3(sections.map((s, i) => new THREE.Vector3(s[k] ?? 0, i, 0)), false, 'centripetal');
  const cs = [0, 1, 2, 3, 4, 5].map(curve), at = (k, u) => cs[k].getPoint(u).x, pos = [], idx = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps, [z, x, y, w, h, q] = [0, 1, 2, 3, 4, 5].map((k) => at(k, u)), n = 2 + 5 * Math.max(0, q);
    for (let j = 0; j < SEG; j++) { const a = (j / SEG) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), r = Math.pow(Math.abs(c) ** n + Math.abs(s) ** n, -1 / n); pos.push(x + c * r * Math.max(0.002, w), y + s * r * Math.max(0.002, h), z); }
  }
  for (let i = 0; i < steps; i++) for (let j = 0; j < SEG; j++) { const a = i * SEG + j, b = i * SEG + (j + 1) % SEG, c = a + SEG, d = b + SEG; idx.push(a, b, c, b, d, c); }
  for (const [row, flip] of [[0, true], [steps, false]]) for (let j = 1; j < SEG - 1; j++) { const a = row * SEG, b = a + j, c = a + j + 1; idx.push(...(flip ? [a, c, b] : [a, b, c])); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return toCreasedNormals(g, 0.7);
}
const tube = (pts, r, n = 40) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), n, r, 6).toNonIndexed();
const ring = (r, t, w = 1, arc = Math.PI * 2, from = 0) => { const g = new THREE.TorusGeometry(r, t, 12, 72, arc); g.scale(1, 1, w); g.rotateZ(from); g.rotateY(Math.PI / 2); return g.toNonIndexed(); };
const both = (f) => [-1, 1].flatMap((s) => f(s));
const move = (g, x, y, z) => { g.translate(x, y, z); return g; };
const plate = (pts, t) => { const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y))); const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2, curveSegments: 12 }); g.translate(0, 0, -t / 2); g.rotateY(-Math.PI / 2); return g.index ? g.toNonIndexed() : g; };

function halberd() {
  const RF = 0.56, RR = 0.6, ZF = 1.36, ZR = -1.28;
  const Body = [
    hull([[-1.9, 0, 0.86, 0.03, 0.02, 0.3], [-1.5, 0, 0.92, 0.17, 0.09, 0.4], [-0.95, 0, 0.8, 0.25, 0.15, 0.5], [-0.35, 0, 0.6, 0.28, 0.22, 0.5], [0.3, 0, 0.66, 0.29, 0.25, 0.4], [0.85, 0, 0.88, 0.25, 0.22, 0.3], [1.35, 0, 1.0, 0.17, 0.15, 0.2], [1.8, 0, 0.88, 0.1, 0.1, 0.2], [2.12, 0, 0.66, 0.02, 0.03, 0.2]]),
    // the axe: a crescent splitter standing ahead of the front wheel, one blade a side
    ...both((s) => [move(plate([[1.2, 1.02], [1.75, 0.95], [2.18, 0.68], [2.3, 0.3], [2.06, 0.1], [2.1, 0.42], [1.94, 0.66], [1.6, 0.8], [1.2, 0.84]], 0.045), s * 0.2, 0, 0)]),
    ...both((s) => [hull([[-1.5, s * 0.21, 0.62, 0.02, 0.05, 0.4], [-0.9, s * 0.31, 0.5, 0.06, 0.14, 0.5], [0, s * 0.36, 0.42, 0.07, 0.15, 0.5], [0.7, s * 0.32, 0.5, 0.05, 0.12, 0.4], [1.15, s * 0.25, 0.62, 0.02, 0.05, 0.3]], 30)]),
  ];
  const Satin = [
    hull([[-0.75, 0, 0.3, 0.1, 0.04, 0.5], [-0.35, 0, 0.32, 0.23, 0.13, 0.6], [0.35, 0, 0.32, 0.23, 0.13, 0.6], [0.75, 0, 0.36, 0.1, 0.05, 0.5]], 24),
    ...both((s) => [tube([[s * 0.2, RR, ZR], [s * 0.26, 0.58, -0.9], [s * 0.24, 0.5, -0.5]], 0.05), tube([[s * 0.2, RF, ZF], [s * 0.24, 0.76, 1.2], [s * 0.2, 0.92, 0.95]], 0.045)]),
    tube([[-0.36, 1.0, 0.62], [-0.2, 1.03, 0.76], [0, 1.02, 0.8], [0.2, 1.03, 0.76], [0.36, 1.0, 0.62]], 0.026),
    hull([[-1.2, 0, 0.98, 0.05, 0.02, 0.3], [-0.85, 0, 0.96, 0.17, 0.05, 0.4], [-0.35, 0, 0.84, 0.18, 0.05, 0.4], [0.05, 0, 0.87, 0.08, 0.03, 0.3]], 20),
  ];
  const Trim = [
    ...both((s) => [tube([[s * 0.235, 0.93, 1.25], [s * 0.232, 0.86, 1.78], [s * 0.232, 0.6, 2.12], [s * 0.232, 0.28, 2.24]], 0.014), tube([[s * 0.225, 0.62, -1.48], [s * 0.375, 0.53, -0.9], [s * 0.435, 0.46, 0], [s * 0.375, 0.53, 0.7], [s * 0.27, 0.64, 1.14]], 0.015),
      tube([[s * 0.03, 0.89, -1.88], [s * 0.18, 0.97, -1.5], [s * 0.25, 0.86, -1.0]], 0.012)]),
    tube([[-0.13, 0.875, -1.8], [0, 0.89, -1.86], [0.13, 0.875, -1.8]], 0.022),
  ];
  return { parts: { Body, Satin, Trim }, wheels: [wheel('WheelF', RF, 0.17, ZF), wheel('WheelR', RR, 0.22, ZR)] };
}
function solstice() {
  const RF = 0.42, RR = 0.78, ZF = 1.5, ZR = -1.0;
  const Body = [
    // the hull runs through the open middle of the rear ring and drops to a shark nose
    hull([[-2.05, 0, 0.84, 0.03, 0.03, 0.2], [-1.6, 0, 0.84, 0.13, 0.1, 0.3], [-1.0, 0, 0.8, 0.17, 0.15, 0.4], [-0.4, 0, 0.72, 0.3, 0.2, 0.4], [0.2, 0, 0.66, 0.35, 0.23, 0.3], [0.8, 0, 0.74, 0.3, 0.2, 0.3], [1.4, 0, 0.82, 0.2, 0.13, 0.3], [1.9, 0, 0.72, 0.1, 0.07, 0.3], [2.2, 0, 0.6, 0.02, 0.02, 0.2]]),
    move(ring(RR + 0.13, 0.055, 2.3, 3.5, -0.18), 0, RR, ZR),
    ...both((s) => [hull([[-0.55, s * 0.36, 0.44, 0.02, 0.03, 0.4], [-0.1, s * 0.42, 0.4, 0.06, 0.13, 0.5], [0.6, s * 0.4, 0.42, 0.06, 0.14, 0.5], [1.15, s * 0.29, 0.5, 0.03, 0.07, 0.4], [1.5, s * 0.22, 0.56, 0.015, 0.03, 0.4]], 26),
      hull([[-1.95, s * 0.36, 1.2, 0.01, 0.015, 0.2], [-1.6, s * 0.3, 1.1, 0.03, 0.04, 0.3], [-1.0, s * 0.24, 0.92, 0.05, 0.07, 0.4], [-0.4, s * 0.26, 0.82, 0.04, 0.05, 0.4]], 22)]),
  ];
  const Satin = [
    hull([[-0.7, 0, 0.34, 0.08, 0.04, 0.5], [-0.2, 0, 0.32, 0.26, 0.12, 0.6], [0.6, 0, 0.32, 0.24, 0.12, 0.6], [1.0, 0, 0.4, 0.08, 0.05, 0.5]], 24),
    ...both((s) => [tube([[s * 0.19, RF, ZF], [s * 0.24, 0.6, 1.25], [s * 0.2, 0.74, 0.95]], 0.045)]),
    tube([[-0.34, 0.96, 0.66], [-0.18, 0.96, 0.8], [0, 0.94, 0.84], [0.18, 0.96, 0.8], [0.34, 0.96, 0.66]], 0.026),
    hull([[-0.75, 0, 0.94, 0.08, 0.03, 0.3], [-0.35, 0, 0.9, 0.19, 0.05, 0.4], [0.05, 0, 0.87, 0.16, 0.04, 0.4], [0.3, 0, 0.86, 0.05, 0.02, 0.3]], 20),
  ];
  const Trim = [
    move(ring(RR + 0.195, 0.013, 1, 3.3, -0.08), 0.07, RR, ZR), move(ring(RR + 0.195, 0.013, 1, 3.3, -0.08), -0.07, RR, ZR),
    ...both((s) => [tube([[s * 0.375, 0.47, -0.52], [s * 0.485, 0.43, -0.1], [s * 0.465, 0.45, 0.6], [s * 0.325, 0.53, 1.15], [s * 0.24, 0.58, 1.48]], 0.014), tube([[s * 0.375, 1.21, -1.95], [s * 0.335, 1.12, -1.6], [s * 0.295, 0.95, -1.0]], 0.012), tube([[s * 0.2, 0.88, 1.38], [s * 0.115, 0.76, 1.88], [s * 0.02, 0.625, 2.19]], 0.012)]),
  ];
  return { parts: { Body, Satin, Trim }, wheels: [wheel('WheelF', RF, 0.15, ZF), wheel('WheelR', RR, 0.2, ZR)] };
}
/** Flat toothed annulus standing in the wheel's plane, axis along x. */
const cog = (r, inner, teeth, t) => {
  const p = []; for (let i = 0; i < teeth; i++) for (const [f, k] of [[0.05, 0], [0.2, 1], [0.45, 1], [0.6, 0]]) { const a = ((i + f) / teeth) * Math.PI * 2, q = r * (k ? 1 : 0.9); p.push(new THREE.Vector2(Math.cos(a) * q, Math.sin(a) * q)); }
  const s = new THREE.Shape(p); s.holes.push(new THREE.Path(new THREE.EllipseCurve(0, 0, inner, inner, 0, Math.PI * 2, true).getPoints(48)));
  const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 1, curveSegments: 1 }); g.translate(0, 0, -t / 2); g.rotateY(Math.PI / 2); return toCreasedNormals(g, 0.5);
};
const ball = (r, x, y, z) => move(new THREE.IcosahedronGeometry(r, 1), x, y, z);
const along = (pts, n) => new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))).getSpacedPoints(n);

function chronos() {
  const RF = 0.55, RR = 0.62, ZF = 1.42, ZR = -1.2;
  const coil = (s) => Array.from({ length: 60 }, (_, i) => { const a = i * 0.36, r = 0.05 + i * 0.0029; return [s * 0.4, 0.5 + Math.sin(a) * r, 0.02 + Math.cos(a) * r]; });
  const spokes = (x, r0, r1, n, y, z) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return tube([[x, y + Math.sin(a) * r0, z + Math.cos(a) * r0], [x, y + Math.sin(a) * r1, z + Math.cos(a) * r1]], 0.016, 2); });
  const Body = [
    hull([[-1.95, 0, 1.02, 0.02, 0.02, 0.2], [-1.6, 0, 0.99, 0.13, 0.08, 0.5], [-1.0, 0, 0.86, 0.21, 0.14, 0.6], [-0.4, 0, 0.64, 0.27, 0.2, 0.6], [0.25, 0, 0.66, 0.3, 0.23, 0.5], [0.85, 0, 0.86, 0.24, 0.2, 0.4], [1.4, 0, 1.0, 0.15, 0.11, 0.3], [1.95, 0, 0.9, 0.05, 0.05, 0.2]]),
    ...both((s) => [hull([[-1.75, s * 0.24, 0.78, 0.01, 0.02, 0.3], [-1.2, s * 0.32, 0.86, 0.035, 0.07, 0.4], [-0.5, s * 0.36, 0.74, 0.045, 0.06, 0.4], [0.3, s * 0.36, 0.78, 0.045, 0.06, 0.4], [1.0, s * 0.29, 0.9, 0.035, 0.06, 0.4], [1.6, s * 0.21, 0.86, 0.01, 0.02, 0.3]], 30)]),
    // twin clock-hand blades ahead of the front wheel
    ...both((s) => [move(plate([[1.55, 0.98], [2.0, 0.93], [2.42, 0.6], [2.5, 0.46], [2.3, 0.56], [1.95, 0.78], [1.55, 0.86]], 0.03), s * 0.17, 0, 0)]),
  ];
  const Satin = [
    hull([[-0.75, 0, 0.32, 0.1, 0.04, 0.5], [-0.35, 0, 0.33, 0.24, 0.12, 0.6], [0.4, 0, 0.33, 0.24, 0.12, 0.6], [0.8, 0, 0.38, 0.1, 0.05, 0.5]], 24),
    // the works, turned out where you can see them
    ...both((s) => [move(cog(0.3, 0.245, 24, 0.035), s * 0.375, 0.5, 0.02), ...spokes(s * 0.375, 0.05, 0.25, 5, 0.5, 0.02), move(cog(0.17, 0.12, 14, 0.03), s * 0.36, 0.62, -0.42), ...spokes(s * 0.36, 0.02, 0.13, 4, 0.62, -0.42), move(cog(0.13, 0.085, 11, 0.03), s * 0.35, 0.6, 0.42),
      tube([[s * 0.21, RR, ZR], [s * 0.3, 0.66, -0.85], [s * 0.28, 0.6, -0.5]], 0.045), tube([[s * 0.2, RF, ZF], [s * 0.25, 0.76, 1.22], [s * 0.21, 0.92, 0.95]], 0.042)]),
    tube([[-0.35, 1.0, 0.64], [-0.19, 1.02, 0.78], [0, 1.01, 0.82], [0.19, 1.02, 0.78], [0.35, 1.0, 0.64]], 0.026),
    hull([[-1.05, 0, 1.01, 0.05, 0.02, 0.3], [-0.75, 0, 0.94, 0.17, 0.05, 0.4], [-0.3, 0, 0.85, 0.18, 0.05, 0.4], [0.05, 0, 0.88, 0.08, 0.03, 0.3]], 20),
  ];
  const Trim = [
    ...both((s) => [tube(coil(s), 0.007, 150), move(ring(0.318, 0.007), s * 0.4, 0.5, 0.02), ball(0.035, s * 0.4, 0.5, 0.02),
      tube([[s * 0.255, 0.8, -1.7], [s * 0.365, 0.87, -1.2], [s * 0.415, 0.76, -0.5], [s * 0.415, 0.8, 0.3], [s * 0.335, 0.92, 1.0], [s * 0.225, 0.88, 1.58]], 0.011),
      tube([[s * 0.2, 0.99, 1.56], [s * 0.2, 0.94, 2.0], [s * 0.2, 0.61, 2.42]], 0.011)]),
    tube([[-0.1, 1.02, -1.86], [0, 1.03, -1.92], [0.1, 1.02, -1.86]], 0.02),
  ];
  // the escape wheels ride on the rims, so they turn with the tyres
  const wf = wheel('WheelF', RF, 0.16, ZF), wr = wheel('WheelR', RR, 0.21, ZR);
  for (const [w, r, x] of [[wf, RF, 0.08], [wr, RR, 0.105]]) w.parts.Satin.push(...both((s) => [move(cog(r - 0.13, r - 0.22, 30, 0.02), s * x, 0, 0)]), ...spokes(0, 0.09, r - 0.2, 6, 0, 0), ring(0.09, 0.022, 1.6));
  return { parts: { Body, Satin, Trim }, wheels: [wf, wr] };
}
function carousel() {
  const RF = 0.5, RR = 0.66, ZF = 1.44, ZR = -1.14;
  const crest = (s) => [[s * 0.27, 0.5, 2.0], [s * 0.31, 0.96, 1.86], [s * 0.31, 1.14, 1.42], [s * 0.32, 0.98, 0.9], [s * 0.4, 0.62, 0.45], [s * 0.45, 0.42, -0.05], [s * 0.42, 0.52, -0.5], [s * 0.36, 0.98, -0.72], [s * 0.34, 1.36, -1.1], [s * 0.32, 1.36, -1.6], [s * 0.3, 1.08, -1.95]];
  const Body = [
    hull([[-1.7, 0, 1.12, 0.05, 0.04, 0.3], [-1.2, 0, 1.0, 0.16, 0.1, 0.4], [-0.7, 0, 0.78, 0.25, 0.18, 0.5], [-0.1, 0, 0.6, 0.3, 0.22, 0.5], [0.45, 0, 0.68, 0.3, 0.23, 0.4], [0.95, 0, 0.88, 0.24, 0.19, 0.3], [1.45, 0, 0.98, 0.17, 0.13, 0.2], [1.95, 0, 0.84, 0.09, 0.1, 0.2], [2.2, 0, 0.7, 0.03, 0.04, 0.2]]),
    // the tail: a broad shell over the rear wheel, drawn up into a ringmaster's crest
    hull([[-2.12, 0, 1.16, 0.03, 0.02, 0.3], [-1.9, 0, 1.36, 0.13, 0.05, 0.6], [-1.5, 0, 1.52, 0.19, 0.06, 0.7], [-1.1, 0, 1.5, 0.2, 0.07, 0.7], [-0.75, 0, 1.3, 0.17, 0.09, 0.6], [-0.5, 0, 1.02, 0.12, 0.09, 0.5], [-0.35, 0, 0.84, 0.06, 0.05, 0.4]], 40),
    // scroll fenders: one long S from the nose, down past the knee and up into the tail
    ...both((s) => [tube(crest(s), 0.05, 90)]),
  ];
  const Satin = [
    hull([[-0.65, 0, 0.32, 0.1, 0.04, 0.5], [-0.25, 0, 0.32, 0.25, 0.12, 0.6], [0.45, 0, 0.32, 0.25, 0.12, 0.6], [0.85, 0, 0.38, 0.1, 0.05, 0.5]], 24),
    ...both((s) => [tube([[s * 0.21, RR, ZR], [s * 0.3, 0.62, -0.75], [s * 0.28, 0.52, -0.4]], 0.045), tube([[s * 0.19, RF, ZF], [s * 0.24, 0.72, 1.22], [s * 0.2, 0.86, 0.95]], 0.042)]),
    tube([[-0.36, 1.0, 0.64], [-0.19, 1.01, 0.78], [0, 0.99, 0.82], [0.19, 1.01, 0.78], [0.36, 1.0, 0.64]], 0.026),
    hull([[-0.95, 0, 1.08, 0.06, 0.03, 0.3], [-0.65, 0, 0.98, 0.18, 0.05, 0.4], [-0.25, 0, 0.87, 0.19, 0.05, 0.4], [0.1, 0, 0.87, 0.08, 0.03, 0.3]], 20),
  ];
  const Trim = [
    // a bulb every hand's breadth along the scrolls, and a crown of them over the tail
    ...both((s) => along(crest(s), 34).map((p) => ball(0.02, p.x + s * 0.05, p.y, p.z))),
    ...along([[0, 1.2, -2.12], [0, 1.43, -1.9], [0, 1.6, -1.5], [0, 1.59, -1.1], [0, 1.41, -0.75]], 11).map((p) => ball(0.024, p.x, p.y, p.z)),
    ...both((s) => [tube([[s * 0.12, 0.96, 1.95], [s * 0.2, 1.06, 1.45], [s * 0.27, 0.98, 0.95], [s * 0.33, 0.76, 0.45]], 0.011), move(ring(0.13, 0.01), s * 0.33, 0.6, 0.05), move(ring(0.075, 0.008), s * 0.335, 0.6, 0.05)]),
  ];
  // big-wheel spokes, each with a lit bar, on a hub the forks can hold
  const wf = wheel('WheelF', RF, 0.16, ZF), wr = wheel('WheelR', RR, 0.22, ZR);
  for (const [w, r] of [[wf, RF], [wr, RR]]) { const arm = (x, r0, r1, t) => Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2; return tube([[x, Math.sin(a) * r0, Math.cos(a) * r0], [x, Math.sin(a) * r1, Math.cos(a) * r1]], t, 2); });
    w.parts.Satin.push(...both((s) => arm(s * 0.06, 0.07, r - 0.16, 0.012)), ring(0.075, 0.03, 2.6)); w.parts.Trim.push(...both((s) => arm(s * 0.075, r * 0.42, r * 0.62, 0.007)), ...both((s) => [move(ring(0.06, 0.008), s * 0.1, 0, 0)])); }
  return { parts: { Body, Satin, Trim }, wheels: [wf, wr] };
}
/** Hubless: a broad tyre, a machined inner rim and a light band down each shoulder. */
const wheel = (name, r, w, z) => ({ name, r, z, parts: {
  Tyre: [ring(r - 0.075, 0.075, w / 0.15), ...Array.from({ length: 24 }, (_, i) => { const b = new THREE.BoxGeometry(w * 1.02, 0.02, 0.035); b.translate(0, r - 0.007, 0); b.rotateX((i / 24) * Math.PI * 2); return b.toNonIndexed(); })],
  Satin: [ring(r - 0.17, 0.03, w / 0.075), ...Array.from({ length: 9 }, (_, i) => { const b = new THREE.BoxGeometry(w * 0.7, 0.05, 0.03); b.translate(0, r - 0.145, 0); b.rotateX((i / 9) * Math.PI * 2); return b.toNonIndexed(); })],
  Trim: [-1, 1].map((s) => move(ring(r - 0.118, 0.013), s * w * 0.5, 0, 0)),
} });

const MATS = { Body: [[0.006, 0.006, 0.009], 0.45, 0.17], Satin: [[0.02, 0.022, 0.027], 0.6, 0.45], Tyre: [[0.008, 0.009, 0.011], 0.3, 0.4], Trim: [[0, 0, 0], 0, 0.5] };
async function save(file, m, glow) {
  const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene(), mats = Object.fromEntries(Object.entries(MATS).map(([n, [c, metal, rough]]) => [n, doc.createMaterial(n).setBaseColorFactor([...c, 1]).setMetallicFactor(metal).setRoughnessFactor(rough).setEmissiveFactor(n === 'Trim' ? glow : [0, 0, 0]).setDoubleSided(n === 'Trim')]));
  let tris = 0;
  const prim = (list, mat) => { const g = mergeGeometries(list.map((x) => { const c = x.index ? x.toNonIndexed() : x; for (const k of Object.keys(c.attributes)) if (k !== 'position' && k !== 'normal') c.deleteAttribute(k); return c; })); tris += g.attributes.position.count / 3; const acc = (a) => doc.createAccessor().setType('VEC3').setArray(new Float32Array(a.array)).setBuffer(buf); return doc.createPrimitive().setAttribute('POSITION', acc(g.attributes.position)).setAttribute('NORMAL', acc(g.attributes.normal)).setMaterial(mats[mat]); };
  for (const [n, list] of Object.entries(m.parts)) scene.addChild(doc.createNode(n).setMesh(doc.createMesh(n).addPrimitive(prim(list, n))));
  for (const w of m.wheels) { const mesh = doc.createMesh(w.name); for (const [n, list] of Object.entries(w.parts)) mesh.addPrimitive(prim(list, n)); scene.addChild(doc.createNode(w.name).setMesh(mesh).setTranslation([0, w.r, w.z]).setExtras({ radius: w.r })); }
  await doc.transform(weld()); await new NodeIO().write(path.join(OUT, file), doc); console.log(file, Math.round(tris), 'triangles');
}
await save('cycle-halberd.glb', halberd(), [1, 0.45, 0.12]);
await save('cycle-solstice.glb', solstice(), [1, 0.86, 0.45]);
await save('cycle-chronos.glb', chronos(), [1, 0.69, 0.29]);
await save('cycle-carousel.glb', carousel(), [1, 0.78, 0.24]);
