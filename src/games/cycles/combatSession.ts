import { tauntLine } from '../../engine/acting';
import { gridHazardView } from './gridHazardView';
import { FootView, footEvent } from './footView';
import { recoveryHint } from './view';
import { district, arenaFins, FINS } from '../../engine/architecture';
import { breachPylon } from './structures';
import { HandDisc, flightDiscs } from './handDisc';
import { shutterView } from './shutterView';
import { freightView } from './freightView';
import { TRAIN } from './freight';
import { grandstand } from '../../engine/grandstand';
import { skyline } from '../../engine/skyline';
import { fluxView } from './fluxView';
import { eventLabel } from '../../progression/types';
import * as THREE from 'three';
import { stepSeat, type SeatState } from '../../engine/seat';
import { mergeStatic } from '../../engine/merge';
import { BaseSession, ctl, type Ctx, type SessionResult } from '../../app/context';
import type { Actions } from '../../input/input';
import type { SimEvent } from '../../engine/events';
import { Carrier, Drones, Patrol } from '../../engine/patrol';
import { TONE, Crowd, boundaryWall, edgeBlock, gridFloor, lights, venueFor, arenaSky, theme, type Theme } from '../../engine/env';
import { CITY_PANO } from '../../engine/assets';
import { Wonder, ringSpots } from '../../engine/wonders';
import { Ambient } from '../../engine/ambient';
import { angleLerp, clamp, damp, lerp, smooth } from '../../engine/math';
import { buildCombatConfig, combatRivalModels } from '../../progression/build';
import { cycleFinalScore } from '../../progression/scoring';
import { DIFFICULTIES, type DifficultyId, type TierDefinition } from '../../progression/types';
import { GridBreak, floorBreak } from './gridBreakView';
import { lostSet, speak } from '../../app/lines';
import { FLOOR_NOTE, SHIFT } from './floors';
import { courierBeacon, footprint, wallBlock, wallCladding } from './arenaView';
import { DiscAlarm, type DiscThreat } from './discAlarm';
import { CombatSim, RELAY_RADIUS, DECK_H, DIRS, airHeight, type Cycle, type CycleIntent, CDISC_SPEED } from './combat';
import { CYCLE_INTRO, introCamera, StartSequence, CYCLE_COLORS, CycleView, EYE, SpeedLines, WallTrail, css, cycleAssets, playerTrail } from './view';

const yawOf = (dir: number) => Math.atan2(DIRS[dir][0], DIRS[dir][1]);
const ION_LANE = 0xffc23a;
const POWER_COLOR: Record<string, number> = { phase: 0xb57bff, purge: 0xffffff, shock: 0xffe14a, boost: 0x4fe3ff, leap: 0x8dff6a };

/** Seconds after a loss: when the view closes, and when it opens again from the perch. */
const BLINK_AT = .95, PERCH_AT = 1.12;
/** Cycle Combat: classic 90° hardlight-wall duels. Presentation over the shared CombatSim. */
export class CombatSession extends BaseSession {
  private gridBreak?: GridBreak;
  private onFootDeath=false; private foot!: FootView;
  private mineCoached = false;
  private nextTaunt=3;
  private tauntIndex=0;
  private relayViews: THREE.Group[] = []; private skin?: THREE.ShaderMaterial; private prints: { i: number; mat: THREE.ShaderMaterial }[] = []; private beacon?: ReturnType<typeof courierBeacon>;
  readonly mode = 'cycle-combat' as const; sim: CombatSim; private th: Theme; private intent: CycleIntent = { turn: 0, accel: 0, boost: false, ability: false };
  private cv: CycleView[] = []; private trails: WallTrail[] = []; private colors: number[] = []; private walls: THREE.Mesh[] = []; private obs: (THREE.Object3D | null)[] = []; private pick = new Map<number, THREE.Object3D>();
  private timed: THREE.ShaderMaterial[] = []; private floor: THREE.Mesh; private crowd: Crowd | null = null; private patrol: Patrol; private drones: Drones; private carrier: Carrier; private look = new THREE.Vector3(); private yokeYaw = 0; private ionSeen = false; private yokeKick = 0; private lines: SpeedLines;
  private camYaw = Math.PI; private camPos = new THREE.Vector3(); private v = new THREE.Vector3(); private v2 = new THREE.Vector3(); private cockpit: boolean; private offset = new THREE.Vector3(); private seat: SeatState | null = null; private shrinking = false; private deadT = 0; private vrFirst: boolean; private vrYaw = 0; private start!: StartSequence; private surgeT = 0; private boostPrev = false; private seatDirty = false; private turned = false; private proxT = 0; private early: boolean;

  static assets(tier: TierDefinition, cycle: string): string[] { return [...cycleAssets([cycle, ...combatRivalModels(tier)], 'azure'), 'craft', 'drone', 'recognizer', ...(tier.environment === 'championship' ? ['stand', 'pylon', 'arena'] : [])]; }

  constructor(ctx: Ctx, tier: TierDefinition, diff: DifficultyId, salt = 0) {
    super(ctx, tier, diff); this.introDur = CYCLE_INTRO;
    const sim = (this.sim = new CombatSim(buildCombatConfig(tier, diff, salt))); const th = (this.th = theme(tier.environment)), W = this.world, H = sim.half0, eng = ctx.engine;
    this.cockpit = ctx.settings.cycleCamera === 'cockpit'; this.vrFirst = ctx.settings.vr.cycleView !== 'chase'; this.early = !tier.endless && tier.id <= 5;
    if (sim.discsOn) this.discBatch = flightDiscs(W,4.1);
    this.drawShutters = shutterView(sim.shutters, W); if (sim.freight) this.drawFreight = freightView({ x: 0, y: 0, z: sim.freight.z, ax: 1, az: 0, reach: sim.freight.reach, length: TRAIN.length, road: 0 }, W, ctx.engine ? this.th.accent : 0xffffff);
    this.drawFlux = fluxView(sim.fields, W); this.hazardView = gridHazardView(sim.hazards, W, H);
    const sky = arenaSky(th, ctx.assets, venueFor(tier)); W.add(sky); this.timed.push(sky.material as THREE.ShaderMaterial); lights(W, th, ctx.settings.quality === 'high' && !ctx.xr.presenting, 70, ctx.xr.presenting);
    if (tier.environment==='classic-grid' || tier.modifiers.includes('breach')) {
      const {bowl,audience}=grandstand(H*1.64,4,tier.id%8<4 ? undefined : th.accent);
      W.add(bowl); this.timed.push(audience);
    } else W.add(skyline(venueFor(tier),H*1.65));
    const city = district(H*1.8,th,tier.id,ctx.xr.presenting || ctx.settings.quality==='low');
    W.add(city,arenaFins(H,th.accent,tier.id < 4 ? 'fins' : FINS[venueFor(tier)]));
    this.timed.push(city.material);
    // tiers whose floor closes in or opens up get one that really comes apart, over a well
    const cut = tier.modifiers.some((m) => m === 'shrink' || m === 'collapse') ? floorBreak(H) : undefined;
    if (cut) { this.gridBreak = new GridBreak(sim, th, cut); W.add(this.gridBreak.mesh, this.gridBreak.well); this.timed.push(...this.gridBreak.timed); }
    // the floor outside the arena is dropped and dimmed so the play space reads as a bounded deck
    const outer = gridFloor(3000, th, 12, { fade: 700, glow: 0.1, hole: cut ? new THREE.Vector3(0, 0, H * 1.45) : undefined }); outer.position.y = -5; W.add(outer); this.timed.push(outer.material as THREE.ShaderMaterial);
    this.floor = gridFloor(H * 2, th, 8, { cut, sky, fade: H * 3, glow: .32, offset: 4 }); W.add(this.floor); this.timed.push(this.floor.material as THREE.ShaderMaterial);
    // boundary: a tall lattice barrier that is unmistakable with or without bloom
    for (let i = 0; i < 4; i++) { const m = boundaryWall(th.accent, H * 2, 4); this.timed.push(m); const w = new THREE.Mesh(new THREE.PlaneGeometry(1, 4), m); w.rotation.y = i >= 2 ? Math.PI / 2 : 0; W.add(w); this.walls.push(w); }
    // the grid sits in a stadium: grandstand modules along each side, a pylon at each corner (scripts/blender/build_arena_kit.py)
    if (tier.environment === 'championship') this.buildStadium(H);
    // patrol skimmers circle above the stadium, sweeping the grid with searchlights
    this.patrol = new Patrol(ctx.assets, { cx: 0, cz: 0, radius: H * 1.1 + 20, height: 48, floorY: 0, count: ctx.xr.presenting || ctx.settings.quality === 'low' ? 0 : 2, color: th.accent }); W.add(this.patrol.group);
    this.drones = new Drones(ctx.assets, ctx.xr.presenting || ctx.settings.quality === 'low' ? 0 : 2, th.accent); W.add(this.drones.group);
    this.carrier = new Carrier(ctx.assets, th.accent, { cx: 0, cz: 0, offset: H + 230, alt: 74, heading: 2.3, len: 1800, key: 'recognizer', speed: 9 }); W.add(this.carrier.group);
    if (tier.environment === 'championship') { this.crowd = new Crowd(H * 1.5 + 14, 4, 8, 260, th, 4); W.add(this.crowd.mesh); }
    // riders
    sim.cycles.forEach((c) => {
      const col = c.isPlayer ? playerTrail(ctx) : c.id === 2 ? 0xff24bc : c.id === 3 ? 0xff7c23 : CYCLE_COLORS[c.model] ?? 0xff5a36; this.colors.push(col);
      const v = new CycleView(ctx, c.isPlayer ? ctx.settings.cycle : c.model, col, c.isPlayer ? 'char:' + ctx.settings.skin : undefined); v.reveal.value = -1; W.add(v.root); this.cv.push(v); if (c.isPlayer) v.prepareCockpit();
      v.parked = true; const t = new WallTrail(col); W.add(t.mesh); this.trails.push(t);

    });
    sim.obstacles.forEach((_, i) => this.addObstacle(i));
    if (sim.courier) { this.beacon = courierBeacon(); W.add(this.beacon.group); }
    // ion lanes: gold strips with light pulsing outward from the middle (either direction is fast), lit edge rails and end posts
    // static set pieces (lane posts, ramps, arrows, decks) are gathered and merged into one draw per material
    const sets = new THREE.Group();
    for (const ln of sim.lanes) {
      const L = ln.len * 2, Wd = ln.hw * 2, m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(ION_LANE) }, uLen: { value: L } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: `uniform float uTime; uniform vec3 uColor; uniform float uLen; varying vec2 vUv; void main(){ float along = abs(vUv.x - 0.5) * uLen; float c = fract(along / 5.0 - abs(vUv.y - 0.5) * 0.6 - uTime * 1.4); float bar = smoothstep(0.6, 0.85, c) * (1.0 - smoothstep(0.85, 1.0, c)); float edge = smoothstep(0.42, 0.5, abs(vUv.y - 0.5)); float fade = 1.0 - smoothstep(0.9, 1.0, abs(vUv.x - 0.5) * 2.0); gl_FragColor = vec4(uColor * 2.0, (bar * 0.8 + edge * 0.95 + 0.12) * fade); ${TONE} }` });
      this.timed.push(m); const strip = new THREE.Mesh(new THREE.PlaneGeometry(L, Wd), m); strip.rotation.x = -Math.PI / 2; if (ln.axis === 1) strip.rotation.z = Math.PI / 2; strip.position.set(ln.x, 0.04, ln.z); strip.renderOrder = 1; W.add(strip);
      for (const e of [-1, 1]) for (const s2 of [-1, 1]) { const post = edgeBlock(0.35, 1.4, 0.35, ION_LANE); const a = e * ln.len, b = s2 * (ln.hw + 0.5); post.position.set(ln.x + (ln.axis === 0 ? a : b), 0.7, ln.z + (ln.axis === 0 ? b : a)); sets.add(post); }
    }
    for (const beacon of sim.relays) {
      const g = new THREE.Group();
      const gold = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, .72, .04), side: THREE.DoubleSide });
      const ring = new THREE.Mesh(new THREE.RingGeometry(RELAY_RADIUS - .35, RELAY_RADIUS, 48), gold);
      ring.rotation.x = -Math.PI / 2; ring.position.y = .06;
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(.85), gold);
      gem.position.y = 3.1; gem.scale.y = 1.4;
      const column = new THREE.Mesh(new THREE.CylinderGeometry(.064, .064, 11, 8), gold);
      column.position.y = 5.5;
      const field = new THREE.Mesh(new THREE.CylinderGeometry(.4, 2, 10, 20, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xffb122, transparent: true, opacity: .12, depthWrite: false, blending: THREE.AdditiveBlending }));
      field.position.y = 5;
      g.add(ring, gem, column, field);
      mergeStatic(g);
      g.position.set(beacon.x, 0, beacon.z);
      W.add(g); this.relayViews.push(g);
    }
    this.lines = new SpeedLines(th.accent); W.add(this.lines.mesh);
    this.ambient = new Ambient(th, { cx: 0, cz: 0, groundY: 0, rMin: H + 60, rMax: H + 230, hMin: 30, hMax: 110, seed: tier.id * 31, xr: ctx.xr.presenting, quality: ctx.settings.quality }); W.add(this.ambient.group);
    this.wonder = new Wonder(venueFor(tier), th, { cx: 0, cz: 0, ground: 0, radius: H * 1.15, spots: ringSpots(8, H * 1.5, H * .16, H * .72, Math.PI / 8), seed: tier.id, lite: ctx.xr.presenting || ctx.settings.quality === 'low', calm: eng.reducedMotion }); W.add(this.wonder.group);
    for (const rp of sim.ramps) sets.add(this.rampMesh(rp.x, rp.z, rp.dir, rp.hw, rp.len, rp.dir !== undefined && sim.decks.length && sim.decks.some((d) => Math.abs(rp.x) < d.hx + 12 && Math.abs(rp.z) < d.hz + 12) ? 1.6 : 1.1));
    for (const ar of sim.arrows) sets.add(this.arrowStrip(ar.x, ar.z, ar.dir, ar.hw, ar.len));
    for (const d of sim.decks) sets.add(this.deckMesh(d.x, d.z, d.hx, d.hz));
    W.add(mergeStatic(sets));
    W.add(ctx.vfx.group); ctx.vfx.clear(); eng.setWorld(W);
    eng.scene.fog = new THREE.FogExp2(th.fog, th.fogDensity * (ctx.xr.presenting ? 1.5 : 1));
    sim.freeFoot = true; this.foot = new FootView(ctx, W, this.colors[0]);
    ctx.hud.show('combat'); ctx.audio.playMusic('cycles'); ctx.audio.ambience(tier.environment); ctx.audio.intensity = 0.3; ctx.audio.setCrowdBed(this.crowd ? 0.02 : 0);
    ctx.hud.banner(`${eventLabel(tier)} — ${tier.name.toUpperCase()}`, tier.brief, this.introDur * 1000 - 400);
    this.camYaw = yawOf(sim.player.dir); this.view(0, 1, ctx.input.actions); this.start = new StartSequence(ctx, this.cv, this.colors, 0);
  }

  private buildStadium(H: number) {
    const { assets } = this.ctx, th = this.th, W = this.world;
    this.buildArenaShell(H);
    if (!assets.has('stand') || !assets.has('pylon')) return;
    const trim = new THREE.MeshBasicMaterial({ color: new THREE.Color(th.accent).multiplyScalar(1.35) }), glass = new THREE.MeshBasicMaterial({ color: new THREE.Color(th.accent).lerp(new THREE.Color(th.accent2), 0.25).multiplyScalar(0.14) });
    const skin = (m: THREE.Material) => (m.name === 'Trim' ? trim : m.name === 'Window' ? glass : m);
    // one instanced draw per material for all grandstand modules
    const stand = assets.instance('stand').root; stand.updateMatrixWorld(true);
    const n = Math.max(2, Math.round((2 * H + 8) / 16)), step = (2 * H + 8) / n, mats: THREE.Matrix4[] = [], p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(step / 16, 1, 1);
    for (const [nx, nz] of [[0, -1], [0, 1], [1, 0], [-1, 0]]) for (let k = 0; k < n; k++) {
      const t = -H - 4 + step * (k + 0.5); p.set(nx * (H + 6) + (nx ? 0 : t), 0, nz * (H + 6) + (nz ? 0 : t)); q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, Math.atan2(-nx, -nz)); mats.push(new THREE.Matrix4().compose(p, q, sc));
    }
    stand.traverse((o: any) => { if (!o.isMesh) return; const im = new THREE.InstancedMesh(o.geometry, skin(o.material), mats.length); mats.forEach((m, k) => im.setMatrixAt(k, new THREE.Matrix4().multiplyMatrices(m, o.matrixWorld))); im.frustumCulled = false; im.castShadow = false; W.add(im); });
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const py = assets.instance('pylon').root; py.traverse((o: any) => { if (o.isMesh) { o.material = skin(o.material); o.castShadow = false; } }); py.position.set(sx * (H + 13), 0, sz * (H + 13)); W.add(py); }
  }

  /**
   * The supplied lightcycle arena, stood on the horizon as a second venue across the grid.
   *
   * It is a complete enclosed arena — bowl, floor and roof — not an open shell, so scaling it round the playfield
   * swallows the whole scene: the camera ends up inside a lit box with the grid hidden under its floor. Put far out
   * and large instead, it does what it is good for, which is giving the skyline something recognisable in it.
   */
  private buildArenaShell(H: number) {
    const { assets } = this.ctx, W = this.world; if (!assets.has('arena')) return;
    const a = assets.instance('arena', { cloneMaterials: true }).root;
    const box = new THREE.Box3().setFromObject(a), size = box.getSize(new THREE.Vector3()), centre = box.getCenter(new THREE.Vector3());
    const span = Math.max(size.x, size.z) || 200, k = 520 / span;
    a.scale.setScalar(k);
    // well beyond the grandstands, turned a little off-axis so it does not look placed on a grid line
    const dist = H + 1250, ang = 2.05;
    a.position.set(Math.sin(ang) * dist - centre.x * k, -box.min.y * k - 6, Math.cos(ang) * dist - centre.z * k);
    a.rotation.y = ang + 0.5;
    a.traverse((o: any) => {
      if (!o.isMesh) return;
      o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!m) continue;
        // at this range it is a silhouette: knock the surfaces right down and keep its own lights from blooming
        if (m.color) m.color.multiplyScalar(0.12);
        if ('metalness' in m) { m.metalness = 0.6; m.roughness = 0.6; }
        if (m.emissive) m.emissiveIntensity = Math.min(m.emissiveIntensity ?? 1, 0.25);
        if (m.isMeshBasicMaterial && m.color) m.color.multiplyScalar(0.3);
        m.fog = true;
      }
    });
    W.add(a);
  }

  private addObstacle(i: number) {
    const o = this.sim.obstacles[i]; let obj: THREE.Object3D;
    if (o.kind === 'pit') { // the tiles do the work: this is the burning lip round the hole
      const g = new THREE.Group(), hot = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff5a1e).multiplyScalar(1.8) });
      for (const s of [-1, 1]) { const a = new THREE.Mesh(new THREE.BoxGeometry(o.hx * 2 + 0.3, 0.12, 0.18), hot), b = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, o.hz * 2 + 0.3), hot); a.position.set(0, 0.05, s * o.hz); b.position.set(s * o.hx, 0.05, 0); g.add(a, b); }
      obj = mergeStatic(g); obj.position.set(o.x, 0, o.z); }
    else {
      if (!this.skin) { this.skin = wallCladding(this.th); this.timed.push(this.skin); }
      if (o.set !== undefined) { const f = footprint(o); this.world.add(f.mesh); this.timed.push(f.mat); this.prints.push({ i, mat: f.mat }); }
      obj = o.breakable ? breachPylon(o.hx,o.hz) : wallBlock(o, this.skin, this.th, i + this.tier.id * 7); obj.position.set(o.x, 3, o.z); obj.traverse((m: any) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); }
    this.world.add(obj); this.obs[i] = obj;
  }

  protected intro(k: number, dt: number) {
    const P = this.sim.player, cam = this.ctx.engine.camera, vfx = this.ctx.vfx;
    // vehicles assemble from particles, then their systems light up
    for (const v of this.cv) v.reveal.value = 50; void k; // the ignition build hides each machine until its rider lands
    this.start.update(this.t, dt, this.xr ? (this.ctx.xr.actions.accel ?? 0) : 0);
    if (this.xr) return;
    introCamera(cam, this.t, P.x, 0, P.z, yawOf(P.dir), this.cockpit); this.camPos.copy(cam.position);
  }
  protected onCountdown() { this.start.finish(); for (const v of this.cv) { v.reveal.value = 50; v.seal(); } this.ctx.audio.engine(true); this.ctx.audio.sfx('spawn'); if (this.sim.courier) this.ctx.hud.coach('HUNT THE GOLD COURIER · DEREZ IT TO WIN'); else if (this.sim.relays.length) this.ctx.hud.coach('CLAIM ALL GOLD BEACONS OR OUTLAST EVERY RIVAL'); else if (this.early) this.ctx.hud.coach('GOAL: OUTLAST EVERY RIVAL — YOUR CYCLE LEAVES A WALL, MAKE THEM HIT IT'); }
  protected onStart() { this.ctx.audio.intensity = 0.7; this.sim.cycles.forEach((c, i) => { this.cv[i].launch(); const [dx, dz] = DIRS[c.dir]; this.ctx.vfx.sparks(c.x - dx * 1.4, 0.4, c.z - dz * 1.4, this.colors[i], 26, 9, 0.5, { x: -dx, y: 0.3, z: -dz }); }); this.ctx.audio.sfx('boost'); }

  protected step(dt: number, a: Actions, first: boolean) {
    const it = this.intent; it.turn = first ? (a.turnLeft ? -1 : a.turnRight ? 1 : 0) : 0; it.accel = a.accel - a.brake; it.ability = first && a.ability; it.disc = first && a.disc;
    // a press of boost is a timed surge of super speed; holding it keeps it open while the reserve lasts
    if (first) { if (a.boost && !this.boostPrev) this.surgeT = 1.15; this.boostPrev = a.boost; } this.surgeT -= dt; it.boost = a.boost || this.surgeT > 0;
    it.runX=a.moveX; it.runY=a.moveY; it.flip=first && a.jump; it.look=this.foot.look; it.sprint=a.boost;
    if (this.sim.player.fallen) this.surgeT=0;
    this.sim.step(dt, it); for (const e of this.sim.events) this.onEvent(e); this.sim.events.length = 0;
  }
  protected ended() { if (this.sim.state === 'lost') { this.deadT += 1 / 120; return this.deadT > 0.05; } return this.sim.state !== 'active'; }
  private handDisc = new HandDisc();
  /** Seconds since the player was lost from the cockpit. */ private lostT = 0;
  private drawShutters: (time:number) => void; private drawFreight?: ReturnType<typeof freightView>; private leapt = false;
  private drawFlux: (time:number) => void;
  private hazardView: ReturnType<typeof gridHazardView>;
  protected finish(): SessionResult {
    const s = this.sim.stats, won = this.sim.state === 'won', fs = cycleFinalScore(s, won, this.tier.scoreMul, DIFFICULTIES[this.diff].scoreMul), { audio } = this.ctx;
    audio.engine(false); audio.intensity = 0.2;
    if (won) { audio.sfx('win'); audio.cheer(1.5); this.crowd?.excite(1.6); speak(audio, 'arenaWon', true); } else { audio.sfx('lose'); speak(audio, lostSet(this.lastCrash, this.ownLine), true); }
    this.ctx.hud.coach(null);
    this.contractRun.update(this.sim.stats).bank(fs, won);
    return { won, score: fs.total, lines: fs.lines, time: s.time, headline: won ? (this.sim.courier && !this.sim.cycles[this.sim.courier - 1].alive ? 'CORE CAPTURED' : this.sim.relays.length && this.sim.relayCount === this.sim.relays.length ? 'RELAY COMPLETE' : this.sim.aliveRivals() ? 'SURVIVED' : 'ARENA CLEARED') : 'RIBBON SEVERED', detail: won ? this.tier.name : this.crashCause(),
      stats: [['Traps', String(s.trapKills)], ['Rivals down', String(s.rivalsDown)], ['Wall riding', Math.round(s.grindMeters) + ' m'], ['Close calls', String(s.nearMisses)], ['Survived', s.time.toFixed(1) + ' s']] };
  }

  private lastCrash = ''; private ownLine = false; private crashCause() { return this.lastCrash === 'train' ? 'The freight train hit you. When the horn sounds, get off the rails.' : this.lastCrash === 'rider' ? 'A cycle struck you on foot. Time your flip to clear it.' : this.lastCrash === 'wall' ? 'You hit the arena boundary. Turn before the lattice wall.' : this.lastCrash === 'trail' ? 'You hit a light wall. Every cycle leaves one, including yours.' : this.lastCrash === 'disc' ? 'A rival disc hit your cycle. Turn across its path or use a light wall for cover.' : this.lastCrash === 'head' ? 'Head-on collision with a rival.' : 'You hit an obstacle.'; }
  private onEvent(e: any) {
    const { vfx, audio, hud, engine, xr, input } = this.ctx, c = e.id ? this.sim.cycles[e.id - 1] : undefined, pos = c ? { x: c.x, y: 0.8, z: c.z } : undefined, mine = c?.isPlayer, col = e.id ? this.colors[e.id - 1] : 0xffffff;
    if (footEvent(this.ctx, this.foot, e, col, yawOf(this.sim.player.dir))) return;
    switch (e.type) {
      case 'turn': if (mine) this.turned = true; audio.sfx('turn', mine ? undefined : pos); this.cv[e.id - 1].lean = e.turn * 0.5; vfx.sparks(e.x, 0.2, e.z, col, 8, 5, 0.25); if (mine) { xr.pulse('both', 0.25, 20); input.rumble(0.15, 0.3, 40); } break;
      case 'sideswipe':
        vfx.sparks(e.x,.65,e.z,0xffba63,30,10,.4);
        audio.sfx('ram'); xr.pulse('both',.55,95); input.rumble(.5,.45,100);
        break;
      case 'crash': {
        audio.sfx('crash', e); const [dx, dz] = DIRS[e.dir];
        const seated = !!mine && (this.xr ? this.vrFirst : this.cockpit);
        if (e.kind==='rider') {
          this.onFootDeath=true;
          vfx.derez(e.x,c ? airHeight(c) : 0,e.z,col,{height:1.8,count:220,power:7});
        } else vfx.cycleBreak(e.x,c ? airHeight(c) : 0,e.z,col,dx,dz,seated,!!mine);
        if (seated && !this.onFootDeath) { this.cv[0].breakSeat(); engine.pulseDerez(); }
        const u = (this.floor.material as THREE.ShaderMaterial).uniforms.uPulse.value as THREE.Vector4; u.set(e.x, e.z, 0, 1);
        if (!this.cockpit) engine.addShake(e.player ? 1 : clamp(1 - Math.hypot(e.x - this.sim.player.x, e.z - this.sim.player.z) / 80, 0, 0.6));
        // a rival you trapped: a short, light slow-down while play goes on, with the camera left on the player. Only the
        // last rival, when the round is already won and nothing is left to steer round, gets the camera swing.
        if (!e.player && e.by === this.sim.player.id) { const last = this.sim.aliveRivals() === 0; if (last) { this.slowmo(this.xr ? 0.7 : 1.6, this.xr ? 0.5 : 0.18); this.killCam(e.x, 0, e.z, 1.7); } else this.slowmo(0.5, 0.6); xr.pulse('both', 0.8, 180); }
        if (e.player) { this.cv.forEach((v, i) => { if (i && this.sim.cycles[i].alive) v.gesture(i % 2 ? 'fist' : 'shrug', this.sim.time); }); this.lastCrash = e.kind; this.ownLine = e.by === e.id; hud.flash('hurt'); engine.hurt(1); audio.sfx('grunt'); xr.pulse('both', 1, 400); input.rumble(1, 1, 500); } else { this.crowd?.excite(1.2); audio.cheer(e.by === 1 ? 1 : 0.5); hud.toast(e.by === 1 && e.kind === 'trail' ? 'TRAPPED  +400' : 'RIVAL DOWN  +150', 'score'); }
        break;
      }
      case 'trap': speak(audio, 'wallKill'); break;
      case 'arrow': audio.sfx('pad', mine ? undefined : { x: e.x, y: 0.5, z: e.z }); if (mine) { hud.toast('BOOST ARROWS — SURGE SPEED', 'good'); xr.pulse('both', 0.5, 70); } break;
      case 'drop': audio.sfx('platformDown', mine ? undefined : { x: e.x, y: 3, z: e.z }); if (mine) hud.toast('OFF THE DECK', 'info'); break;
      case 'breach':
        vfx.shatter(e.x,2,e.z,0xff501b,55,2.5); audio.sfx('explosion',{x:e.x,y:2,z:e.z});
        if (mine) { hud.toast('BREACH +150 · BOOST FULL','good'); xr.pulse('both',.45,75); }
        break;
      case 'cdiscThrow': if (mine) xr.pulse(xr.dominant,.9,90); audio.sfx('throw', mine ? undefined : { x: e.x, y: 1, z: e.z }); if (e.atPlayer) hud.flash('warn'); break;
      case 'cdiscSpoiled': hud.toast('LOCK BROKEN', 'good'); audio.sfx('nearMiss'); break;
      case 'remount': hud.toast('BACK ON THE GRID','good'); audio.sfx('boost'); break;
      case 'cdiscHit': vfx.discStrike(e.x,e.y,e.z,e.player ? 0xff2a14 : col,e.dx,e.dz); audio.sfx("ram",mine ? undefined : e); if (e.by === this.sim.player.id && !e.player) { hud.toast('DISC TAKEDOWN', 'score'); audio.cheer(1); } else if (e.player) { xr.pulse('both',.85,180); input.rumble(.8,.7,180); } break;
      case 'cdiscSpent': vfx.sparks(e.x, 1, e.z, 0xffffff, 14, 5, 0.3); audio.sfx('ricochet', { x: e.x, y: 1, z: e.z }); break;
      case 'jump': audio.sfx('boost', mine ? undefined : { x: e.x, y: 0.5, z: e.z }); vfx.sparks(e.x, 0.3, e.z, col, 24, 6, 0.4, { x: 0, y: 1, z: 0 }); if (mine) { hud.toast('AIRBORNE — NO WALL BEHIND YOU', 'info'); xr.pulse('both', 0.6, 90); input.rumble(0.5, 0.5, 90); } break;
      case 'land': vfx.ring(e.x, 0.05, e.z, col, 0.4, 5, 0.4); vfx.sparks(e.x, 0.1, e.z, 0xffffff, 30, 7, 0.4); audio.sfx('land', mine ? undefined : { x: e.x, y: 0.5, z: e.z }); if (mine) { if (!this.cockpit) engine.addShake(0.45); xr.pulse('both', 0.9, 140); input.rumble(0.9, 0.7, 160); } break;
      case 'phaseChain': hud.toast('ONE MORE CLOSE CALL IN 10s FOR PHASE', 'info'); break;
      case 'phaseReady': hud.toast('PHASE READY · USE POWER TO CROSS WALLS', 'good'); audio.sfx('ready'); break;
      case 'nearMiss': audio.sfx('nearMiss'); hud.toast('CLOSE CALL  +60', 'good'); break;
      case 'jammed': hud.toast('VESPER · DRIVE JAMMED', 'warn'); audio.sfx('ricochet'); break;
      case 'discharge':
        vfx.ring(e.x,(e.y ?? 0)+.42,e.z,mine ? 0x4fe3ff : 0xff3288,.8,16,.45);
        break;
      case 'guard':
        vfx.ring(e.x,e.y,e.z,0xffb535,.4,3,.3);
        hud.toast('GUARD · DISC DEFLECTED','good');
        audio.sfx('ricochet'); xr.pulse('both',.4,85); break;
      case 'shutter':
        if (e.perfect) {
          hud.toast(e.guard ? 'FULL BOOST · DISC GUARD ARMED' : 'PERFECT · FULL BOOST','good');
          audio.sfx('power'); xr.pulse('both',.35,80); break;
        }
        hud.toast(e.clean ? 'GAP CLEARED · BOOST +40%' : 'RAIL DRAG · AIM BETWEEN GREEN POSTS', e.clean ? 'good' : 'warn');
        audio.sfx(e.clean ? 'pad' : 'ricochet'); xr.pulse('both', .25, 60); break;
      case 'flux':
        hud.toast(e.cut ? 'BOOST CUT · PULSE FIRED' : 'FLUX DRAG · BOOST THROUGH PINK', e.cut ? 'good' : 'warn');
        audio.sfx(e.cut ? 'pad' : 'ricochet'); xr.pulse('both', .3, 70); break;
      case 'relay': {
        const g = this.relayViews[e.index]; g.visible = false;
        vfx.ring(g.position.x, .15, g.position.z, 0xffb224, 1, 10, .45);
        audio.sfx('pad'); xr.pulse('both', .4, 70);
        hud.toast(e.count === this.sim.relays.length ? 'RELAY COMPLETE' : 'BEACON +250 · BOOST CHARGED', 'good');
        break;
      }
      case 'boost': if (e.on) audio.sfx('boost', mine ? undefined : pos); break;
      case 'wallCharge':
        hud.toast('WALL RIDE · DISC RECHARGED 3s','good');
        audio.sfx('pad'); xr.pulse('both',.28,65);
        break;
      case 'grind': break;
      case 'ion': if (e.on) { audio.sfx('pad'); xr.pulse('both', 0.3, 50); if (!this.ionSeen) { this.ionSeen = true; hud.toast('ION LANE — RIDE ALONG IT FOR SPEED + BOOST', 'good'); } } break;
      case 'pickupSpawn': { const g = new THREE.Group(), cc = POWER_COLOR[e.kind]; const geo = e.kind === 'phase' ? new THREE.OctahedronGeometry(1.1) : e.kind === 'purge' ? new THREE.TorusGeometry(0.9, 0.22, 8, 24) : e.kind === 'leap' ? new THREE.TorusKnotGeometry(.7, .16, 48, 6) : e.kind === 'shock' ? new THREE.TetrahedronGeometry(1.2) : new THREE.ConeGeometry(0.8, 1.8, 4); const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(cc).multiplyScalar(1.6), wireframe: e.kind === 'phase' })); m.position.y = 1.6; const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 14, 6, 1, true), new THREE.MeshBasicMaterial({ color: cc, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false })); beam.position.y = 7; g.add(m, beam); g.position.set(e.x, 0, e.z); this.world.add(g); this.pick.set(e.pid, g); break; }
      case 'pickup': { const g = this.pick.get(e.pid); if (g) { this.world.remove(g); this.pick.delete(e.pid); } audio.sfx('pickup', mine ? undefined : e); vfx.ring(e.x, 0.3, e.z, POWER_COLOR[e.kind], 0.4, 4, 0.4); if (mine) hud.toast(e.kind === 'boost' ? 'BOOST REFILLED' : e.kind === 'leap' ? 'LEAP READY · PRESS ABILITY TO JUMP A LIGHT WALL' : `${String(e.kind).toUpperCase()} READY · PRESS ABILITY`, 'good'); break; }
      case 'power': audio.sfx('power', mine ? undefined : e); vfx.ring(e.x, 0.4, e.z, POWER_COLOR[e.kind], 0.5, e.kind === 'shock' ? 45 : 6, 0.7); if (e.kind === 'shock' && !mine && this.sim.player.shockT > 0) hud.toast('SHOCKED — SPEED CUT', 'danger'); break;
      case 'shrinkWarn': this.shrinking = true; audio.sfx('warn'); audio.say('Boundary collapsing.'); hud.toast('THE EDGE IS FALLING AWAY · STAY IN THE MIDDLE', 'warn'); hud.flash('warn'); break;
      case 'obstacleWarn': if (e.quiet) break; this.addObstacle(e.index); audio.sfx('warn', this.sim.obstacles[e.index]); break;
      case 'shiftWarn': audio.sfx('warn'); hud.toast(`WALLS MOVE IN ${SHIFT.warn} · KEEP OFF THE AMBER`, 'warn'); xr.pulse('both', .3, 90); break;
      case 'shift': audio.sfx('platformDown'); audio.sfx('platformUp'); engine.addShake(.3); speak(audio, 'floorShift'); break;
      case 'bounty': hud.banner('CORE CAPTURED', 'The courier is down', 1800); vfx.pillar(e.x, 0, e.z, 0xffb62e, 40, 1.2, 1.4); audio.cheer(1.3); speak(audio, 'bounty', true); break;
      case 'obstacleUp': if (e.quiet) break; audio.sfx('platformUp', this.sim.obstacles[e.index]); break;
      case 'obstacleDown': audio.sfx('platformDown', this.sim.obstacles[e.index]); break;
      case 'trainHorn': audio.sfx('trainHorn', e); hud.toast('TRAIN COMING · OFF THE RAILS', 'danger'); hud.flash('warn'); xr.pulse('both', .5, 350); break;
      case 'trainRun': audio.sfx('trainPass', { x: 0, y: 1, z: e.z }); break;
      case 'trainBeat': hud.toast('BEAT THE TRAIN  +150 · BOOST FULL', 'score'); audio.sfx('nearMiss'); audio.cheer(1); xr.pulse('both', .7, 160); break;
      case 'gate': audio.sfx('spawn', mine ? undefined : e); vfx.ring(e.x, 1.2, e.z, col, 0.6, 7, 0.5); break;
      case 'gateOut': vfx.ring(e.x, 1.2, e.z, col, 0.6, 7, 0.5); vfx.sparks(e.x, 1, e.z, col, 26, 9, 0.5); if (mine) { hud.flash('good'); xr.pulse('both', 0.6, 90); input.rumble(0.4, 0.6, 120); } break;
      case 'wipeWarn': audio.sfx('warn'); hud.toast('PULSE IN 3 — WALLS WILL CLEAR', 'info'); break;
      case 'wipe': this.hazardView.wave(); audio.sfx('power'); engine.addShake(0.3); hud.toast('GRID CLEARED', 'good'); break;
      case 'seekerSpawn': audio.sfx('warn', e); if (!this.mineCoached) { this.mineCoached = true; hud.toast('SEEKER MINE — LEAD IT INTO A WALL', 'danger'); } break;
      case 'seekerHit': audio.sfx('power', e.player ? undefined : e); vfx.ring(e.x, 0.8, e.z, 0xff3a1e, 0.4, 8, 0.5); vfx.sparks(e.x, 0.9, e.z, 0xff3a1e, 40, 9, 0.6); hud.toast(e.player ? 'MINE HIT — SPEED CUT' : 'MINE HIT A RIVAL  +60', e.player ? 'danger' : 'good'); if (e.player) { hud.flash('warn'); xr.pulse('both', 0.8, 160); input.rumble(0.8, 0.5, 200); } break;
      case 'seekerPop': audio.sfx('hit', e); vfx.sparks(e.x, 0.9, e.z, 0xff5a2e, 26, 7, 0.5); break;
      case 'lastEnemy': audio.say('Final runner remaining.'); break;
    }
  }

  protected view(dt: number, alpha: number, a: Actions) {
    const { engine, hud, audio, vfx, xr } = this.ctx, sim = this.sim, P = sim.player, t = engine.elapsed, cam = engine.camera, H = sim.half;
    this.drawFlux(sim.time);
    this.ctx.xr.discGesture = sim.discsOn && this.phase === 'play';
    this.drawShutters(sim.time); if (sim.freight) { const f = sim.freight; this.drawFreight!(t, f.head, f.warning, f.dir < 0); if (f.running && this.phase === 'play') { const gap = Math.hypot(P.x - clamp(P.x, Math.min(f.head!, f.head! - f.dir * TRAIN.length), Math.max(f.head!, f.head! - f.dir * TRAIN.length)), P.z - f.z); if (gap < 16) { engine.addShake(dt * (1 - gap / 16) * 1.4); xr.pulse('both', .3 * (1 - gap / 16), 40); } } }
    this.hazardView.update(t, dt, alpha);
    if (this.gridBreak && this.gridBreak.update() !== null && this.phase === 'play') {
      audio.sfx('platformDown'); const E = sim.half, d = E - Math.max(Math.abs(P.x), Math.abs(P.z)); if (d < 22) { engine.addShake(0.12); xr.pulse('both', 0.25, 70); }
      if (!engine.reducedMotion) for (let i = 0; i < 6; i++) { const u = (Math.random() * 2 - 1) * E, s = i % 2 ? E : -E; vfx.sparks(i % 3 ? u : s, 0.2, i % 3 ? s : u, 0xff7a20, 8, 8, 0.7); }
    }
    for (const m of this.timed) m.uniforms.uTime.value = t; this.wonder.update(t, dt, this.ctx.engine.viewPos); this.ambient.update(t, this.phase === 'play' ? clamp(0.4 + this.sim.aliveRivals() * 0.1 + (this.sim.player.boosting ? 0.3 : 0), 0, 1) : 0.2);
    const pu = (this.floor.material as THREE.ShaderMaterial).uniforms.uPulse.value as THREE.Vector4; if (pu.w > 0.01) { pu.z += dt * 60; pu.w *= Math.exp(-1.6 * dt); }
    this.crowd?.update(dt, t); this.patrol.update(dt); vfx.update(dt);
    if (a.camera && !this.xr && this.phase !== 'intro') { this.cockpit = !this.cockpit; this.ctx.settings.cycleCamera = this.cockpit ? 'cockpit' : 'chase'; }
    // live boundary
    const wall = P.alive && !P.fallen ? sim.freeDist(P.x, P.z, P.dir, 60) : 60, [hdx, hdz] = DIRS[P.dir];
    // walls: 0 = -z, 1 = +z, 2 = +x, 3 = -x. The one the player is closing on heats up.
    const pulse = this.shrinking && H > sim.half0 * 0.451;
    this.walls.forEach((w, i) => {
      const u = (w.material as THREE.ShaderMaterial).uniforms, nx = i === 2 ? 1 : i === 3 ? -1 : 0, nz = i === 0 ? -1 : i === 1 ? 1 : 0;
      w.position.set(nx * H, 2, nz * H); w.scale.x = H * 2; (u.uSize.value as THREE.Vector2).x = H * 2;
      const toward = nx * hdx + nz * hdz > 0.5, d = H - (nx * P.x + nz * P.z);
      u.uDanger.value = damp(u.uDanger.value, toward && P.alive ? clamp(1 - d / 34, 0, 1) : 0, 8, dt); u.uFlash.value = pulse ? 0.06 + 0.06 * Math.sin(t * 9) : 0;
    });
    // proximity alarm: beeps and haptics accelerate as any wall ahead closes in
    if (this.phase === 'play' && P.alive && wall < 30) { this.proxT -= dt; if (this.proxT <= 0) { const k = 1 - wall / 30; this.proxT = 0.5 - 0.4 * k; audio.sfx('prox', undefined, 1 + k * 0.8); xr.pulse('both', 0.15 + 0.5 * k, 25); this.ctx.input.rumble(0.2 + 0.5 * k, 0.1, 40); } } else this.proxT = 0;
    const hums: { x: number; y: number; z: number; pitch: number; gain: number }[] = [];
    const footFirst = !!P.fallen?.walk && (this.xr ? this.vrFirst : this.cockpit); if (!P.fallen?.walk) this.foot.end();
    sim.cycles.forEach((c, i) => {
      const v = this.cv[i], tr = this.trails[i]; v.root.visible = c.alive;
      const x = c.alive ? lerp(c.px, c.x, alpha) : c.x, z = c.alive ? lerp(c.pz, c.z, alpha) : c.z, [dx, dz] = DIRS[c.dir];
      // in the air: lifted on the jump arc, nose up on the way up and down on the way in
      const air = airHeight(c), pitch = c.airT > 0 ? -0.5 * (2 * (c.airT / c.airDur) - 1) * (c.airTo < c.airFrom ? 0.3 : 0.55) : 0;
      if (c.alive) { v.pose(x, air, z, yawOf(c.dir), dt, c.speed / (sim.cfg.speed * 1.5), true, pitch); (v.glow.material as THREE.MeshBasicMaterial).opacity = c.boosting ? 0.6 : c.phaseT > 0 ? 0.1 + 0.3 * Math.abs(Math.sin(t * 30)) : 0.28; v.body.visible = c.phaseT <= 0 || Math.sin(t * 40) > 0; if (c.boosting && Math.random() < 0.6) vfx.sparks(x - dx * 1.3, 0.4, z - dz * 1.3, this.colors[i], 2, 4, 0.3, { x: -dx, y: 0.3, z: -dz }, 2, 0.35); if (c.grind && Math.random() < 0.5) vfx.sparks(x, 0.15, z, 0xffffff, 1, 3, 0.2, undefined, 6, 0.3); if (!c.isPlayer) hums.push({ x, y: 0.8, z, pitch: 70 + c.speed * 2.2, gain: 0.06 }); }
      v.hideWalker = c.isPlayer && footFirst; v.recover(c.fallen,dt);
      if (c.alive && !c.isPlayer && (this.phase === 'countdown' || this.phase === 'play' || this.phase === 'outro')) {
        const g = v.reactToPlayer(P.x, P.z, sim.time, dt, this.phase === 'play' && P.alive && c.airT <= 0 && sim.time >= this.nextTaunt);
        if (g) { this.nextTaunt = sim.time + 8; hud.toast('RIVAL  /  ' + tauntLine(g, this.tauntIndex++), 'info'); }
      }
      // no wall exists until the machines are released
      tr.mesh.visible = (this.phase === 'play' || this.phase === 'outro' || this.phase === 'done') && (!c.trailGone || tr.mat.uniforms.uOpacity.value > 0.02); tr.mat.uniforms.uOpacity.value = damp(tr.mat.uniforms.uOpacity.value, c.alive ? 1 : c.trailGone ? 0 : 0.5 + 0.5 * Math.sin(t * 40), c.trailGone ? 6 : 30, dt);
      if (!c.trailGone) tr.update(c.trail, c.alive ? x - dx * 1.25 : c.x, c.alive ? z - dz * 1.25 : c.z, t, c.trailLvl, DECK_H, c.airT <= 0);
    });
    hums.sort((p, q) => Math.hypot(p.x - P.x, p.z - P.z) - Math.hypot(q.x - P.x, q.z - P.z)); audio.hums(hums.slice(0, 3));
    sim.obstacles.forEach((o, i) => { const g = this.obs[i]; if (!g) return; if (o.breakable && o.state==='off') { g.visible=false; return; } if (o.kind === 'pit') { g.visible = o.state !== 'off' && (o.state === 'solid' || Math.sin(t * 16) > -0.2); } else { const k = o.state === 'solid' ? 1 : o.state === 'warn' ? 0.04 + 0.03 * Math.sin(t * 18) : 0; g.scale.y = damp(g.scale.y, Math.max(0.001, k), 8, dt); g.position.y = 3 * g.scale.y; g.visible = g.scale.y > 0.004; } });
    for (const p of this.prints) p.mat.uniforms.uHot.value = sim.obstacles[p.i].state === 'warn' ? 1 : 0;
    if (this.beacon) { const q = sim.cycles[sim.courier - 1]; this.beacon.update(t, lerp(q.px, q.x, alpha), lerp(q.pz, q.z, alpha), q.alive); }
    for (const g of this.pick.values()) { g.children[0].rotation.y = t * 2.4; g.children[0].position.y = 1.6 + Math.sin(t * 3) * 0.25; }
    // camera
    this.drones.orbit(dt, 0, 13, 0, sim.half0 * 0.7, this.look.set(lerp(P.px, P.x, alpha), 0.8, lerp(P.pz, P.z, alpha))); this.carrier.update(dt);
    const px = lerp(P.px, P.x, alpha), pz = lerp(P.pz, P.z, alpha), yaw = yawOf(P.dir), sp01 = P.speed / (sim.cfg.speed * 1.55), py = airHeight(P);
    const dev = a.device; hud.menuHint = ctl(dev, 'ESC — MENU   ·   C — VIEW', 'START — MENU   ·   RB — VIEW', `HOLD ${xr.labels.menu} — MENU   ·   ${xr.labels.view} — VIEW   ·   ${xr.labels.turn} ↕ — SEAT`);
    if (!this.xr) hud.vrSeat = null;
    // in a headset the view never changes on its own: it is only switched from the pause menu
    this.start?.tick(dt); const seated = !this.start || this.start.seated;
    if (!P.fallen && a.camera && this.xr && seated && this.phase !== 'intro') { this.vrFirst = !this.vrFirst; this.ctx.settings.vr.cycleView = this.vrFirst ? 'cockpit' : 'chase'; hud.toast(this.vrFirst ? 'COCKPIT VIEW' : 'CHASE VIEW', 'info'); }
    // A fixed chase frame shows the throw and dodge without rolling the headset.
    // 🎥 Lost from the cockpit, the headset used to stay nose-on to whatever it hit. Once the canopy has broken up, a short
    // blink cuts to a perch back along the last line driven, so the wall that ended the run and the arena are both in view.
    const lost = this.xr && this.vrFirst && !P.alive && !P.fallen && !this.onFootDeath, was = this.lostT; this.lostT = lost ? was + dt : 0;
    if (lost && was < BLINK_AT && this.lostT >= BLINK_AT) engine.fadeTo(1, 9);
    if (lost && was < PERCH_AT && this.lostT >= PERCH_AT) { engine.fadeTo(0, 4); engine.derezTo(0, 6); }
    const perched = this.lostT >= PERCH_AT;
    const first = !P.fallen && !this.onFootDeath && !perched && (this.xr ? this.vrFirst && seated : this.cockpit && this.phase !== 'intro');
    this.trails[0].mat.uniforms.uChase.value = !first && P.alive ? 1 : 0;
    this.cv[0].firstPerson(first); this.cv[0].setPower(this.phase === 'intro' ? smooth(clamp(this.t / this.introDur * 1.4 - 0.2, 0, 1)) : 1);
    // cockpit: a 90° turn flicks the yoke over and back; the lamps glow steadily because the trail is always laying
    const dy = Math.atan2(Math.sin(yaw - this.yokeYaw), Math.cos(yaw - this.yokeYaw)); this.yokeYaw = yaw; this.yokeKick = clamp(this.yokeKick * Math.exp(-7 * dt) - dy * 0.9, -1, 1);
    this.cv[0].drive(this.yokeKick, this.phase === 'play' ? clamp(this.intent.accel + 0.5, 0, 1) : 0, this.phase === 'play' ? clamp(-this.intent.accel, 0, 1) : 0, sp01, P.boosting, dt, P.speed * 3.6); this.cv[0].setWall('charging', 1); if (this.phase === 'outro' && P.alive) this.cv[0].unseal(); hud.vrMode = first ? 'dash' : 'belt';
    if (this.xr) {
      // 💺 measured again on mounting, whenever the headset moves its origin, and if the rider settles somewhere new
      const had = this.seat, seat = this.seat = stepSeat(had, xr.headPose(), { origin: xr.originMoves, stage: xr.returns * 2 + (seated ? 1 : 0) }, dt);
      if (seat) this.offset.set(seat.x, seat.y, seat.z); if (!had) this.vrYaw = yaw;
    }
    const turned = this.seat?.yaw ?? 0;
    if (P.fallen?.walk && this.phase !== 'intro') { this.foot.view(P.fallen, { x: px, y: py, z: pz }, footFirst, a, dt, this.offset, turned); hud.vrSeat = null; this.vrYaw = this.camYaw = yaw; }
    else if (this.xr && !seated) { this.start.placeBeside(px, 0, pz, yaw, this.offset, turned); hud.vrSeat = null; xr.showHands = true; xr.update(dt, false); engine.vignetteAmount = 0; }
    else if (this.xr) {
      // head-tracked and never rolled; classic turns are snap turns. Chase view sits above and behind for readability.
      const rig = engine.rig;
      // a 90° turn is eased over a fraction of a second (the cockpit turns with the rider), not a hard cut
      const turning = Math.abs(Math.atan2(Math.sin(yaw - this.vrYaw), Math.cos(yaw - this.vrYaw))) / (Math.PI / 2);
      this.vrYaw = angleLerp(this.vrYaw, yaw, 1 - Math.exp(-(first ? 13 : 7.5) * dt)); if (first) this.cv[0].seatCockpit(this.vrYaw, py);
      rig.rotation.set(0, this.vrYaw + Math.PI - turned, 0); const off = this.v.copy(this.offset).applyQuaternion(rig.quaternion), fx = Math.sin(this.vrYaw), fz = Math.cos(this.vrYaw);
      const back = first ? -EYE.z : perched ? 13 : 6.4, up = first ? EYE.y : perched ? 6.2 : 3.4, rim = sim.half0 - 2;
      // right stick up / down trims the seat, so the dash sits where the rider wants it
      const vs = this.ctx.settings.vr; if (first && xr.dashAdjust && this.phase !== 'intro') { vs.seat = clamp((vs.seat ?? 0) + xr.dashAdjust * 0.3 * dt, -0.35, 0.35); this.seatDirty = true; }
      const ex = px - fx * back, ez = pz - fz * back;
      rig.position.set((perched ? clamp(ex, -rim, rim) : ex) - off.x, py + up + (first ? vs.seat ?? 0 : vs.height) - this.offset.y, (perched ? clamp(ez, -rim, rim) : ez) - off.z);
      hud.vrSeat = this.seat; xr.showHands = !first || !!this.start?.handsFree;
      xr.update(dt, false); engine.vignetteAmount = this.ctx.settings.vr.vignette * clamp(sp01 * (first ? 0.6 : 0.3) + (P.boosting ? 0.2 : 0) + turning * 0.5 + (P.airT > 0 ? 0.35 : 0), 0, 1) * (this.phase === 'play' ? 1 : 0);
    } else if (this.phase !== 'intro') {
      this.camYaw = angleLerp(this.camYaw, yaw, 1 - Math.exp(-(first ? 60 : 7.5) * dt)); const fx = Math.sin(this.camYaw), fz = Math.cos(this.camYaw);
      if (first) this.cv[0].seatDesktop(cam, this.camYaw, py);
      else { const out = P.alive ? 1 : 1.6, d = (6.4 + sp01 * 1.65) * out; this.camPos.set(px - fx * d, (2.8 + sp01 * 0.7) * out + py * 0.7, pz - fz * d); cam.position.copy(this.camPos); cam.lookAt(px + fx * 9, 1.2 + py * 0.5, pz + fz * 9); }
      const tf = engine.reducedMotion ? 64 : 62 + sp01 * 16 + (P.boosting ? 6 : 0); if (!first && Math.abs(cam.fov - tf) > 0.1) { cam.fov = damp(cam.fov, tf, 5, dt); cam.updateProjectionMatrix(); }
    }
    this.cv[0].updateImpact(dt);
    this.lines.update(px, 0, pz, yaw, P.speed, t, this.phase === 'play' && !engine.reducedMotion && !this.xr ? clamp((sp01 - 0.55) * 2.2, 0, 1) : 0);
    // coaching: goal first, then the one control that matters, until the player has used it
    if (P.fallen?.walk) hud.coach(this.foot.hint(P.fallen, sim.cycles.filter((c) => c !== P && c.alive), dev));
    else if (P.fallen) hud.coach(recoveryHint(P.fallen,this.ctx,dev));
    else if (this.phase === 'play' && this.early && P.alive && !this.turned && sim.time < 5) {
      hud.coach(ctl(dev,'A / D','LEFT STICK ◄ ►','FLICK STICK ◄ ►') + ' · TURN 90° · AVOID YOUR OWN TRAIL');
    } else if (this.phase === 'play' && sim.fields.length && sim.time < 1.45 && P.alive && !P.boosting && this.early) {
      hud.coach(ctl(dev,'SHIFT','A',xr.labels.surge) + ' · BOOST THROUGH PINK TO FIRE A PULSE');
    } else if (this.phase === 'play' && sim.relays.length && P.alive) {
      const turn = ctl(dev, 'A / D TURN', 'STICK ◄ ► TURN', 'FLICK STICK ◄ ► TURN');
      hud.coach(`BEACONS ${sim.relayCount}/${sim.relays.length} · ${!this.turned ? turn : 'OR OUTLAST ALL RIVALS'}`);
    } else if (this.phase === 'play' && this.early && !sim.cfg.survivalSeconds && P.alive) {
      const st = sim.time;
      hud.coach(st < 4 ? 'GOAL: OUTLAST EVERY RIVAL — YOUR CYCLE LEAVES A WALL, MAKE THEM HIT IT' : !this.turned ? 'TURN 90°:  ' + ctl(dev, 'A / D   or   ← →', 'LEFT STICK or D-PAD  ◄ ►', 'FLICK EITHER STICK  ◄ ►') : st < 20 && this.tier.id === 1 ? ctl(dev, 'W faster · S slower · SHIFT boost', 'RT faster · LT slower · A boost', 'ANY TRIGGER or GRIP faster · ' + xr.labels.move + ' BACK slower · ' + xr.labels.surge + ' = SUPER SPEED') : null);
    } else if (this.phase === 'play') {
      const limit = sim.cfg.survivalSeconds;
      hud.coach(limit ? `SURVIVE · ${Math.max(0, Math.ceil(limit - sim.time))}s   /   OR CLEAR THE FIELD` : null);
    }
    if (sim.discsOn && this.xr) {
      const ready = !P.fallen && P.discCd <= 0 && P.airT <= 0;
      this.handDisc.update(xr,sim.time,ready);
      const status = ready ? xr.discHeld ? 'RELEASE' : `TAP ${xr.labels.menu}` : P.discCd > 0 ? Math.ceil(P.discCd)+'s' : 'WAIT';
      hud.menuHint = `DISC ${status}   ·   HOLD ${xr.labels.menu} — MENU   ·   ${xr.labels.view} — VIEW`;
    }
    cam.getWorldPosition(this.v); cam.getWorldDirection(this.v2); audio.listener(this.v.x, this.v.y, this.v.z, this.v2.x, this.v2.y, this.v2.z);
    if (this.phase === 'play' || this.phase === 'countdown') audio.engineSet(this.phase === 'play' ? sp01 * 1.5 : 0.1, P.boosting, sp01);
    if (this.phase === 'play') audio.intensity = damp(audio.intensity, clamp(0.55 + (wall < 14 ? 0.25 : 0) + sim.aliveRivals() * 0.05 + (P.boosting ? 0.1 : 0), 0, 1), 2, dt);
    hud.update({ contract: this.contractRun.update(this.sim.stats), tier: this.tier, incoming: this.alarm.line, speed: P.speed, boost: P.boost, boosting: P.boosting, grind: P.grind, power: P.power, rivals: sim.aliveRivals(), score: Math.round(sim.stats.score), wall, traps: sim.stats.trapKills, shrinking: pulse,
      // built only on the frames the map is redrawn (every third), not every frame: less garbage, fewer GC pauses
      radar: this.radarFn ??= () => ({ kind: 'grid', threat: this.alarm.threat, rail: this.sim.freight ? { z: this.sim.freight.z, reach: this.sim.half0, warn: this.sim.freight.warning, head: this.sim.freight.head, dir: this.sim.freight.dir, length: TRAIN.length } : null, fields:this.sim.fields, relays: this.sim.relays, decks: this.sim.decks, discs: this.sim.discsOn ? this.sim.discs.map((d) => ({ x: d.x, z: d.z, mine: d.owner === this.sim.player.id, atMe: d.owner !== this.sim.player.id })) : null, half: this.sim.half, half0: this.sim.half0, obstacles: this.sim.obstacles, pickups: this.sim.pickups, cycles: this.sim.cycles.map((c, i) => ({ core: c.id === this.sim.courier, x: c.x, z: c.z, h: yawOf(c.dir), color: css(this.colors[i]), player: c.isPlayer, alive: c.alive, gone: c.trailGone, trail: c.trail, air: c.airT > 0 })) }) });
    hud.drawVR(dt);
    this.viewGridDiscs(dt, t); this.applyKillCam(dt);
  }
  /**
   * A jump ramp: a dark wedge rising to 1.1 m along its launch direction, with lit side rails and three chevrons that
   * run up its face toward the lip, so it reads as "ride up this way" from anywhere on the grid.
   */
  /** Materials shared by every ramp, arrow strip and deck column, so the static merge can join them. */
  private setMats: Record<string, THREE.Material> = {};
  private setMat<T extends THREE.Material>(k: string, make: () => T): T { return (this.setMats[k] ??= make()) as T; }
  private rampMesh(x: number, z: number, dir: number, hw: number, len: number, H = 1.1) {
    const g = new THREE.Group(), col = this.th.accent2, prof = new THREE.Shape(); prof.moveTo(-len / 2, 0); prof.lineTo(len / 2, H); prof.lineTo(len / 2, 0); prof.closePath();
    const body = new THREE.Mesh(new THREE.ExtrudeGeometry(prof, { depth: hw * 2, bevelEnabled: false }), this.setMat('rampBody', () => new THREE.MeshStandardMaterial({ color: 0x07090e, metalness: 0.7, roughness: 0.35 }))); body.geometry.translate(0, 0, -hw); g.add(body);
    const lit = this.setMat('rampLit', () => new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(1.6) })), slope = Math.atan2(H, len), sl = Math.hypot(len, H);
    for (const sz of [-1, 1]) { const rail = new THREE.Mesh(new THREE.BoxGeometry(sl, 0.07, 0.07), lit); rail.position.set(0, H / 2 + 0.03, sz * (hw - 0.04)); rail.rotation.z = slope; g.add(rail); }
    const lip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, hw * 2), lit); lip.position.set(len / 2, H + 0.02, 0); g.add(lip);
    const ch = new THREE.Shape(); ch.moveTo(-0.35, -0.9); ch.lineTo(0.25, 0); ch.lineTo(-0.35, 0.9); ch.lineTo(-0.6, 0.9); ch.lineTo(0, 0); ch.lineTo(-0.6, -0.9); ch.closePath();
    const chevG = new THREE.ShapeGeometry(ch); chevG.rotateX(-Math.PI / 2);
    for (let k = 0; k < 3; k++) { const u = (k + 1) / 4, m = new THREE.Mesh(chevG, lit); m.position.set(-len / 2 + u * len, u * H + 0.03, 0); m.rotation.z = slope; g.add(m); }
    const [dx, dz] = DIRS[dir]; g.rotation.y = Math.atan2(-dz, dx); g.position.set(x, 0, z); return g;
  }
  /** Boost arrows: a strip of chevrons on the grid that run toward the ramp, animated so they read as "go". */
  private arrowStrip(x: number, z: number, dir: number, hw: number, len: number) {
    const fresh = !this.setMats.arrow, m = this.setMat('arrow', () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(0x6dffb0) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform float uTime; uniform vec3 uColor; varying vec2 vUv; void main(){ float c = fract((vUv.x - abs(vUv.y - 0.5) * 0.9) * 4.0 - uTime * 2.2); float a = smoothstep(0.55, 0.85, c) * 0.85 + 0.12; gl_FragColor = vec4(uColor * 1.8, a); ${TONE} }` }));
    if (fresh) this.timed.push(m); const g = new THREE.Mesh(new THREE.PlaneGeometry(len, hw * 2), m); g.rotation.x = -Math.PI / 2; const [dx, dz] = DIRS[dir]; const holder = new THREE.Group(); holder.add(g); holder.rotation.y = Math.atan2(-dz, dx); holder.position.set(x, 0.03, z); return holder;
  }
  /**
   * The raised deck: a slab DECK_H up on four hardlight columns, a lit rim, a grid on top and a glow underneath, so
   * riders below see a ceiling of light and riders on it see the drop at its edge.
   */
  private deckMesh(x: number, z: number, hx: number, hz: number) {
    const g = new THREE.Group(), col = this.th.accent2, top = gridFloor(Math.max(hx, hz) * 2, this.th, 4, { fade: 1e4, glow: 0.8 }); top.scale.set(hx / Math.max(hx, hz), 1, hz / Math.max(hx, hz)); top.position.y = DECK_H + 0.01; this.timed.push(top.material as THREE.ShaderMaterial); g.add(top);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(hx * 2, 0.5, hz * 2), new THREE.MeshStandardMaterial({ color: 0x05070b, metalness: 0.7, roughness: 0.35 })); slab.position.y = DECK_H - 0.26; g.add(slab);
    const rim = edgeBlock(hx * 2 + 0.2, 0.18, hz * 2 + 0.2, col); rim.position.y = DECK_H + 0.05; g.add(rim);
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, DECK_H, 8), this.setMat('deckCol', () => new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(0.9), transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }))); c.position.set(sx * (hx - 0.6), DECK_H / 2, sz * (hz - 0.6)); g.add(c); }
    const under = new THREE.Mesh(new THREE.PlaneGeometry(hx * 2, hz * 2), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); under.rotation.x = Math.PI / 2; under.position.y = DECK_H - 0.52; g.add(under);
    g.position.set(x, 0, z); return g;
  }
  // ---------------------------------------------------------------- discs along the grid (view)
  private discBatch?: ReturnType<typeof flightDiscs>;
  private alarm = new DiscAlarm(this.ctx);
  private viewGridDiscs(dt: number, t: number) {
    const sim = this.sim;
    if (!this.discBatch) return;
    const P = sim.player;
    this.discBatch.begin();
    for (const d of sim.discs) {
      const color = d.owner === sim.player.id ? this.colors[d.owner-1] : 0xff2a14;
      const y = 1 + d.lvl * DECK_H;
      this.discBatch.add(d.x,y,d.z,t+d.id,color);
      if (Math.random() < dt*30) this.ctx.vfx.sparks(d.x,y,d.z,color,1,2,.25,undefined,0,.35);
    }
    this.discBatch.end();
    // 🚨 a rival disc on the player's line and coming their way, or a rival lining one up
    if (this.phase !== 'play' || !P.alive || P.fallen) { this.alarm.clear(); return; }
    const v = P.speed, [px, pz] = DIRS[P.dir];
    const inbound = sim.discs.flatMap((d): DiscThreat[] => {
      if (d.owner === P.id || d.lvl !== P.lvl) return []; const rx = P.x - d.x, rz = P.z - d.z, along = rx * d.dx + rz * d.dz, across = Math.abs(rx * d.dz - rz * d.dx); if (along <= 0 || across > 3) return [];
      return [{ x: d.x, y: 1, z: d.z, dist: along, eta: along / Math.max(8, CDISC_SPEED - v * (px * d.dx + pz * d.dz)), aiming: false }];
    });
    const lining = sim.cycles.flatMap((c): DiscThreat[] => (c.aimT && c.alive ? [{ x: c.x, y: 1, z: c.z, dist: Math.hypot(c.x - P.x, c.z - P.z), eta: Infinity, aiming: true }] : []));
    const line = this.alarm.update(dt, [...inbound, ...lining], { x: P.x, y: 0, z: P.z, h: yawOf(P.dir) }, 'TURN OFF ITS LINE', sim.discGuard); if (line) this.ctx.hud.coach(line);
  }
  private radarFn: (() => any) | null = null; private ambient!: Ambient; private wonder!: Wonder;
  dispose() { this.ctx.xr.discGesture = false; this.handDisc.dispose(); const { audio, engine } = this.ctx; if (this.seatDirty) this.ctx.store.save(); engine.fadeTo(0); this.ctx.xr.showHands = true; this.ctx.hud.vrSeat = null; audio.engine(false); audio.hums([]); engine.vignetteAmount = 0; engine.camera.fov = 62; engine.camera.updateProjectionMatrix(); this.world.remove(this.ctx.vfx.group); }
}
