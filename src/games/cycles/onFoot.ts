import { clamp, damp } from '../../engine/math';
import { riderHit, type FallenRider, type RecoveryInput } from './recovery';

/** On-foot controls: the stick or keys, plus where the player is looking, so "forward" means forward. */
export interface FootInput extends RecoveryInput { look?: number; sprint?: boolean }
/**
 * A rider knocked off the bike and free to move. They tumble, get up, then run, sprint and dodge-roll anywhere on the
 * road or the grid until they reach the bike. Touch nothing for a few seconds and they jog back by themselves.
 */
export interface Walk {
  vx: number; vz: number; /** way the body faces */ face: number; /** height of the tumble or roll above the ground */ lift: number;
  idle: number; /** seconds of protection left */ safe: number; hits: number; total: number; moving: boolean; praised: boolean; idx: number;
}
/** Where the rider may go. `place` returns the ground at a point, or null when something solid is there. */
export interface Ground { bike: { x: number; z: number }; place(x: number, z: number, rolling: boolean): { x: number; y: number; z: number } | null }
export const GET_UP = 1.26, REACH = 1.35;
const TUMBLE = 0.62, RUN = 7.4, SPRINT = 10.2, ROLL = 11.5, ROLL_TIME = 0.62;

export const throwRider = (x: number, y: number, z: number, vx: number, vz: number, idx = 0): FallenRider => ({
  age: 0, side: 1, x, y, z, offset: 9, mount: 0, flip: 0, queued: false, running: true,
  walk: { vx, vz, face: Math.atan2(-vx, -vz), lift: 0, idle: 0, safe: GET_UP + 0.5, hits: 0, total: 0, moving: false, praised: false, idx },
});

/** Advance one step. Returns true once the rider is back in the saddle. */
export function stepWalk(f: FallenRider, w: Walk, dt: number, input: FootInput | undefined, ground: Ground): boolean {
  f.age += dt; w.total += dt; w.safe = Math.max(0, w.safe - dt);
  const bx = ground.bike.x - f.x, bz = ground.bike.z - f.z, away = Math.hypot(bx, bz); f.offset = away;
  if (f.mount > 0) {
    f.mount = Math.min(1, f.mount + dt / 0.36); const k = Math.min(1, dt * 9); f.x += bx * k; f.z += bz * k; w.face = Math.atan2(bx, bz); w.lift = 0;
    return f.mount >= 1;
  }
  const go = (dx: number, dz: number, rolling: boolean) => {
    // slide along anything solid instead of sticking to it
    const p = ground.place(f.x + dx, f.z + dz, rolling) ?? ground.place(f.x + dx, f.z, rolling) ?? ground.place(f.x, f.z + dz, rolling);
    if (p) { f.x = p.x; f.y = p.y; f.z = p.z; } return !!p;
  };
  if (f.age < GET_UP) {
    const u = clamp(f.age / TUMBLE, 0, 1); w.lift = 4 * 0.9 * u * (1 - u); w.moving = false;
    if (u < 1) go(w.vx * dt * 2 * (1 - u), w.vz * dt * 2 * (1 - u), true); else w.vx = w.vz = 0;
    if (input?.flip) f.queued = true;
    return false;
  }
  const mx = input?.runX ?? 0, my = input?.runY ?? 0, m = Math.min(1, Math.hypot(mx, my)), look = input?.look ?? Math.atan2(bx, bz);
  let dx = Math.sin(look) * my - Math.cos(look) * mx, dz = Math.cos(look) * my + Math.sin(look) * mx; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
  w.idle = m > 0.15 || input?.flip ? 0 : w.idle + dt;
  const auto = w.idle > 2.2 || w.total > 20;
  if (auto) { dx = bx / (away || 1); dz = bz / (away || 1); }
  if ((input?.flip || f.queued) && f.flip === 0) {
    f.flip = 0.001; f.queued = false; w.praised = false; if (m <= 0.15) { dx = bx / (away || 1); dz = bz / (away || 1); } w.vx = dx * ROLL; w.vz = dz * ROLL; w.face = Math.atan2(dx, dz);
  }
  if (f.flip > 0) {
    f.flip = Math.min(1, f.flip + dt / ROLL_TIME); w.lift = 4 * 1.25 * f.flip * (1 - f.flip); go(w.vx * dt, w.vz * dt, true); w.moving = true;
    if (f.flip >= 1) { f.flip = 0; w.lift = 0; }
  } else {
    const speed = auto ? RUN * 0.8 : m > 0.15 ? (input?.sprint ? SPRINT : RUN) * m : 0;
    w.vx = damp(w.vx, dx * speed, 14, dt); w.vz = damp(w.vz, dz * speed, 14, dt); w.moving = Math.hypot(w.vx, w.vz) > 0.6; w.lift = 0;
    if (w.moving) w.face = Math.atan2(w.vx, w.vz);
    // jogging back on their own, a rider vaults whatever stands in the way
    if (w.moving && !go(w.vx * dt, w.vz * dt, false) && auto) f.flip = 0.001;
  }
  if (Math.hypot(ground.bike.x - f.x, ground.bike.z - f.z) < REACH || w.total > 30) f.mount = 0.001;
  return false;
}

export type FootHit = 'none' | 'dodged' | 'down' | 'out';
/** A bike against a rider on foot. The first hit knocks them flat; one more after `spare` more ends it. */
export function hitOnFoot(f: FallenRider, w: Walk, bike: { x: number; z: number; px: number; pz: number }, y: number, py: number, spare: number): FootHit {
  if (w.safe > 0 || f.mount > 0) return 'none';
  if (!riderHit({ ...f, flip: 0 }, bike, y, py)) return 'none';
  if (f.flip > 0.12 && f.flip < 0.88) { if (w.praised) return 'none'; w.praised = true; return 'dodged'; }
  return knock(f, w, bike.x - bike.px, bike.z - bike.pz, spare);
}
/** Knock a rider flat, thrown along (dx, dz). */
export function knock(f: FallenRider, w: Walk, dx: number, dz: number, spare: number): FootHit {
  if (++w.hits > spare) return 'out';
  const l = Math.hypot(dx, dz) || 1, side = w.hits % 2 ? 1 : -1; f.age = 0; f.flip = 0; f.queued = false; w.safe = GET_UP + 1; w.idle = 0;
  w.vx = (dx / l + side * dz / l * 0.8) * 7; w.vz = (dz / l - side * dx / l * 0.8) * 7; w.face = Math.atan2(-w.vx, -w.vz); return 'down';
}
