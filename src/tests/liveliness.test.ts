import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Actor, GESTURES, armPose, gestureTime, tauntLine } from '../engine/acting';
import { FINS, SPANS, arenaFins, raceSpans } from '../engine/architecture';
import { theme, venueFor } from '../engine/env';
import { coachwork } from '../engine/finish';
import { WEATHER, Wonder, ringSpots, roadSpots, type Venue } from '../engine/wonders';
import { GALLERY, lightGallery } from '../games/cycles/structures';
import { buildRaceConfig } from '../progression/build';
import { CYCLE_TIERS, RACE_TIERS } from '../progression/tiers/cycles';
import { DISC_TIERS } from '../progression/tiers/discs';
import { RaceSim } from '../games/cycles/race';

const VENUES = Object.keys(WEATHER) as Venue[], envOf = (v: Venue) => [...DISC_TIERS, ...CYCLE_TIERS].find((t) => venueFor(t) === v)!.environment;
const track = (id: number) => new RaceSim(buildRaceConfig(CYCLE_TIERS[id - 1], 'standard', 'blade')).track;

function figure() {
  const root = new THREE.Group(), bone = (n: string, p: THREE.Object3D, x: number, y: number) => { const b = new THREE.Bone(); b.name = n; b.position.set(x, y, 0); b.quaternion.setFromEuler(new THREE.Euler(.1, .05 * x, .03)); p.add(b); return b; };
  const spine = bone('Spine2', root, 0, 1.2), neck = bone('Neck', spine, 0, .2); bone('Head', neck, 0, .1);
  for (const [n, s] of [['Left', 1], ['Right', -1]] as const) bone(n + 'Hand', bone(n + 'ForeArm', bone(n + 'Arm', spine, .2 * s, .1), .28 * s, 0), .26 * s, 0);
  return root;
}
const pose = (r: THREE.Object3D) => { const o: number[] = []; r.traverse((b) => o.push(...b.quaternion.toArray())); return o; };

describe('rivals acting', () => {
  it('every gesture moves the body, stays finite, and leaves the pose exactly as it found it', () => {
    for (const g of GESTURES) for (const look of [-1.6, 0, 1.6]) {
      const root = figure(), was = pose(root), a = new Actor([{ root }]); a.start(g); let moved = 0;
      for (let t = 0; t < gestureTime(g) + .2; t += 1 / 60) { if (!a.playing) break; a.update(1 / 60, look, false, false); const now = pose(root); expect(now.every(Number.isFinite), g).toBe(true); moved = Math.max(moved, ...now.map((v, i) => Math.abs(v - was[i]))); }
      expect(a.playing, g).toBeNull(); /* these two only turn towards the player, so dead ahead is already done */ if ((g !== 'glance' && g !== 'lookBack') || look) expect(moved, `${g} ${look}`).toBeGreaterThan(.05);
      pose(root).forEach((v, i) => expect(v).toBeCloseTo(was[i], 5));
    }
  });
  it('sees every fitting taunt before repeating one, and has a line for each', () => {
    const a = new Actor([{ root: figure() }]), ahead = new Set(Array.from({ length: 30 }, () => a.pick(.2))), behind = new Set(Array.from({ length: 30 }, () => a.pick(3)));
    expect(ahead.has('lookBack')).toBe(false); expect(behind.has('point')).toBe(false); expect(new Set([...ahead, ...behind]).size).toBe(8);
    for (const g of GESTURES) for (let n = 0; n < 4; n++) expect(tauntLine(g, n).length).toBeGreaterThan(3);
  });
  it('arm directions are usable for both arms', () => { const u = new THREE.Vector3(), f = new THREE.Vector3(); for (const g of GESTURES) for (const s of [-1, 1]) for (let t = 0; t < 2; t += .1) if (armPose(g, s, t, .6, 1, u, f)) { expect(u.length()).toBeGreaterThan(.1); expect(f.length()).toBeGreaterThan(.1); } });
});

describe('venues', () => {
  it('all eighteen build living scenery inside a small draw budget, and lighter in a headset', () => {
    expect(VENUES.length).toBe(18);
    for (const v of VENUES) {
      const cost = (lite: boolean) => { const w = new Wonder(v, theme(envOf(v)), { cx: 0, cz: 0, ground: 0, radius: 120, spots: ringSpots(7, 190, 20, 90), seed: 7, lite }); let draws = 0, tris = 0; w.group.traverse((o: any) => { if (!o.isMesh && !o.isPoints) return; draws++; const g = o.geometry, n = (g.index?.count ?? g.attributes.position.count) / 3; tris += n * (g.isInstancedBufferGeometry ? g.instanceCount : o.count ?? 1); expect(g.attributes.position.array.every(Number.isFinite), v).toBe(true); }); w.update(3, 1 / 60, new THREE.Vector3(1, 2, 3)); return { draws, tris }; };
      const full = cost(false), lite = cost(true); expect(full.draws, v).toBeGreaterThan(0); expect(full.draws, v).toBeLessThanOrEqual(48); expect(lite.draws, v).toBeLessThanOrEqual(full.draws); expect(lite.tris, v).toBeLessThanOrEqual(full.tris); expect(lite.tris, v).toBeLessThan(90000);
    }
  });
  it('nothing large ever stands on a road', () => {
    for (const t of RACE_TIERS) { const r = track(t.id); let near = Infinity; for (const s of roadSpots(r, 0, 0, 260, 24, 80, 7)) for (let k = 0; k < r.n; k++) near = Math.min(near, Math.hypot(s.x - r.x[k], s.z - r.z[k])); expect(near, t.name).toBeGreaterThan(r.width / 2 + 23); }
  }, 30000);
  it('every boundary, bridge and gallery style builds', () => {
    const count = (o: THREE.Object3D) => { let n = 0; o.traverse((m: any) => { if (m.isMesh) { n++; expect(m.geometry.attributes.position.array.every(Number.isFinite)).toBe(true); } }); return n; }, r = track(122);
    for (const s of new Set(Object.values(FINS))) expect(count(arenaFins(90, 0xffffff, s)), s).toBeGreaterThan(0);
    for (const s of new Set(Object.values(SPANS))) expect(count(raceSpans(r, 0xffffff, s)), s).toBeGreaterThan(0);
    for (const s of new Set(Object.values(GALLERY))) expect(count(lightGallery(r, s)), s).toBeGreaterThan(0);
  });
});

describe('coachwork', () => {
  it('finishes a shared material once, and keeps hooks that were there before', () => {
    let kept = 0; const m = new THREE.MeshStandardMaterial(), root = new THREE.Mesh(new THREE.BoxGeometry(), m); m.onBeforeCompile = () => { kept++; };
    coachwork(root, new THREE.Color(1, 0, 0)); const hook = m.onBeforeCompile; coachwork(root, new THREE.Color(1, 0, 0)); expect(m.onBeforeCompile).toBe(hook);
    const sh = { uniforms: {} as any, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }; hook.call(m, sh as any, null as any);
    expect(kept).toBe(1); expect(sh.fragmentShader).toContain('finPanel(vFin'); expect(sh.fragmentShader).toContain('float finZ'); expect(sh.vertexShader).toContain('vFin = position');
  });
});
