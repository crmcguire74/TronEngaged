import { describe, expect, it } from 'vitest';
import { buildCombatConfig, buildDiscConfig, buildRaceConfig } from '../progression/build';
import { CYCLE_TIERS, RACE_TIERS, COMBAT_TIERS } from '../progression/tiers/cycles';
import { DISC_TIERS } from '../progression/tiers/discs';
import { TRIALS } from '../progression/trials';
import { ContractRun } from '../progression/contracts';
import { DiscSim, emptyIntent } from '../games/discs/sim';
import { RaceSim } from '../games/cycles/race';
import { CombatSim } from '../games/cycles/combat';
import { FluxField } from '../games/cycles/flux';
import { DT } from './bots';

describe('contracts', () => {
  it('has an attainable positive threshold and a win-only payout on each event', () => {
    for (const t of [...DISC_TIERS, ...CYCLE_TIERS, ...TRIALS]) {
      const job = new ContractRun(t);
      const {key, target, bonus} = job.goal;
      expect(target, t.name).toBeGreaterThan(0);
      const result = {total:42, lines:[]};
      job.update({[key]: target-.1}).bank(result,true);
      expect(result.total).toBe(42);
      job.update({[key]: target+2}).bank(result,false);
      expect(result.total).toBe(42);
      expect(job.value).toBe(target);
      job.bank(result,true);
      expect(result.total).toBe(42+bonus);
      expect(result.lines).toHaveLength(1);
    }
  });
  it('scales the field count and tactical difficulty with campaign progress', () => {
    const first = new CombatSim(buildCombatConfig(COMBAT_TIERS[0], 'standard'));
    const last = new CombatSim(buildCombatConfig(COMBAT_TIERS.at(-1)!, 'standard'));
    expect(first.fields.length).toBeLessThan(last.fields.length);
    expect(first.cfg.aiSkill).toBeLessThan(last.cfg.aiSkill);
    expect(last.cycles[1].ai?.profile).toBe('vesper');
    for (const t of RACE_TIERS) {
      const sim = new RaceSim(buildRaceConfig(t,'standard','blade'));
      const {key,target} = new ContractRun(t).goal;
      if (key === 'breaches') expect(sim.fields.length).toBeGreaterThanOrEqual(target);
      if (key === 'cleanSections') expect(sim.checkpoints.length).toBeGreaterThanOrEqual(target);
    }
  });
});

describe('flux fields', () => {
  it('resolves contacts separately and cannot drain continuously', () => {
    const field=new FluxField(1,2,3), rider={id:1,x:1,z:2,boosting:false};
    expect(field.touch(0,rider)).toBe('drag');
    expect(field.touch(.1,rider)).toBeUndefined();
    expect(field.touch(.2,{...rider,id:2,boosting:true})).toBe('cut');
    expect(field.touch(7,{...rider,z:12})).toBeUndefined();
    expect(field.touch(7,rider)).toBe('drag');
  });
  it('pulses nearby grounded riders, refunds energy and credits one boost cut', () => {
    const sim = new RaceSim(buildRaceConfig(RACE_TIERS[0],'standard','blade'));
    const r=sim.player, rival=sim.racers[0], f=sim.fields[0];
    Object.assign(r,{x:f.x, y:f.y, z:f.z, boosting:true,boost:.1});
    Object.assign(rival,{x:f.x+5, y:f.y,z:f.z,boost:1});
    sim['zones'](r,DT);
    expect(sim.stats.breaches).toBe(1);
    expect(r.boost).toBeGreaterThan(.4);
    expect(rival.boost).toBeCloseTo(.65);
    expect(sim.events.some(e=>e.type==='discharge')).toBe(true);
  });
});

describe('fan throws', () => {
  it('arms Echo on two real hits and consumes it on the next throw', () => {
    const sim=new DiscSim(buildDiscConfig(DISC_TIERS[0],'standard'));
    const enemy=sim.fighters[1], player=sim.player;
    enemy.spawnT=enemy.invuln=0;
    player.ax=0;player.ay=0;player.az=-1;
    for(let i=0;i<2;i++) {
      sim.throwDisc(player,1);
      sim['hitFighter'](sim.disc(player.discIds[i])!,enemy);
    }
    expect(sim.echo).toBe(2);
    sim.throwDisc(player,1);
    expect(sim.echo).toBe(0);
    expect(sim.discs.some(d=>d.temp)).toBe(false);
    const blade=sim.disc(player.discIds[2])!;
    expect(blade.target).toBe(enemy.id);
    expect(blade.homing).toBeGreaterThan(0);
    expect(blade.amped).toBe(true);
    expect(player.discIds).toHaveLength(3);
  });
  it('cleans up both Specter blades when their owner goes down', () => {
    const sim=new DiscSim(buildDiscConfig(DISC_TIERS[1],'standard'));
    const rival=sim.fighters.find(f=>f.kind==='specter')!;
    sim.throwDisc(rival,1);
    expect(sim.discs.filter(d=>d.temp && d.team===1)).toHaveLength(2);
    rival.alive=false;
    sim.step(DT,emptyIntent());
    expect(sim.discs.some(d=>d.temp)).toBe(false);
  });
});

describe('Prism and Arc Link', () => {
  function encounter() {
    const sim=new DiscSim(buildDiscConfig(DISC_TIERS[3],'standard'));
    const enemy=sim.fighters.find(f=>f.kind==='prism')!;
    enemy.spawnT=enemy.invuln=0;
    const hit=(i:number,bank=false)=>{
      sim.throwDisc(sim.player,1);
      const disc=sim.disc(sim.player.discIds[i])!;
      if (bank) disc.bounces=1;
      sim['hitFighter'](disc,enemy);
    };
    return {sim,enemy,hit};
  }
  it('absorbs one direct throw, allows a follow-up and restores the shell',()=>{
    const {sim,enemy,hit}=encounter();
    const hp=enemy.hp;
    hit(0);
    expect(enemy.hp).toBe(hp);
    expect(sim.hasShell(enemy)).toBe(false);
    hit(1);
    expect(enemy.hp).toBeLessThan(hp);
    sim.time+=3.61;
    expect(sim.hasShell(enemy)).toBe(true);
  });
  it('lets a banked throw bypass the shell and spends one link',()=>{
    const {sim,enemy,hit}=encounter();
    sim.player.shield=0;
    sim.linkUntil=6;
    const hp=enemy.hp;
    hit(0,true);
    expect(enemy.hp).toBeLessThan(hp);
    expect(sim.hasShell(enemy)).toBe(true);
    expect(sim.linkUntil).toBe(0);
    expect(sim.player.shield===16 || sim.events.some(e=>e.type==='arcLink')).toBe(true);
  });
});

describe('moving shutters',()=>{
  it('scales with rank in both modes, leaving Apprentice clear',()=>{
    for(const tier of RACE_TIERS) {
      const race=new RaceSim(buildRaceConfig(tier,'standard','blade'));
      const full=tier.id<3 ? 0 : 1+Math.floor(Math.min(1,(tier.id-1)/83)*2.99);
      // a jump clears gates off its run-up and landing, so a circuit with gaps may carry fewer
      if(!race.track.gaps.length) expect(race.shutters.length).toBe(full);
      else expect(race.shutters.length).toBeLessThanOrEqual(full);
    }
    expect(new CombatSim(buildCombatConfig(COMBAT_TIERS[3],'standard')).shutters).toHaveLength(1);
    expect(new CombatSim(buildCombatConfig(COMBAT_TIERS.at(-1)!,'standard')).shutters).toHaveLength(2);
    expect(new CombatSim(buildCombatConfig(COMBAT_TIERS.at(-1)!,'apprentice')).shutters).toHaveLength(0);
  });
  it('checks the swept intersection once, respects the edges and rewards precision',()=>{
    const sim=new CombatSim(buildCombatConfig(COMBAT_TIERS[3],'standard'));
    const gate=sim.shutters[0];
    const center=gate.opening(0);
    const rider={id:1,px:center-8,x:center+8,pz:-1,z:1,discCd:3,boost:.2};
    expect(gate.cross(rider,0)).toBe('clear');
    expect(rider.discCd).toBe(1);
    expect(rider.boost).toBeCloseTo(.6);
    expect(gate.cross(rider,.05)).toBeUndefined();
    rider.x=rider.px=gate.half+1;
    expect(gate.cross(rider,4)).toBeUndefined();
    rider.x=rider.px=gate.half-.1;
    expect(gate.cross(rider,4)).toBe('drag');
  });
});

describe('precision gates',()=>{
  it('gives a centred racer a single deflection, then leaves the next hit live',()=>{
    const tier=RACE_TIERS.find(t=>t.modifiers.includes('discs'))!;
    const sim=new RaceSim(buildRaceConfig(tier,'standard','blade'));
    const g=sim.shutters[0], r=sim.player, mid=g.opening(0);
    const x=g.x+mid*g.ax, z=g.z+mid*g.az;
    Object.assign(r,{idx:g.idx,progress:g.idx,px:x+g.az,pz:z-g.ax,x:x-g.az,z:z+g.ax,boost:.05});
    sim['zones'](r,DT);
    expect(r.boost).toBe(1);
    expect(sim.discGuard).toBe(true);
    const shot={id:41,owner:sim.racers[0].id,target:r.id,p:r.progress,d:r.d,v:0,life:1,x,y:1,z};
    sim.flying.push({...shot});
    sim['stepDiscs'](DT);
    expect(sim.discGuard).toBe(false);
    expect(r.stun).toBe(0);
    sim.flying.push({...shot,id:42});
    sim['stepDiscs'](DT);
    expect(r.stun).toBeGreaterThan(0);
  });
  it('absorbs one grid disc without a crash or a lingering projectile',()=>{
    const tier=COMBAT_TIERS.find(t=>t.modifiers.includes('discs'))!;
    const sim=new CombatSim(buildCombatConfig(tier,'standard'));
    const p=sim.player, g=sim.shutters[0];
    Object.assign(p,{x:g.opening(0),z:-.01,dir:1,boost:.05});
    sim['stepCycle'](p,{turn:0,accel:1,boost:false,ability:false},DT);
    expect(sim.discGuard).toBe(true);
    sim.discs.push({id:19,owner:2,x:p.x,z:p.z,px:p.x,pz:p.z,dx:1,dz:0,lvl:0,life:1});
    sim['stepGridDiscs'](DT);
    expect(p.alive).toBe(true);
    expect(sim.discGuard).toBe(false);
    expect(sim.discs).toHaveLength(0);
  });
});
