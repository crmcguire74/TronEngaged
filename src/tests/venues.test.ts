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
  const routes = DISC_TIERS.filter((t) => t.modifiers.includes('roam'));
  const street = (t = routes[0], diff: any = 'standard') => {
    const s = new DiscSim(buildDiscConfig(t, diff, 0)), P = s.player, all = s.cfg.arena.districts!, into = s.cfg.arena.sinkhole!;
    s.wave = into; s.approaching = true; s.fighters.forEach((f) => { if (!f.isPlayer) f.alive = false; }); s.barriers[all[into - 1].gate].alive = false;
    P.x = P.px = all[into - 1].fork + 10; P.z = P.pz = all[into - 1].z - 15; return { s, P, all, into, pl: s.plunge! };
  };
  const run = { ...still, mz: -1 }, back = { ...still, mz: 1 };
  it('gives fair warning, and a straight run beats it on every route and difficulty', () => {
    expect(routes.length).toBeGreaterThan(5);
    for (const t of routes) for (const d of ['apprentice', 'standard', 'master'] as const) {
      const { s, P, pl } = street(t, d), hp = P.hp; expect(pl.ahead).toBe(true);
      expect(until(s, 'quake', 2, run)).toBe(true); expect(until(s, 'outran', 8, run)).toBe(true); expect(P.falling).toBe(false); expect(P.hp).toBe(hp); expect(P.z).toBeLessThan(pl.safe + 0.1);
    }
  });
  it('stepping back is safe, and a bridge forms to cross', () => {
    const { s, P, pl } = street(); until(s, 'quake', 2, run); for (let i = 0; i < 1 / DT; i++) s.step(DT, back); expect(until(s, 'gap', 9)).toBe(true); expect(P.falling).toBe(false); expect(P.z).toBeGreaterThan(pl.start);
    expect(until(s, 'bridge', 4)).toBe(true); for (let i = 0; i < 8 / DT && P.z > pl.safe; i++) s.step(DT, run); expect(P.falling).toBe(false); expect(P.z).toBeLessThan(pl.safe + 0.1);
  });
  it('standing still means a fall, which lands unhurt in the next district, clear of cover', () => {
    for (const t of routes) {
      const { s, P, all, into, pl } = street(t), hp = P.hp; until(s, 'quake', 2, run); P.z = P.pz = pl.start - 3;
      expect(until(s, 'plunge', PLUNGE.shake + 3)).toBe(true); expect(P.falling).toBe(true); expect(until(s, 'plungeLand', PLUNGE.down + PLUNGE.sky + 0.2)).toBe(true);
      expect(P.falling).toBe(false); expect(P.y).toBe(0); expect(P.hp).toBe(hp); expect(P.z).toBeLessThan(all[into].z + 14); expect(P.z).toBeGreaterThan(all[into].z);
      expect(s.barriers.some((b) => b.alive && b.def.pillar && Math.abs(b.x - P.x) < b.def.hx && Math.abs(b.z - P.z) < b.def.hz)).toBe(false);
    }
  });
});

describe('staff moves', () => { // 🥢
  const duel = (dx: number, dz: number) => {
    const s = new DiscSim(buildDiscConfig(DISC_TIERS.find((t) => t.modifiers.includes('roam'))!, 'standard', 0)), P = s.player, F = s.spawnEnemy('sentinel', 0.2)!;
    s.fighters.forEach((f) => { if (f !== P && f !== F) f.alive = false; }); s.barriers.forEach((b) => { b.alive = false; });
    P.staff = 12; P.staffOut = true; Object.assign(F, { spawnT: 0, alive: true, hp: 1000, x: P.x + dx, z: P.z + dz, shieldUp: false, y: P.y }); F.px = F.x; F.pz = F.z;
    const step = (s as any).stepFighter.bind(s); (s as any).stepFighter = (f: any, it: any, dt: number) => { if (f.isPlayer) step(f, it, dt); }; s.events.length = 0; return { s, P, F };
  };
  it('a thrust reaches past a swing and through a shield', () => {
    let d = duel(0, -4.5); d.F.shieldUp = true; d.s.step(DT, { ...still, swing: true }); expect(d.F.hp).toBe(1000); // a plain strike lunges in, and the shield stops it
    d = duel(0, -4.5); d.F.shieldUp = true; d.s.step(DT, { ...still, swing: true, thrust: true }); expect(d.F.hp).toBeLessThan(1000);
  });
  it('a swing out of a dodge hits behind you; a plain one does not', () => {
    let d = duel(0, 2.6); d.s.step(DT, { ...still, swing: true }); expect(d.F.hp).toBe(1000);
    d = duel(0, 2.6); d.P.dodgeT = 0.1; d.s.step(DT, { ...still, swing: true }); expect(d.F.hp).toBeLessThan(1000);
  });
  it('a swing in mid-jump lands as a slam with the feet, all round, and stuns', () => {
    const { s, P, F } = duel(3.5, 2); s.step(DT, { ...still, jump: true }); expect(P.jumpT).toBeGreaterThan(0); s.step(DT, { ...still, swing: true }); expect(F.hp).toBe(1000);
    expect(until(s, 'staffSlam', 1.5)).toBe(true); expect(F.hp).toBeLessThan(1000); expect(F.stagger).toBeGreaterThan(1); expect(P.staff).toBe(10);
  });
  it('the thrown staff goes through its target, comes back and is caught', () => {
    const { s, P, F } = duel(0, -9); s.step(DT, { ...still, hurl: true }); expect(s.melee.flight).not.toBeNull(); s.step(DT, { ...still, swing: true }); expect(s.events.some((e) => e.type === 'swing')).toBe(false);
    expect(until(s, 'staffCaught', 4)).toBe(true); expect(F.hp).toBeLessThan(1000 - 50); expect(P.staff).toBe(10); expect(s.melee.flight).toBeNull();
  });
});
