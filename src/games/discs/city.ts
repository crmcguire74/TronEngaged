import * as THREE from 'three';
import { Rng } from '../../engine/math';
import { hardlight } from '../../engine/env';
import { mergeStatic } from '../../engine/merge';
import type { Assets } from '../../engine/assets';
import { BLOCK, STREET_HALF, openZone, type ArenaDef, type District, type Zone } from './arena';
import { adPanel, clad, kitFinish, placeKit, propKey, streetTexture, type Finish } from './streetKit';

/** [light, hot] per district: what tells you at a glance you have walked somewhere new. */
export const ZONE_LIGHT: Readonly<Record<Zone, readonly [number, number]>> = {
  hangar: [0x6fdcff, 0xff8a2a], market: [0xffa04a, 0xff3f8e], transit: [0xffc64a, 0x4ad8ff], plaza: [0xe8f6ff, 0x46d6ff],
  reactor: [0xff6a26, 0xffb43a], garden: [0x5dffb4, 0x9fe8ff], club: [0xb25cff, 0xff3fd0],
};
export interface StreetView { group: THREE.Group; update(z: number, time: number, padState: (i: number) => { warn: number; live: boolean }, active: number): void }

function sign(text: string, index: number, light: number) {
  const sheet = document.createElement('canvas'); sheet.width = 768; sheet.height = 128;
  const c = sheet.getContext('2d')!, hex = '#' + new THREE.Color(light).getHexString();
  c.fillStyle = '#050b14'; c.fillRect(0, 0, 768, 128); c.fillStyle = hex; c.fillRect(0, 0, 132, 128); c.fillRect(0, 122, 768, 6);
  c.fillStyle = '#050b14'; c.font = 'bold 76px monospace'; c.fillText(String(index + 1).padStart(2, '0'), 19, 91);
  c.fillStyle = '#f2fdff'; c.font = 'bold 54px sans-serif'; c.textAlign = 'center'; c.fillText(text.toUpperCase(), 450, 84, 572);
  const map = new THREE.CanvasTexture(sheet); map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(10.8, 1.8), new THREE.MeshBasicMaterial({ map }));
}

/** Level meters climbing a wall: the club's facades move with the clock at the cost of one quad each. */
const equaliser = (a: number, b: number) => new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 }, uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: `varying vec2 vUv; uniform float uTime; uniform vec3 uA, uB;
    void main(){ vec2 g = vUv * vec2(46., 24.); vec2 c = floor(g), f = fract(g);
      float n = fract(sin(c.x * 12.9) * 4375.5), beat = pow(abs(sin(uTime * 2.1 + n * 1.3)), 3.);
      float h = (.16 + .5 * n) * (.45 + .75 * beat) + .14 * sin(uTime * (2. + n * 4.) + c.x);
      float cell = smoothstep(.1,.18,f.x) * smoothstep(.1,.18,1.-f.x) * smoothstep(.12,.24,f.y) * smoothstep(.12,.24,1.-f.y);
      float on = step(c.y / 24., h); vec3 col = mix(uA, uB, c.y / 15.) * (.05 + on * 1.15) * cell; gl_FragColor = vec4(col + vec3(.006,.006,.016), 1.); }`,
});

/** Build the street from the simulation's plan. Each district merges to about a dozen draws and is hidden once it is far away. */
export function cityStreet(arena: ArenaDef, seed: number, gates: THREE.Object3D[], timed: THREE.ShaderMaterial[], assets: Assets): StreetView {
  const group = new THREE.Group(), districts = arena.districts!, rng = new Rng(seed);
  const map = (name: 'shopfronts' | 'facade' | 'panels', tint = 0xffffff, gain = 1) => new THREE.MeshBasicMaterial({ map: streetTexture(name), color: new THREE.Color(tint).multiplyScalar(gain) });
  const shops = map('shopfronts', 0xffffff, 2.1), facade = map('facade', 0xcfe0ff, 1.1), far = map('facade', 0x5f7fae, 0.75), metal = map('panels', 0xbfd4f0, 1.05), hotMetal = map('panels', 0xffb08a, 1.1);
  const ads = new THREE.MeshBasicMaterial({ map: streetTexture('holo-ads'), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false });
  const views: { z: number; root: THREE.Group; pads: { ring: THREE.Mesh; fill: THREE.Mesh; jet: THREE.Mesh }[]; index: number }[] = [];
  const near = (z: number) => districts.reduce((best, d, i) => (Math.abs(d.z - z) < Math.abs(districts[best].z - z) ? i : best), 0);

  const roots = districts.map(() => new THREE.Group());
  const finishes = districts.map((d) => kitFinish(...ZONE_LIGHT[d.zone], openZone(d.zone) ? 0.62 : 1));
  const add = (i: number, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, yaw = 0, roll = 0, pitch = 0) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(pitch, yaw, roll, 'YXZ'); roots[i].add(m); return m;
  };
  const box = (i: number, mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0, roll = 0) => add(i, new THREE.BoxGeometry(w, h, d), mat, x, y, z, yaw, roll);
  const ad = (i: number, n: number, size: number, x: number, y: number, z: number, yaw: number) => add(i, adPanel(n % 8, size), ads, x, y, z, yaw);

  // ---- everything solid
  for (const [index, b] of arena.barriers.entries()) {
    if (!b.street) continue;
    const { x, y, z, hx, hy, hz } = b, i = near(z), F = finishes[i];
    if (b.street === 'gate') {
      const field = hardlight(0xff6125, .3, 1.5, .012, { body: .05 });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * hx, 2 * hy), field); m.position.set(x, y, z); group.add(m); gates[index] = m; timed.push(field); continue;
    }
    if (b.prop) { if (!placeKit(assets, propKey(b.prop), F, roots[i], x, 0, z, b.face ?? 0)) box(i, F.Body, x, y, z, 2 * hx, 2 * hy, 2 * hz); continue; }
    if (b.street === 'tower' && hz === BLOCK / 2) continue; // drawn with the district below
    if (b.street === 'divider') {
      // an island block: shops on all four sides, offices above, a lit crown and a hologram turning over the fork
      add(i, clad(2 * hx, 6, 2 * hz, 11.6, 6, .1), shops, x, 3, z); add(i, clad(2 * hx - .8, 9, 2 * hz - .8, 22, 22), facade, x, 10.4, z);
      box(i, F.Steel, x, 6.05, z, 2 * hx + 1.4, .22, 2 * hz + 1.4); box(i, F.Light, x, 5.9, z, 2 * hx + 1.3, .07, 2 * hz + 1.3); box(i, F.Hot, x, 14.95, z, 2 * hx - .6, .1, 2 * hz - .6);
      ad(i, i + 2, 7, x, 19.2, z, 0); continue;
    }
    add(i, clad(2 * hx, 2 * hy, 2 * hz, hz < 4 && hx > 10 ? 9 : 18, hz < 4 && hx > 10 ? 9 : 18), hz < 4 && hx > 10 ? metal : facade, x, y, z);
    box(i, F.Light, x, 2 * hy + .05, z, 2 * hx + .1, .1, 2 * hz + .1);
  }

  for (const [i, d] of districts.entries()) {
    const F = finishes[i]; dress(d, i, F);
    // threshold: a slim portal carrying the district's name
    for (const s of [-1, 1]) { box(i, F.Body, s * 18.2, 5, d.z - 15, 1.6, 10, 2); box(i, F.Light, s * 17.35, 5, d.z - 15, .08, 9.6, .5); }
    box(i, F.Body, 0, 9, d.z - 15, 37, 1.6, 2.2); box(i, F.Light, 0, 8.16, d.z - 15, 35, .07, 2.24); box(i, F.Steel, 0, 10, d.z - 15, 30, .3, 1.4);
    const s = sign(d.name, i, ZONE_LIGHT[d.zone][0]); s.position.set(0, 9, d.z - 13.86); s.name = 'sign'; roots[i].add(s);
    // lane arrows keep the way forward readable in any light
    for (const w of [-1, 1]) for (const dz of [22, 18, -20, -24, -28]) box(i, F.Light, w * .46, .023, d.z + dz, .13, .02, 1.3, w * .82);
    for (const w of [-1, 1]) box(i, F.Light, w * 18.3, .02, d.z, .07, .02, BLOCK);
  }

  function skylineTowers(i: number, z: number, from: number) {
    for (const s of [-1, 1]) for (let k = 0; k < 5; k++) {
      const h = rng.range(26, 92), w = rng.range(10, 17); add(i, clad(w, h, w, 34, 34, rng.next()), far, s * (from + rng.range(0, 34)), h / 2 - 6, z + (k - 2) * 11 + rng.range(-3, 3));
    }
  }
  function walls(i: number, z: number, mat: THREE.Material, h: number, tw: number, th: number, inset = 0) {
    for (const s of [-1, 1]) add(i, clad(8, h, BLOCK, tw, th, rng.next()), mat, s * (STREET_HALF + 4 - inset), h / 2, z);
  }
  function dress(d: District, i: number, F: Finish) {
    const { z, zone } = d;
    if (zone === 'market') {
      walls(i, z, shops, 6.4, 13.4, 6.4);
      for (const s of [-1, 1]) for (let k = 0; k < 4; k++) { const h = rng.range(18, 52); add(i, clad(9, h, 12.4, 24, 24, rng.next()), facade, s * (STREET_HALF + 5.4), 6.4 + h / 2, z + (k - 1.5) * 13); }
      for (const s of [-1, 1]) { box(i, F.Steel, s * 18.7, 6.5, z, 1.4, .2, BLOCK); box(i, F.Hot, s * 18, 6.42, z, .07, .07, BLOCK); }
      // lanterns strung across the street on slack cables, and hologram boards hung over the stalls
      for (let k = 0; k < 7; k++) { const lz = z - 18 + k * 6.2; for (let j = -5; j <= 5; j++) { const y = 7.6 + j * j * .07; box(i, j % 2 ? F.Hot : F.Light, j * 3, y, lz, .42, .56, .42, j + k); box(i, F.Dark, j * 3 + 1.5, y + .42 + (j + .5) * .07, lz, 3.02, .025, .025, 0, (2 * j + 1) * .023); } }
      for (const [k, s] of [-1, 1, -1, 1].entries()) ad(i, i * 3 + k, 5.4, s * 14.4, 11 + (k % 2) * 2.6, z + 15 - k * 9, -s * .5);
    } else if (zone === 'hangar') {
      walls(i, z, metal, 15, 10, 10);
      for (let k = -3; k <= 3; k++) { const az = z + k * 7.4; for (let j = 0; j < 9; j++) { const a = -Math.PI / 2 + (j + .5) * Math.PI / 9, r = 19.4; box(i, F.Steel, Math.sin(a) * r, 13 + Math.cos(a) * 8, az, 7.2, .7, .9, 0, -Math.atan2(Math.sin(a) * 8, Math.cos(a) * r)); } box(i, F.Light, 0, 20.4, az, 9, .1, .24); }
      add(i, clad(39, .4, BLOCK, 10, 10), metal, 0, 21.6, z);
      for (const s of [-1, 1]) for (let k = -4; k <= 4; k++) { box(i, k % 2 ? F.Hot : F.Light, s * 5.6, .02, z + k * 4.6, .16, .02, 2.6); box(i, F.Light, s * 18.7, 3.2 + (k & 1) * 6, z + k * 5, .12, .1, 3.2); }
      box(i, F.Steel, 0, 16.4, z + 4, 37, .5, .7); placeKit(assets, 'prop:cargo-pod', F, roots[i], 6, 9.4, z + 4, .4); box(i, F.Steel, 6, 14.4, z + 4, .08, 4, .08);
    } else if (zone === 'transit') {
      walls(i, z, metal, 9, 12, 9, 0);
      for (let k = -4; k <= 4; k++) for (const s of [-1, 1]) { box(i, F.Body, s * 14, 11.4, z + k * 5.8, 13, .5, .7, 0, -s * .5); box(i, F.Light, s * 14, 11.05, z + k * 5.8, 12, .07, .2, 0, -s * .5); box(i, F.Steel, s * 8.2, 7, z + k * 5.8, .3, 14, .3); }
      add(i, clad(18, .4, BLOCK, 9, 9), metal, 0, 14.4, z); for (let k = -8; k <= 8; k++) box(i, F.Light, 0, 14.1, z + k * 3, 6, .08, .5);
      for (const s of [-1, 1]) { box(i, F.Hot, s * 8.2, .02, z, .3, .02, BLOCK - 14); box(i, F.Steel, s * 11.7, .05, z, .12, .08, BLOCK); box(i, F.Steel, s * 13.5, .05, z, .12, .08, BLOCK); ad(i, i + 3 + s, 3.6, s * 18.6, 5.2, z + s * 11, -s * Math.PI / 2); }
    } else if (zone === 'plaza') {
      balustrade(i, z, F); skylineTowers(i, z, 46);
      for (const [r, m] of [[8.2, F.Light], [8.7, F.Body], [13, F.Light]] as const) { const t = new THREE.Mesh(new THREE.RingGeometry(r, r + .12, 64), m); t.rotation.x = -Math.PI / 2; t.position.set(0, .024, z + 4); roots[i].add(t); }
      for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; box(i, F.Hot, Math.sin(a) * 10.8, .022, z + 4 + Math.cos(a) * 10.8, .08, .02, 3.2, a); }
      for (const s of [-1, 1]) for (const k of [-1, 1]) { box(i, F.Body, s * 17.4, 4, z + k * 17, 1, 8, 1); box(i, F.Light, s * 17.4, 8.3, z + k * 17, .7, .6, .7); ad(i, 1 + (k + 1) + (s + 1) / 2 * 5, 6, s * 26, 9, z + k * 11, -s * .9); }
    } else if (zone === 'reactor') {
      walls(i, z, hotMetal, 13, 9, 9);
      for (const s of [-1, 1]) { for (const [y, r] of [[8.5, .55], [10.2, .32], [3.6, .28]] as const) { const p = new THREE.Mesh(new THREE.CylinderGeometry(r, r, BLOCK, 12), F.Steel); p.rotation.x = Math.PI / 2; p.position.set(s * 18.2, y, z); roots[i].add(p); } for (let k = -4; k <= 4; k++) { box(i, F.Dark, s * 18.2, 7, z + k * 6, 1.5, 8, .35); box(i, F.Hot, s * 18.9, 5.6, z + k * 6 + 3, .1, 7, .5); }
        box(i, F.Hot, s * 16.6, .015, z, 1.1, .02, BLOCK); for (let k = -10; k <= 10; k++) box(i, F.Dark, s * 16.6, .04, z + k * 2.5, 1.3, .06, .22); }
      for (let k = -2; k <= 2; k++) { box(i, F.Body, 0, 13.4, z + k * 11, 38, 1, 1.4); for (const x of [-9, 0, 9]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(.5, .8, 5, 14), F.Steel); c.position.set(x, 11.4, z + k * 11); roots[i].add(c); box(i, F.Hot, x, 8.85, z + k * 11, .7, .12, .7); } }
    } else if (zone === 'garden') {
      balustrade(i, z, F); skylineTowers(i, z, 56);
      for (const s of [-1, 1]) { for (let k = 0; k < 6; k++) placeKit(assets, 'prop:light-tree', F, roots[i], s * (24.5 + rng.range(0, 11)), -.3, z + (k - 2.5) * 8.6, rng.range(0, 6), rng.range(1.2, 1.9)); box(i, F.Glass, s * 31, -.5, z, 21, .3, BLOCK); }
      for (let k = 0; k < 90; k++) { const s = rng.next() < .5 ? -1 : 1, h = rng.range(.25, .8); box(i, k % 3 ? F.Light : F.Hot, s * rng.range(15.6, 18), h / 2, z + rng.range(-24, 24), .035, h, .035, rng.range(0, 3), rng.range(-.25, .25)); }
      for (let k = -5; k <= 5; k++) box(i, F.Light, Math.sin(k * .9) * 1.6, .02, z + k * 4.4, 3.2, .02, .06, k * .3);
    } else {
      const eq = equaliser(ZONE_LIGHT.club[0], ZONE_LIGHT.club[1]); timed.push(eq);
      for (const s of [-1, 1]) { const m = add(i, new THREE.PlaneGeometry(BLOCK - 1, 11), eq, s * 18.95, 5.5, z, -s * Math.PI / 2); m.userData.keep = true; box(i, F.Dark, s * 23, 7, z, 7.9, 14, BLOCK); box(i, F.Light, s * 18.9, 11.1, z, .2, .16, BLOCK); }
      // dance floor: a checker of lit tiles with dark joints
      for (let a = -6; a < 6; a++) for (let b = -6; b < 6; b++) if ((a + b) % 2 === 0) box(i, (a * 7 + b * 3) % 5 === 0 ? F.Hot : F.Dark, a * 2 + 1, .012, z + b * 2 + 1.6, 1.8, .012, 1.8);
      for (let k = 0; k < 5; k++) { const r = new THREE.Mesh(new THREE.TorusGeometry(5 + k * 1.5, .09, 6, 6), k % 2 ? F.Hot : F.Light); r.position.set(0, 10 + k * 1.1, z + 12 - k * 6); r.rotation.y = 0; roots[i].add(r); }
      for (const s of [-1, 1]) ad(i, 1 + i, 5, s * 11, 8.5, z - 13.2, 0);
    }
  }
  function balustrade(i: number, z: number, F: Finish) {
    for (const s of [-1, 1]) { box(i, F.Body, s * 19.4, .5, z, .7, 1, BLOCK); box(i, F.Light, s * 19.4, 1.03, z, .5, .06, BLOCK); for (let k = -4; k <= 4; k++) box(i, F.Steel, s * 19.1, .55, z + k * 6, .5, 1.16, .5); }
  }

  // ---- live floor pads (vents, dance beats)
  for (const [i, d] of districts.entries()) {
    const pads = (d.pads ?? []).map((p) => {
      const g = new THREE.Group(); g.userData.keep = true; g.position.set(p.x, .05, p.z); roots[i].add(g); const col = ZONE_LIGHT[d.zone][1];
      const mat = (opacity: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(1.5), transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
      const ring = new THREE.Mesh(new THREE.RingGeometry(p.r * .93, p.r, 48), mat(.9)), fill = new THREE.Mesh(new THREE.CircleGeometry(p.r * .93, 48), mat(0)); ring.rotation.x = fill.rotation.x = -Math.PI / 2; fill.position.y = .01;
      const jet = new THREE.Mesh(new THREE.CylinderGeometry(p.r * .9, p.r * .6, d.zone === 'club' ? 1.6 : 6, 24, 1, true), mat(.5)); jet.position.y = d.zone === 'club' ? .8 : 3; g.add(ring, fill, jet); return { ring, fill, jet };
    });
    mergeStatic(roots[i]); group.add(roots[i]); views.push({ z: d.z, root: roots[i], pads, index: i });
  }
  return {
    group,
    update(z, time, padState, active) {
      for (const v of views) {
        v.root.visible = Math.abs(v.z - z) < 92; if (!v.pads.length || !v.root.visible) continue;
        v.pads.forEach((p, k) => {
          const st = v.index === active ? padState(k) : { warn: 0, live: false }, m = p.fill.material as THREE.MeshBasicMaterial;
          m.opacity = st.live ? .85 : st.warn * (.28 + .16 * Math.sin(time * 18)); p.fill.scale.setScalar(st.live ? 1 : Math.max(.02, st.warn)); p.fill.visible = m.opacity > .01;
          p.jet.visible = st.live; p.jet.scale.y = .8 + .2 * Math.sin(time * 40);
        });
      }
    },
  };
}
