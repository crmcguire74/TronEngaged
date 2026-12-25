import { describe, expect, it } from 'vitest';
import { DiscSim, GANTRY } from '../games/discs/sim';
import { BRAWL, STAFF_HITS } from '../games/discs/melee';
import { FLOAT, VENT } from '../games/discs/turbulence';
import { buildDiscConfig } from '../progression/build';
import { DISC_TIERS } from '../progression/tiers/discs';

const DT = 1 / 120, still = { mx: 0, mz: 0, ax: 0, ay: 0, az: -1, shield: false, throwHeld: false, dodge: false, jump: false, recall: false } as any;
const at = (mod: string) => { const s = new DiscSim(buildDiscConfig(DISC_TIERS.find((t) => t.modifiers.includes(mod))!, 'standard', 0)); for (const f of s.fighters) if (!f.isPlayer) f.spawnT = 1e9; s.player.hp = 1e6; s.player.spawnT = 0; s.step(DT, still); s.events.length = 0; return s; };
const run = (s: DiscSim, sec: number, it: any = still) => { const seen: any[] = []; for (let i = 0; i < Math.round(sec / DT); i++) { s.step(DT, it); seen.push(...s.events); s.events.length = 0; } return seen; };
const threw = (ev: any[], id: number) => ev.filter((e) => e.type === 'throw' && e.id === id).length;

describe('a press is never lost', () => { // 🎮
  it('a throw held through a stagger winds up the moment the stagger ends', () => {
    const s = at('express'), P = s.player; P.stagger = 0.4; const ev = run(s, 0.7, { ...still, throwHeld: true }); expect(ev.some((e) => e.type === 'ready')).toBe(true); expect(threw(run(s, 0.1), P.id)).toBe(1);
  });
  it('a hit in mid wind-up does not eat the throw', () => {
    const s = at('express'), P = s.player; run(s, 0.2, { ...still, throwHeld: true }); expect(P.winding).toBe(true); s.damage(P, 5, 0, 0, 'disc'); expect(P.winding).toBe(false);
    run(s, 0.8, { ...still, throwHeld: true }); expect(P.winding).toBe(true); expect(threw(run(s, 0.1), P.id)).toBe(1);
  });
  it('a quick tap while staggered throws as soon as the hands steady, once', () => {
    const s = at('express'), P = s.player; P.stagger = 0.3; run(s, 0.05, { ...still, throwHeld: true }); const ev = run(s, 1.2); expect(threw(ev, P.id)).toBe(1);
  });
  it('holding throw with every disc out calls them home and throws the first one back', () => {
    const s = at('express'), P = s.player; for (const id of P.discIds) Object.assign(s.disc(id)!, { state: 'flying', x: P.x, y: P.y + 2, z: P.z - 14, vx: 0, vy: 0, vz: -4, age: 1, team: 0 });
    expect(s.heldDiscs(P)).toBe(0); const ev = run(s, 2.5, { ...still, throwHeld: true }); expect(ev.some((e) => e.type === 'noDisc')).toBe(true); expect(P.winding).toBe(true); expect(threw(run(s, 0.1), P.id)).toBe(1);
  });
  it('one held press is one throw', () => { const s = at('express'), P = s.player; run(s, 0.4, { ...still, throwHeld: true }); expect(threw(run(s, 1.5), P.id)).toBe(1); });
  it('jump, hop and dodge all work while staggered', () => {
    const s = at('express'), P = s.player; P.stagger = 0.5; s.step(DT, { ...still, jump: true }); expect(P.jumpT).toBeGreaterThan(0);
    const d = at('express'); d.player.stagger = 0.5; d.step(DT, { ...still, dodge: true, mx: 1 }); expect(d.player.dodgeT).toBeGreaterThan(0);
  });
  it('a jam never traps anyone on a deck that is about to drop', () => {
    const s = at('collapsing'), P = s.player, p = s.platforms[P.platform]; s.interfereT = 5; p.state = 'up'; expect(s.jammed(p)).toBe(true); p.state = 'warn'; expect(s.jammed(p)).toBe(false);
  });
});

describe('express line beams', () => { // 🚆
  it('a jump clears the low beam, and standing still does not', () => {
    for (const jump of [true, false]) { const s = at('express'), P = s.player, hp = P.hp; for (let i = 0; i < (GANTRY.start + 6) / DT; i++) s.step(DT, { ...still, jump: jump && s.gantryIn > 0 && s.gantryIn < 0.2 }); expect(P.hp < hp).toBe(!jump); }
  });
  it('a gate spares the open half of the deck and nothing else', () => {
    const tier = DISC_TIERS.find((t) => t.modifiers.includes('gantry-mix'))!; expect(tier).toBeDefined();
    for (const side of [1, -1]) { const s = new DiscSim(buildDiscConfig(tier, 'standard', 0)), P = s.player; for (const f of s.fighters) if (!f.isPlayer) f.spawnT = 1e9; P.hp = 1e6; P.spawnT = 0; const hits: any[] = []; let seen = 0;
      for (let i = 0; i < 40 / DT && seen < 2; i++) { const p = s.platforms[P.platform]; if (s.gantryKind === 'half') { P.x = p.x; P.z = p.z + side * s.gantrySide * 1.6; } s.step(DT, { ...still, jump: s.gantryKind !== 'half' && s.gantryIn > 0 && s.gantryIn < 0.2 }); for (const e of s.events) { if (e.type === 'gantryHorn') seen += e.kind === 'half' || seen ? 1 : 0; if (e.type === 'gantryHit' && e.id === P.id) hits.push(e); } s.events.length = 0; }
      expect(hits.length > 0).toBe(side === 1); }
  });
});

describe('new buildings', () => { // 🛰️ 🌋
  it('weightless: rivals cannot shield and nobody drifts off a deck', () => {
    const s = at('orbit'), P = s.player, F = s.fighters.find((f) => !f.isPlayer)!; run(s, FLOAT.every - 4 + 0.6); expect(s.turbulence!.float).toBeGreaterThan(0.5); F.spawnT = 0; F.shieldUp = true; s.step(DT, still); expect(F.shieldUp).toBe(false);
    run(s, 2, { ...still, mx: 1 }); expect(P.falling).toBe(false); expect(P.alive).toBe(true);
  });
  it('the cold lane is safe and the others burn', () => {
    for (const cold of [true, false]) { const s = at('foundry'), P = s.player; while (!s.turbulence!.due) s.step(DT, still); const p = s.platforms[P.platform], lane = cold ? s.turbulence!.cold : (s.turbulence!.cold + 1) % 3, hp = P.hp; for (let i = 0; i < (VENT.warn + VENT.burn) / DT; i++) { P.x = p.x + (lane - 1) * p.r * 0.6; P.z = p.z; s.step(DT, still); } expect(P.hp < hp).toBe(!cold); }
  });
});

describe('street rivals fight back', () => { // 🥊
  const street = () => { const s = new DiscSim(buildDiscConfig(DISC_TIERS.find((t) => t.modifiers.includes('roam'))!, 'standard', 0)), P = s.player, F = s.spawnEnemy('sentinel', 0.5)!; s.approaching = false; s.fighters.forEach((f) => { if (f !== P && f !== F) f.alive = false; }); s.barriers.forEach((b) => { b.alive = false; }); Object.assign(F, { spawnT: 0, hp: 1e6, x: P.x, z: P.z - 6, stagger: 0 }); F.px = F.x; F.pz = F.z; P.spawnT = 0; P.hp = 1e6; return { s, P, F }; };
  it('an ordinary rival closes in, warns, then lands a blow', () => {
    const { s, P } = street(); P.staff = STAFF_HITS; P.staffOut = true; const hp = P.hp, ev: any[] = []; for (let i = 0; i < 8 / DT; i++) { s.approaching = false; s.step(DT, still); ev.push(...s.events); s.events.length = 0; }
    const tell = ev.find((e) => e.type === 'meleeTell'); expect(tell).toBeDefined(); expect(tell.dur).toBeGreaterThan(BRAWL.windup * 0.85); expect(P.hp).toBeLessThan(hp);
  });
  it('a late block stuns it', () => {
    const { s, P, F } = street(); F.z = P.z - 2; F.pz = F.z; let parried = false; for (let i = 0; i < 8 / DT && !parried; i++) { s.approaching = false; s.step(DT, { ...still, shield: !!F.strike && F.strike < 0.15 }); parried = s.events.some((e) => e.type === 'parry' && e.id === P.id); s.events.length = 0; } expect(parried).toBe(true); expect(F.stagger).toBeGreaterThan(1);
  });
  it('a strike from a few steps away carries you to the rival; a second press is kept', () => {
    const { s, P, F } = street(); P.staff = STAFF_HITS; P.staffOut = true; F.z = P.z - 5; F.pz = F.z; F.shield = 0; const z = P.z; s.step(DT, { ...still, swing: true }); expect(F.hp).toBeLessThan(1e6); const hp = F.hp; s.step(DT, { ...still, swing: true }); for (let i = 0; i < 0.6 / DT; i++) s.step(DT, still); expect(P.z).toBeLessThan(z - 1); expect(F.hp).toBeLessThan(hp);
  });
});
