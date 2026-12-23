import { describe, expect, it } from 'vitest';
import { DiscSim } from '../games/discs/sim';
import { buildDiscConfig } from '../progression/build';
import { DISC_TIERS } from '../progression/tiers/discs';
import { GUST, PLUNGE, SLAM } from '../games/discs/turbulence';

const DT = 1 / 120, still = { mx: 0, mz: 0, ax: 0, ay: 0, az: -1, shield: false, throwHeld: false, dodge: false, jump: false, recall: false } as any;
const venue = (kind: string) => { const s = new DiscSim(buildDiscConfig(DISC_TIERS.find((t) => t.modifiers.includes(kind))!, 'standard', 0)); for (const f of s.fighters) if (!f.isPlayer) f.spawnT = 1e9; s.player.hp = 1e6; return s; };
const until = (s: DiscSim, type: string, max: number, it: any = still) => { for (let i = 0; i < max / DT; i++) { s.step(DT, it); if (s.events.some((e) => e.type === type)) return true; s.events.length = 0; } return false; };

describe('storm convoy', () => { // 🌪️
  it('calls the gust before it blows, then pushes the player downwind', () => {
    const s = venue('storm'), P = s.player; expect(until(s, 'gustWarn', 12)).toBe(true); expect(s.turbulence!.wind).toBe(0); expect(s.turbulence!.due).toBeCloseTo(GUST.warn, 1);
    expect(until(s, 'gust', 3)).toBe(true); const dir = Math.sign(s.turbulence!.windDir), x = P.x; for (let i = 0; i < 1.2 / DT; i++) s.step(DT, still); expect((P.x - x) * dir).toBeGreaterThan(0.8);
  });
  it('a raised shield holds the deck, and leaning into the wind beats it', () => {
    const s = venue('storm'), P = s.player; until(s, 'gust', 14); const x = P.x; for (let i = 0; i < GUST.blow / DT; i++) s.step(DT, { ...still, shield: true }); expect(Math.abs(P.x - x)).toBeLessThan(0.8);
    expect(GUST.drift).toBeLessThan(P.arch.speed / 3);
  });
  it('bends a disc without changing its pace', () => {
    const s = venue('storm'); until(s, 'gust', 14); const d = s.discs.find((o) => o.owner === s.player.id)!, P = s.player;
    Object.assign(d, { state: 'flying', x: P.x, y: P.y + 1.4, z: P.z - 2, vx: 0, vy: 0, vz: -20, homing: 0, age: 0 }); s.barriers.forEach((b) => { b.alive = false; }); s.amps.length = 0;
    for (let i = 0; i < 0.4 / DT; i++) s.step(DT, still); expect(d.vx * s.turbulence!.windDir).toBeGreaterThan(1); expect(Math.hypot(d.vx, d.vy, d.vz)).toBeCloseTo(20, 0);
  });
});

describe('falling tower', () => { // 🏙️
  it('a slam costs whoever is standing, and nothing in the air', () => {
    const s = venue('topple'), P = s.player; expect(until(s, 'slamWarn', 14)).toBe(true); let hp = P.hp; expect(until(s, 'slam', 3)).toBe(true); expect(P.hp).toBeLessThan(hp);
    until(s, 'slamWarn', 14); s.events.length = 0; for (let i = 0; i < SLAM.warn / DT + 4; i++) s.step(DT, { ...still, jump: s.turbulence!.due > 0 && s.turbulence!.due < 0.2 });
    expect(s.events.some((e) => e.type === 'slam')).toBe(true); expect(s.events.some((e) => e.type === 'slamHit' && e.id === P.id)).toBe(false);
  });
  it('rivals left standing are stunned', () => {
    const s = venue('topple'), R = s.fighters.find((f) => !f.isPlayer)!; until(s, 'slamWarn', 14); R.spawnT = 0; const step = (s as any).stepFighter.bind(s); (s as any).stepFighter = (f: any, it: any, dt: number) => { if (f.isPlayer) step(f, it, dt); };
    until(s, 'slam', 3); expect(R.stagger).toBeGreaterThan(1.5);
  });
});

describe('collapsing street', () => { // 🕳️
  it('every route has one, and it lands the player in the next district, clear of cover and unhurt', () => {
    const routes = DISC_TIERS.filter((t) => t.modifiers.includes('roam')); expect(routes.length).toBeGreaterThan(5);
    for (const t of routes) {
      const s = new DiscSim(buildDiscConfig(t, 'standard', 0)), P = s.player, all = s.cfg.arena.districts!, into = s.cfg.arena.sinkhole!; expect(into).toBeGreaterThan(0); expect(into).toBeLessThan(all.length);
      s.wave = into; s.approaching = true; s.fighters.forEach((f) => { if (!f.isPlayer) f.alive = false; }); s.barriers[all[into - 1].gate].alive = false; P.x = P.px = all[into - 1].fork + 10; P.z = P.pz = all[into - 1].z - 18; const hp = P.hp;
      expect(until(s, 'quake', 0.1)).toBe(true); expect(until(s, 'plunge', PLUNGE.shake + 0.1)).toBe(true); expect(P.falling).toBe(true);
      expect(until(s, 'plungeLand', PLUNGE.down + PLUNGE.sky + 0.2)).toBe(true);
      expect(P.falling).toBe(false); expect(P.y).toBe(0); expect(P.hp).toBe(hp); expect(P.z).toBeLessThan(all[into].z + 14); expect(P.z).toBeGreaterThan(all[into].z);
      expect(s.barriers.some((b) => b.alive && b.def.pillar && Math.abs(b.x - P.x) < b.def.hx && Math.abs(b.z - P.z) < b.def.hz)).toBe(false);
    }
  });
});
