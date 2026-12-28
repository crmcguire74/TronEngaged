import * as THREE from 'three';

/**
 * 🎭 Body language for the supplied riders and fighters: glances, look-backs and taunts, laid over whatever pose the
 * figure is already in. The rigs have no clips for any of this, so each gesture is described as directions for the
 * upper arm and forearm in the figure's own space, plus a hand shape, and solved onto the bones here.
 *
 * Nothing runs while a figure is at rest. A gesture touches at most two arms, the head and the spine, allocates nothing,
 * and hands the bones back exactly as it found them.
 */
export const GESTURES = ['glance', 'lookBack', 'beckon', 'wag', 'point', 'salute', 'fist', 'shrug', 'wave'] as const;
export type Gesture = (typeof GESTURES)[number];
type Hand = 'grip' | 'open' | 'point';

/** How long each gesture lasts, and how far the body turns with the head (0..1). */
const SPEC: Record<Gesture, { dur: number; body: number; hand: Hand; both?: boolean }> = {
  glance: { dur: 1.35, body: 0.2, hand: 'grip' }, lookBack: { dur: 1.9, body: 1, hand: 'grip' }, beckon: { dur: 2.1, body: 0.7, hand: 'open' },
  wag: { dur: 2.0, body: 0.5, hand: 'point' }, point: { dur: 1.9, body: 0.8, hand: 'point' }, salute: { dur: 1.7, body: 0.4, hand: 'open' },
  fist: { dur: 1.9, body: 0.3, hand: 'grip' }, shrug: { dur: 2.0, body: 0.5, hand: 'open', both: true }, wave: { dur: 2.2, body: 0.8, hand: 'open' },
};
export const gestureTime = (g: Gesture) => SPEC[g].dur;
/** Furthest a head may turn from straight ahead (radians). Past this it reads as a broken neck. */
export const MAX_LOOK = 1.75;

const smooth = (k: number) => { const c = Math.max(0, Math.min(1, k)); return c * c * (3 - 2 * c); };
/** Eases in over a quarter of a second and out over a third. */
export const envelope = (t: number, dur: number) => smooth(t / 0.28) * smooth((dur - t) / 0.36);

/**
 * Arm directions in figure space (x: the figure's left, y: up, z: forward). `s` is the side of the arm, `t` seconds into
 * the gesture and `move` scales the repeating part, so reduced motion still shows the pose without the shaking.
 */
export function armPose(g: Gesture, s: number, t: number, look: number, move: number, upper: THREE.Vector3, fore: THREE.Vector3): boolean {
  const beat = Math.sin(t * 9) * move;
  switch (g) {
    case 'beckon': { const curl = 0.5 + 0.5 * Math.sin(t * 8.5 - 1.2) * move; upper.set(s * 0.95, 0.12, 0.2); fore.set(s * (0.85 - 1.05 * curl), 0.35 + 0.65 * curl, 0.2); break; }
    case 'wag': upper.set(s * 0.8, 0.2, 0.35); fore.set(s * 0.1 + 0.34 * beat, 0.95, 0.12); break;
    // straight at the player, never across the figure's own chest
    case 'point': { const x = Math.sin(look), z = Math.cos(look); upper.set(s * Math.max(0.25, x * s), 0.02, z); fore.copy(upper).setY(0.05); break; }
    case 'salute': { const k = smooth((t - 0.75) / 0.3); upper.set(s * 0.85, 0.3, 0.25); fore.set(s * (-0.75 + 1.25 * k), 0.72, 0.1 + 0.25 * k); break; }
    case 'fist': { const k = 0.18 * beat; upper.set(s * 0.45, 0.72 + k, 0.2); fore.set(-s * 0.05, 1, 0.08); break; }
    case 'shrug': upper.set(s * 0.8, -0.42, 0.12); fore.set(s * 0.8, 0.42 + 0.12 * beat, 0.18); break;
    case 'wave': upper.set(s * 0.72, 0.42, 0.05); fore.set(s * 0.15 + 0.42 * beat, 0.95, -0.05); break;
    default: return false;
  }
  upper.normalize(); fore.normalize(); return true;
}

/** Which arm a gesture uses: the one nearer the player, so the machine and the body never hide it. */
export const armSide = (look: number) => (look >= 0 ? 1 : -1);

interface Joint { bone: THREE.Object3D; /** the pose underneath */ base: THREE.Quaternion; /** what was last written, to tell our own pose from the animation's */ last: THREE.Quaternion; open?: THREE.Quaternion }
interface Arm { side: number; upper: Joint; fore: Joint; upDir: THREE.Vector3; foreDir: THREE.Vector3; fingers: { j: Joint; index: boolean }[] }

const Q = new THREE.Quaternion(), P = new THREE.Quaternion(), D = new THREE.Quaternion(), T = new THREE.Quaternion(), V = new THREE.Vector3(), W = new THREE.Vector3(), U = new THREE.Vector3(), F = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** One skeleton's joints. A rider has two: the full model and the light copy it swaps to at a distance. */
class Rig {
  private spine: { j: Joint; w: number; body: boolean }[] = []; private arms: Arm[] = []; private all: Joint[] = []; private live = false;
  constructor(readonly root: THREE.Object3D, open?: THREE.AnimationClip) {
    const joint = (name: string): Joint | null => { const bone = root.getObjectByName(name); if (!bone) return null; const j: Joint = { bone, base: bone.quaternion.clone(), last: new THREE.Quaternion(9, 9, 9, 9) }; this.all.push(j); return j; };
    for (const [n, w, body] of [['Spine2', 0.3, true], ['Neck', 0.36, false], ['Head', 0.64, false]] as const) { const j = joint(n); if (j) this.spine.push({ j, w, body }); }
    for (const [name, side] of [['Left', 1], ['Right', -1]] as const) {
      const upper = joint(name + 'Arm'), fore = joint(name + 'ForeArm'), hand = root.getObjectByName(name + 'Hand'); if (!upper || !fore || !hand) continue;
      const fingers: Arm['fingers'] = [];
      for (const f of ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb']) for (let i = 1; i <= 3; i++) {
        const key = `${name}Hand${f}${i}`, track = open?.tracks.find((q) => q.name === key + '.quaternion'); if (!track) continue;
        const j = joint(key); if (j) { j.open = new THREE.Quaternion().fromArray(track.values as unknown as number[], 0); fingers.push({ j, index: f === 'Index' }); }
      }
      this.arms.push({ side, upper, fore, upDir: fore.bone.position.clone().normalize(), foreDir: hand.position.clone().normalize(), fingers });
    }
  }
  /** Rotation of a bone's parent in the figure's own space. */
  private parent(bone: THREE.Object3D, out: THREE.Quaternion) { out.identity(); for (let o = bone.parent; o && o !== this.root; o = o.parent) out.premultiply(o.quaternion); return out; }
  private aim(j: Joint, along: THREE.Vector3, to: THREE.Vector3, k: number) {
    this.parent(j.bone, P); V.copy(to).applyQuaternion(P.invert()); W.copy(along).applyQuaternion(j.base);
    D.setFromUnitVectors(W, V).multiply(j.base); j.bone.quaternion.copy(j.base).slerp(D, k);
  }
  apply(g: Gesture, t: number, look: number, k: number, move: number) {
    const spec = SPEC[g];
    // an animated figure moves on underneath: anything we did not write ourselves is the pose to build on
    for (const j of this.all) { if (!j.bone.quaternion.equals(j.last)) j.base.copy(j.bone.quaternion); j.bone.quaternion.copy(j.base); }
    const nod = g === 'glance' || g === 'beckon' || g === 'point' ? 0.16 * Math.sin(t * 9) * move : 0;
    for (const { j, w, body } of this.spine) {
      const turn = look * k * (body ? w * spec.body : w); this.parent(j.bone, P); Q.copy(P).invert();
      D.setFromAxisAngle(UP, turn); if (nod && !body) { V.set(1, 0, 0).applyAxisAngle(UP, look * k); D.premultiply(T.setFromAxisAngle(V, nod * w * k)); }
      j.bone.quaternion.copy(j.base).premultiply(P).premultiply(D).premultiply(Q);
    }
    const near = armSide(look);
    for (const a of this.arms) {
      if (!spec.both && a.side !== near) continue; if (!armPose(g, a.side, t, look, move, U, F)) continue;
      this.aim(a.upper, a.upDir, U, k); this.aim(a.fore, a.foreDir, F, k);
      if (spec.hand !== 'grip') for (const { j, index } of a.fingers) if (spec.hand === 'open' || index) j.bone.quaternion.copy(j.base).slerp(j.open!, k);
    }
    for (const j of this.all) j.last.copy(j.bone.quaternion); this.live = true;
  }
  rest() { if (!this.live) return; this.live = false; for (const j of this.all) { if (j.bone.quaternion.equals(j.last)) j.bone.quaternion.copy(j.base); j.last.set(9, 9, 9, 9); } }
}

export class Actor {
  private rigs: Rig[]; private g: Gesture | null = null; private t = 0; private look = 0; private wait = 1 + Math.random() * 4; private bag: Gesture[] = [];
  /** `figures`: every skeleton that stands in for this character. `open` is a clip whose hands are open (the T-pose). */
  constructor(figures: { root: THREE.Object3D; open?: THREE.AnimationClip }[]) { this.rigs = figures.map((f) => new Rig(f.root, f.open)); }
  get playing() { return this.g; }
  start(g: Gesture) { this.g = g; this.t = 0; }
  stop() { this.g = null; for (const r of this.rigs) r.rest(); }
  /** Next taunt that suits where the player is. Every one is seen before any repeats. */
  pick(look: number): Gesture {
    const behind = Math.abs(look) > 1.9, fits = (g: Gesture) => (behind ? g !== 'point' && g !== 'salute' : g !== 'lookBack' && g !== 'wave');
    let i = this.bag.findIndex(fits); if (i < 0) { this.bag = GESTURES.filter((g) => g !== 'glance').sort(() => Math.random() - 0.5); i = this.bag.findIndex(fits); }
    return this.bag.splice(i, 1)[0];
  }
  /**
   * `look`: angle from the figure's heading to the player (+ is its left). `near`: close enough to bother looking.
   * Between gestures the figure glances across every few seconds on its own clock.
   */
  update(dt: number, look: number, near: boolean, calm: boolean) {
    if (!this.g) { this.wait -= dt; if (this.wait > 0 || !near) return; this.wait = 3.5 + Math.random() * 5; this.look = Math.max(-MAX_LOOK, Math.min(MAX_LOOK, look)); this.start('glance'); }
    this.t += dt; const g = this.g!, spec = SPEC[g]; if (this.t >= spec.dur) { this.stop(); return; }
    // follow the player as they move, but never whip round through straight ahead when they cross behind
    const want = Math.max(-MAX_LOOK, Math.min(MAX_LOOK, look)); if (this.t <= dt * 1.5) this.look = want; else if (Math.abs(want - this.look) < 1.6) this.look += (want - this.look) * (1 - Math.exp(-7 * dt));
    const k = envelope(this.t, spec.dur); for (const r of this.rigs) if (r.root.visible) r.apply(g, this.t, this.look, k, calm ? 0 : 1); else r.rest();
  }
}

/** What a rival is heard to say with each taunt. */
const LINES: Record<Gesture, readonly string[]> = {
  glance: ['KEEP UP.'], lookBack: ['STILL THERE?', 'ENJOY THE VIEW.'], beckon: ['COME ON, THEN.', 'CLOSER.'], wag: ['NOT TODAY.', 'NICE TRY.'], point: ['YOU ARE NEXT.', 'I SEE YOU.'],
  salute: ['WATCH AND LEARN.', 'GOOD EFFORT.'], fist: ['TOO SLOW.', 'THAT IS HOW IT IS DONE.'], shrug: ['NO HANDS.', 'IS THAT ALL?'], wave: ['SO LONG.', 'TRY TO PASS.'],
};
export const tauntLine = (g: Gesture, n: number) => LINES[g][n % LINES[g].length];
