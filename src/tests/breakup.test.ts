import { describe, expect, it } from 'vitest';
import { buildRaceConfig } from '../progression/build';
import { RACE_TIERS } from '../progression/tiers/cycles';
import { RaceSim, type RaceIntent } from '../games/cycles/race';
import { SLAB_WARN } from '../games/cycles/breakup';

const make = (id: number) => new RaceSim(buildRaceConfig(RACE_TIERS.find((t) => t.id === id)!, 'standard', 'azure'));
const idle: RaceIntent = { steer: 0, accel: 0, brake: 0, boost: false, ability: false };
const run = (s: RaceSim, sec: number, it: RaceIntent, each?: () => void) => { for (let i = 0; i < sec * 120 && s.state === 'active'; i++) { s.step(1 / 120, it); each?.(); } };

describe('🌊 roads that fall apart', () => {
  it('catches a rider who stops, drops them, and puts them back on road that is still there', () => {
    const s = make(4), P = s.player; expect(s.rout).toBeTruthy(); s.freeFoot = true;
    const drive = () => { s.drive(P, 1 / 120); return P.intent; };
    for (let i = 0; i < 14 * 120 && !s.rout!.live; i++) s.step(1 / 120, drive());
    expect(s.rout!.live).toBe(true);
    let top = P.y, low = P.y, falls = 0, back = 0;
    run(s, 14, { ...idle, brake: 1 }, () => { for (const e of s.events) { if (e.type === 'takedown' && e.id === P.id && !falls++) top = P.y; if (e.type === 'reform' && e.id === P.id) { back++; expect(P.idx * s.track.step).toBeGreaterThan(s.rout!.at + 30); } } s.events.length = 0; if (falls === 1 && P.downT > 0) low = Math.min(low, P.y); });
    expect(falls).toBeGreaterThan(0); expect(back).toBeGreaterThan(0); expect(top - low).toBeGreaterThan(14);
  });

  it('never catches a rider who keeps their speed up', () => {
    for (const id of [4, 26, 48, 62, 88, 104]) {
      const s = make(id); s.racers.length = 1; s.racers[0] = s.player; let caught = 0;
      for (let i = 0; i < 90 * 120 && s.state === 'active' && !s.player.finished; i++) {
        s.drive(s.player, 1 / 120); s.step(1 / 120, s.player.intent);
        if (s.rout!.live && s.player.downT <= 0 && s.player.idx * s.track.step < s.rout!.at) caught++;
      }
      expect(caught, `tier ${id}`).toBe(0); expect(s.player.finished, `tier ${id}`).toBe(true);
    }
  });

  it('warns before every slab drops, keeps half the road, and leaves the hole for the next lap', () => {
    for (const id of [8, 14, 20, 28, 38, 44, 58, 70, 78, 94, 110]) {
      const s = make(id); expect(s.slabs.length, `tier ${id}`).toBeGreaterThanOrEqual(4);
      const warned = new Map<number, number>();
      for (let i = 0; i < 70 * 120 && s.state === 'active'; i++) {
        s.drive(s.player, 1 / 120); s.step(1 / 120, s.player.intent);
        for (const e of s.events) if (e.type === 'slabWarn') warned.set(e.index, s.time); s.events.length = 0;
        for (const q of s.slabs) if (q.holds(s.player.idx, q.side * 3)) expect(q.holds(s.player.idx, -q.side)).toBe(false);
      }
      expect(warned.size, `tier ${id}`).toBeGreaterThan(2);
      for (const [k, at] of warned) { expect(s.slabs[k].fallAt - at).toBeCloseTo(SLAB_WARN, 1); expect(s.slabs[k].state(s.time + 5)).toBe('open'); }
    }
  }, 60000);

});
