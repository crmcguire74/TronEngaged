// Scripted players used by automated playtests: they drive the same intents a human does.
import { DiscSim, emptyIntent, type DiscIntent } from '../games/discs/sim';
import { planBank } from '../games/discs/ai';
import { CombatSim, type CycleIntent } from '../games/cycles/combat';
import { aiDrive } from '../games/cycles/combatAi';
import { RaceSim } from '../games/cycles/race';

export const DT = 1 / 120;

export function runDiscBot(sim: DiscSim, maxSeconds: number, skill = 1) {
  const it: DiscIntent = emptyIntent(); let hold = 0, gap = 0, strafe = 0, sd = 1, shieldT = 0, around = 0;
  const steps = Math.round(maxSeconds / DT);
  for (let i = 0; i < steps && sim.state === 'active'; i++) {
    const P = sim.player; it.jump = false; it.dodge = false; it.recall = false;
    let tgt = null as any, bd = 1e9;
    for (const f of sim.fighters) if (f.team === 1 && f.alive && f.spawnT <= 0) { const d = Math.hypot(f.x - P.x, f.z - P.z) + (f.shieldUp ? 15 : 0); if (d < bd) { bd = d; tgt = f; } }
    if (tgt) {
      const tt = Math.min(.55, Math.hypot(tgt.x-P.x,tgt.z-P.z) / 32); let tx = tgt.x + tgt.vx * tt * 0.8, ty = tgt.y + 1.1, tz = tgt.z + tgt.vz * tt * 0.8;
      const ox = P.x, oy = P.y + 1.4, oz = P.z;
      if (sim.blocked(ox, oy, oz, tx, ty, tz) || tgt.shieldUp) { const b = planBank(sim, ox, oy, oz, tx, ty, tz); if (b) { tx = b.x; ty = b.y; tz = b.z; } }
      const l = Math.hypot(tx - ox, ty - oy, tz - oz) || 1; it.ax = (tx - ox) / l; it.ay = (ty - oy) / l; it.az = (tz - oz) / l;
    }
    // throw cadence
    gap -= DT;
    if (it.throwHeld) { hold += DT; if (hold > 0.21) { it.throwHeld = false; gap = 0.36 / skill; } }
    else if (gap <= 0 && tgt && sim.heldDiscs(P) > 0 && P.stagger <= 0) { it.throwHeld = true; hold = 0; }
    // defend
    shieldT -= DT; let threat = false;
    for (const d of sim.discs) if (d.state === 'flying' && d.team === 1) { const rx = P.x - d.x, ry = P.y + 1.1 - d.y, rz = P.z - d.z, dist = Math.hypot(rx, ry, rz), sp = Math.hypot(d.vx, d.vy, d.vz) || 1; if ((d.vx * rx + d.vy * ry + d.vz * rz) / (sp * dist) > 0.95 && dist / sp < 0.2 * skill + 0.05) threat = true; }
    if (threat && shieldT <= -0.3) shieldT = 0.3;
    it.shield = shieldT > 0 && !it.throwHeld;
    strafe -= DT; if (strafe <= 0) { strafe = 0.9; sd = -sd; }
    it.mx = sd * 0.8; it.mz = 0;
    if (sim.district && sim.approaching) {
      const previous = sim.cfg.arena.districts![sim.wave - 1];
      const alley = previous && P.z < previous.z - 10 && P.z > previous.z - 35;
      const dx = (alley ? -Math.sign(previous.fork) * 10 : 0) - P.x;
      it.mx = Math.max(-1, Math.min(1, dx));
      it.mz = alley && Math.abs(dx) > 1.2 ? 0 : -1;
      // walk round whatever stands in the lane: slide along it to one side until the way ahead opens
      const shut = (x: number, z: number) => [-.5, .5].some(w => sim.blocked(P.x + z * w, .5, P.z - x * w, P.x + z * w + x * 1.6, .5, P.z - x * w + z * 1.6));
      if (shut(0, -1)) { if (!around) around = P.x > 0 ? 1 : -1; if (shut(around, 0)) around = -around; it.mx = around; it.mz = shut(around * .7, -.7) ? 0 : -.7; }
      else if (around) { it.mx = 0; it.mz = -1; if (![-1, 1].some(x => shut(x, 0))) around = 0; }
      it.ax = 0; it.ay = 0; it.az = -1;
    }
    const p = sim.platforms[P.platform];
    // Leave braking room and steer back toward the centre on exposed decks.
    if (p && !sim.roam && !P.hop) {
      if (Math.abs(P.x-p.x)>p.r*.53) { sd=Math.sign(p.x-P.x); strafe=.6; it.mx=sd; }
      it.mz=Math.max(-.6,Math.min(.6,p.z-P.z));
    }
    if (sim.sweepZ!==null && P.z-sim.sweepZ<3 && P.z>sim.sweepZ && sim.sweepAge>=4.5) it.jump=true;
    if (sim.gantryKind !== 'half' && sim.gantryIn > 0 && sim.gantryIn < .2) it.jump = true;
    if (sim.gantryKind === 'half' && sim.gantryIn > 0 && p) it.mz = (p.z - sim.gantrySide * p.r * .35) > P.z ? 1 : -1;
    if (sim.turbulence?.due && sim.cfg.modifiers.includes('topple') && sim.turbulence.due < .2) it.jump = true;
    if (sim.turbulence?.kind === 'foundry' && sim.turbulence.due > 0 && p) { const go = p.x + (sim.turbulence.cold - 1) * p.r * .6 - P.x; it.mx = Math.abs(go) < .25 ? 0 : Math.sign(go); }
    if (sim.turbulence?.wind) it.mx = Math.max(-1, Math.min(1, it.mx - sim.turbulence.wind * .25)); // lean into the wind
    if (p && p.surgeArmed && p.surge < 0.25) it.jump = true;
    if (p && p.state === 'warn') { it.jump = true; it.mx = sd; }
    const fall = sim.monoliths?.threat; // 🗿 step sideways out of the strip a tower will land on, toward the middle of the deck
    if (fall && p && !P.hop) { const m = fall.m, side = (P.x - m.x) * m.dz - (P.z - m.z) * m.dx; if (Math.abs(side) < 2.3) { const mid = (p.x - m.x) * m.dz - (p.z - m.z) * m.dx, k = Math.abs(side) > .4 ? Math.sign(side) : mid < 0 ? -1 : 1; it.mx = m.dz * k; it.mz = -m.dx * k; } }
    // outer regions: walk out of a shell's ring and off burning deck, jump tethers and the pendulum, spend Focus
    const o = sim.ordnance;
    for (const h of [...o.shells.map((h) => ({ x: h.tx, z: h.tz, r: 2.9 })), ...o.fires]) { const dx = P.x - h.x, dz = P.z - h.z, l = Math.hypot(dx, dz) || 1; if (l > h.r + 0.3) continue; const cx = p.x - h.x, cz = p.z - h.z, side = dx * cz - dz * cx > 0 ? -1 : 1, edge = Math.hypot(P.x - p.x, P.z - p.z) > p.r * 0.62; it.mx = edge ? (p.x - P.x) / p.r + (dz / l) * side : dx / l; it.mz = edge ? (p.z - P.z) / p.r - (dx / l) * side : dz / l; }
    if (skill >= 1 && P.jumpT <= 0 && !P.hop) {
      for (const b of o.bolas) { const v = Math.hypot(b.vx, b.vz), d = ((P.x - b.x) * b.vx + (P.z - b.z) * b.vz) / v; if (d > 0 && d / v < 0.2) { it.jump = true; it.mx = it.mz = 0; } }
      if (o.blade && sim.time > 4) { const w = Math.PI / 2 - 1.3 * Math.cos((sim.time - 4 + 0.2) * 0.66 * Math.sqrt(sim.cfg.hazardMul)), a = Math.atan2(P.z, P.x); if ((a - o.blade.a) * (a - w) <= 0 && a !== w) { it.jump = true; it.mx = it.mz = 0; } }
    }
    if (o.focus >= 1 && sim.heldDiscs(P) === P.discIds.length && !it.throwHeld) it.recall = true;
    if (sim.heldDiscs(P) === 0 && sim.discs.some((d) => d.owner === P.id && d.state === 'flying' && d.age > 1.4)) it.recall = true;
    if (sim.player.jumpT > 0) it.jump = false; // 👍 one press per leap, as a thumb would
    sim.step(DT, it);
    sim.events.length = 0;
  }
  return sim.state;
}

export function runCombatBot(sim: CombatSim, maxSeconds: number, skill = 0.95) {
  const P = sim.player; const ai = { profile: 'evader' as const, skill, thinkT: 0, slot: 0, lastTurn: 0, intent: { turn: 0, accel: 0, boost: false, ability: false } as CycleIntent };
  const steps = Math.round(maxSeconds / DT);
  for (let i = 0; i < steps && sim.state === 'active'; i++) { P.ai = ai; const it = aiDrive(sim, P, DT); const copy = { ...it }; P.ai = null; sim.step(DT, copy); sim.events.length = 0; }
  return sim.state;
}

export function runRaceBot(sim: RaceSim, maxSeconds: number, skill = 1) {
  const P = sim.player; const steps = Math.round(maxSeconds / DT);
  for (let i = 0; i < steps && sim.state === 'active'; i++) {
    const s = P.skill; P.skill = skill; sim.drive(P, DT); P.skill = s;
    // disc tiers: a player throws whenever a disc is ready (the scripted line is not taught to dodge: a hard swerve at
    // sprint speed costs more than the occasional stall, which is a fair test that a stall never decides a race alone)
    if (sim.discsOn) P.intent.disc = true;
    P.intent.flip = !!P.fallen && P.fallen.age<.1;
    sim.step(DT, P.intent); sim.events.length = 0;
  }
  return sim.state;
}
