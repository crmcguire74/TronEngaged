import { describe, expect, it } from 'vitest';
import { DiscSim, type DiscIntent } from '../games/discs/sim';
import { buildDiscConfig } from '../progression/build';
import { DISC_TIERS } from '../progression/tiers/discs';

const DT = 1 / 120;
const idle = { mx: 0, mz: 0, ax: 0, ay: 0, az: 1, throwHeld: false, shield: false, jump: false, dodge: false, recall: false } as DiscIntent;
/** 🧊 The player on a deck with a neighbour in reach, and the direction to it. */
function pair() {
  const sim = new DiscSim(buildDiscConfig(DISC_TIERS[1], 'standard', 0)), P = sim.player, from = sim.platforms[P.platform];
  const to = sim.platforms.findIndex((q, i) => i !== P.platform && q.side === from.side), q = sim.platforms[to], l = Math.hypot(q.x - P.x, q.z - P.z);
  return { sim, P, q, to, mx: (q.x - P.x) / l, mz: (q.z - P.z) / l };
}
describe('platform hops', () => {
  it('a jump already under way can still become a hop', () => {
    const { sim, P, to, mx, mz } = pair(); sim.step(DT, { ...idle, jump: true }); expect(P.jumpT).toBeGreaterThan(0); expect(P.hop).toBeNull();
    for (let i = 0; i < 12; i++) sim.step(DT, idle); sim.step(DT, { ...idle, mx, mz, jump: true }); expect(P.hop?.to).toBe(to);
    for (let i = 0; i < 120; i++) sim.step(DT, idle); expect(P.platform).toBe(to); expect(P.falling).toBe(false);
  });
  it('says why a platform ahead takes no hop', () => {
    const { sim, P, q, mx, mz } = pair(); expect(sim.hopTarget(P, mx, mz)).toBeGreaterThanOrEqual(0); expect(sim.hopRefused(P, -mx, -mz)).toBe('');
    sim.interfereT = 1; expect(sim.hopRefused(P, mx, mz)).toBe('jammed'); sim.interfereT = 0;
    q.state = 'down'; expect(sim.hopTarget(P, mx, mz)).toBe(-1); expect(sim.hopRefused(P, mx, mz)).toBe('down'); q.state = 'solid' as typeof q.state;
    q.y += 30; expect(sim.hopTarget(P, mx, mz)).toBe(-1); expect(sim.hopRefused(P, mx, mz)).toBe('far');
  });
});
