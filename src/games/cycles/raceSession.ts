import { tauntLine } from '../../engine/acting';
import { FootView, footEvent } from './footView';
import { GunshipView, strafeEvent } from './gunshipView';
import { recoveryHint } from './view';
import { district, raceSpans, SPANS } from '../../engine/architecture';
import { fitInterceptor, InterceptorFlight } from './interceptorView';
import { JET_WALL, raceWallColor, raceWallMarkers } from './raceWalls';
import { hazardView } from './hazardView';
import { haulerView, jumpView, panelView } from './jumpView';
import { grandstand } from '../../engine/grandstand';
import { lightGallery, GALLERY, slalomView } from './structures';
import { HandDisc, flightDiscs } from './handDisc';
import { shutterView } from './shutterView';
import { freightView } from './freightView';
import { CROSS } from './freight';
import { skyline } from '../../engine/skyline';
import { fluxView } from './fluxView';
import { eventLabel } from '../../progression/types';
import * as THREE from 'three';
import { coachwork } from '../../engine/finish';
import { stepSeat, type SeatState } from '../../engine/seat';
import { BaseSession, ctl, fmtTime, type Ctx, type SessionResult } from '../../app/context';
import type { Actions } from '../../input/input';
import type { SimEvent } from '../../engine/events';
import { CITY_PANO, tuneEmissive } from '../../engine/assets';
import { CITY_REFLECTION, TONE, edgeBlock, gridFloor, hardlight, lights, venueFor, arenaSky, theme, type Theme } from '../../engine/env';
import { Ribbon } from '../../engine/vfx';
import { Wonder, roadSpots } from '../../engine/wonders';
import { Ambient } from '../../engine/ambient';
import { Carrier, Drones, Patrol } from '../../engine/patrol';
import { angleLerp, clamp, damp, lerp, smooth, wrapAngle } from '../../engine/math';
import { buildRaceConfig, raceRivalModels } from '../../progression/build';
import { raceFinalScore } from '../../progression/scoring';
import { DIFFICULTIES, type DifficultyId, type TierDefinition } from '../../progression/types';
import { LAYOUT_NAME, LAYOUT_NOTE } from './layouts';
import { windView } from './arenaView';
import { DiscAlarm, type DiscThreat } from './discAlarm';
import { speak } from '../../app/lines';
import { RaceSim, REBUILD, WALL_COOLDOWN, WALL_LAY, type RaceIntent } from './race';
import { inFeature, wrapIdx, type Track } from './track';
import { CrumbleSlab } from './breakup';
import { BREAK_VERT, BreakRoad, slabMarks } from './breakupView';
import { buildScenery } from './scenery';
import { mergeStatic } from '../../engine/merge';
import { CYCLE_INTRO, introCamera, StartSequence, CYCLE_COLORS, CycleView, EYE, SpeedLines, css, cycleAssets, playerTrail } from './view';

const GATE = 0xffc23a;
const FORMAT_LABEL: Record<string, string> = { circuit: 'CIRCUIT', sprint: 'SPRINT', elimination: 'ELIMINATION', timetrial: 'TIME TRIAL', pursuit: 'PURSUIT', gauntlet: 'GAUNTLET' };

function ribbonGeo(t: Track, d0: number, d1: number, y0: number, y1: number, i0 = 0, i1 = t.n, cut: readonly { i0: number; i1: number }[] = []) {
  const n = i1 - i0 + (t.closed && i1 === t.n ? 1 : 0), pos = new Float32Array(n * 6), uv = new Float32Array(n * 4), idx: number[] = [];
  // the surface carries the corner's cross-slope, so the road the rider sees is the one the rider is standing on
  for (let k = 0; k < n; k++) { const i = wrapIdx(t, i0 + k), nx = -t.tz[i], nz = t.tx[i], b = t.bank[i], o = k * 6; pos[o] = t.x[i] + nx * d0; pos[o + 1] = t.y[i] + y0 + b * d0; pos[o + 2] = t.z[i] + nz * d0; pos[o + 3] = t.x[i] + nx * d1; pos[o + 4] = t.y[i] + y1 + b * d1; pos[o + 5] = t.z[i] + nz * d1; uv[k * 4] = 0; uv[k * 4 + 1] = (i0 + k) * t.step; uv[k * 4 + 2] = 1; uv[k * 4 + 3] = (i0 + k) * t.step; if (k < n - 1 && !t.gaps.some((q) => i >= q.i0 && i < q.i1) && !cut.some((q) => i >= q.i0 && i < q.i1)) { const a = k * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

/** Cycle Racing: fluid steering on spline circuits. Presentation over the shared RaceSim. */

/** Recolours a supplied model's emissive detail to one accent, leaving its base metal alone. */
function accentTintJet(root: THREE.Object3D, color: number) {
  const c = new THREE.Color(color);
  root.traverse((o: any) => {
    if (!o.isMesh) return; o.castShadow = false;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m) continue;
      if (m.emissive && m.emissive.getHex() !== 0) { m.emissive.copy(c); m.emissiveIntensity = 1.4; }
      else if (m.color) { m.color.multiplyScalar(0.3); if ('metalness' in m) { m.metalness = 0.9; m.roughness = 0.3; } }
    }
  });
}

export class RaceSession extends BaseSession {
  private breakRoad?: BreakRoad; private roadNow = { value: 0 }; private eaten: THREE.BufferGeometry[] = []; private rumbleAt = 0;
  private onFootDeath=false; private foot!: FootView; private guns?: GunshipView;
  private nextTaunt=3; private wasPlace = 0; private passAt = -9;
  /** A rider who goes past waves; one who has just been passed shakes a fist. */
  private passing(place: number) {
    const was = this.wasPlace, sim = this.sim, P = sim.player; this.wasPlace = place; if (!was || place === was || this.phase !== 'play' || P.downT > 0 || sim.time < 4 || sim.time - this.passAt < 5) return;
    let best = -1, near = 14; sim.racers.forEach((r, i) => { if (r.isPlayer || r.out || r.downT > 0) return; const d = (r.progress - P.progress) * sim.track.step * (place > was ? 1 : -1); if (d > 0 && d < near) { near = d; best = i; } });
    if (best >= 0) { this.passAt = sim.time; this.cv[best].gesture(place > was ? 'wave' : 'fist', sim.time); }
  }
  private tauntIndex=0;
  readonly mode = 'cycle-race' as const; sim: RaceSim; private th: Theme; private intent: RaceIntent = { steer: 0, accel: 0, brake: 0, boost: false, ability: false };
  private cv: CycleView[] = []; private tails: Ribbon[] = []; private colors: number[] = []; private drawHazards: () => void; private drawPanels: (time: number) => void; private drawHaulers: (time: number) => void; private cameraSpeed = 0; private eyeFloor?: number; private timed: THREE.ShaderMaterial[] = []; private lines: SpeedLines; private fog: THREE.FogExp2;
  private patrol!: Patrol; private drones!: Drones; private carrier!: Carrier; private look = new THREE.Vector3(); private reformFade = false; private camYaw = 0; private camPos = new THREE.Vector3(); private v = new THREE.Vector3(); private v2 = new THREE.Vector3(); private cockpit: boolean; private offset = new THREE.Vector3(); private seat: SeatState | null = null; private radarPts: number[] = []; private ext = { cx: 0, cz: 0, r: 1 }; private storm = false; private padT = 0; private format: string; private yawPrev = 0; private vrFirst: boolean; private vrYaw = 0; private start!: StartSequence; private wallMesh: THREE.InstancedMesh | null = null; private m4 = new THREE.Matrix4(); private q4 = new THREE.Quaternion(); private s4 = new THREE.Vector3(); private col4 = new THREE.Color(); private walled = false; private surgeT = 0; private boostPrev = false; private seatDirty = false; private early: boolean; private moved = false; private kills = 0; private seen = { slab: 0, jump: 0, panel: 0, hauler: 0, hazard: 0, pad: 0, slow: 0, gate: 0 }; private gv: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[] = []; private jet: THREE.Object3D | null = null; private flight?: InterceptorFlight; private jetTrail: Ribbon | null = null; private inTunnel = false; private noteT = 0; private note = ''; /** per-rider damped nose attitude, so rolling ground never judders the frame */ private pitchS: number[] = []; /** start lamps on the gantry: red through the countdown, green on GO */ private lamps: THREE.MeshBasicMaterial | null = null;

  static assets(tier: TierDefinition, cycle: string): string[] { return [...(tier.modifiers.includes('gunship') ? ['gunship'] : []), ...cycleAssets([cycle, ...raceRivalModels(tier, cycle), 'azure'], 'azure'), ...(['metropolis', 'neon-circuit'].includes(tier.environment) ? ['city'] : []), ...(tier.modifiers.includes('interceptor') ? ['jet'] : []), 'craft', 'drone', 'gantry', tier.environment === 'outlands' ? 'hauler' : 'recognizer']; }

  constructor(ctx: Ctx, tier: TierDefinition, diff: DifficultyId, salt = 0, stage = 0) {
    super(ctx, tier, diff);
    const cfg = buildRaceConfig(tier, diff, ctx.settings.cycle, stage, tier.endless ? salt : 0), sim = (this.sim = new RaceSim(cfg)), t = cfg.track, th = (this.th = theme(tier.environment)), W = this.world, eng = ctx.engine, hw = t.width / 2;
    this.introDur = CYCLE_INTRO; this.format = cfg.format; this.cockpit = ctx.settings.cycleCamera === 'cockpit'; this.vrFirst = ctx.settings.vr.cycleView !== 'chase'; this.early = !tier.endless && tier.id <= 4;
    this.fog = new THREE.FogExp2(th.fog, th.fogDensity); eng.scene.fog = this.fog;
    if (sim.arches.length) W.add(slalomView(t,sim.arches));
    if (sim.discsOn) this.discBatch = flightDiscs(W,3.6);
    this.drawShutters = shutterView(sim.shutters, W); this.trains = sim.crossings.map((c) => freightView({ x: c.x, y: c.y, z: c.z, ax: c.ax, az: c.az, reach: CROSS.reach, length: CROSS.length, road: c.half }, W, this.th.accent));
    this.drawFlux = fluxView(sim.fields, W, t, sim.fieldIndices);
    const sky = arenaSky(th, ctx.assets, venueFor(tier), -.25 - Math.atan2(t.tz[0], t.tx[0]) / (2 * Math.PI)); W.add(sky); this.timed.push(sky.material as THREE.ShaderMaterial); lights(W, th, false, 40, ctx.xr.presenting);
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9, minY = 1e9; for (let i = 0; i < t.n; i++) { minX = Math.min(minX, t.x[i]); maxX = Math.max(maxX, t.x[i]); minZ = Math.min(minZ, t.z[i]); maxZ = Math.max(maxZ, t.z[i]); minY = Math.min(minY, t.y[i]); if (i % 3 === 0) this.radarPts.push(t.x[i], t.z[i]); }
    const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2, R = Math.max(maxX - minX, maxZ - minZ) / 2; this.ext = { cx, cz, r: R + 10 }; const groundY = minY - 26;
    if (t.closed && (tier.environment==='neon-circuit' || tier.environment==='championship')) {
      let outer=0;
      for(let i=0;i<t.n;i++) outer=Math.max(outer,Math.hypot(t.x[i]-cx,t.z[i]-cz));
      const {bowl,audience}=grandstand((outer+t.width+18)/.94,3,tier.id%8<4 ? undefined : th.accent);
      bowl.position.set(cx,minY,cz);
      W.add(bowl); this.timed.push(audience);
    }
    if (!t.spec.town) W.add(lightGallery(t,GALLERY[venueFor(tier)],tier.id < 5 ? undefined : th.accent));
    const city = district(R*1.65+t.width,th,tier.id,ctx.xr.presenting || ctx.settings.quality==='low');
    city.position.set(cx,minY,cz);
    W.add(city,raceSpans(t,th.accent,tier.id < 5 ? 'cantilever' : SPANS[venueFor(tier)]));
    this.timed.push(city.material);
    const towers=skyline(venueFor(tier),R*1.65);
    towers.position.set(cx,minY,cz); W.add(towers);
    // patrol skimmers circle the circuit, sweeping it with searchlights
    this.patrol = new Patrol(ctx.assets, { cx, cz, radius: R * 0.75, height: minY + 72, floorY: minY, count: ctx.xr.presenting || ctx.settings.quality === 'low' ? 0 : 2, color: th.accent }); W.add(this.patrol.group);
    // a camera drone paces the player, and a heavy carrier crosses the sky beyond the circuit
    this.drones = new Drones(ctx.assets, ctx.xr.presenting || ctx.settings.quality === 'low' ? 0 : 2, th.accent); W.add(this.drones.group);
    this.carrier = new Carrier(ctx.assets, th.accent, { cx, cz, offset: R + 160, alt: minY + (tier.environment === 'outlands' ? 140 : 78), heading: 0.7, len: R * 2 + 1500, key: tier.environment === 'outlands' ? 'hauler' : 'recognizer', speed: tier.environment === 'outlands' ? 7 : 9 }); W.add(this.carrier.group);
    const ground = gridFloor(6000, th, 10, { sky, fade: 1400, glow: 0.5 }); ground.position.set(cx, groundY, cz); W.add(ground); this.timed.push(ground.material as THREE.ShaderMaterial);
    // road ribbon: real geometry matching the simulated width exactly
    const skyUniforms = (sky.material as THREE.ShaderMaterial).uniforms;
    const cracks = sim.rout || sim.slabs.length ? (this.breakRoad = new BreakRoad(t, sim)) : null;
    const road = new THREE.ShaderMaterial({ side: THREE.DoubleSide, defines: { ...(skyUniforms.uPano.value ? { REFLECT_CITY: 1 } : {}), ...(cracks ? { CRACKS: 1 } : {}) }, uniforms: { ...skyUniforms, uNow: { value: 0 }, uLine: { value: new THREE.Color(th.accent) }, uAcc: { value: new THREE.Color(th.accent2) }, uTime: { value: 0 }, uW: { value: t.width } },
      vertexShader: cracks ? BREAK_VERT : 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `${CITY_REFLECTION}
      #ifdef CRACKS
      varying float vHot;
      #endif
      uniform vec3 uLine, uAcc; uniform float uTime, uW; varying vec2 vUv; varying vec3 vW;
        void main(){ float x = (vUv.x - 0.5) * uW, v = vUv.y; float aw = fwidth(x) * 1.5;
          float edge = smoothstep(uW * 0.5 - 0.55, uW * 0.5 - 0.25, abs(x)); float lane = 1.0 - smoothstep(0.06, 0.06 + aw, abs(abs(x) - uW * 0.25));
          float dash = (1.0 - smoothstep(0.09, 0.09 + aw, abs(x))) * step(0.5, fract(v / 8.0)); float bar = 1.0 - smoothstep(0.03, 0.03 + fwidth(v) * 1.5, abs(fract(v / 16.0) - 0.5) * 16.0);
          float start = step(v, 3.0) * step(0.5, fract(x * 0.5) + step(1.5, v) * 0.5 - floor(fract(x * 0.5) + step(1.5, v) * 0.5));
          float dist = length(vW - cameraPosition); float fade = 1.0 - smoothstep(180.0, 520.0, dist);
          // energy runs down the road edges ahead of the riders: bright pulses every 70 m, travelling at speed
          float run = smoothstep(0.86, 1.0, fract(v / 70.0 - uTime * 1.15)) + 0.6 * smoothstep(0.93, 1.0, fract(v / 23.0 - uTime * 2.3));
          vec3 col = vec3(0.012, 0.016, 0.026) + uLine * (edge * (1.6 + run * 1.6) + lane * (0.3 + run * 0.5) * fade + bar * 0.06 * fade) + vec3(0.85) * dash * 0.5 * fade + vec3(1.0) * start * 0.7;
          // Alternating composite panels and luminous directional studs along both shoulders.
          float shoulder = abs(x)-uW*.5;
          float seam = abs(fract(v/6.)-.5)*6.;
          float closeUp = 1.-smoothstep(28.,94.,dist);
          float slot = 1.-smoothstep(.045,.045+aw,abs(shoulder+.88));
          float chev = abs(fract((v+abs(x)*.72)/5.)-.5)*5.;
          float paint = (1.-smoothstep(.18,.18+fwidth(v),chev))*smoothstep(-1.7,-1.1,shoulder);
          col += uLine*(slot*.42+paint*.88)*closeUp;
          col *= 1.-.46*(1.-smoothstep(.014,.014+fwidth(v),seam))*closeUp;
          vec3 vd = normalize(cameraPosition - vW); col += uLine * pow(1.0 - max(vd.y, 0.0), 6.0) * 0.08;
          #ifdef REFLECT_CITY
          vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));
          vec3 reflected = -reflect(-vd, n);
          // black glass under a film of water: broad wet patches mirror hard, the dry aggregate between them barely at all
          vec2 wp = vW.xz * 0.11; float wet = sin(wp.x * 1.7 + sin(wp.y * 1.1) * 1.6) * sin(wp.y * 1.3 + sin(wp.x * 0.7) * 1.9); wet = smoothstep(-0.25, 0.55, wet);
          vec3 rf = vec3(reflected.x + 0.004 * sin(vW.z * 3.1 + uTime) * wet, abs(reflected.y), reflected.z); float graze = 1.0 - abs(dot(vd, n));
          col += reflection(rf) * (0.07 + 0.16 * graze + wet * (0.1 + 0.34 * graze * graze)) * fade;
          #endif
          #ifdef CRACKS
          // a failing piece heats along its seams, and stays lit as it falls away
          if (vHot > 0.) { vec2 g = vec2(vUv.x * 4., v / ${t.step.toFixed(4)}); vec2 e = abs(fract(g) - .5); float seamHot = smoothstep(.36, .5, max(e.x, e.y));
            col = mix(col, vec3(.05, .012, .004), vHot * .5) + vec3(1.9, .42, .05) * vHot * (seamHot * 1.5 + .12); }
          #endif
          gl_FragColor = vec4(col, 1.0); ${TONE} }` });
    const surface = new THREE.Mesh(cracks ? cracks.geo : ribbonGeo(t, -hw, hw, 0, 0), road); this.roadNow = road.uniforms.uNow; W.add(surface); this.timed.push(road); if (sim.rout) surface.frustumCulled = false;
    const marks = slabMarks(t, sim); if (marks) { W.add(marks.mesh); this.timed.push(marks.mat); }
    const under = new THREE.Mesh(ribbonGeo(t, -hw - 0.6, hw + 0.6, -0.35, -0.35, 0, t.n, sim.slabs), new THREE.MeshStandardMaterial({ color: 0x06080d, roughness: 0.4, metalness: 0.8, side: THREE.DoubleSide })); W.add(under);
    const rails = new THREE.Group(), railLight = hardlight(th.accent, .16, .5, .05);
    this.timed.push(railLight);
    const railTop = new THREE.MeshBasicMaterial({ color: new THREE.Color(th.accent).multiplyScalar(1.15), side: THREE.DoubleSide });
    for (const s of [-1, 1]) { const cut = sim.slabs.filter((q) => q.side === s), rail = new THREE.Mesh(ribbonGeo(t, s * hw, s * hw, 0, 0.8, 0, t.n, cut), railLight); rails.add(rail, new THREE.Mesh(ribbonGeo(t, s * hw - 0.05, s * hw + 0.05, 0.8, 0.8, 0, t.n, cut), railTop)); }
    // where the road goes, its rails and underside go with it: they are drawn from the break onward
    if (sim.rout) { this.eaten = [under, ...rails.children].map((m) => (m as THREE.Mesh).geometry); W.add(rails); } else W.add(mergeStatic(rails));
    // trackside world: tunnels, bridge spans, city canyons, light posts and supports, all driven by the track's own
    // feature list so every circuit is laid out differently (see track.ts placeFeatures)
    const scen = buildScenery(t, th, { groundY, seed: cfg.seed, quality: ctx.settings.quality });
    W.add(scen.group); this.timed.push(...scen.timed);
    // checkpoint gates and the start gantry
    const gates = new THREE.Group();
    // start and finish: the Blender gantry (scripts/blender/build_start_gantry.py), scaled to the road; its lamps run the countdown
    const gantry = (i: number) => { const inst = ctx.assets.instance('gantry'); coachwork(inst.root, new THREE.Color(th.accent2), 1, 1.8); const lamp = (this.lamps ??= new THREE.MeshBasicMaterial({ color: 0x220806 })), trim = new THREE.MeshBasicMaterial({ color: new THREE.Color(th.accent2).multiplyScalar(1.5) });
      inst.root.traverse((o: any) => { if (!o.isMesh) return; const n = o.material?.name; if (n === 'Lamps') o.material = lamp; else if (n === 'Trim') o.material = trim; });
      inst.root.scale.setScalar((t.width + 2) / 18); inst.root.position.set(t.x[i], t.y[i], t.z[i]); inst.root.rotation.y = Math.atan2(t.tx[i], t.tz[i]); W.add(inst.root); };
    const gate = (i: number, col: number, big: boolean) => { if (big && ctx.assets.has('gantry')) return gantry(i); const g = new THREE.Group(), hgt = big ? 8 : 6; for (const s of [-1, 1]) { const p = edgeBlock(0.7, hgt, 0.7, col); p.position.set(s * (hw + 1), hgt / 2, 0); g.add(p); } const top = edgeBlock(t.width + 2.7, big ? 1.6 : 0.6, 0.7, col); top.position.y = hgt; g.add(top); g.position.set(t.x[i], t.y[i], t.z[i]); g.rotation.y = Math.atan2(t.tx[i], t.tz[i]); gates.add(g); };
    gate(0, th.accent2, true); for (const c of sim.checkpoints) if (c !== 0) gate(c, th.accent, false); if (!t.closed) gate(t.n - 4, th.accent2, true); W.add(mergeStatic(gates));
    for (const p of sim.pads) { const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(0x6dffb0) } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }', fragmentShader: `uniform float uTime; uniform vec3 uColor; varying vec2 vUv; void main(){ float c = fract((vUv.y - abs(vUv.x - 0.5) * 6.0) / 4.0 - uTime * 2.5); float a = smoothstep(0.55, 0.9, c); gl_FragColor = vec4(uColor * 2.0, a * 0.85); ${TONE} }` }); this.timed.push(m); const mesh = new THREE.Mesh(ribbonGeo(t, p.d - p.hw, p.d + p.hw, 0.04, 0.04, p.i0, p.i1 + 1), m); W.add(mesh); }
    // One two-sided quad per gate. The rim, rotating teeth and flash share one draw per eye.
    for (const gate of sim.gates) {
      const material = new THREE.ShaderMaterial({
        side: THREE.DoubleSide, transparent: true, forceSinglePass: true, depthWrite: false,
        uniforms: { uGold: { value: new THREE.Color(GATE) }, uTime: { value: 0 }, uFlash: { value: 0 } },
        vertexShader: `varying vec2 pos;
          void main(){ pos = (uv - .5) * 2.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
        fragmentShader: `varying vec2 pos;
          uniform vec3 uGold;
          uniform float uTime, uFlash;
          void main(){
            float r = length(pos), aa = max(.004, fwidth(r));
            float edge = abs(1. - r);
            float rail = 1. - smoothstep(.035, .035 + aa, edge);
            float outer = 1. - smoothstep(.01, .01 + aa, abs(1.13 - r));
            float angle = atan(pos.y, pos.x + 1e-6) * 1.27324 - uTime;
            float tooth = abs(fract(angle) - .5);
            float marks = (1. - smoothstep(.022,.022+aa,abs(r - .72 - tooth))) * (1. - smoothstep(.12,.15,tooth));
            float glow = exp2(-edge * 15.);
            vec3 light = uGold * (1.1 + glow + uFlash) + vec3(.95,.55,.08) * rail;
            float opacity = rail + marks + outer * .72 + glow * .54 + (.05 + uFlash * .4) * step(r, 1.);
            gl_FragColor = vec4(light, min(1., opacity));
            ${TONE}
          }`
      });
      const span = 2.5 * gate.r;
      const g = new THREE.Mesh(new THREE.PlaneGeometry(span, span), material);
      const i = wrapIdx(t, gate.idx);
      g.position.set(t.x[i] - t.tz[i] * gate.d, t.y[i] + gate.r + .35, t.z[i] + t.tx[i] * gate.d);
      g.rotation.y = Math.atan2(t.tx[i], t.tz[i]);
      W.add(g); this.gv.push(g);
    }
    this.drawHazards = hazardView(t, sim.hazards, W); this.drawPanels = panelView(t, sim.panels.filter((p) => !(p instanceof CrumbleSlab)), W, th.accent); this.drawHaulers = haulerView(t, sim.haulers, W, th.accent);
    const jumps = jumpView(t, th.accent, GATE); W.add(jumps.group); this.timed.push(...jumps.timed);
    for (const s of sim.slows) { const mid = wrapIdx(t, Math.round((s.i0 + s.i1) / 2)), len = (s.i1 - s.i0) * t.step; const box = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), new THREE.MeshBasicMaterial({ color: 0x8a5cff, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })); box.scale.set(len * 0.55, 12, len * 0.55); box.position.set(t.x[mid], t.y[mid] + 3, t.z[mid]); W.add(box); }
    if (ctx.assets.has('city') && ['metropolis', 'neon-circuit'].includes(tier.environment) && t.closed) { const c = ctx.assets.instance('city').root; let rmin = 1e9; for (let i = 0; i < t.n; i++) rmin = Math.min(rmin, Math.hypot(t.x[i] - cx, t.z[i] - cz)); const box = new THREE.Box3().setFromObject(c), half = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) / 2 || 50, k = Math.max(0, rmin - hw - 16) / half; c.visible = k * half > 40; c.scale.setScalar(k); c.position.set(cx - ((box.min.x + box.max.x) / 2) * k, groundY + 8.4 * k, cz - ((box.min.z + box.max.z) / 2) * k); c.traverse((o: any) => { if (o.isMesh) o.castShadow = false; }); W.add(c); }
    // the set piece stands on the best free ground round the road, often inside a bend, where riders look anyway
    this.wonder = new Wonder(venueFor(tier), th, { cx, cz, ground: minY - 3, radius: R, spots: roadSpots(t, cx, cz, R, 26, 74, 7), seed: tier.id + stage, lite: ctx.xr.presenting || ctx.settings.quality === 'low', calm: eng.reducedMotion }); W.add(this.wonder.group);
    this.ambient = new Ambient(th, { cx, cz, groundY, rMin: R + 40, rMax: R + 240, hMin: 40, hMax: 150, seed: tier.id * 31 + stage, xr: ctx.xr.presenting, quality: ctx.settings.quality }); W.add(this.ambient.group);
    sim.racers.forEach((r) => { const col = r.isPlayer ? playerTrail(ctx) : r.id === 1 ? 0xff1ab9 : CYCLE_COLORS[r.model] ?? 0xff5a36; this.colors.push(col); const v = new CycleView(ctx, r.model, col, r.isPlayer ? 'char:' + ctx.settings.skin : undefined); v.reveal.value = r.y - 1; v.parked = true; W.add(v.root); this.cv.push(v); const tail = new Ribbon(col, 16, 0.22); (tail.mesh.material as THREE.ShaderMaterial).uniforms.uOpacity.value = 0.45; tail.reset(r.x, r.y + 0.5, r.z); W.add(tail.mesh); this.tails.push(tail); });
    if (sim.jet && ctx.assets.has('jet')) {
      const model = ctx.assets.instance('jet', { cloneMaterials: true }).root;
      if (fitInterceptor(model)) {
        tuneEmissive(model, 1.6); accentTintJet(model, JET_WALL);
        this.jet = new THREE.Group();
        this.jet.visible = false;
        this.jet.add(model); W.add(this.jet);
        this.flight = new InterceptorFlight(this.jet, t);
        this.jetTrail = new Ribbon(JET_WALL, 26, 0.5);
        this.jetTrail.mesh.visible = false;
        W.add(this.jetTrail.mesh);
      }
    }
    if (sim.gust.on) this.wind = windView(W, ctx.xr.presenting || ctx.settings.quality === 'low' ? 90 : 220);
    this.lines = new SpeedLines(th.accent); W.add(this.lines.mesh);
    W.add(ctx.vfx.group); ctx.vfx.clear(); eng.setWorld(W); eng.scene.fog = this.fog;
    sim.freeFoot = true; this.foot = new FootView(ctx, W, this.colors[sim.racers.indexOf(sim.player)]); if (sim.gunship) this.guns = new GunshipView(ctx, W, 13);
    ctx.hud.show('race'); ctx.audio.playMusic('race'); ctx.audio.ambience(tier.environment); ctx.audio.intensity = 0.3; ctx.audio.setCrowdBed(0);
    const stages = Number(tier.params.stages ?? 1);
    ctx.hud.banner(`${eventLabel(tier)} — ${tier.name.toUpperCase()}${stages > 1 ? ` · STAGE ${stage + 1}/${stages}` : ''}`, `${FORMAT_LABEL[cfg.format]}${t.spec.town ? ' · STREET CIRCUIT' : t.spec.layout && t.spec.layout !== 'loop' ? ' · ' + LAYOUT_NAME[t.spec.layout] : ''} — ${this.goal()}`, this.introDur * 1000 - 400);
    this.cv[sim.racers.indexOf(sim.player)].prepareCockpit(); this.camYaw = this.yawPrev = sim.player.h; this.view(0, 1, ctx.input.actions); this.start = new StartSequence(ctx, this.cv, this.colors, sim.racers.indexOf(sim.player));
  }
  private wind?: ReturnType<typeof windView>; private tick = 0; private lead = 0;
  private goal() { const c = this.sim.cfg; return this.sim.clock < Infinity ? `beat the clock to every gate and finish in the top ${c.passPlace}` : c.format === 'timetrial' ? `beat ${fmtTime(this.sim.parTime)}` : c.format === 'pursuit' ? 'catch the runner before it finishes' : c.format === 'gauntlet' ? 'finish with integrity remaining' : c.format === 'elimination' ? 'last place is cut at intervals — survive' : `finish in the top ${c.passPlace}`; }

  protected intro(k: number, dt: number) {
    const P = this.sim.player, cam = this.ctx.engine.camera, vfx = this.ctx.vfx;
    // machines are hidden by the ignition build until their rider lands, so the floor reveal is not used here
    for (const v of this.cv) v.reveal.value = 1e4; void k;
    this.start.update(this.t, dt, this.xr ? (this.ctx.xr.actions.accel ?? 0) : 0);
    if (this.xr) return;
    introCamera(cam, this.t, P.x, P.y, P.z, P.h, this.cockpit); this.camPos.copy(cam.position);
  }
  protected onCountdown() { this.start.finish(); for (const v of this.cv) { v.reveal.value = 1e4; v.seal(); } this.ctx.audio.engine(true); this.ctx.audio.sfx('spawn'); }
  protected onStart() { this.ctx.audio.intensity = 0.8; for (const v of this.cv) v.launch(); this.ctx.audio.sfx('boost'); }

  protected step(dt: number, a: Actions, first: boolean) {
    const it = this.intent, P = this.sim.player; it.steer = a.steer; it.accel = a.accel; it.brake = a.brake; it.ability = first && a.ability; it.disc = first && a.disc;
    if (first) { if (a.boost && !this.boostPrev) this.surgeT = 1.15; this.boostPrev = a.boost; } this.surgeT -= dt; it.boost = a.boost || this.surgeT > 0;
    if (this.ctx.settings.steerAssist) { const hw = this.sim.track.width / 2, k = Math.abs(P.d) / hw; if (k > 0.68) it.steer = clamp(it.steer - Math.sign(P.d) * (k - 0.68) * 2.2, -1, 1); }
    it.runX=a.moveX; it.runY=a.moveY; it.flip=first && a.jump; it.look=this.foot.look; it.sprint=a.boost;
    if (this.sim.player.fallen) this.surgeT=0;
    this.sim.step(dt, it); for (const e of this.sim.events) this.onEvent(e); this.sim.events.length = 0;
  }
  protected ended() { return this.sim.state !== 'active'; }
  private handDisc = new HandDisc();
  private drawShutters: (time:number) => void; private trains: ReturnType<typeof freightView>[] = []; private belled: boolean[] = [];
  private drawFlux: (time:number) => void;
  protected finish(): SessionResult {
    if (this.reformFade) {
      this.reformFade = false;
      this.ctx.engine.fadeTo(0, 3.5);
    }
    const sim = this.sim, s = sim.stats, won = sim.state === 'won', fs = raceFinalScore(s, won, this.tier.scoreMul, DIFFICULTIES[this.diff].scoreMul), { audio } = this.ctx, f = this.format;
    audio.engine(false); audio.intensity = 0.25; this.ctx.hud.coach(null); if (won) { audio.sfx('win'); audio.cheer(1.4); speak(audio, s.place === 1 ? 'raceWon' : 'racePlaced', true); } else { audio.sfx('lose'); speak(audio, 'raceLost', true); }
    const detail = f === 'timetrial' ? `${fmtTime(s.time)} against ${fmtTime(sim.parTime)}` : sim.clock <= 0 ? 'The clock ran out' : f === 'pursuit' ? (won ? 'Runner intercepted' : 'The runner escaped') : f === 'gauntlet' ? (won ? 'Integrity held' : 'Integrity lost') : f === 'elimination' ? (won ? 'Last rider running' : 'Cut from the field') : `P${s.place} of ${s.field}${won ? '' : ` — top ${sim.cfg.passPlace} required`}`;
    this.contractRun.update(this.sim.stats).bank(fs, won);
    return { won, score: fs.total, lines: fs.lines, time: s.time, headline: won ? 'EVENT WON' : 'EVENT LOST', detail,
      stats: [['Position', `P${s.place} / ${s.field}`], ['Time', fmtTime(s.time)], ['Best lap', s.bestLap ? fmtTime(s.bestLap) : '—'], ['Overtakes', String(s.overtakes)], ['Takedowns', String(s.takedowns ?? 0)], ['Clean sectors', `${s.cleanSections} / ${s.sections}`], ['Rail contacts', String(s.scrapes)]] };
  }

  /** Which way the wind pushes from the rider's seat: +1 right, -1 left. */
  private gustSide() { const g = this.sim.gust, P = this.sim.player; return Math.sign(g.x * -Math.cos(P.h) + g.z * Math.sin(P.h)) || 1; }
  private onEvent(e: any) {
    const { vfx, audio, hud, engine, xr, input } = this.ctx, mine = e.id === this.sim.player.id || e.player, col = e.id ? this.colors[e.id - 1] : 0xffffff;
    const P0 = this.sim.player;
    const breakCycle = (big=false) => {
      const h = this.sim.racers[e.id - 1].h;
      const seated = mine && (this.xr ? this.vrFirst : this.cockpit);
      vfx.cycleBreak(e.x,e.y,e.z,col,Math.sin(h),Math.cos(h),seated,big);
      if (seated) { this.cv[e.id - 1].breakSeat(); engine.pulseDerez(); }
    };
    if (footEvent(this.ctx, this.foot, e, col, P0.h) || strafeEvent(this.ctx, e, 'TAKE THE DARK LANE')) return;
    switch (e.type) {
      case 'scrape': vfx.sparks(e.x, e.y + 0.4, e.z, 0xffe9c0, e.hard ? 30 : 12, 9, 0.35); if (mine) { audio.sfx('scrape'); xr.pulse('both', e.hard ? 0.9 : 0.4, 80); input.rumble(0.7, 0.4, 120); } else audio.sfx('scrape', e); break;
      case 'hazardHit':
        vfx.sparks(e.x,e.y+.08,e.z,0xff5827,12,4,.24);
        audio.sfx('hit', mine ? undefined : e,.6);
        if (mine) {
          xr.pulse('both',.24,65); input.rumble(.24,.18,65);
          hud.toast('RED ZONE · SPEED LOSS','warn');
        }
        break;
      case 'bump': {
        // contact scales with how hard the two met: a brush throws a few sparks, a hard hit adds a stronger haptic pulse
        const f = Math.min(1, (e.force ?? 2) / 12);
        vfx.sparks(e.x, e.y + 0.6, e.z, e.hard ? 0xffd9a0 : 0xffffff, 8 + Math.round(f * 40), 6 + f * 9, 0.3 + f * 0.3);
        // every touch the player is part of is heard right at the bike: a body thud and a clang, louder the harder it was
        audio.sfx('ram', undefined, 0.4 + f * 1.6); if (e.hard) audio.sfx('crash', e);
        input.rumble(0.5 + f * 0.5, 0.5 + f * 0.5, 90 + f * 150); xr.pulse('both', 0.45 + f * 0.5, 60 + f * 110);
        vfx.ring(e.x, e.y + 0.5, e.z, 0xffd9a0, 0.25, 2.5 + f * 3, 0.25);
        if (e.hard) { hud.flash(e.mine ? 'good' : 'hurt'); if (!e.mine) engine.hurt(0.45, e); }
        break;
      }
      case 'slam': vfx.sparks(e.x, e.y + 0.5, e.z, 0xffd9a0, 70, 14, 0.6); vfx.ring(e.x, e.y + 0.2, e.z, 0xffb62e, 0.4, 6, 0.4); audio.sfx('crash'); audio.sfx('railSlam'); audio.sfx('grunt'); engine.hurt(1, e); audio.say('Rail impact.'); hud.flash('hurt'); hud.toast('SLAMMED INTO THE RAIL', 'danger'); xr.pulse('both', 1, 300); input.rumble(1, 1, 320); break;
      case 'boost': if (e.on) audio.sfx('boost', mine ? undefined : this.pos(e.id)); break;
      case 'drift': if (e.on) audio.sfx('drift'); break;
      case 'driftBoost': hud.toast(e.recharge ? 'DRIFT BOOST · DISC RECHARGED 2s' : 'DRIFT BOOST', 'good'); audio.sfx('pad'); break;
      case 'jammed': hud.toast('VESPER · DRIVE JAMMED', 'warn'); audio.sfx('ricochet'); break;
      case 'discharge':
        vfx.ring(e.x,(e.y ?? 0)+.42,e.z,mine ? 0x4fe3ff : 0xff3288,.8,16,.45);
        break;
      case 'slalom':
        if (!e.streak) hud.toast('ARCH MISSED · CHAIN RESET','info');
        else {
          hud.toast(e.streak===3 ? 'SLALOM · 4s OVERDRIVE' : `SLALOM ${e.streak}/3 · +80`,'good');
          audio.sfx(e.streak===3 ? 'boost' : 'ready'); xr.pulse('both',.26,45);
        }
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
        hud.toast(e.training ? 'BOOST CUT · +100' : e.cut ? 'BOOST CUT · PULSE FIRED' : 'FLUX DRAG · BOOST THROUGH PINK', e.cut ? 'good' : 'warn');
        audio.sfx(e.cut ? 'pad' : 'ricochet'); xr.pulse('both', .3, 70); break;
      case 'launch': if (mine) { audio.sfx('jump'); audio.sfx('boost'); vfx.ring(e.x, e.y + .4, e.z, GATE, .4, 5, .4); xr.pulse('both', .4, 80); input.rumble(.3, .5, 120); } else vfx.sparks(e.x, e.y + .3, e.z, col, 10, 5, .4); break;
      case 'landing':
        vfx.ring(e.x, e.y + .1, e.z, col, .5, 6, .45); vfx.sparks(e.x, e.y + .15, e.z, col, mine ? 46 : 16, 11, .6);
        if (mine) { audio.sfx('land'); hud.toast(e.clean ? `CLEAN LANDING · ${e.air.toFixed(1)}s AIR · BOOST +22%` : `LANDED · ${e.air.toFixed(1)}s AIR`, e.clean ? 'good' : 'info'); xr.pulse('both', .7, 110); input.rumble(.8, .5, 180); if (e.air > 1.3) audio.cheer(.7); }
        break;
      case 'rampJump': vfx.ring(e.x, e.y + .6, e.z, GATE, .4, 5, .4); if (mine) { audio.sfx('jump'); hud.toast('FREIGHTER LAUNCH · BOOST +30%', 'score'); xr.pulse('both', .5, 90); audio.cheer(.6); } break;
      case 'panelTrip': if (mine) { audio.sfx('ricochet'); hud.toast('PANEL OPEN · KEEP TO THE SOLID SIDE', 'warn'); xr.pulse('both', .5, 100); } break;
      case 'vault': if (mine) { audio.sfx('boost'); hud.toast(this.sim.overdriveUntil > this.sim.time ? 'OVERDRIVE · BOOST FULL' : 'VAULT · AIR ROUTE', 'good'); xr.pulse('both', 0.35, 60); } break;
      case 'charge': if (e.mine && !this.sim.player.vaultTime) { audio.sfx('pad'); audio.sfx('ready'); hud.toast('LIGHT WALL RECHARGED', 'good'); hud.flash('good'); xr.pulse('both', 0.5, 70); } break;
      case 'pad': if (this.padT <= 0) { this.padT = 0.6; audio.sfx('pad'); hud.toast('BOOST PAD', 'good'); } break;
      case 'storm': this.storm = e.on; if (e.on) { audio.sfx('interfere'); hud.toast('STORM CELL — SPEED CUT', 'warn'); } break;
      case 'cleanSector': hud.toast('CLEAN SECTOR · FASTER RECHARGE', 'good'); break;
      case 'checkpoint': audio.sfx('checkpoint'); hud.toast(`CHECKPOINT ${e.index}  ${fmtTime(e.time)}`, 'info'); break;
      case 'lap': audio.sfx('lap'); hud.toast(`LAP ${fmtTime(e.time)}`, 'score'); if (e.final) { hud.banner('FINAL LAP', '', 1600); audio.say('Final lap.'); } break;
      case 'overtake': hud.toast(`OVERTAKE — P${e.place}`, 'good'); if (e.place === 1) { audio.cheer(0.8); speak(audio, 'leadTaken'); } break;
      case 'finish': if (!mine) hud.toast(`RIVAL FINISHED — P${e.place}`, 'warn'); break;
      case 'eliminated': breakCycle(mine); audio.sfx('shatter', mine ? undefined : e); this.cv[e.id - 1].root.visible = false; if (!mine && e.rail) { hud.toast('RIVAL OFF THE ROAD', 'score'); audio.cheer(0.9); } else if (!mine && e.wall) { hud.toast(e.by === this.sim.player.id ? 'RIVAL DESTROYED ON YOUR WALL' : 'RIVAL DESTROYED', e.by === this.sim.player.id ? 'score' : 'warn'); if (e.by === this.sim.player.id) audio.cheer(1); } else if (!mine) { hud.toast(`RIDER CUT — ${e.left} LEFT`, 'warn'); if (e.left === 2) audio.say('Final runner remaining.'); } break;
      case 'takedown': {
        const v = this.cv[e.id - 1];
        const mineKill = e.by === this.sim.player.id && !mine;
        const hitWall = e.cause === 'wall';
        const ownCockpit = mine && (this.xr ? this.vrFirst : this.cockpit);
        v.root.visible = false;
        this.tails[e.id - 1].mesh.visible = false;
        if (hitWall) audio.sfx('scream', mine ? undefined : e);
        if (e.cause==='rider') {
          if (mine) this.onFootDeath=true;
          const bike=this.sim.racers[e.by-1];
          vfx.derez(e.x,e.y,e.z,col,{height:1.8,count:220,power:7,dir:{x:Math.sin(bike.h),z:Math.cos(bike.h)}});
          if (ownCockpit) engine.pulseDerez();
        } else if (mine && hitWall) {
          // 🧬 the machine is not blown up, it is unwritten: it dissolves where it stands, then prints back on the road
          v.digitise(1.15); engine.pulseDerez(); audio.sfx('derez');
          vfx.ring(e.x, e.y + .6, e.z, 0xffffff, .3, 4, .4);
        } else breakCycle(mineKill || mine);
        if (mine) {
          engine.hurt(1);
          if (!hitWall) audio.sfx('grunt');
          hud.banner('DEREZZED', e.cause==='rider' ? 'Struck while returning to your cycle' : hitWall ? 'You hit a light wall — rebuilding' : e.cause === 'train' ? 'Hit by the train — re-forming' : e.cause === 'void' ? 'Lost to the void — re-forming on the far side' : 'Re-forming', 1500);
          speak(audio, hitWall ? 'derezWall' : e.cause === 'void' ? 'derezVoid' : e.cause === 'train' ? 'derezTrain' : 'derez');
          xr.pulse('both', 1, 400);
          input.rumble(1, 1, 450);
        } else if (hitWall && !mineKill && this.sim.racers[e.id - 1].progress > this.sim.player.progress - 3) {
          hud.toast('RIVAL DEREZZED', 'info');
        }
        if (!(mine && hitWall)) { audio.sfx('shatter', e); if (!ownCockpit) audio.sfx('explosion', e); }
        // a takedown mid-race never takes the camera: the player is still steering at speed. It gets a short, light
        // slow-down (control stays usable) on top of the banner, sound and rumble below.
        if (mineKill) this.slowmo(0.55, 0.6);
        if (mineKill) { this.kills++; hud.banner('TAKEDOWN', e.cause==='rider' ? 'You intercepted a dismounted rival' : e.cause === 'wall' ? 'A rival derezzed on your light wall' : 'A rival was thrown off the road', 1700); hud.toast('TAKEDOWN  +220', 'score'); speak(audio, e.cause === 'wall' ? 'wallKill' : 'takedown'); audio.cheer(1.2); xr.pulse('both', 0.9, 160); input.rumble(0.8, 0.8, 200); }
        break;
      }
      case 'gustWarn': { const right = this.gustSide() > 0; audio.sfx('interfere'); hud.banner(right ? 'CROSSWIND  ▶▶▶' : '◀◀◀  CROSSWIND', right ? 'Pushing right. Steer left.' : 'Pushing left. Steer right.', 1700); xr.pulse(right ? 'right' : 'left', .5, 200); speak(audio, 'crosswind'); break; }
      case 'gust': audio.sfx('barrierDrop'); engine.addShake(.22); xr.pulse('both', .55, 420); input.rumble(.35, .6, 500); break;
      case 'extend': audio.sfx('power'); hud.toast(`+${e.add.toFixed(1)}s ON THE CLOCK`, 'good'); break;
      case 'clockOut': hud.banner('OUT OF TIME', 'The clock ran dry before the gate', 1800); audio.sfx('warn'); break;
      case 'trainBeat': hud.toast('BEAT THE TRAIN · BOOST FULL', 'score'); audio.sfx('nearMiss'); audio.cheer(1); xr.pulse('both', .7, 160); break;
      case 'slabWarn': audio.sfx('warn', e); if (Math.hypot(e.x - this.sim.player.x, e.z - this.sim.player.z) < 160) xr.pulse('both', 0.25, 60); break;
      case 'routStart': hud.banner('THE ROAD IS GOING', 'Do not slow down', 2000); audio.sfx('warn'); audio.sfx('explosion'); audio.say('Structural collapse.'); engine.addShake(0.35); xr.pulse('both', 0.7, 300); break;
      case 'remount': {
        const tail=this.tails[e.id-1];
        tail.reset(e.x,e.y+.45,e.z);
        tail.mesh.visible=true;
        audio.sfx('boost',mine ? undefined : e);
        if (mine) hud.toast('BACK ON THE GRID','good');
        break;
      }
      case 'rebuild': {
        // back on the road, standing still, while the cycle prints itself round the rider
        const v = this.cv[e.id - 1]; this.onFootDeath = false; this.camPos.y = e.y + 2.6; this.eyeFloor = e.y; this.reformFade = false; engine.fadeTo(0, 5);
        v.rematerialise(REBUILD - .1); audio.sfx('rez'); if (!(this.xr ? this.vrFirst : this.cockpit)) { vfx.ring(e.x, e.y + .1, e.z, col, 4, .5, .6); vfx.pillar(e.x, e.y, e.z, col, 26, .8, 1); }
        xr.pulse('both', .3, 500); break;
      }
      case 'reform': {
        const v = this.cv[e.id - 1]; v.root.visible = true; v.restoreSeat(); this.tails[e.id - 1].mesh.visible = true; this.tails[e.id - 1].reset(e.x, e.y + .5, e.z);
        if (mine) { hud.toast('RE-FORMED — GO', 'good'); audio.sfx('go'); audio.sfx('boost'); speak(audio, 'reform'); xr.pulse('both', .7, 120); } else { vfx.motes(e.x, e.y, e.z, col, 1.4, 1.6, 40); audio.sfx('spawn', e); }
        vfx.ring(e.x, e.y + .1, e.z, col, .4, 5, .5); break;
      }
      case 'caught': breakCycle(mine); audio.sfx('shatter'); this.cv[e.id - 1].root.visible = false; break;
      case 'shunt': {
        const f = Math.min(1, (e.force ?? 6) / 16);
        vfx.sparks(e.x, e.y + 0.6, e.z, 0xffffff, 34 + Math.round(f * 50), 11 + f * 10, 0.5 + f * 0.3);
        vfx.ring(e.x, e.y + 0.3, e.z, 0xffffff, 0.35, 4 + f * 3, 0.35);
        audio.sfx('ram', undefined, 1.2 + f); audio.sfx('crash', e.player ? undefined : e);
        // a shove the player lands is felt: a hit-stop, metal on metal, sparks thrown off the side and a kick through the bars
        if (e.by === this.sim.player.id) { this.slowmo(f > 0.6 ? 0.4 : 0.22, f > 0.6 ? 0.3 : 0.45); vfx.sparks(e.x, e.y + 0.7, e.z, 0xffd9a0, 60, 14, 0.5); vfx.ring(e.x, e.y + 0.6, e.z, 0xffb62e, 0.3, 6, 0.3); audio.sfx('railSlam', e); hud.toast(f > 0.6 ? 'BIG HIT' : 'SHUNT', 'good'); if (f > 0.6) audio.say('Rider shunted.'); xr.pulse('both', 0.8, 120); input.rumble(0.8, 0.8, 160); }
        else if (e.player) { hud.toast('RAMMED', 'danger'); hud.flash('hurt'); engine.hurt(0.9, e); audio.sfx('grunt'); xr.pulse('both', 1, 200); input.rumble(1, 1, 260); }
        break;
      }
      case 'wall': audio.sfx('boost', mine ? undefined : this.pos(e.id)); if (mine) { this.walled = true; hud.toast('LIGHT WALL ON', 'good'); xr.pulse('both', 0.5, 80); } else { const r = this.sim.racers[e.id - 1], P = this.sim.player; if (r.progress > P.progress && (r.progress - P.progress) * this.sim.track.step < 60) hud.toast('LIGHT WALL AHEAD — STEER ROUND IT', 'warn'); } break;
      case 'wallHit': audio.sfx('crash'); hud.flash('hurt'); hud.toast('DEREZZED ON A LIGHT WALL', 'danger'); break;
      case 'pulse': vfx.ring(e.x, e.y + 0.4, e.z, col, 0.5, 13, 0.5); audio.sfx('power', mine ? undefined : e); if (!mine && this.sim.player.stun > 0) hud.toast('PULSED', 'danger'); break;
      case 'integrity': hud.toast(`INTEGRITY ${e.left}`, 'danger'); break;
      case 'discThrow': if (mine) xr.pulse(xr.dominant,.9,90); audio.sfx('throw', mine ? undefined : e); if (e.atPlayer) { hud.flash('warn'); } break;
      case 'discHit': {
        const hit = this.sim.racers[e.id-1];
        vfx.discStrike(e.x,e.y,e.z,e.player ? 0xff2a14 : col,Math.sin(hit.h),Math.cos(hit.h));
        audio.sfx('ram', e.player ? undefined : e);
        audio.sfx('hit', e.player ? undefined : e);
        if (e.player) {
          hud.flash('hurt'); engine.hurt(e.thrown ? 0.9 : 0.55, e); audio.sfx('grunt'); xr.pulse('both', 1, 220); input.rumble(1, 0.8, 240);
          if (!e.thrown) { hud.toast('YOU HELD ON · SPEED LOST', 'warn'); speak(audio, 'held'); } else speak(audio, 'thrown');
        }
        else if (e.by === this.sim.player.id) { hud.toast(e.thrown?'RIDER DOWN · INTERCEPT BEFORE REMOUNT':'DISC HIT — RIVAL STALLED', 'score'); audio.cheer(0.7); this.slowmo(0.35, 0.7); xr.pulse('both', 0.6, 100); }
        break;
      }
      case 'discSpent': vfx.sparks(e.x, e.y, e.z, 0xffffff, 10, 4, 0.3); break;
      case 'interceptorDrop': {
        // the drop is always survivable, so the coaching says which way to go rather than just warning
        vfx.ring(e.x, e.y + 0.3, e.z, JET_WALL, 0.5, 7, 0.45); audio.sfx('interfere'); audio.sfx('barrierDrop', e); audio.sfx('interceptorPass', e);
        const d = (e.idx - this.sim.player.idx + this.sim.track.n) % this.sim.track.n * this.sim.track.step;
        if (d < 190) { hud.toast(`INTERCEPTOR BARRIER — GO ${e.side < 0 ? 'RIGHT' : 'LEFT'}`, 'danger'); hud.flash('warn'); xr.pulse('both', 0.6, 110); audio.say('Barrier ahead.'); }
        break;
      }
    }
  }
  private pos(id: number) { const r = this.sim.racers[id - 1]; return { x: r.x, y: r.y + 0.8, z: r.z }; }

  protected view(dt: number, alpha: number, a: Actions) {
    const { engine, hud, audio, vfx, xr } = this.ctx, sim = this.sim, P = sim.player, T = sim.track, t = engine.elapsed, cam = engine.camera;
    if (this.lamps) {
      // countdown: each lamp beat flares red and fades; GO flashes green, which settles into the circuit's accent
      const c = this.lamps.color;
      if (this.phase === 'countdown') { const f = (this.t % 0.8) / 0.8; c.setRGB(1, 0.02, 0.01).multiplyScalar(0.5 + 2.2 * Math.exp(-f * 4)); }
      else if (this.phase === 'play' && this.t < 2.5) c.setRGB(0.2, 1, 0.45).multiplyScalar(0.6 + 2 * Math.exp(-this.t * 1.6));
      else if (this.phase === 'play' || this.phase === 'outro') c.set(this.th.accent2).multiplyScalar(0.7 + 0.3 * Math.sin(this.t * 2.4));
      else c.setRGB(0.18, 0.03, 0.02);
    }
    this.drawFlux(sim.time);
    this.ctx.xr.discGesture = sim.discsOn && this.phase === 'play';
    this.drawShutters(sim.time);
    sim.crossings.forEach((c, i) => {
      const head = c.head(sim.time), eta = c.eta(sim.time), warn = eta < CROSS.warn; this.trains[i](t, head, warn);
      if (warn !== !!this.belled[i]) { this.belled[i] = warn; if (warn && this.phase === 'play' && Math.hypot(P.x - c.x, P.z - c.z) < 210) { audio.sfx('trainHorn', c); audio.sfx('trainPass', c); } }
    });
    for (const m of this.timed) m.uniforms.uTime.value = t; this.patrol.update(dt); this.wonder.update(t, dt, this.ctx.engine.viewPos); this.ambient.update(t, this.phase === 'play' ? clamp(this.sim.player.speed / this.sim.player.veh.top, 0, 1) : 0.2); vfx.update(dt); this.padT -= dt;
    for (let i = 0; i < this.gv.length; i++) {
      const mesh = this.gv[i], flash = sim.gates[i].flash / .6;
      mesh.visible = mesh.position.distanceToSquared(engine.viewPos) < 250 * 250;
      mesh.material.uniforms.uTime.value = t * 1.4 + i;
      mesh.material.uniforms.uFlash.value = flash;
      mesh.scale.setScalar(1 + .15 * flash);
    }
    if (a.camera && !this.xr && this.phase !== 'intro') { this.cockpit = !this.cockpit; this.ctx.settings.cycleCamera = this.cockpit ? 'cockpit' : 'chase'; }
    this.fog.density = damp(this.fog.density, this.th.fogDensity * (this.storm ? 7 : 1), 3, dt);
    const hums: { x: number; y: number; z: number; pitch: number; gain: number }[] = [];
    const footFirst = !!P.fallen?.walk && (this.xr ? this.vrFirst : this.cockpit); this.guns?.update(sim.strafe, dt); if (!P.fallen?.walk) this.foot.end();
    sim.racers.forEach((r, i) => {
      const v = this.cv[i]; if (r.out || (r.downT > 0 && !r.isPlayer)) { v.root.visible = false; this.tails[i].mesh.visible = false; return; }
      const x = lerp(r.px, r.x, alpha), y = lerp(r.py, r.y, alpha), z = lerp(r.pz, r.z, alpha), yaw = r.ph + wrapAngle(r.h - r.ph) * alpha;
      // Nose attitude is read over a 40 m baseline and then damped. A short baseline over rolling ground made the
      // machine — and in cockpit view the whole frame — judder on every elevation sample it crossed.
      const span = Math.max(4, Math.round(20 / T.step)), ja = wrapIdx(T, r.idx - span), jb = wrapIdx(T, r.idx + span);
      const wantPitch = -Math.atan2(T.y[jb] - T.y[ja], 2 * span * T.step);
      this.pitchS[i] = damp(this.pitchS[i] ?? wantPitch, wantPitch, 5, dt);
      // the machine also rolls with the corner's cross-slope, so a banked turn is ridden, not skated across
      const roll = Math.atan(T.bank[r.idx]);
      // a shoved machine lurches: its wheels are knocked sideways and the body lags, so it tips back toward the hitter
      const shove = r.shoveT > 0 ? clamp((r.shx * -Math.cos(r.h) + r.shz * Math.sin(r.h)) / 22, -1, 1) * clamp(r.shoveT, 0, 1) * 0.6 : 0;
      v.lean = damp(v.lean, clamp(r.steer * 0.42 * clamp(r.speed / 30, 0, 1) + r.slip * 0.5 - roll - shove, -0.85, 0.85), r.shoveT > 0 ? 14 : 9, dt);
      v.pose(x, y, z, yaw, dt, r.speed / r.veh.top, false, this.pitchS[i]);
      v.hideWalker = r.isPlayer && footFirst; v.recover(r.fallen,dt);
      if (r.fallen) {
        this.tails[i].mesh.visible=false;
        return;
      }
      if (r.discKick && !engine.reducedMotion) {
        // Recoil moves only the exterior bike and rider, never the cockpit or XR rig.
        v.body.rotation.z += r.discKick * .046;
        v.body.rotation.x += Math.abs(r.discKick) * .014;
        if (Math.random() < dt*30) vfx.sparks(x,y+.55,z,0xffae52,4,6,.32);
      }
      if (!r.isPlayer && (this.phase === 'countdown' || this.phase === 'play' || this.phase === 'outro')) {
        const g = v.reactToPlayer(P.x, P.z, sim.time, dt, this.phase === 'play' && !P.out && P.downT <= 0 && r.stun <= 0 && r.shoveT <= 0 && !r.drifting && sim.time >= this.nextTaunt);
        if (g) { this.nextTaunt = sim.time + 8; hud.toast('RIVAL  /  ' + tauntLine(g, this.tauntIndex++), 'info'); }
      }
      if (r.downT > 0) { this.tails[i].mesh.visible = false; return; }
      (v.glow.material as THREE.MeshBasicMaterial).opacity = r.stun > 0 ? .1 : r.boosting ? .65 : .25;
      this.tails[i].push(x - Math.sin(yaw) * 1.3, y + 0.45, z - Math.cos(yaw) * 1.3);
      if (r.boosting && Math.random() < 0.7) vfx.sparks(x - Math.sin(yaw) * 1.4, y + 0.4, z - Math.cos(yaw) * 1.4, this.colors[i], 2, 4, 0.3, { x: -Math.sin(yaw), y: 0.3, z: -Math.cos(yaw) }, 2, 0.4);
      if (r.drifting && !engine.reducedMotion && Math.random()<dt*44) {
        const side=-Math.sign(v.lean)*.46;
        vfx.sparks(x+side*Math.cos(yaw),y+.07,z-side*Math.sin(yaw),
          r.driftT>=.75 ? 0xb9faff : this.colors[i],3,7,.32,
          {x:-Math.sin(yaw),y:.16,z:-Math.cos(yaw)},6,.24);
      }
      if (!r.isPlayer) hums.push({ x, y: y + 0.8, z, pitch: 60 + r.speed * 1.8, gain: 0.06 });
    });
    this.passing(P.place);
    hums.sort((p, q) => Math.hypot(p.x - P.x, p.z - P.z) - Math.hypot(q.x - P.x, q.z - P.z)); audio.hums(hums.slice(0, 3));
    if (this.breakRoad) {
      this.roadNow.value = sim.time; const gone = this.breakRoad.update(), R = sim.rout;
      if (R?.live) {
        for (const g of this.eaten) g.setDrawRange(Math.max(0, gone - 1) * 6, Infinity);
        // the noise and the shake of it grow as it closes
        if (this.phase === 'play' && R.at > this.rumbleAt) {
          const near = clamp(1 - (R.gap - 20) / 60, 0, 1), i = Math.min(T.n - 1, gone + 4); this.rumbleAt = R.at + 16;
          audio.sfx(near > 0.45 ? 'shatter' : 'platformDown', { x: T.x[i], y: T.y[i], z: T.z[i] }); if (near > 0.3) { engine.addShake(0.10 * near); xr.pulse('both', 0.25 * near, 60); this.ctx.input.rumble(0.3 * near, 0.1, 80); }
          if (!engine.reducedMotion) vfx.sparks(T.x[i], T.y[i], T.z[i], 0xff7a20, 8, 9, 0.6);
        }
      }
    }
    this.drawHazards(); this.drawPanels(sim.time); this.drawHaulers(sim.time);
    const px = lerp(P.px, P.x, alpha), py = lerp(P.py, P.y, alpha), pz = lerp(P.pz, P.z, alpha), yaw = P.ph + wrapAngle(P.h - P.ph) * alpha, sp01 = P.speed / P.veh.top;
    // Follow the bank and rises without transmitting station steps to the eye.
    this.eyeFloor = P.sink ? py : clamp(damp(this.eyeFloor ?? py, py, 18, dt), py - .16, py + .16);
    const eyeFloor = this.eyeFloor;
    this.drones.group.visible = !this.inTunnel; this.drones.follow(dt, px, py, pz, yaw, this.look.set(px, py + 0.9, pz)); this.carrier.update(dt);
    const yawRate = Math.abs(wrapAngle(yaw - this.yawPrev)) / Math.max(dt, 1e-3); this.yawPrev = yaw;
    const dev = a.device, pi = sim.racers.indexOf(P); hud.menuHint = ctl(dev, 'ESC — MENU   ·   C — VIEW', 'START — MENU   ·   RB — VIEW', `HOLD ${xr.labels.menu} — MENU   ·   ${xr.labels.view} — VIEW   ·   ${xr.labels.turn} ↕ — SEAT`);
    if (!this.xr) hud.vrSeat = null;
    this.start?.tick(dt); const seated = !this.start || this.start.seated;
    if (!P.fallen && a.camera && this.xr && seated && this.phase !== 'intro') { this.vrFirst = !this.vrFirst; this.ctx.settings.vr.cycleView = this.vrFirst ? 'cockpit' : 'chase'; hud.toast(this.vrFirst ? 'COCKPIT VIEW' : 'CHASE VIEW', 'info'); }
    const down = P.downT > 0;
    if (this.phase === 'play' && down && P.downT > REBUILD && P.downT <= REBUILD + (P.sink ? .5 : .24) && !this.reformFade) {
      this.reformFade = true;
      engine.fadeTo(1, 7);
    }
    // A fixed chase frame shows the throw and dodge without rolling the headset.
    const first = !P.fallen && !this.onFootDeath && (this.xr ? this.vrFirst && seated : this.cockpit && this.phase !== 'intro');
    if (down && !this.cv[pi].digital) this.cv[pi].root.visible = first;
    const me = this.cv[pi]; me.firstPerson(first); me.setPower(this.phase === 'intro' ? smooth(clamp(this.t / this.introDur * 1.4 - 0.2, 0, 1)) : 1);
    // cockpit: the yoke and hands follow the controls, and the lamps beside the display show the light wall's state
    const live = this.phase === 'play' && !P.fallen; me.drive(live ? this.intent.steer : 0, live ? this.intent.accel : 0, live ? this.intent.brake : 0, sp01, P.boosting, dt, P.speed * 3.6);
    me.setWall(!sim.lightwalls ? 'none' : P.wallT > 0 ? 'on' : P.wallCd <= 0 ? 'ready' : 'charging', 1 - P.wallCd / WALL_COOLDOWN); if (this.phase === 'outro' && !P.out && !down) me.unseal(); hud.vrMode = first ? 'dash' : 'belt';
    if (this.xr) {
      // 💺 measured again on mounting, whenever the headset moves its origin, and if the rider settles somewhere new
      const had = this.seat, seat = this.seat = stepSeat(had, xr.headPose(), { origin: xr.originMoves, stage: xr.returns * 2 + (seated ? 1 : 0) }, dt);
      if (seat) this.offset.set(seat.x, seat.y, seat.z); if (!had) this.vrYaw = yaw;
    }
    const turned = this.seat?.yaw ?? 0;
    if (P.fallen?.walk && this.phase !== 'intro') { this.foot.view(P.fallen, P, footFirst, a, dt, this.offset, turned); hud.vrSeat = null; this.vrYaw = this.camYaw = yaw; }
    else if (this.xr && !seated) { this.start.placeBeside(px, py, pz, yaw, this.offset, turned); hud.vrSeat = null; xr.showHands = true; xr.update(dt, false); engine.vignetteAmount = 0; }
    else if (this.xr) {
      // rider-relative frame: follows heading in yaw only (horizon stabilised), with a speed/turn-scaled comfort vignette
      const rig = engine.rig;
      // the view frame follows a lightly filtered heading, so small steering corrections do not shake the whole world
      this.vrYaw = angleLerp(this.vrYaw, yaw, 1 - Math.exp(-(first ? 12 : 6) * dt)); if (first) me.seatCockpit(this.vrYaw, eyeFloor);
      rig.rotation.set(0, this.vrYaw + Math.PI - turned, 0); const off = this.v.copy(this.offset).applyQuaternion(rig.quaternion), back = first ? -EYE.z : P.fallen ? 7 : 5.6, up = first ? EYE.y : 2.9;
      const vs = this.ctx.settings.vr; if (first && xr.dashAdjust && this.phase !== 'intro') { vs.seat = clamp((vs.seat ?? 0) + xr.dashAdjust * 0.3 * dt, -0.35, 0.35); this.seatDirty = true; }
      rig.position.set(px - Math.sin(this.vrYaw) * back - off.x, eyeFloor + up + (first ? vs.seat ?? 0 : vs.height) - this.offset.y, pz - Math.cos(this.vrYaw) * back - off.z);
      hud.vrSeat = this.seat; xr.showHands = !first || !!this.start?.handsFree;
      xr.update(dt, false); engine.vignetteAmount = this.phase === 'play' ? this.ctx.settings.vr.vignette * clamp(sp01 * 0.5 + yawRate * 0.5, 0, 1) : 0;
    } else if (this.phase !== 'intro') {
      this.cameraSpeed = damp(this.cameraSpeed, sp01, 5, dt);
      this.camYaw = angleLerp(this.camYaw, yaw, 1 - Math.exp(-(first ? 16 : 6) * dt)); const fx = Math.sin(this.camYaw), fz = Math.cos(this.camYaw);
      if (first) me.seatDesktop(cam, this.camYaw, eyeFloor);
      else { const d = P.fallen ? 7 : 5.6 + this.cameraSpeed * 2.1; this.v.set(px - fx * d, eyeFloor + 2.3 + this.cameraSpeed * .65, pz - fz * d); this.camPos.x = this.v.x; this.camPos.z = this.v.z; this.camPos.y = P.fallen ? this.v.y : damp(this.camPos.y, this.v.y, 8, dt); cam.position.copy(this.camPos); cam.lookAt(px + fx * 10, eyeFloor + 1.1, pz + fz * 10); }
      const tf = engine.reducedMotion ? 66 : 62 + this.cameraSpeed * 18 + (P.boosting ? 7 : 0); if (!first && Math.abs(cam.fov - tf) > 0.1) { cam.fov = damp(cam.fov, tf, 4, dt); cam.updateProjectionMatrix(); }
    }
    me.updateImpact(dt);
    // light walls: one instanced slab per piece, in its owner's colour, sinking away as it expires
    if (sim.lightwalls) {
      if (!this.wallMesh) { const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0); this.wallMesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }), 420); this.wallMesh.frustumCulled = false; this.world.add(this.wallMesh); }
      const wm = this.wallMesh, n = Math.min(420, sim.walls.length);
      for (let i = 0; i < n; i++) { const w = sim.walls[i], dx = w.x1 - w.x0, dz = w.z1 - w.z0, len = Math.hypot(dx, dz), life = w.until - sim.time; this.s4.set(0.14, 1.5 * clamp(life / 0.6, 0, 1), len + 0.05); this.q4.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, Math.atan2(dx, dz)); this.v.set((w.x0 + w.x1) / 2, w.y, (w.z0 + w.z1) / 2); wm.setMatrixAt(i, this.m4.compose(this.v, this.q4, this.s4)); wm.setColorAt(i, this.col4.setHex(raceWallColor(w.owner, this.colors)).multiplyScalar(1.3)); }
      wm.count = n; wm.instanceMatrix.needsUpdate = true; if (wm.instanceColor) wm.instanceColor.needsUpdate = true;
    }
    // entering and leaving a bore gets its own cue, so the change in acoustics is heard as well as seen
    const inBore = inFeature(T, P.idx, 'tunnel');
    if (inBore !== this.inTunnel) { this.inTunnel = inBore; audio.sfx(inBore ? 'tunnelEnter' : 'tunnelExit'); }
    if (this.jet && this.flight && this.jetTrail && sim.jet?.target) {
      this.flight.update(sim.jet, dt);
      const { x, y, z } = this.jet.position;
      const heading = this.jet.rotation.y;
      const tailX = x - Math.sin(heading) * 3, tailZ = z - Math.cos(heading) * 3;
      if (this.jet.visible) this.jetTrail.push(tailX, y - .4, tailZ);
      else this.jetTrail.reset(tailX, y - .4, tailZ);
      this.jet.visible = this.jetTrail.mesh.visible = true;
    }
    this.lines.update(px, py, pz, yaw, P.speed, t, this.phase === 'play' && !engine.reducedMotion && !this.xr ? clamp((sp01 - 0.6) * 2, 0, 1) : 0);
    if (P.speed > 25) this.moved = true;
    if (this.phase === 'play') {
      const key = ctl(dev, 'E', 'B', xr.labels.ability); let tip: string | null = null;
      if (this.early) tip = sim.time < 4 ? 'GOAL: ' + this.goal().toUpperCase() : !this.moved ? ctl(dev, 'W throttle · A / D steer', 'RT throttle · LEFT STICK steer', 'ANY TRIGGER or GRIP throttle · EITHER STICK steers') : sim.time < 22 && this.tier.id === 2 ? ctl(dev, 'S + steer to DRIFT · SHIFT boost', 'LT + steer to DRIFT · A boost', xr.labels.move + ' BACK + steer to DRIFT · ' + xr.labels.surge + ' = SUPER SPEED') : null;
      // first sight of each thing on the road: say what it is, once or twice, as it comes up
      this.noteT -= dt; const ahead = (idx: number) => { let k = idx - P.idx; if (T.closed && k < -T.n / 2) k += T.n; return k * T.step; };
      const flag = (kind: 'slab' | 'jump' | 'panel' | 'hauler' | 'hazard' | 'pad' | 'slow' | 'gate', text: string) => { if (this.noteT > -3 || this.seen[kind] >= 2) return; this.seen[kind]++; this.note = text; this.noteT = 4.5; };
      for (const g of T.gaps) { const d = ahead(g.i0); if (d > 20 && d < 170) { flag('jump', 'ROAD OUT AHEAD · HOLD YOUR SPEED UP THE GOLD RAMP TO CLEAR THE GAP'); break; } }
      for (const q of sim.slabs) { const d = ahead(q.i0); if (q.state(sim.time) !== 'open' && d > 10 && d < 120) { flag('slab', 'AMBER OUTLINE = SLAB ABOUT TO FALL · USE THE OTHER HALF OF THE ROAD'); break; } }
      for (const q of sim.panels) { if (q instanceof CrumbleSlab) continue; const d = ahead(q.i0); if (d > 10 && d < 120) { flag('panel', 'STRIPED PANELS DROP OUT · SWITCH TO THE OTHER HALF WHEN THEY FLASH'); break; } }
      for (const h of sim.haulers) { const d = h.ahead(T, P.idx); if (d > 10 && d < 120) { flag('hauler', 'FREIGHTER AHEAD · HIT ITS GOLD TAIL RAMP TO LAUNCH OVER IT'); break; } }
      for (const h of sim.hazards) { const d = ahead(h.idx); if (d > 10 && d < 110) { flag('hazard', 'STEER AROUND RED PLATES TO KEEP YOUR SPEED'); break; } }
      for (const p of sim.pads) { const d = ahead(p.i0); if (d > 10 && d < 90) { flag('pad', 'GREEN ARROWS = SPEED STRIP · RIDE OVER THEM FOR FREE SPEED'); break; } }
      for (const g of sim.gates) { const d = ahead(g.idx); if (d > 10 && d < 110) { flag('gate', sim.vault ? 'BOOST THROUGH THE GOLD HOOP TO VAULT OVER HAZARDS' : 'GOLD HOOP = CHARGE GATE · RIDE THROUGH IT TO RECHARGE YOUR LIGHT WALL'); break; } }
      for (const z of sim.slows) { const d = ahead(z.i0); if (d > 10 && d < 120) { flag('slow', 'PURPLE HAZE = STORM CELL · IT CUTS YOUR SPEED UNTIL YOU ARE THROUGH'); break; } }
      if (this.noteT > 0) tip = this.note; for (const c of sim.crossings) { const d = ahead(c.idx); if (d > 4 && d < 150) { const eta = c.eta(sim.time), there = d / Math.max(10, P.speed); tip = eta === 0 ? 'TRAIN ON THE CROSSING · BRAKE' : `LEVEL CROSSING ${Math.round(d)} m · TRAIN IN ${eta.toFixed(1)}s · ${there < eta - 0.25 ? 'GO, YOU MAKE IT' : 'HOLD BACK, LET IT PASS'}`; break; } } if (sim.rout?.live && sim.rout.gap < 44 && !P.finished) tip = `ROAD FALLING AWAY BEHIND YOU · ${Math.max(0, Math.round(sim.rout.gap))} m · GO`; if (P.downT > 0) tip = `DEREZZED — RE-FORMING IN ${Math.ceil(P.downT)}`;
      if (sim.lightwalls) {
        // the light wall only matters with someone on your tail, so that is when it is offered
        let tail = false; for (const r of sim.racers) { if (r.isPlayer || r.out || r.downT > 0) continue; const back = (P.progress - r.progress) * T.step; if (back > 3 && back < 26 && Math.abs(r.d - P.d) < 6) { tail = true; break; } }
        if (P.wallT > 0) tip = 'LIGHT WALL ON — IT TRAILS BEHIND YOU'; else if (tail && P.wallCd <= 0 && (this.tier.id <= 12 || !this.walled)) tip = `RIVAL ON YOUR TAIL — PRESS ${key} TO DROP YOUR LIGHT WALL`;
        else if (!this.walled && !tip && sim.time > 5 && sim.time < 16) tip = `LIGHT WALL (${key}): LAYS A WALL BEHIND YOU FOR 2 SECONDS · A RIVAL THAT HITS IT IS DEREZZED`;
      }
      if (sim.discsOn && !tip && sim.time > 3 && this.discTip < 2) { const key = ctl(dev, 'Q', 'Y', `TAP ${xr.labels.menu}`); tip = `DISCS LIVE: ${key} — HURL A DISC AT THE RIDER AHEAD · THEIRS STALL YOU, SO STEER OUT OF THEIR LANE`; if (sim.time > 14) this.discTip = 2; }
      const boost = ctl(dev, 'SHIFT', 'A', xr.labels.surge);
      if (sim.overdriveUntil > sim.time) tip = `OVERDRIVE · HOLD ${boost} FOR FREE BOOST · ${Math.ceil(sim.overdriveUntil - sim.time)}s`;
      else if (sim.linkUntil > sim.time) tip = `VAULT ANOTHER GATE FOR OVERDRIVE · ${Math.ceil(sim.linkUntil - sim.time)}s`;
      else if (sim.vault && sim.time < 5 && this.moved) tip = `HOLD ${boost} THROUGH GOLD TO VAULT · LINK TWO FOR OVERDRIVE`;
      if (P.downT<=0 && P.vaultTime<=0 && !P.boosting && this.early && !sim.stats.breaches) {
        for (const f of sim.fields) {
          const dx=f.x-P.x, dz=f.z-P.z;
          if (dx*dx+dz*dz < 70*70 && dx*T.tx[P.idx]+dz*T.tz[P.idx]>5) {
            tip='HOLD '+boost+' THROUGH PINK FOR '+(sim.cfg.hazardMul<1 ? 'BONUS POINTS' : 'A PULSE');
            break;
          }
        }
      }
      hud.coach(P.fallen?.walk ? this.foot.hint(P.fallen, sim.racers.filter((r) => r !== P && !r.out && r.downT <= 0), dev) : P.fallen ? recoveryHint(P.fallen,this.ctx,dev) : sim.strafe && sim.strafe.t < sim.strafe.warn + sim.strafe.fire ? 'GUNSHIP · GET INTO THE DARK LANE' : tip);
    }
    if (sim.discsOn && this.xr) {
      const ready = !P.fallen && P.discCd <= 0 && P.downT <= 0 && P.stun <= .3 && !P.finished;
      this.handDisc.update(xr,sim.time,ready);
      const status = ready ? xr.discHeld ? 'RELEASE' : `TAP ${xr.labels.menu}` : P.discCd > 0 ? Math.ceil(P.discCd)+'s' : 'WAIT';
      hud.menuHint = `DISC ${status}   ·   HOLD ${xr.labels.menu} — MENU   ·   ${xr.labels.view} — VIEW`;
    }
    cam.getWorldPosition(this.v); cam.getWorldDirection(this.v2); audio.listener(this.v.x, this.v.y, this.v.z, this.v2.x, this.v2.y, this.v2.z);
    if (this.phase === 'play' || this.phase === 'countdown') audio.engineSet(this.phase === 'play' ? sp01 * 1.1 + 0.05 : 0.1, P.boosting, sp01);
    if (this.phase === 'play') audio.intensity = damp(audio.intensity, clamp(0.6 + sp01 * 0.25 + (P.lap >= sim.totalLaps() - 1 ? 0.15 : 0), 0, 1), 2, dt);
    const laps = sim.totalLaps(), solo = this.format === 'timetrial' || this.format === 'gauntlet', active = sim.racers.filter((r) => !r.out).length;
    const tgt = sim.racers[0]; const data: Record<string, any> = { contract: this.contractRun.update(this.sim.stats), tier: this.tier, incoming: this.alarm.line, speed: P.speed, boost: P.boost, boosting: P.boosting, drift: P.drifting, draft: P.draft, pulse: sim.lightwalls ? P.wallCd : P.pulseCd, abilityName: sim.lightwalls ? 'LIGHT WALL' : 'PULSE', abilityKey: ctl(dev, 'E', 'B', xr.labels.ability), wallOn: sim.lightwalls ? P.wallT : 0, wallLay: WALL_LAY, wallMax: sim.lightwalls ? WALL_COOLDOWN : 0, takedowns: this.kills, place: P.place, field: active, active, solo, time: sim.time, best: sim.stats.bestLap, par: this.format === 'timetrial' ? sim.parTime : 0, score: (sim.stats.arches ?? 0)*80 + sim.stats.cleanSections*60 + sim.stats.overtakes*90 + (sim.stats.breaches ?? 0)*100 + Math.round(sim.stats.driftMeters*.8) + (sim.stats.takedowns ?? 0)*220, format: FORMAT_LABEL[this.format], storm: this.storm,
      lapLabel: T.closed ? `LAP ${clamp(P.lap + 1, 1, laps)}/${laps}` : `${Math.round((P.idx / T.n) * 100)}%`, radar: this.radarFn ??= () => { const sim = this.sim, T = sim.track; return { kind: 'track', threat: this.alarm.threat, fields:this.sim.fields, pts: this.radarPts, closed: T.closed, extent: this.ext.r, cx: this.ext.cx, cz: this.ext.cz, hazards: sim.hazards, discs: sim.discsOn ? sim.flying.map((d) => ({ x: d.x, z: d.z, mine: d.owner === sim.player.id, atMe: d.target === sim.player.id })) : null, walls: raceWallMarkers(sim.walls, this.colors), racers: sim.racers.map((r, i) => ({ x: r.x, z: r.z, h: r.h, color: css(this.colors[i]), player: r.isPlayer, out: r.out || r.downT > 0 })) }; } };
    if (sim.clock < Infinity) { data.clock = sim.clock; const n = Math.ceil(sim.clock); if (this.phase === 'play' && n <= 5 && n !== this.tick) audio.sfx('warn'); if (n !== this.tick && n === 5) speak(audio, 'clockLow'); this.tick = n; }
    if (this.phase === 'play' && active > 1 && !solo) { if (P.place > 1 && this.lead > 4) speak(audio, 'leadLost'); this.lead = P.place === 1 ? this.lead + dt : 0; }
    this.wind?.(dt, t, sim.gust, P);
    if (this.format === 'gauntlet') data.integrity = P.integrity; if (this.format === 'elimination' && this.phase === 'play') data.elim = sim.elimT; if (this.format === 'pursuit' && !tgt.out) data.gap = Math.max(0, Math.round((tgt.progress - P.progress) * T.step));
    hud.update(data); hud.drawVR(dt); this.viewDiscs(dt, t); this.applyKillCam(dt);
  }
  private radarFn: (() => any) | null = null; private ambient!: Ambient; private wonder!: Wonder;
  // ---------------------------------------------------------------- race discs (view)
  private discBatch?: ReturnType<typeof flightDiscs>;
  private discReadyShown = true; private discTip = 0; private alarm = new DiscAlarm(this.ctx);
  private viewDiscs(dt: number, t: number) {
    const sim = this.sim;
    if (!this.discBatch) return;
    this.discBatch.begin();
    for (const d of sim.flying) {
      const color = d.owner === sim.player.id ? this.colors[d.owner-1] : 0xff2a14;
      const y = d.y;
      this.discBatch.add(d.x,y,d.z,t+d.id,color);
      if (Math.random() < dt*30) this.ctx.vfx.sparks(d.x,y,d.z,color,1,2,.25,undefined,0,.35);
    }
    this.discBatch.end();
    // 🚨 a rival's disc coming for the player, or a rival lining one up
    const P = sim.player, step = sim.track.step;
    if (this.phase === 'play' && !P.fallen && P.downT <= 0) {
      const inbound = sim.flying.flatMap((d): DiscThreat[] => { const dist = (P.progress - d.p) * step; return d.target === P.id && dist > -2 ? [{ x: d.x, y: d.y, z: d.z, dist, eta: dist / Math.max(6, d.v - P.speed), aiming: false }] : []; });
      const lining = sim.racers.flatMap((r): DiscThreat[] => (r.aimT ? [{ x: r.x, y: r.y + 1, z: r.z, dist: Math.hypot(r.x - P.x, r.z - P.z), eta: Infinity, aiming: true }] : []));
      const line = this.alarm.update(dt, [...inbound, ...lining], { x: P.x, y: P.y, z: P.z, h: P.h }, 'CHANGE LANES', sim.discGuard); if (line) this.ctx.hud.coach(line);
    } else this.alarm.clear();
    if (P.discCd <= 0 && !this.discReadyShown && this.phase === 'play') { this.discReadyShown = true; this.ctx.hud.toast('DISC READY', 'good'); } if (P.discCd > 0) this.discReadyShown = false;
  }
  dispose() { this.ctx.xr.discGesture = false; this.handDisc.dispose(); const { audio, engine } = this.ctx; if (this.seatDirty) this.ctx.store.save(); engine.fadeTo(0); this.ctx.xr.showHands = true; this.ctx.hud.vrSeat = null; audio.engine(false); audio.hums([]); engine.vignetteAmount = 0; engine.camera.fov = 62; engine.camera.updateProjectionMatrix(); this.world.remove(this.ctx.vfx.group); }
}
