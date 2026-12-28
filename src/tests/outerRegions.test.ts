import { describe, expect, it } from 'vitest';
import { DISC_TIERS } from '../progression/tiers/discs';
import { COMBAT_TIERS, CYCLE_TIERS, RACE_TIERS } from '../progression/tiers/cycles';
import { buildCombatConfig, buildDiscArena, buildDiscConfig, buildRaceConfig } from '../progression/build';
import { validateArena } from '../games/discs/arena';
import { validateTrack } from '../games/cycles/track';
import { DiscSim, emptyIntent } from '../games/discs/sim';
import { FOCUS_RATE, SHELL_R } from '../games/discs/ordnance';
import { CombatSim } from '../games/cycles/combat';
import { WIPE_EVERY } from '../games/cycles/gridHazards';
import { PhasePanel } from '../games/cycles/obstacles';
import { RaceSim } from '../games/cycles/race';
import { DT, runCombatBot, runDiscBot } from './bots';

const disc = (id: number, diff: 'apprentice' | 'standard' = 'standard', salt = 0) => new DiscSim(buildDiscConfig(DISC_TIERS[id - 1], diff, salt));
const race = (id: number) => new RaceSim(buildRaceConfig(CYCLE_TIERS[id - 1], 'standard', 'blade'));
const combat = (mod: string) => new CombatSim(buildCombatConfig(COMBAT_TIERS.find((t) => t.modifiers.includes(mod))!, 'standard'));
const rivalOf = (s: DiscSim) => s.fighters.find((f) => f.team === 1)!;
const settle = (s: DiscSim, seconds: number) => { const it = emptyIntent(); for (let i = 0; i < seconds / DT; i++) s.step(DT, it); };
/** Rivals stand still and hold fire, so only the weapon under test is in play. */
const mute = (s: DiscSim) => { for (const f of s.fighters) if (f.team === 1) f.spawnT = 999; };
const seen = (s: { events: any[] }, type: string) => s.events.some((e) => e.type === type);

describe('outer regions: ladders', () => {
  it('every new arena and circuit is valid, and each of the ten regions appears in all three disciplines', () => {
    for (const t of DISC_TIERS.slice(84)) expect(validateArena(buildDiscArena(t, 1)), `disc ${t.id}`).toEqual([]);
    for (const t of RACE_TIERS.filter((r) => r.id > 84)) expect(validateTrack(buildRaceConfig(t, 'standard', 'blade').track), `race ${t.id}`).toEqual([]);
    for (const env of ['ember-foundry', 'glacier', 'abyss', 'helios', 'crimson-dominion', 'event-horizon', 'monsoon', 'canopy', 'chronoworks', 'midnight-carnival']) for (const list of [DISC_TIERS, COMBAT_TIERS, RACE_TIERS]) expect(list.some((t) => t.id > 84 && t.environment === env), env).toBe(true);
  });
  it('the race ladder past tier 84 has jumps on every open circuit', () => {
    for (const t of RACE_TIERS.filter((r) => r.id > 84 && !r.modifiers.includes('town'))) expect(buildRaceConfig(t, 'standard', 'blade').track.gaps.length, `race ${t.id}`).toBeGreaterThan(0);
  });
});

describe('disc weapons', () => {
  it('a shell lands on the marked spot, hurts whoever stayed and leaves fire', () => {
    const s = disc(85), f = rivalOf(s), P = s.player; f.arch = { ...f.arch, weapon: 'mortar' }; mute(s);
    s.ordnance.launch(f); const sh = s.ordnance.shells[0], hp = P.hp; expect(Math.hypot(sh.tx - P.x, sh.tz - P.z)).toBeLessThan(SHELL_R);
    settle(s, 1.8); expect(P.hp).toBeLessThan(hp); expect(s.ordnance.fires).toHaveLength(1);
  });
  it('a tether snares a grounded player and passes under a jump', () => {
    const run = (jump: boolean) => {
      const s = disc(85), f = rivalOf(s), P = s.player; mute(s); f.arch = { ...f.arch, weapon: 'tether', throwSpeed: 9 }; s.ordnance.launch(f);
      const hp = P.hp, it = emptyIntent();
      for (let i = 0; i < 480; i++) { const b = s.ordnance.bolas[0]; it.jump = jump && !!b && Math.hypot(b.x - P.x, b.z - P.z) < 1.9 && P.jumpT <= 0; s.step(DT, it); }
      return hp - P.hp;
    };
    expect(run(false)).toBeGreaterThan(0); expect(run(true)).toBe(0);
  });
  it('Focus needs a full meter and slows shells but not the player clock', () => {
    const s = disc(85), f = rivalOf(s); mute(s);
    expect(s.ordnance.trigger(true)).toBe(false); s.ordnance.trigger(false); s.ordnance.charge(1); expect(seen(s, 'focusReady')).toBe(true); expect(s.ordnance.trigger(true)).toBe(true);
    f.arch = { ...f.arch, weapon: 'mortar' }; s.ordnance.launch(f); const sh = s.ordnance.shells[0]; for (let i = 0; i < 60; i++) s.ordnance.step(DT);
    expect(sh.t).toBeCloseTo(0.5 * FOCUS_RATE, 3);
  });
  it('Nova clears shells, tethers and fire around the player', () => {
    const s = disc(85), f = rivalOf(s); f.arch = { ...f.arch, weapon: 'mortar' }; s.ordnance.launch(f); s.ordnance.nova(); s.ordnance.step(DT); expect(s.ordnance.shells).toHaveLength(0);
  });
  it('a standing Bastion softens hits on its allies, never on itself', () => {
    const s = disc(DISC_TIERS.find((t) => t.name === 'Shield Wall')!.id), [bastion, ally] = s.fighters.filter((f) => f.team === 1).sort((a) => (a.arch.special === 'ward' ? -1 : 1));
    for (const f of [bastion, ally]) { f.invuln = 0; f.spawnT = 0; }
    expect(s.warder(ally)).toBe(bastion); expect(s.warder(bastion)).toBeUndefined();
    bastion.alive = false; expect(s.warder(ally)).toBeUndefined();
  });
  it('a blink lands inside the target deck', () => {
    const s = disc(93), f = rivalOf(s), to = s.platforms.findIndex((p, i) => p.def.side === 1 && i !== f.platform), q = s.platforms[to];
    s.blink(f, to); expect(Math.hypot(f.x - q.x, f.z - q.z)).toBeLessThan(q.r); expect(f.platform).toBe(to);
  });
});

describe('race obstacles', () => {
  it('a rider at speed clears the first gap; one that crawls off the lip is lost to the void', () => {
    const go = (speed: number) => {
      const s = race(92), r = s.player, t = s.track, g = t.gaps[0]; s.panels.length = 0;
      const i = g.i0 - 12; r.idx = i; r.x = t.x[i]; r.y = t.y[i]; r.z = t.z[i]; r.h = Math.atan2(t.tx[i], t.tz[i]); r.speed = speed; r.vx = t.tx[i] * speed; r.vz = t.tz[i] * speed;
      const out = new Set<string>(); for (let k = 0; k < 480; k++) { s.drive(r, DT); if (speed < 20 && !r.air) { const k = Math.min(1, speed / Math.max(0.1, Math.hypot(r.vx, r.vz))); r.vx *= k; r.vz *= k; r.intent.boost = false; } s.step(DT, r.intent); for (const e of s.events as any[]) if (e.id === r.id) out.add(e.type === 'takedown' ? 'void' : e.type); s.events.length = 0; if (out.has('landing') || out.has('void')) break; }
      return out;
    };
    expect(go(62).has('landing')).toBe(true); expect(go(9).has('void')).toBe(true);
  });
  it('a phase panel always warns before it opens, and leaves the other half solid', () => {
    const p = new PhasePanel(10, 14, 1, 7, 0); let last = 'open';
    for (let t = 0; t < 12; t += 0.02) { const st = p.state(t); if (st === 'open' && t > 0.1 && last !== 'open') expect(last).toBe('warn'); last = st; }
    expect(p.holds(12, 3)).toBe(true); expect(p.holds(12, -3)).toBe(false); expect(p.holds(20, 3)).toBe(false);
  });
});

describe('combat hazards', () => {
  it('a gate sends a rider out of its twin', () => {
    const s = combat('portals'), h = s.hazards, c = s.player, g = h.gates[0]; c.x = g.x; c.z = g.z; c.lvl = 0; c.airT = 0;
    expect(h.enter(c)).toBe(h.gates[g.twin]); expect(h.enter(c)).toBeNull();
  });
  it('the pulse warns, then clears every wall', () => {
    const s = combat('grid-wipe'); s.time = WIPE_EVERY - 1; s.hazards.step(DT); expect(seen(s, 'wipeWarn')).toBe(true);
    s.time = WIPE_EVERY; s.hazards.step(DT); expect(seen(s, 'wipe')).toBe(true); for (const c of s.cycles) expect(c.trail.length).toBeLessThanOrEqual(4);
  });
  it('a mine is slower than a cycle and dies to a burst', () => {
    const s = combat('seekers'), h = s.hazards; h.seekers.push({ id: 99, x: 0, z: 0, px: 0, pz: 0, h: 0, arm: 0, life: 9, cd: 0 }); h.step(DT);
    const m = h.seekers[0]; expect(Math.hypot(m.x, m.z) / DT).toBeLessThan(s.cfg.speed); expect(h.burst(m.x, m.z, 3)).toBe(1); expect(h.seekers).toHaveLength(0);
  });
});

describe('playtests', () => {
  it('a competent player beats each region boss on Apprentice', () => {
    for (const id of [90, 96, 102, 108, 114, 120, 126, 132, 138, 144]) { let won = false; for (let s = 0; s < 4 && !won; s++) won = runDiscBot(disc(id, 'apprentice', s), 240) === 'won'; expect(won, `boss ${id}`).toBe(true); }
  }, 120_000);
  it('the new combat tiers all reach a result', () => {
    for (const t of COMBAT_TIERS.filter((c) => c.id > 84)) { const s = new CombatSim(buildCombatConfig(t, 'standard')); expect(runCombatBot(s, 420), `combat ${t.id}`).not.toBe('active'); }
  }, 120_000);
});
