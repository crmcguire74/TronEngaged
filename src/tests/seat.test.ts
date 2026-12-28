import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SEAT, stepSeat, type HeadPose, type SeatState } from '../engine/seat';
import { SESSION_FEATURES } from '../engine/xr';
import { revealForCompile } from '../engine/prewarm';

const HOME: HeadPose = { x: .1, y: 1.2, z: .05, yaw: 0 }, MARK = { origin: 0, stage: 0 }, DT = 1 / 72;
const hold = (seat: SeatState | null, head: HeadPose | null, seconds: number, mark = MARK) =>
  Array.from({ length: Math.round(seconds / DT) }).reduce<SeatState | null>((s) => stepSeat(s, head, mark, DT), seat);
const beside = (s: SeatState | null, h: HeadPose) => Math.hypot(s!.x - h.x, s!.z - h.z);

describe('💺 VR seat', () => {
  it('sits the rider where they are, and waits while there is no tracking', () => {
    expect(stepSeat(null, null, MARK, DT)).toBeNull();
    const s = stepSeat(null, HOME, MARK, DT); expect(s).toMatchObject(HOME); expect(stepSeat(s, null, MARK, DT)).toBe(s);
  });
  it('puts the rider straight back on the cycle when the headset moves its origin', () => {
    const s = stepSeat(null, HOME, MARK, DT), moved = { ...HOME, x: HOME.x + .6 };
    expect(beside(stepSeat(s, moved, { origin: 1, stage: 0 }, DT), moved)).toBe(0);
    expect(beside(stepSeat(s, moved, { origin: 0, stage: 1 }, DT), moved)).toBe(0);
    const far = { ...HOME, x: HOME.x + 2 }; expect(beside(stepSeat(s, far, MARK, DT), far)).toBe(0); // no event, impossible lean
  });
  it('leaves a lean alone, then follows a rider who has settled to one side, slowly', () => {
    const s = stepSeat(null, HOME, MARK, DT), lean = { ...HOME, x: HOME.x + .2 }, shifted = { ...HOME, x: HOME.x + .5 };
    expect(hold(s, lean, 20)).toMatchObject(HOME);
    expect(hold(hold(s, shifted, SEAT.dwell * .8), HOME, .5)).toMatchObject(HOME);
    const a = hold(s, shifted, SEAT.dwell + .5), b = stepSeat(a, shifted, MARK, DT);
    expect(beside(b, a!)).toBeLessThanOrEqual(SEAT.speed * DT + 1e-6);
    expect(beside(hold(s, shifted, SEAT.dwell + 8), shifted)).toBeLessThanOrEqual(SEAT.rest + 1e-6);
  });
  it('faces a turned chair, but not a glance on mounting', () => {
    expect(stepSeat(null, { ...HOME, yaw: 1.2 }, MARK, DT)!.yaw).toBe(1.2); expect(stepSeat(null, { ...HOME, yaw: .2 }, MARK, DT)!.yaw).toBe(0);
    expect(stepSeat(stepSeat(null, HOME, MARK, DT), { ...HOME, yaw: .9 }, { origin: 0, stage: 1 }, DT)!.yaw).toBe(0);
  });
  it('never asks the headset for a room-scale space', () => expect(SESSION_FEATURES).toEqual(['local-floor']));
});

describe('🔥 shader prewarm', () => {
  it('shows hidden meshes, keeps unlit lights out of the count, and restores everything', () => {
    const scene = new THREE.Group(), mesh = new THREE.Mesh(), box = new THREE.Group(), inner = new THREE.PointLight(), off = new THREE.PointLight(), on = new THREE.DirectionalLight();
    mesh.visible = box.visible = off.visible = false; box.add(inner, new THREE.Mesh()); scene.add(mesh, box, off, on);
    const lit = () => { let n = 0; scene.traverseVisible((o) => { if ((o as THREE.Light).isLight) n++; }); return n; };
    const restore = revealForCompile(scene); expect(mesh.visible && box.visible).toBe(true); expect(lit()).toBe(1);
    restore(); expect([mesh.visible, box.visible, off.visible, inner.visible, on.visible]).toEqual([false, false, false, true, true]);
  });
});
