import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Engine } from '../engine/engine';
import { XRManager } from '../engine/xr';
import { defaultSettings } from '../persistence/store';
import { buildCombatConfig, buildDiscConfig, buildRaceConfig } from '../progression/build';
import { DISC_TIERS } from '../progression/tiers/discs';
import { CYCLE_TIERS } from '../progression/tiers/cycles';
import { DiscSim, emptyIntent } from '../games/discs/sim';
import { CombatSim } from '../games/cycles/combat';
import { RaceSim } from '../games/cycles/race';
import { SlalomRun } from '../games/cycles/slalom';
import { ContractRun } from '../progression/contracts';
import { DT } from './bots';

function headset(leftHanded:boolean) {
  const engine = {rig:new THREE.Group(),camera:new THREE.PerspectiveCamera(),
    renderer:{xr:{getController:()=>new THREE.Group(),getControllerGrip:()=>new THREE.Group()}}};
  const xr=new XRManager(engine as unknown as Engine);
  xr.presenting=true;
  const settings=defaultSettings();
  settings.vr.leftHanded=leftHanded;
  xr.setSettings(settings);
  xr.discGesture=true;
  for (const hand of Object.values(xr.hands)) {
    hand.gamepad={axes:[0,0,0,0],buttons:Array.from({length:6},()=>({pressed:false,value:0}))} as unknown as Gamepad;
    hand.source={} as XRInputSource;
  }
  return xr;
}

describe('cycle controller parity',()=>{
  it.each([true,false])('taps to fire once without losing throttle or firing after pause, mirrored=%s', left=>{
    const xr=headset(left);
    const buttons=xr.hands[left?'right':'left'].gamepad!.buttons;
    Object.assign(buttons[0],{value:1,pressed:true});
    Object.assign(buttons[5],{value:1,pressed:true});
    xr.update(.02,false);
    expect(xr.actions.disc).toBe(false);
    Object.assign(buttons[5],{value:0,pressed:false});
    xr.update(.02,false);
    expect(xr.actions).toMatchObject({disc:true,accel:1,pause:false,camera:false});
    const race=new RaceSim(buildRaceConfig(CYCLE_TIERS[7],'standard','blade'));
    const combat=new CombatSim(buildCombatConfig(CYCLE_TIERS[16],'standard'));
    race.step(DT,{steer:0,accel:1,brake:0,boost:false,ability:false,disc:xr.actions.disc});
    combat.step(DT,{turn:0,accel:1,boost:false,ability:false,disc:xr.actions.disc});
    expect(race.flying[0].owner).toBe(race.player.id);
    expect(combat.discs[0].owner).toBe(combat.player.id);
    xr.update(.02,false);
    expect(xr.actions.disc).toBe(false);
    Object.assign(buttons[5],{pressed:true});
    for(let i=0;i<4;i++) xr.update(.1,false);
    expect(xr.actions.pause).toBe(true);
    Object.assign(buttons[5],{pressed:false});
    xr.update(.02,false);
    expect(xr.actions.disc).toBe(false);
  });

  it('retains the shoulder grab and ignores trigger chatter and unarmed events',()=>{
    const xr=headset(false), hand=xr.hands.right;
    hand.grip.position.set(.16,0,.15);
    const squeeze=(value:number)=>{
      Object.assign(hand.gamepad!.buttons[1],{pressed:value>.5,value});
      xr.update(.01,false);
      return xr.actions.disc;
    };
    expect(squeeze(.85)).toBe(false);
    expect(xr.discHeld).toBe(true);
    hand.grip.position.z=-.4;
    expect(squeeze(.46)).toBe(false);
    expect(squeeze(.05)).toBe(true);
    expect(squeeze(.05)).toBe(false);
    xr.discGesture=false;
    hand.grip.position.z=.2;
    squeeze(1);
    expect(squeeze(0)).toBe(false);
  });
});

describe('campaign challenges',()=>{
  it('moves opposite fins in the actual collision chamber',()=>{
    const sim=new DiscSim(buildDiscConfig(DISC_TIERS[21],'standard'));
    expect(sim.cfg.arena.sides).toBe(12);
    const fins=sim.barriers.filter(b=>b.def.lift);
    expect(fins).toHaveLength(2);
    sim.step(DT,emptyIntent());
    expect(fins[1].y-fins[0].y).toBeGreaterThan(9);
    for(let i=0;i<170;i++) sim.step(DT,emptyIntent());
    expect(Math.abs(fins[1].y-fins[0].y)).toBeLessThan(3);
    expect(sim.blocked(3,1,6,3,1,-6)).toBe(true);
  });

  it('opens a pillar in both simulation and AI occupancy and consumes the disc',()=>{
    const sim=new CombatSim(buildCombatConfig(CYCLE_TIERS[16],'standard')), p=sim.player;
    const o=sim.obstacles.find(o=>o.breakable)!;
    expect(sim.solid(o.x,o.z)).toBe(true);
    p.x=o.x; p.z=o.z+o.hz+3; p.dir=3; p.boost=0;
    p.trail=[p.x,p.z];
    sim.throwGridDisc(p);
    for(let i=0;i<8;i++) sim['stepGridDiscs'](DT);
    expect(sim.discs).toHaveLength(0);
    expect(o.state).toBe('off');
    expect(sim.solid(o.x,o.z)).toBe(false);
    expect(p.boost).toBe(1);
    expect(sim.stats.pylons).toBe(1);
  });

  it('keeps every destructible pillar and slalom objective available',()=>{
    for (const t of CYCLE_TIERS) {
      if (t.modifiers.includes('breach')) {
        const sim=new CombatSim(buildCombatConfig(t,'standard'));
        expect(sim.discsOn,t.name).toBe(true);
        expect(sim.obstacles.some(o=>o.breakable),t.name).toBe(true);
      }
      if (!t.modifiers.includes('slalom')) continue;
      for(let stage=0;stage<Number(t.params.stages);stage++) {
        const sim=new RaceSim(buildRaceConfig(t,'standard','blade',stage));
        expect(sim.arches.length,t.name).toBeGreaterThanOrEqual(new ContractRun(t).goal.target);
        for (const g of sim.arches) {
          expect(Math.abs(g.offset)+g.half).toBeLessThan(sim.track.width/2);
          expect(g.idx).toBeLessThan(sim.track.n-4);
        }
      }
    }
  });

  it('counts three distinct gates, ignores reverse passes and breaks chains on a miss',()=>{
    const run=new SlalomRun(), gates=[10,20,30].map(idx=>({idx,offset:2,half:1}));
    expect(run.cross(gates,0,9,11,2,true)).toBe(1);
    expect(run.cross(gates,0,11,9,2,true)).toBeUndefined();
    expect(run.cross(gates,0,9,11,2,true)).toBeUndefined();
    expect(run.cross(gates,0,19,20,2,true)).toBe(2);
    expect(run.cross(gates,0,29,30,2,true)).toBe(3);
    expect(run.cross(gates,1,9,11,2,true)).toBe(1);
    expect(run.cross(gates,1,19,20,2,false)).toBe(0);
    expect(run.cross(gates,1,29,30,-2,true)).toBe(0);
  });
});
