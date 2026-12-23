import { expect, test } from 'vitest';
import * as THREE from 'three';
import { fitDisc, poseHeldDisc } from '../games/discs/discModel';
import { CONTACT, validateArena } from '../games/discs/arena';
import { DiscSim, emptyIntent } from '../games/discs/sim';
import { buildDiscConfig } from '../progression/build';
import { DISC_TIERS } from '../progression/tiers/discs';
import { DT } from './bots';

test('a redraw or spinning grip never restores the imported disc size', () => {
  for (const diameter of [.3, .312, 2.329]) {
    const root = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(diameter/2, diameter/2, diameter*.08, 32));
    body.position.set(.03, .001, -.1);
    root.add(body);
    const disc = fitDisc(root);
    for (const side of ['left', 'right'] as const) {
      for (const draw of [0, .5, 1, 0, 1]) {
        poseHeldDisc(disc, side, draw, Math.PI / 4);
        const box = new THREE.Box3().setFromObject(disc, true);
        const size = box.getSize(new THREE.Vector3());
        expect(size.z).toBeCloseTo(.28 * (.25 + .75 * draw), 5);
        expect(size.x).toBeLessThan(.03);
        expect(box.getCenter(new THREE.Vector3()).distanceTo(disc.position)).toBeLessThan(.0001);
      }
    }
  }
});

const routes = DISC_TIERS.filter(t => t.modifiers.includes('roam'));

test('every street tier preserves the authored roster and starts with an unexplored route', () => {
  expect(routes.length).toBe(14);
  for (const tier of routes) {
    const sim = new DiscSim(buildDiscConfig(tier, 'apprentice'));
    expect(validateArena(sim.cfg.arena)).toEqual([]);
    expect(sim.cfg.arena.districts!.length).toBeGreaterThanOrEqual(2);
    expect(sim.cfg.arena.districts!.length).toBe(sim.cfg.waves.length);
    const roster = [tier.enemies, ...(tier.waves ?? [])].flat().flatMap(e => Array(e.count).fill(e.type));
    expect(sim.cfg.waves.flat().flatMap(e => Array(e.count).fill(e.type))).toEqual(roster);
    expect(sim.enemiesRemaining()).toBe(roster.length);
    expect(sim.enemiesAlive()).toBe(0);
  }
});

test('patrols require travel, keep the route closed until cleared, and never repeat', () => {
  const sim = new DiscSim(buildDiscConfig(routes[0], 'standard'));
  const walk = emptyIntent(), idle = emptyIntent();
  walk.mz = -1;
  const first = sim.district!;
  const gate = sim.barriers[first.gate];
  for (let i = 0; i < 4 / DT; i++) sim.step(DT, idle);
  expect(sim.state).toBe('active');
  expect(sim.enemiesAlive()).toBe(0);
  while (sim.player.z > first.z + CONTACT && sim.time < 10) sim.step(DT, walk);
  expect(sim.enemiesAlive()).toBe(sim.cfg.waves[0].length);
  expect(gate.alive).toBe(true);
  sim.player.z = gate.z + .85;
  for (let i = 0; i < 20; i++) sim.step(DT, walk);
  expect(sim.player.z).toBeGreaterThan(gate.z);
  for (let i = 0; i < 2 / DT; i++) sim.step(DT, idle);
  for (const f of sim.fighters.slice(1)) sim.damage(f, 500, 0, 0, 'disc');
  for (let i = 0; i < 4 / DT; i++) sim.step(DT, idle);
  expect(gate.alive).toBe(false);
  expect(sim.state).toBe('active');
  expect(sim.wave).toBe(1);
  expect(sim.enemiesAlive()).toBe(0);
  expect(sim.enemiesRemaining()).toBe(sim.cfg.waves[1].length);
  sim.player.z = sim.district!.z + CONTACT - .2;
  sim.step(DT, idle);
  expect(sim.enemiesAlive()).toBe(sim.cfg.waves[1].length);
  expect(sim.fighters[2].z).toBeLessThan(sim.player.z);
});

function street(zone:'market'|'transit'|'hangar') {
  const sim=routes.map(t=>new DiscSim(buildDiscConfig(t,'standard'))).find(s=>s.district?.zone===zone)!;
  sim.player.z=sim.district!.z+10;
  sim.step(DT,emptyIntent());
  return sim;
}

test('a street dodge clears a market counter and returns to the ground',()=>{
  const sim=street('market'), p=sim.player;
  const b=sim.barriers.find(b=>b.def.street==='cover' && b.def.hy<.5)!;
  p.x=b.x; p.z=b.z+2;
  for(let i=0;i<80;i++) sim.step(DT,{...emptyIntent(),mz:-1,dodge:i===0});
  expect(p.z).toBeLessThan(b.z-1);
  expect(p.y).toBeCloseTo(0);
  expect(p.vault).toBe(false);
});

test('rail sweep hits once in the centre and leaves side lanes and aerial dodges safe',()=>{
  for(const kind of ['centre','flank','jump']){
    const sim=street('transit'),p=sim.player,hp=p.hp;
    sim.sweepAge=5.3;
    p.z=sim.district!.z;
    p.x=kind==='flank'?8.5:0;
    for(let i=0;i<60;i++) sim.step(DT,{...emptyIntent(),jump:kind==='jump'&&i===0});
    expect(hp-p.hp).toBe(kind==='centre'?12:0);
  }
});

test('hangar strike locks the floor and can be baited onto a rival',()=>{
  const sim=street('hangar'),p=sim.player,rival=sim.fighters[1];
  sim.sweepAge=4;
  sim.step(DT,emptyIntent());
  const mark=sim.strikeZone!;
  expect(mark.x).toBe(p.x);
  p.x+=5;
  rival.x=mark.x; rival.z=mark.z; rival.spawnT=0;
  mark.left=DT;
  const hp=p.hp;
  sim.step(DT,emptyIntent());
  expect(p.hp).toBe(hp);
  expect(rival.stagger).toBeGreaterThan(1);
  expect(sim.strikeZone).toBeNull();
});
