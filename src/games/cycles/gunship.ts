import { clamp } from '../../engine/math';

/**
 * A strafing run. The gunship marks one or two lanes, waits, then walks its cannon fire down them, and the lanes stay
 * white hot for a moment behind the impacts. `u` runs 0..1 along the lane in the direction of fire, `d` is metres across.
 */
export interface Strafe {
  id: number; t: number; warn: number; fire: number; burn: number; lanes: readonly number[]; hw: number; len: number;
  path(u: number, d: number, out: { x: number; y: number; z: number }): { x: number; y: number; z: number };
  hit: Set<number>; /** the player was near enough to count as dodging it */ close: boolean;
}
export const strafeFront = (s: Strafe) => clamp((s.t - s.warn) / s.fire, 0, 1);
/** Seconds since the impacts passed this point: negative before, and dangerous from 0 to `burn`. */
export const strafeHeat = (s: Strafe, u: number) => s.t - s.warn - u * s.fire;
export const strafeHits = (s: Strafe, u: number, d: number, pad = 0.4) => {
  if (u < 0 || u > 1) return false; const h = strafeHeat(s, u); return h >= 0 && h <= s.burn && s.lanes.some((l) => Math.abs(d - l) < s.hw + pad);
};
export const strafeOver = (s: Strafe) => s.t > s.warn + s.fire + s.burn + 0.6;
