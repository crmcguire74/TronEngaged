import { describe, expect, it } from 'vitest';
import { Rng } from '../engine/math';
import { buildArena } from '../games/discs/arena';
import { DiscSim, emptyIntent, type DiscSimConfig } from '../games/discs/sim';
import { DISC_TIERS } from '../progression/tiers/discs';
import { DT } from './bots';

/** One rival on one deck, with the given modifiers; the rival is frozen so only the mechanic under test acts. */
function arena(modifiers: string[], spec: any = {}, over: Partial<DiscSimConfig> = {}): DiscSim {
  const a = buildArena({ playerPlatforms: 1, enemyPlatforms: 1, heights: 'flat', ...spec }, new Rng(1));
  const sim = new DiscSim({ arena: a, seed: 7, waves: [[{ type: 'sentinel', count: 1, difficulty: 0 }]], modifiers, playerHp: 100, playerShield: 100, playerDiscs: 3, aiSkill: 0, hazardMul: 1, maxAttackers: 0, discSpeedMul: 1, ...over });
  const E = sim.fighters[1]; E.spawnT = 0; E.arch = { ...E.arch, speed: 0, shieldUse: 0, dodgeUse: 0, hopRate: 0 }; E.ai!.cooldown = 1e9; E.ai!.hopCd = 1e9;
  return sim;
}
const run = (sim: DiscSim, seconds: number, it = emptyIntent()) => { for (let i = 0; i < seconds / DT; i++) sim.step(DT, it); };
/** Throws the player's next disc straight along (ax, ay, az). */
function throwDir(sim: DiscSim, ax: number, ay: number, az: number) { const l = Math.hypot(ax, ay, az), it = emptyIntent(); it.ax = ax / l; it.ay = ay / l; it.az = az / l; it.throwHeld = true; run(sim, 0.4, it); it.throwHeld = false; sim.step(DT, it); }

describe('core breach', () => {
  it('blocks a disc that meets the shield away from the gap', () => {
    const sim = arena(['core']); const c = sim.core!; c.spin = 0; c.rot = -Math.PI / 2; // sim angles run +X towards +Z: -90 degrees faces away from the player
    const P = sim.player; throwDir(sim, c.x - P.x, c.y - (P.y + 1.4), c.z - P.z);
    let shell = false; for (let i = 0; i < 400 && !shell; i++) { sim.events.length = 0; sim.step(DT, emptyIntent()); shell = sim.events.some((e) => e.type === 'bounce' && e.kind === 'shell'); }
    expect(shell).toBe(true); expect(c.hp).toBe(c.max);
  });
  it('takes a hit through the gap, and six hits derez every rival and win', () => {
    const sim = arena(['core']); const c = sim.core!; c.spin = 0; c.rot = Math.atan2(sim.player.z - c.z, sim.player.x - c.x); // the gap faces the player
    for (let n = 0; n < 6 && sim.state === 'active'; n++) {
      const P = sim.player; throwDir(sim, c.x - P.x, c.y - (P.y + 1.4), c.z - P.z);
      for (let i = 0; i < 600 && sim.heldDiscs(P) < 3 && sim.state === 'active'; i++) sim.step(DT, emptyIntent());
    }
    expect(c.hp).toBe(0); expect(sim.state).toBe('won'); expect(sim.fighters.filter((f) => f.team === 1 && f.alive)).toHaveLength(0);
  });
});

describe('rally', () => {
  it('rises with hits, speeds throws, and resets when the player is hit', () => {
    const sim = arena(['rally']); (sim as any).raiseRally(0.3); expect(sim.rally).toBeCloseTo(1.3, 5);
    const P = sim.player, E = sim.fighters[1]; throwDir(sim, E.x - P.x, 0, E.z - P.z); const d = sim.discs.find((x) => x.state === 'flying')!;
    expect(Math.hypot(d.vx, d.vy, d.vz)).toBeGreaterThan(P.arch.throwSpeed * 1.1);
    sim.damage(P, 5, 0, 0, 'disc'); expect(sim.rally).toBe(1);
    (sim as any).raiseRally(5); expect(sim.rally).toBe(1.6);
  });
  it('does nothing on tiers without it', () => { const sim = arena([]); (sim as any).raiseRally(0.5); expect(sim.rally).toBe(1); });
});

describe('power nodes', () => {
  it('spawn on the player side, prefer another deck, and are taken by standing on them', () => {
    const sim = arena(['pickups'], { playerPlatforms: 2 }); sim.nodeT = 0; run(sim, 0.05);
    expect(sim.nodes).toHaveLength(1); const n = sim.nodes[0]; expect(sim.platforms[n.platform].side).toBe(0); expect(n.platform).not.toBe(sim.player.platform);
    const P = sim.player; P.platform = n.platform; P.x = n.x; P.y = n.y; P.z = n.z; P.hp = 50; sim.events.length = 0; sim.step(DT, emptyIntent());
    expect(sim.events.some((e) => e.type === 'node')).toBe(true); expect(sim.nodes).toHaveLength(0);
    expect(n.kind === 'mend' ? P.hp > 50 : sim.buff === n.kind).toBe(true);
  });
  it('a Split charge fans one throw into three, and the copies derez instead of returning', () => {
    const sim = arena(['pickups']); sim.buff = 'split'; const P = sim.player; throwDir(sim, 0.2, 0.05, -1);
    expect(sim.discs.filter((d) => d.state === 'flying')).toHaveLength(3); expect(sim.buff).toBe('');
    run(sim, 6); expect(sim.discs.filter((d) => d.temp)).toHaveLength(0); expect(sim.heldDiscs(P)).toBe(3);
  });
  it('a Pierce charge turns the next throw into a lance', () => {
    const sim = arena(['pickups']); sim.buff = 'pierce'; throwDir(sim, 0, 0, -1); expect(sim.discs.find((d) => d.state === 'flying')!.weapon).toBe('lance');
  });
});

describe('tier ladder variety', () => {
  it('rotates the three new systems through the ladder, never on a boss tier for the core', () => {
    for (const m of ['rally', 'core', 'pickups']) expect(DISC_TIERS.filter((t) => t.modifiers.includes(m)).length).toBeGreaterThanOrEqual(4);
    for (const t of DISC_TIERS) if (t.modifiers.includes('core')) expect(t.boss).toBeUndefined();
    // no two neighbouring tiers share the same new system
    const tag = (t: any) => ['rally', 'core', 'pickups'].find((m) => t.modifiers.includes(m)) ?? '';
    for (let i = 1; i < DISC_TIERS.length; i++) if (tag(DISC_TIERS[i])) expect(tag(DISC_TIERS[i])).not.toBe(tag(DISC_TIERS[i - 1]));
  });
});

describe('cutter beams', () => {
  /** A rival disc flown straight through where the player stands, laying its beam as it goes. */
  function flyThrough(sim: DiscSim) {
    const P = sim.player, E = sim.fighters[1], d = sim.discs.find((x) => x.owner === E.id)!;
    d.state = 'flying'; d.team = 1; d.x = P.x - 6; d.y = P.y + 1; d.z = P.z; d.vx = 12; d.vy = 0; d.vz = 0; d.homing = 0; d.hit.clear(); d.hit.add(P.id);
    return d;
  }
  it('lays a beam behind a rival disc and cuts the player once per window', () => {
    const sim = arena(['cutter']); const P = sim.player, hp = P.hp; flyThrough(sim);
    const cuts: number[] = []; for (let i = 0; i < 1.4 / DT; i++) { sim.events.length = 0; sim.step(DT, emptyIntent()); if (sim.events.some((e) => e.type === 'beamCut')) cuts.push(sim.time); }
    expect(cuts.length).toBeGreaterThanOrEqual(1); expect(P.hp).toBeLessThan(hp);
    for (let i = 1; i < cuts.length; i++) expect(cuts[i] - cuts[i - 1]).toBeGreaterThanOrEqual(0.79);
  });
  it('lets a dodge pass through unharmed, and lays no beam on tiers without it', () => {
    const sim = arena(['cutter']); const P = sim.player, hp = P.hp; flyThrough(sim);
    for (let i = 0; i < 1.4 / DT; i++) { P.invuln = 1; sim.step(DT, emptyIntent()); } expect(P.hp).toBe(hp);
    const plain = arena([]); flyThrough(plain); for (let i = 0; i < 0.6 / DT; i++) plain.step(DT, emptyIntent()); expect(plain.discs.every((d) => !d.beam?.length)).toBe(true);
  });
});

describe('wide arenas', () => {
  const mazeTier = () => DISC_TIERS.find((t) => t.modifiers.includes('maze'))!;
  it('builds one wide deck a side for open and maze tiers, with pillars only in the maze', async () => {
    const { buildDiscConfig } = await import('../progression/build');
    const open = buildDiscConfig(DISC_TIERS.find((t) => t.modifiers.includes('open-floor'))!, 'standard').arena, maze = buildDiscConfig(mazeTier(), 'standard').arena;
    for (const a of [open, maze]) { expect(a.platforms).toHaveLength(2); expect(a.platforms.every((p) => p.r > 8)).toBe(true); }
    expect(open.barriers.some((b) => b.pillar)).toBe(false); expect(maze.barriers.filter((b) => b.pillar).length).toBeGreaterThanOrEqual(10);
  });
  it('stops a fighter walking into a pillar', async () => {
    const { buildDiscConfig } = await import('../progression/build');
    const sim = new DiscSim(buildDiscConfig(mazeTier(), 'standard')); const P = sim.player, pil = sim.barriers.find((b) => b.def.pillar && Math.abs(b.z - P.z) < 11)!;
    P.x = pil.x - 3; P.z = pil.z; const it = emptyIntent(); it.mx = 1; it.mz = 0;
    for (let i = 0; i < 2 / DT; i++) { sim.step(DT, it); const c = Math.cos(pil.yaw), s = Math.sin(pil.yaw), rx = P.x - pil.x, rz = P.z - pil.z, lx = rx * c - rz * s, lz = rx * s + rz * c; expect(Math.abs(lx) < pil.def.hx && Math.abs(lz) < pil.def.hz).toBe(false); }
  });
  it('sends maze rivals to cover the player cannot see', async () => {
    const { buildDiscConfig } = await import('../progression/build');
    const sim = new DiscSim(buildDiscConfig(mazeTier(), 'standard')); expect(sim.maze).toBe(true);
    let hidden = 0, samples = 0; for (let i = 0; i < 12 / DT; i++) { sim.step(DT, emptyIntent()); if (i % 60 === 0) for (const f of sim.fighters) if (f.team === 1 && f.alive && f.ai && f.ai.cooldown > 0.6) { samples++; const p = sim.platforms[f.platform]; if (sim.blocked(sim.player.x, sim.player.y + 1.3, sim.player.z, p.x + f.ai.tx, p.y + 1.3, p.z + f.ai.tz)) hidden++; } }
    expect(samples).toBeGreaterThan(0); expect(hidden / samples).toBeGreaterThan(0.3);
  });
});

it('a clean shot through the opening ring amplifies once and restores shield', () => {
  const sim = arena(['pulse-ring', 'duel'], { duel: true });
  sim.player.shield = 50;
  throwDir(sim, 0, 0, -1);
  run(sim, .36);
  expect(sim.events.filter(e => e.type === 'amp')).toHaveLength(1);
  expect(sim.player.shield).toBe(68);
});

describe('siege and counterplay', () => {
  it('fixes each warning to its original location, then targets the escape route', () => {
    const sim = arena(['siege','salvo']);
    run(sim,3.6);
    const first = sim.drones[0];
    expect(first.tx).toBeCloseTo(sim.player.x);
    sim.player.x += 3;
    run(sim,1.3);
    expect(sim.drones).toHaveLength(2);
    expect(sim.drones[1].tx-first.tx).toBeCloseTo(3);
    run(sim,.55);
    expect(sim.stats.damageTaken).toBe(0);
    run(sim,1.2);
    expect(sim.stats.damageTaken).toBe(14);
    expect(sim.drones).toHaveLength(0);
  });

  it('intercepts before impact, steals one rail shot and preserves Echo and Split', () => {
    const sim = arena(['siege'],{barriers:1}), p=sim.player;
    run(sim,3.6);
    const target=sim.drones[0];
    sim.echo=2;
    throwDir(sim,target.x-p.x,target.y-p.y-1.4,target.z-p.z);
    run(sim,.45);
    expect(sim.drones).toHaveLength(0);
    expect(sim.railReady).toBe(true);
    expect(sim.stats.intercepts).toBe(1);
    sim.buff='split';
    throwDir(sim,0,0,-1);
    expect(sim.railReady).toBe(false);
    expect(sim.buff).toBe('split');
    expect(sim.echo).toBe(2);
    expect(sim.discs.some(d=>d.temp)).toBe(false);
    run(sim,1.8);
    expect(sim.stats.damageTaken).toBe(0);
    expect(sim.barriers[0].alive).toBe(false);
    expect(sim.fighters[1].hp).toBeLessThan(sim.fighters[1].maxHp);
  });

  it('rewards a timed counter against Siphon and punishes a passive block', () => {
    for (const parry of [true,false]) {
      const sim = arena([],{},{waves:[[{type:'siphon',count:1,difficulty:0}]]});
      const p=sim.player, rival=sim.fighters[1];
      rival.hp-=20;
      p.shieldUp=true;
      p.shieldT=parry ? .1 : .4;
      rival.ax=0; rival.az=1;
      sim.throwDisc(rival,1);
      const disc=sim.disc(rival.discIds[0])!;
      sim['hitFighter'](disc,p);
      expect(rival.hp).toBe(rival.maxHp-(parry?20:8));
      expect(rival.stagger).toBe(parry?1.6:0);
      expect(disc.parried).toBe(parry);
    }
  });
});

it('turns the second elite strike against living rivals without widening Apprentice blasts',()=>{
  const mods=['siege','salvo','warden'];
  const sim=arena(mods), p=sim.player;
  run(sim,4.8);
  const [first,gold]=sim.drones;
  expect(first.warden).toBe(false);
  expect(gold.warden).toBe(true);
  expect(gold.radius).toBeGreaterThan(first.radius);
  throwDir(sim,gold.x-p.x,gold.y-p.y-1.4,gold.z-p.z);
  run(sim,.45);
  expect(sim.railReady).toBe(true);
  expect(sim.fighters[1].stagger).toBeGreaterThan(1);
  const easy=arena(mods,{}, {hazardMul:.7});
  run(easy,5.1);
  expect(easy.drones[1].radius).toBe(easy.drones[0].radius);
});
