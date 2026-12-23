import { clamp, segSegDist2 } from '../../engine/math';
import type { DiscSim, Fighter } from './sim';

/** A lobbed mortar round. It is aimed at a spot on a deck and rides with that deck, so the marker never lies. */
export interface Shell { id: number; owner: number; platform: number; ox: number; oz: number; sx: number; sy: number; sz: number; x: number; y: number; z: number; tx: number; ty: number; tz: number; t: number; dur: number }
/** What a round leaves behind: a patch of burning deck. */
export interface Fire { id: number; platform: number; ox: number; oz: number; x: number; y: number; z: number; r: number; life: number; tick: number }
/** A bolas: two weights with a beam between them, skimming a deck at shin height. Jump it, or cut the beam with a disc. */
export interface Bolas { id: number; owner: number; x: number; y: number; z: number; vx: number; vz: number; nx: number; nz: number; spread: number; life: number; hit: boolean }
export const SHELL_R = 2.35, FIRE_R = 1.9, BOLAS_HALF = 2.3, BLADE_LEN = 21, FOCUS_TIME = 3.2, FOCUS_RATE = 0.4, NOVA_R = 9;
const seg = { s: 0, t: 0 };

/** Everything hostile that is not a disc, plus the player's Focus. Tiers 85+ use all of it; Focus is on from tier 43. */
export class Ordnance {
  shells: Shell[] = []; fires: Fire[] = []; bolas: Bolas[] = [];
  /** The pendulum: a blade of light that swings across the player's half from the arena centre. */ blade: { a: number; y: number } | null = null;
  private bladeCd = 0; private nextId = 1;
  /** 0..1. Filled by parries, evades and hits; spent by Recall with every disc in hand. */ focus = 0; focusT = 0; readonly focusOn: boolean; private lastRecall = false;

  constructor(private sim: DiscSim) {
    const m = sim.cfg.modifiers; this.focusOn = m.includes('focus');
    if (m.includes('pulsar')) this.blade = { a: Math.PI / 2 - 1.3, y: 0.5 };
  }
  /** Time scale for rivals and everything they throw. */
  get rate() { return this.focusT > 0 ? FOCUS_RATE : 1; }
  charge(by: number) {
    if (!this.focusOn || this.focusT > 0) return; const before = this.focus; this.focus = Math.min(1, this.focus + by * (this.sim.cfg.modifiers.includes('overdrive') ? 1.4 : 1));
    if (before < 1 && this.focus >= 1) this.sim.events.push({ type: 'focusReady' });
  }
  /** Called with the player's raw Recall input: a fresh press with nothing to call back spends a full meter. */
  trigger(recall: boolean) {
    const fresh = recall && !this.lastRecall; this.lastRecall = recall; const P = this.sim.player;
    if (!fresh || this.focus < 1 || !P.alive || P.falling || this.sim.discs.some((d) => d.owner === P.id && !d.temp && d.state === 'flying')) return false;
    this.focus = 0; this.focusT = FOCUS_TIME; this.sim.events.push({ type: 'focus', on: true }); return true;
  }

  /** Returns true when the weapon was launched here rather than as an ordinary disc. */
  launch(f: Fighter): boolean {
    const w = f.arch.weapon, s = this.sim, P = s.player;
    if (w === 'mortar') {
      const i = P.hop ? P.hop.to : P.platform, p = s.platforms[i]; if (!p) return true;
      const lead = 0.45 * (f.ai?.skill ?? 0.5); let ox = P.hop ? P.hop.ox : P.x + P.vx * lead - p.x, oz = P.hop ? P.hop.oz : P.z + P.vz * lead - p.z;
      const l = Math.hypot(ox, oz), lim = p.r - 0.9; if (l > lim) { ox *= lim / l; oz *= lim / l; }
      const sh: Shell = { id: this.nextId++, owner: f.id, platform: i, ox, oz, sx: f.x, sy: f.y + 1.7, sz: f.z, x: f.x, y: f.y + 1.7, z: f.z, tx: p.x + ox, ty: p.y, tz: p.z + oz, t: 0, dur: 1.65 };
      this.shells.push(sh); s.events.push({ type: 'shell', id: f.id, shell: sh.id, x: sh.x, y: sh.y, z: sh.z }); return true;
    }
    if (w === 'tether') {
      const dx = P.x - f.x, dz = P.z - f.z, l = Math.hypot(dx, dz) || 1, v = f.arch.throwSpeed;
      const b: Bolas = { id: this.nextId++, owner: f.id, x: f.x + dx / l, y: f.y + 1.2, z: f.z + dz / l, vx: dx / l * v, vz: dz / l * v, nx: -dz / l, nz: dx / l, spread: 0.3, life: 3.4, hit: false };
      this.bolas.push(b); s.events.push({ type: 'bolas', id: f.id, x: b.x, y: b.y, z: b.z }); return true;
    }
    return false;
  }

  step(dt: number) {
    const s = this.sim, P = s.player, hz = s.cfg.hazardMul;
    if (this.focusT > 0) { this.focusT -= dt; if (this.focusT <= 0) { this.focusT = 0; s.events.push({ type: 'focus', on: false }); } }
    const e = dt * (this.focusT > 0 ? FOCUS_RATE : 1), grounded = P.alive && !P.falling && !P.hop && P.jumpT <= 0;

    for (const h of this.shells) {
      const p = s.platforms[h.platform]; h.t += e; h.tx = p.x + h.ox; h.ty = p.y; h.tz = p.z + h.oz;
      const u = clamp(h.t / h.dur, 0, 1); h.x = h.sx + (h.tx - h.sx) * u; h.z = h.sz + (h.tz - h.sz) * u; h.y = h.sy + (h.ty - h.sy) * u + 7.5 * 4 * u * (1 - u);
      if (u < 1) continue;
      if (p.state === 'down') continue;
      s.events.push({ type: 'shellLand', shell: h.id, x: h.tx, y: h.ty, z: h.tz });
      if (P.alive && !P.falling && Math.abs(P.y - h.ty) < 2.2 && Math.hypot(P.x - h.tx, P.z - h.tz) < SHELL_R) {
        const dx = P.x - h.tx, dz = P.z - h.tz, l = Math.hypot(dx, dz) || 1; s.damage(P, Math.round(16 * hz), dx / l * 2, dz / l * 2, 'mortar');
      }
      this.fires.push({ id: this.nextId++, platform: h.platform, ox: h.ox, oz: h.oz, x: h.tx, y: h.ty, z: h.tz, r: FIRE_R, life: 3.6, tick: 0.5 });
      if (this.fires.length > 4) this.fires.shift();
    }
    if (this.shells.some((h) => h.t >= h.dur)) this.shells = this.shells.filter((h) => h.t < h.dur);

    for (const q of this.fires) {
      const p = s.platforms[q.platform]; q.life -= e; q.tick -= e; q.x = p.x + q.ox; q.y = p.y; q.z = p.z + q.oz; if (p.state === 'down') q.life = 0;
      if (q.tick <= 0 && grounded && P.platform === q.platform && Math.hypot(P.x - q.x, P.z - q.z) < q.r) { q.tick = 0.7; s.damage(P, Math.round(5 * hz), 0, 0, 'burn'); }
    }
    if (this.fires.some((q) => q.life <= 0)) this.fires = this.fires.filter((q) => q.life > 0);

    for (const b of this.bolas) {
      const px = b.x, pz = b.z; b.life -= e; b.x += b.vx * e; b.z += b.vz * e; b.spread = Math.min(BOLAS_HALF, b.spread + 4 * e);
      // settles to shin height over the deck the player is on
      const gy = (P.hop ? P.y : s.platforms[P.platform]?.y ?? 0) + 0.5; b.y += clamp(gy - b.y, -7 * e, 7 * e);
      if (s.blocked(px, b.y, pz, b.x, b.y, b.z)) { b.life = 0; s.events.push({ type: 'bolasGone', x: b.x, y: b.y, z: b.z }); continue; }
      const cut = s.discs.find((d) => d.team === 0 && d.state === 'flying' && segSegDist2(d.px, d.py, d.pz, d.x, d.y, d.z, b.x - b.nx * b.spread, b.y, b.z - b.nz * b.spread, b.x + b.nx * b.spread, b.y, b.z + b.nz * b.spread, seg) < 0.3);
      if (cut) { b.life = 0; s.award(70, 'Tether cut'); this.charge(0.15); s.events.push({ type: 'bolasGone', cut: true, x: b.x, y: b.y, z: b.z }); continue; }
      if (b.hit || !P.alive || P.falling || P.invuln > 0) continue;
      const ax = P.x - b.x, az = P.z - b.z, l = Math.hypot(b.vx, b.vz) || 1, along = Math.abs(ax * b.vx / l + az * b.vz / l), across = Math.abs(ax * b.nx + az * b.nz);
      if (along < 0.45 && across < b.spread + 0.3 && P.y < b.y + 0.1 && P.y > b.y - 1.8) { b.hit = true; b.life = Math.min(b.life, 0.15); s.damage(P, Math.round(13 * hz), 0, 0, 'tether'); if (P.alive) P.stagger = Math.max(P.stagger, 0.95); s.events.push({ type: 'snared', x: P.x, y: P.y, z: P.z }); }
    }
    if (this.bolas.some((b) => b.life <= 0)) this.bolas = this.bolas.filter((b) => b.life > 0);

    // a player's disc that meets a round in the air sets it off early
    for (const d of s.discs) if (d.team === 0 && d.state === 'flying') for (const h of this.shells) if (Math.hypot(d.x - h.x, d.y - h.y, d.z - h.z) < 1.1) { h.t = 1e9; s.award(90, 'Shell shot down'); this.charge(0.2); s.events.push({ type: 'shellBurst', shell: h.id, x: h.x, y: h.y, z: h.z }); }
    if (this.shells.some((h) => h.t > 1e8)) this.shells = this.shells.filter((h) => h.t < 1e8);

    if (this.blade) {
      const b = this.blade, before = b.a, u = Math.max(0, s.time - 4); b.a = Math.PI / 2 - 1.3 * Math.cos(u * 0.66 * Math.sqrt(hz)); this.bladeCd -= dt;
      const gy = (s.platforms[P.platform]?.y ?? 0) + 0.5; b.y += clamp(gy - b.y, -3 * dt, 3 * dt);
      if (u <= 0 || this.bladeCd > 0 || !P.alive || P.falling || P.hop || P.invuln > 0) return;
      const r = Math.hypot(P.x, P.z), pa = Math.atan2(P.z, P.x), lo = Math.min(before, b.a) - 0.35 / Math.max(r, 1), hi = Math.max(before, b.a) + 0.35 / Math.max(r, 1);
      if (r < BLADE_LEN && pa > lo && pa < hi && P.y < b.y + 0.1 && P.y > b.y - 1.6) { this.bladeCd = 1.2; const way = Math.sign(b.a - before); s.damage(P, Math.round(13 * hz), -Math.sin(pa) * way * 3, Math.cos(pa) * way * 3, 'blade'); s.events.push({ type: 'bladeHit', x: P.x, y: P.y, z: P.z }); }
    }
  }

  /** Nova parry: a perfect block clears the air around the player and rocks every rival mid-throw. */
  nova() {
    const s = this.sim, P = s.player, near = (o: { x: number; y: number; z: number }) => Math.hypot(o.x - P.x, o.y - P.y, o.z - P.z) < NOVA_R; let n = 0;
    for (const d of s.discs) if (d.temp && d.team === 1 && d.state === 'flying' && near(d)) { d.state = 'returning'; n++; }
    for (const h of this.shells) if (near(h) || Math.hypot(h.tx - P.x, h.tz - P.z) < SHELL_R + 1) { h.t = 1e9; n++; }
    for (const b of this.bolas) if (near(b)) { b.life = 0; n++; }
    for (const f of s.fighters) if (f.team === 1 && f.alive && f.winding && !f.arch.boss) { f.stagger = Math.max(f.stagger, 0.8); f.winding = false; }
    this.fires = this.fires.filter((q) => !near(q)); s.events.push({ type: 'nova', x: P.x, y: P.y + 1, z: P.z, cleared: n }); if (n) s.award(30 * n, 'Nova');
  }
}
