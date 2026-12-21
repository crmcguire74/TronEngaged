import { INTERCEPTOR_ID, type WallSeg } from './race';

export const JET_WALL = 0xff9a2e;

/** An interceptor barrier is neutral, so it has no rider palette entry. */
export function raceWallColor(owner: number, riderColors: readonly number[]) {
  return owner === INTERCEPTOR_ID ? JET_WALL : riderColors[owner - 1] ?? JET_WALL;
}

export function raceWallMarkers(walls: readonly WallSeg[], riderColors: readonly number[]) {
  if (!walls.length) return null;
  // Thin out the continuous rider trails, but keep every standalone barrier.
  return walls.filter((wall, i) => wall.owner === INTERCEPTOR_ID || i % 2 === 0)
    .map(({ x0, z0, x1, z1, owner }) => ({
      x0, z0, x1, z1,
      color: '#' + raceWallColor(owner, riderColors).toString(16).padStart(6, '0'),
    }));
}
