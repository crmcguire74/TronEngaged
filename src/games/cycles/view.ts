import { Actor, type Gesture } from '../../engine/acting';
import { bladeCluster, cockpitKit, dashSkin, GAUGE_X, hasKit } from './cockpitKit';
import type { FallenRider } from './recovery';
import { hatch, fracture } from './cockpitFx';
import { binnacle, equipArmor, turbine, tailKit, consoleFrame, bracer } from '../../engine/regalia';
import * as THREE from 'three';
import type { Ctx } from '../../app/context';
import type { Instance } from '../../engine/assets';
import { tuneEmissive } from '../../engine/assets';
import { TONE } from '../../engine/env';
import { angleLerp, clamp, damp, smooth } from '../../engine/math';
import { revealMaterials } from '../discs/session';
import { cosmetic } from '../../progression/rewards';
import { GloveHand } from '../../engine/hands';
import { coachwork } from '../../engine/finish';
import { HoloGauge, holoFrame } from './holo';

export const CYCLE_COLORS: Record<string, number> = { monolith: 0xff9a2e, blade: 0x4fe3ff, azure: 0x4fe3ff, ember: 0xff5a36, jade: 0x45ff9a, violet: 0xb56bff, wraith: 0xffd23c, bulwark: 0xff4fa0, argon: 0x5affd8, moto: 0xff8a3c, agile: 0xc8ff3c, flynn: 0xff2f4f, halberd: 0xff8a2c, solstice: 0xffe08a, chronos: 0xffb04a, carousel: 0xff4fa0 };
/** Every rival model, in the order riders are assigned them. */
export const RIVAL_MODELS = ['ember', 'monolith', 'wraith', 'jade', 'bulwark', 'violet', 'argon', 'moto', 'agile', 'flynn'];
export const css = (c: number) => '#' + c.toString(16).padStart(6, '0');
export const playerTrail = (ctx: Ctx) => cosmetic('trail:' + ctx.settings.trail)?.color ?? 0x4fe3ff;
/**
 * Supplied models arrive at their own scale, facing and origin. `s` is a uniform scale, `y` lifts the model so the
 * tyres sit on the floor (applied before the scale), `turn` faces it down +Z, and `x` / `z` recentre a model whose
 * origin is not under the machine. Everything is measured from the file's bounding box.
 */
const FIT: Record<string, { s: number; y: number; turn: number; x?: number; z?: number }> = {
  wraith: { s: 2.9, y: 0.196, turn: Math.PI },
  // TRON: Uprising ArgonCity cycle: already in metres and already nose-down -Z, so only a half-turn is needed
  argon: { s: 1.06, y: 0, turn: Math.PI },
  // Moto de Tron: eleven metres long down +X, origin off to one side and a metre above the floor
  moto: { s: 0.31, y: -0.05, turn: Math.PI / 2, x: 0, z: -0.3 },
  // TE:BG Agile and Flynn's: both already sit on the floor and are centred, they just arrive very small
  agile: { s: 10.4, y: 0, turn: Math.PI },
  flynn: { s: 8.97, y: 0, turn: Math.PI },
};
/** Where the seated rider sits on a machine whose seat differs from the supplied models' (metres, machine space). */
const SEAT: Record<string, [number, number, number]> = { blade: [0, -0.11, -0.16], ember: [0, 0.1, -0.3], moto: [0, 0.1, -0.55], monolith: [0, 0.18, 0.18], halberd: [0, 0.03, -0.24], solstice: [0, -0.08, -0.05], chronos: [0, 0.04, -0.2], carousel: [0, -0.05, -0.2] };
/** Rider for each machine. The one-wheel 'bulwark' is a sealed pod and runs without a visible rider. */
const RIDER: Record<string, string> = { monolith: 'char:crimson', blade: 'char:azure', azure: 'char:azure', violet: 'char:cobalt', jade: 'char:ivory', ember: 'char:crimson', wraith: 'char:cobalt', argon: 'char:ivory', moto: 'char:crimson', agile: 'char:ivory', flynn: 'char:cobalt', halberd: 'char:crimson', solstice: 'char:ivory', chronos: 'char:crimson', carousel: 'char:cobalt' };
// rivals bring their light copies (machine and rider); the player's own machine never needs one
export const cycleAssets = (models: string[], skin: string) => [...new Set(models.flatMap((m, i) => ['cycle:' + m, RIDER[m], ...(i > 0 ? ['lod:' + m, RIDER[m] && 'lod' + RIDER[m], RIDER[m] && 'lod2' + RIDER[m]] : [])]).concat(['char:' + skin, COCKPIT, 'hands']).filter((k): k is string => !!k && (!k.startsWith('lod:') || LOD_MODELS.has(k.slice(4)))))];
const LOD_MODELS = new Set(['ember', 'jade', 'wraith', 'argon', 'moto', 'agile', 'flynn', 'azure', 'violet', 'monolith', 'halberd', 'solstice', 'chronos', 'carousel']);
/** The cockpit model the first-person view is built from (scripts/blender/build_cockpit_v5.py). */
const COCKPIT = 'cockpit5';
/** Rider eye point relative to the cycle origin (metres): x right-handed, y up, z forward. */
export const EYE = { y: 1.27, z: -0.2 };
/**
 * Where each cockpit model puts the inboard and outboard end of a grip, in cockpit space (glTF: x right, y up,
 * z forward). The gloved hands and forearms are placed from these, so a new cockpit only needs a row here.
 */
const GRIPS: Record<string, { a: [number, number, number]; b: [number, number, number]; elbow: [number, number, number] }> = {
  cockpit2: { a: [0.3, 0.99, 0.42], b: [0.39, 0.985, 0.36], elbow: [0.27, 0.9, -0.08] },
  cockpit3: { a: [0.3, 0.99, 0.42], b: [0.39, 0.985, 0.36], elbow: [0.27, 0.9, -0.08] },
  cockpit4: { a: [0.395, 0.988, 0.352], b: [0.452, 0.978, 0.268], elbow: [0.33, 0.9, -0.1] },
  cockpit5: { a: [0.38, 0.97, 0.36], b: [0.44, 0.96, 0.27], elbow: [0.3, 0.86, -0.14] },
};
const WHITE = new THREE.Color(1, 1, 1);
/**
 * How hard the cockpit's neon inlays burn. Held well below 1 on purpose: with bloom on, anything near 2 turns every
 * trim band into a white slab and the bodywork behind it into grey haze. Under 1 the bands keep their colour, read
 * as thin lit lines, and the gloss black around them stays black.
 */
const TRIM_EMISSIVE = 0.9;
/** A headset draws every machine twice, and the whole grid lines up inside 30 m: rivals go to their light copies at half the distance. */
const XR_NEAR = 0.52;
/** Seconds between dial redraws in a headset. The two dials take turns. */ const GAUGE_XR = 0.09;
// clearcoatRoughness is deliberately not mirror-sharp: at 0.03 a single point light makes a pinpoint highlight that
// bloom then blows into a white disc sitting over the instruments. Spreading it keeps the sheen and loses the blob.
// Plain standard material, not physical clearcoat: the cockpit fills most of the view in a headset, and a clearcoat
// layer is a second full lighting pass on every one of those pixels, per eye. Low roughness gives the same gloss.
const BLACK_GLASS = () => new THREE.MeshStandardMaterial({ name: 'Body', color: 0x010102, metalness: 0.2, roughness: 0.16, envMapIntensity: 1.0 });
const ARM = 0.44, CANOPY_OPEN = -1.25, UP = new THREE.Vector3(0, 1, 0), LAMP_DIM = new THREE.Color();

/** Shared uniforms for an ignition sweep: world-space origin and the radius the solid machine has reached. */
export interface BuildUniforms { uBO: { value: THREE.Vector3 }; uBR: { value: number }; uBW: { value: number }; /** Brightness of the sweep. */ uBK: { value: number } }
/** Ignition timing: light guides draw for GUIDE_DUR, the build front sweeps the machine over BUILD_DUR. */
const BUILD_DUR = 2.2, GUIDE_DUR = 0.55;
/** Radius large enough that nothing is ever outside it: the machine is simply whole. */
const BUILT = 1e4;
/**
 * Ignition: the machine assembles outward from the rider's hands in three bands that travel together.
 *   1. a thin hot leading edge, where light first touches each surface
 *   2. behind it, 0.9 m of contour lattice: the surface drawn only as lines of light (world-space contours, anti-aliased
 *      with screen derivatives so they stay one to two pixels wide at any distance, from a headset seat or 15 m off)
 *   3. behind that, solid panels, with a seam of light that fades as the solid catches up
 * Chained onto whatever the material already does, and compiled into its shader once, so it costs nothing when idle.
 */
export function buildMaterials(root: THREE.Object3D, u: BuildUniforms, color: number) {
  const glow = { value: new THREE.Color(color).multiplyScalar(1.2) };
  root.traverse((o: any) => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m || m.userData.build) continue; m.userData.build = true;
      const prev = m.onBeforeCompile, prevKey = prev && m.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : null;
      m.onBeforeCompile = (sh: any, r: any) => {
        prev?.call(m, sh, r); sh.uniforms.uBO = u.uBO; sh.uniforms.uBR = u.uBR; sh.uniforms.uBW = u.uBW; sh.uniforms.uBK = u.uBK; sh.uniforms.uBG = glow;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBW;').replace('#include <project_vertex>', '#include <project_vertex>\nvBW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBW; uniform vec3 uBO, uBG; uniform float uBR, uBW, uBK;').replace('#include <dithering_fragment>',
          `float bd = distance(vBW, uBO) - uBR;
          if (bd > 0.05) discard;
          if (bd > 0.0) gl_FragColor = vec4(uBG * 3.2 * uBK, 1.0);
          else if (bd > -uBW) {
            vec3 q = vBW * 7.0, dd = 0.5 - abs(fract(q) - 0.5), fw = max(fwidth(q), vec3(1e-4));
            vec3 ln = 1.0 - smoothstep(fw * 0.6, fw * 1.7, dd); float l = max(max(ln.x, ln.y), ln.z);
            if (l < 0.3) discard;
            gl_FragColor = vec4(uBG * uBK * (2.6 - 1.4 * (-bd / uBW)) * l, 1.0);
          } else gl_FragColor.rgb += uBG * uBK * smoothstep(0.4, 0.0, -bd - uBW) * 1.8;
          #include <dithering_fragment>`);
      };
      m.customProgramCacheKey = () => (prevKey ? prevKey() + '+' : '') + 'build'; m.needsUpdate = true;
    }
  });
}
/** The ignition baton: a short black grip with lit ends and a core line, carried in the hand before the machine exists. */
export function baton(color: number): THREE.Group {
  const g = new THREE.Group(), lit = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.6) }), dark = new THREE.MeshStandardMaterial({ color: 0x050608, metalness: 0.6, roughness: 0.3 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.3, 12), dark); g.add(body);
  for (const y of [-0.15, 0.15]) { const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.024, 12), lit); cap.position.y = y; g.add(cap); }
  for (const a of [0, Math.PI]) { const line = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.24, 0.004), lit); line.position.set(Math.sin(a) * 0.0195, 0, Math.cos(a) * 0.0195); g.add(line); }
  g.traverse((o: any) => { if (o.isMesh) o.castShadow = false; }); return g;
}

/** A cycle with its rider: supplied vehicle model, materialise effect, wheel/drive animation and cosmetic lean. */
export class CycleView {
  readonly root = new THREE.Group(); readonly body = new THREE.Group(); readonly reveal = { value: 50 }; private inst: Instance; private rider: Instance | null = null; lean = 0; private yaw = 0; glow: THREE.Mesh; private cockpit: THREE.Object3D | null = null; private fp = false; private wheels: { o: THREE.Object3D; r: number }[] = []; private lastX = 0; private lastZ = 0; private placed = false; private trims: THREE.MeshStandardMaterial[] = []; private fireT = 0; private power = { value: 1 }; private riderKey = ''; private walker: Instance | null = null; private walkReveal = { value: -1 }; private walkT = 0; private wFrom = new THREE.Vector3(); private wTo = new THREE.Vector3();
  private riderDetail?: (distance:number,scale:number)=>void;
  /** The same switch for the rider on foot: running to the machine, or thrown from it. */ private footDetail?: (distance:number,scale:number)=>void;
  private stepFoot(o: THREE.Object3D) { const v = o.getWorldPosition(this.tv), e = this.ctx.engine; this.footDetail?.(v.distanceTo(e.viewPos), e.lodScale * (this.ctx.xr.presenting ? XR_NEAR : 1)); }
  private cockpitBuildRadius = { value: BUILT };
  private yoke: THREE.Object3D | null = null; private canopy: THREE.Object3D | null = null; private canopyK = 0; private canopyTarget = 0; private sealAt = -9; private canopyMoving = false; private lamps: THREE.MeshBasicMaterial[] = []; private lampCol = new THREE.Color();
  private gauges: HoloGauge[] = []; private gaugeT = 0; private gaugeNext = 0; private dialV = [0, 0]; private rings: THREE.Object3D[] = [];
  /** Distance LOD: a geometry-only low-detail copy sharing this machine's materials, and the rider dropped when far. */
  private lod: Instance | null = null; private lodOn = false; private riderFar = false; private riderWanted = true; /** a far rival's much lighter rider, swapped in past 42 m at full quality */ private riderLo: Instance | null = null; private riderLoOn = false;
  /** Ignition sweep state (see buildMaterials). `built` turns true when the machine is whole. */
  readonly buildU: BuildUniforms = { uBO: { value: new THREE.Vector3() }, uBR: { value: BUILT }, uBW: { value: 0.9 }, uBK: { value: 1 } }; private buildT = -1; built = true; private batonObj: THREE.Object3D | null = null;
  /** The machine's own bounds (root space), for the light guides and for how far the build front must travel. */ private box = new THREE.Box3(); private buildMax = 4;
  private guides: { mesh: THREE.Mesh; count: number; delay: number }[] = []; private guideMat: THREE.MeshBasicMaterial | null = null; private leapT = -1;
  private gloves: { g: GloveHand; pivot: THREE.Group; wrist: THREE.Object3D; arm: THREE.Mesh; axis: THREE.Vector3; elbow: THREE.Vector3; side: number }[] = []; private steerV = 0; private yokeY = 0; private throttleV = 0; private brakeV = 0; private tv = new THREE.Vector3(); private tv2 = new THREE.Vector3();
  /** False while the rider is still on foot during the start sequence. */ mounted = true;
  /** Before the start: engine idling, canopy open where the model has one. */ parked = false;
  constructor(private ctx: Ctx, private model: string, readonly color: number, riderKey?: string) {
    this.inst = ctx.assets.instance('cycle:' + model, { cloneMaterials: true }); tuneEmissive(this.inst.root, 1.5);
    // generated cycles: light lines take the rider's colour (unlit, so they read without bloom) and wheels are spun in code
    this.inst.root.traverse((o: any) => {
      if (o.isMesh && o.material?.name === 'Trim') { o.userData.matName = 'Trim'; o.material = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.5) }); }
      if (o.name.startsWith('Wheel') && o.userData.radius) this.wheels.push({ o, r: o.userData.radius });
    });
    if (!this.inst.missing && !FIT[model]) cleanLines(this.inst.root, color, this.power);
    if (model === 'blade') this.inst.root.add(turbine(color));
    const fit = FIT[model];
    if (fit && !this.inst.missing) {
      const r = this.inst.root; r.scale.setScalar(fit.s); r.rotation.y = fit.turn;
      // the offsets are in the model's own units, so they are applied inside the scaled frame
      r.position.set((fit.x ?? 0) * fit.s, fit.y * fit.s, (fit.z ?? 0) * fit.s);
      accentTint(r, color);
    }
    if (!this.inst.missing) {
      if (model !== 'blade') tailKit(this.inst.root,color);
      if (!FIT[model]) coachwork(this.inst.root, new THREE.Color(color), 1, .58, (color % 97) / 97);
      revealMaterials(this.inst.root, this.reveal, new THREE.Color(color).multiplyScalar(.9), .34);
    }
    this.body.add(this.inst.root); this.inst.play('Drive', 0);
    // rivals get a low-detail copy for distance; it reuses the processed materials above, so it costs no extra shaders
    if (!riderKey && !this.inst.missing && ctx.assets.has('lod:' + model)) {
      const mats = new Map<string, THREE.Material>(); this.inst.root.traverse((o: any) => { if (o.isMesh) mats.set(o.userData.matName ?? o.material.name, o.material); });
      const l = (this.lod = ctx.assets.instance('lod:' + model)); l.root.traverse((o: any) => { if (o.isMesh) { const m = mats.get(o.material?.name); if (m) o.material = m; } });
      l.root.position.copy(this.inst.root.position); l.root.rotation.copy(this.inst.root.rotation); l.root.scale.copy(this.inst.root.scale); l.root.visible = false; l.play('Drive', 0); this.body.add(l.root);
    }
    const rk = riderKey ?? RIDER[model];
    // a seated rider is posed once and never animated again, so a far copy costs nothing but its own draw
    const seat = (key: string) => { const r = ctx.assets.instance(key, { cloneMaterials: true }); if (!key.startsWith('lod2')) equipArmor(r.root, color, "rider", key==="char:ivory"); revealMaterials(r.root, this.reveal, new THREE.Color(color), riderKey ? .22 : .44); r.play(this.inst.actions.CanopyClose ? 'RideClosed' : 'Ride', 0); if (SEAT[model]) r.root.position.set(...SEAT[model]); else if (this.inst.actions.CanopyClose) r.root.position.set(0, -0.12, -0.21); /* seated inside the canopy line */ r.mixer?.update(0.3); for (const n of ['PropDiscMesh', 'PropShieldMesh']) { const o = r.root.getObjectByName(n); if (o) o.visible = false; } this.body.add(r.root); return r; };
    if (rk && ctx.assets.has(rk)) { this.riderKey = rk; this.rider = seat(rk); if (!riderKey) this.riderDetail = ctx.assets.detailFor(this.rider.root,rk); if (!riderKey && ctx.assets.has('lod2' + rk)) { this.riderLo = seat('lod2' + rk); this.riderLo.root.visible = false; } }
    // rivals read against a dark machine through a fresnel rim in their colour, computed in the rider's own shader: the
    // old back-face outline was a second skinned copy of every body, which doubled the riders' cost
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 4.6), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, map: glowTex() })); this.glow.rotation.x = -Math.PI / 2; this.glow.position.y = 0.03;
    this.root.add(this.body, this.glow);
    buildMaterials(this.inst.root, this.buildU, color); if (this.lod) buildMaterials(this.lod.root, this.buildU, color);
    this.root.updateMatrixWorld(true); this.box.setFromObject(this.inst.root); if (this.box.isEmpty() || this.inst.missing) this.box.set(new THREE.Vector3(-0.5, 0, -1.3), new THREE.Vector3(0.5, 1.2, 1.3));
  }
  /** Hides the machine until ignition (the rider is on foot with a baton). */
  unbuilt() { this.built = false; this.buildT = -1; this.buildU.uBR.value = -1; this.glow.visible = false; }
  /** Fires the build sweep from a world point (the rider's hands, or the headset's throwing hand). */
  ignite(from?: THREE.Vector3) {
    if (this.buildT >= 0 || this.built) return; this.buildT = 0; this.buildU.uBR.value = -1;
    const o = this.buildU.uBO.value.copy(from ?? this.root.localToWorld(this.tv.set(0, 0.98, 0.32)));
    // the front has to travel from the hands to the far corner of the machine, plus the lattice band behind it
    const local = this.root.worldToLocal(this.tv2.copy(o)); let far = 0; for (const x of [this.box.min.x, this.box.max.x]) for (const y of [this.box.min.y, this.box.max.y]) for (const z of [this.box.min.z, this.box.max.z]) far = Math.max(far, local.distanceTo(this.tv.set(x, y, z)));
    this.buildMax = far + this.buildU.uBW.value + 0.1;
    const { vfx, audio, xr } = this.ctx;
    if (!xr.presenting || !this.fp) {
      this.makeGuides(local);
      vfx.ring(o.x, o.y, o.z, this.color, 0.05, 1.6, 0.4);
      vfx.sparks(o.x, o.y, o.z, this.color, 24, 3.5, 0.45, undefined, 0, 0.4);
    }
    const at = this.fp ? undefined : { x: o.x, y: o.y, z: o.z }; audio.sfx('spawn', at); audio.sfx('power', at); this.batonObj?.removeFromParent(); this.batonObj = null;
  }
  /**
   * Light guides: before any surface forms, lines of light shoot out of the baton and draw the machine's skeleton - its
   * spine forward to the nose and back to the tail, and both wheel rings - so the build reads as the machine being
   * drawn around the rider, not appearing beside them. Sized from the machine's own bounds, so any model gets them.
   */
  private makeGuides(o: THREE.Vector3) {
    this.clearGuides(); const b = this.box, mat = (this.guideMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(this.color).multiplyScalar(2.4), transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending }));
    const r = THREE.MathUtils.clamp((b.max.y - b.min.y) * 0.46, 0.32, 0.72), wf = new THREE.Vector3(0, b.min.y + r, b.max.z - r), wr = new THREE.Vector3(0, b.min.y + r, b.min.z + r);
    const top = b.min.y + (b.max.y - b.min.y) * 0.78, V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const add = (curve: THREE.Curve<THREE.Vector3>, segs: number, delay: number, closed = false) => {
      const g = new THREE.TubeGeometry(curve, segs, 0.017, 6, closed); g.setDrawRange(0, 0); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 3; this.root.add(m);
      this.guides.push({ mesh: m, count: g.index!.count, delay });
    };
    add(new THREE.CatmullRomCurve3([o.clone(), V(0, Math.max(top, o.y), (o.z + b.max.z) / 2), V(0, top * 0.82, b.max.z)]), 40, 0);
    add(new THREE.CatmullRomCurve3([o.clone(), V(0, Math.max(top, o.y) + 0.05, (o.z + b.min.z) / 2), V(0, top * 0.9, b.min.z)]), 40, 0.05);
    for (const [c, d] of [[wf, 0.18], [wr, 0.24]] as const) { const pts: THREE.Vector3[] = []; for (let i = 0; i <= 48; i++) { const a = (i / 48) * Math.PI * 2; pts.push(V(0, c.y + Math.cos(a) * r, c.z + Math.sin(a) * r)); } add(new THREE.CatmullRomCurve3(pts, true), 64, d, true); }
    // keel: under the machine, wheel to wheel
    add(new THREE.LineCurve3(V(0, b.min.y + 0.12, wr.z), V(0, b.min.y + 0.12, wf.z)), 24, 0.3);
  }
  private clearGuides() { for (const g of this.guides) { this.root.remove(g.mesh); g.mesh.geometry.dispose(); } this.guides = []; this.guideMat?.dispose(); this.guideMat = null; }
  private stepBuild(dt: number) {
    if (this.buildT < 0) return; this.buildT += dt; const t = this.buildT;
    for (const g of this.guides) { const k = THREE.MathUtils.clamp((t - g.delay) / GUIDE_DUR, 0, 1), e = 1 - Math.pow(1 - k, 2); g.mesh.geometry.setDrawRange(0, Math.floor((g.count * e) / 6) * 6); }
    if (this.guideMat) this.guideMat.opacity = 1 - THREE.MathUtils.clamp((t - BUILD_DUR * 0.75) / (BUILD_DUR * 0.25), 0, 1);
    // the surface front leaves the hands once the guides are under way, and sweeps steadily (ease in and out)
    const u = THREE.MathUtils.clamp((t - 0.25) / (BUILD_DUR - 0.25), 0, 1); this.buildU.uBR.value = u * u * (3 - 2 * u) * this.buildMax - 0.05;
    this.glow.visible = !this.fp && u > 0.6;
    if (t >= BUILD_DUR) { this.buildT = -1; this.built = true; this.buildU.uBR.value = BUILT; this.glow.visible = !this.fp; this.clearGuides(); }
  }
  /** 0..1 progress of the build, or 1 when whole. */
  get buildProgress() { return this.built ? 1 : this.buildT < 0 ? 0 : Math.min(1, this.buildT / BUILD_DUR); }
  /** Puts a baton in a hand (a bone of the walker, or a tracked glove in a headset). */
  holdBaton(parent: THREE.Object3D, worldScale = 1) { const b = baton(this.color); b.scale.setScalar(1 / worldScale); parent.add(b); this.batonObj = b; return b; }
  setRiderVisible(v: boolean) { this.riderWanted = v; this.syncRider(); }
  private syncRider() { const on = this.riderWanted && !this.fp && this.mounted && !this.riderFar; if (this.rider) this.rider.root.visible = on && !this.riderLoOn; if (this.riderLo) this.riderLo.root.visible = on && this.riderLoOn; }
  private recovery?: Instance; /** the player is looking out of the walker's own eyes */ hideWalker = false;
  /** The rig and the swept hit test follow the same simulation position. */
  recover(f:FallenRider|undefined, dt:number) {
    if (!f) {
      if (this.recovery && !this.mounted) {
        this.recovery.root.visible=false;
        this.mounted=true;
        this.syncRider();
      }
      return;
    }
    if (!this.riderKey) return;
    if (!this.recovery) {
      const w=this.recovery=this.ctx.assets.instance(this.riderKey,{cloneMaterials:true});
      equipArmor(w.root,this.color,'rider',this.riderKey==='char:ivory');
      for (const name of ['PropDiscMesh','PropShieldMesh']) {
        const prop=w.root.getObjectByName(name);
        if (prop) prop.visible=false;
      }
      if (this.riderDetail) this.footDetail=this.ctx.assets.detailFor(w.root,this.riderKey);
      this.root.add(w.root);
    }
    this.stepFoot(this.recovery.root);
    this.mounted=false;
    this.syncRider();
    const w=this.recovery, t=f.age;
    this.root.worldToLocal(w.root.position.set(f.x,f.y,f.z));
    if (f.walk) {
      // free to run: the body goes where the simulation puts it, facing the way it moves, rolling head over heels in a dodge
      const g = f.walk, u = clamp(t / .62, 0, 1), roll = f.flip > 0 && !this.ctx.engine.reducedMotion ? 2 * Math.PI * smooth(f.flip) : 0, face = g.face - this.root.rotation.y, up = clamp((t - .74) / .52, 0, 1);
      w.root.visible = !this.hideWalker; w.root.rotation.set(roll, face, 0, 'YXZ'); w.root.position.y += g.lift + .9 * (1 - Math.cos(roll)); w.root.position.x -= .9 * Math.sin(roll) * Math.sin(face); w.root.position.z -= .9 * Math.sin(roll) * Math.cos(face);
      if (t < 1.26 && w.actions.HitFall) { if (w.current !== 'HitFall') w.play('HitFall', 0, true); const fall = w.actions.HitFall; fall.paused = true; fall.time = fall.getClip().duration * .94 * Math.min(u, 1 - smooth(up)); }
      else if (f.mount > 0 || f.flip > 0) { if (w.current !== 'Jump') w.play('Jump', .08, true); }
      else { const gait = g.moving ? w.actions.Run ? 'Run' : 'Walk' : 'Idle'; w.play(gait, .14); const act = w.actions[gait]; if (act) act.timeScale = g.moving ? clamp(Math.hypot(g.vx, g.vz) / 6, .7, 1.7) : 1; }
      w.mixer?.update(dt); return;
    }
    // Avoid bringing the returning rider through the headset's eye position.
    w.root.visible=!this.fp || w.root.position.lengthSq()>1;
    const u=clamp(t/.62,0,1), mount=f.mount;
    const turn=Math.atan2(-w.root.position.x,-w.root.position.z);
    const yaw=(turn+(f.away ? Math.PI : 0))*smooth((t-.8)/.48)*(1-smooth(mount));
    const arc=4*f.flip*(1-f.flip);
    const roll=this.ctx.engine.reducedMotion ? 0 : 2*Math.PI*smooth(f.flip);
    w.root.rotation.set(roll,yaw,0,'YXZ');
    // Rotate around the hips, keeping the centre of mass on a ballistic arc.
    w.root.position.y+=1.85*arc+.9*(1-Math.cos(roll));
    w.root.position.x-=.9*Math.sin(roll)*Math.sin(yaw);
    w.root.position.z-=.9*Math.sin(roll)*Math.cos(yaw);
    if (!this.ctx.engine.reducedMotion) w.root.position.y+=.8*4*u*(1-u)+.36*Math.sin(mount*Math.PI);
    if (t<1.26 && w.actions.HitFall) {
      if (w.current!=='HitFall') w.play('HitFall',0,true);
      const fall=w.actions.HitFall;
      fall.paused=true;
      fall.time=fall.getClip().duration*.94*Math.min(u,1-smooth((t-.74)/.52));
    } else if (mount>0 || f.flip>0) {
      if (w.current!=='Jump') w.play('Jump',.1,true);
    } else {
      w.play(f.running && w.actions.Run ? 'Run' : 'Walk',.12);
    }
    w.mixer?.update(dt);
  }

  /** Start sequence: the rider begins on foot, ahead of and beside the machine (call after the machine is posed). */
  dismount(side: number) {
    if (!this.rider || !this.riderKey || this.walker) return; this.mounted = false; this.syncRider();
    const w = (this.walker = this.ctx.assets.instance(this.riderKey, { cloneMaterials: true })); equipArmor(w.root,this.color,"rider",this.riderKey==="char:ivory"); revealMaterials(w.root, this.walkReveal, new THREE.Color(this.color));
    for (const n of ['PropDiscMesh', 'PropShieldMesh']) { const o = w.root.getObjectByName(n); if (o) o.visible = false; }
    if (this.riderDetail) this.footDetail = this.ctx.assets.detailFor(w.root, this.riderKey);
    const p = this.root.position, fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), lx = fz * side, lz = -fx * side;
    // the rider jogs onto the empty mark where the machine will form, baton in hand
    this.wFrom.set(p.x + lx * 4.6 + fx * 1.2, p.y, p.z + lz * 4.6 + fz * 1.2); this.wTo.set(p.x, p.y, p.z);
    w.root.position.copy(this.wFrom); w.root.rotation.y = Math.atan2(this.wTo.x - this.wFrom.x, this.wTo.z - this.wFrom.z); w.play('Idle', 0); this.root.parent?.add(w.root);
    const hand = w.root.getObjectByName('RightHand'); if (hand) { w.root.updateMatrixWorld(true); const b = this.holdBaton(hand, hand.getWorldScale(this.tv).x || 1); b.rotation.set(0, 0, Math.PI / 2); b.position.set(0, 0.08 / (hand.getWorldScale(this.tv).x || 1), 0); }
    this.unbuilt();
  }
  /** Advances the walk to the machine (k: 0..1). Returns true on the frame the rider mounts. */
  walk(k: number, dt: number): boolean {
    const w = this.walker; if (!w || this.mounted) return false; if (!w.root.parent) this.root.parent?.add(w.root); this.stepFoot(w.root);
    this.walkT += dt; this.walkReveal.value = this.walkT > 0.6 ? 50 : this.wFrom.y - 0.2 + (this.walkT / 0.6) * 2.4;
    // a sprint onto the mark (easing in only, so it arrives at speed), then a leap: the machine ignites at the top of it
    if (this.leapT < 0) {
      const e = k * k; w.root.position.lerpVectors(this.wFrom, this.wTo, e); const moving = k > 0.01;
      const gait = w.actions.Run ? 'Run' : 'Walk'; w.play(moving ? gait : 'Idle', 0.2); if (moving && w.actions[gait]) w.actions[gait].timeScale = 0.7 + 1.1 * k;
      if (k >= 1) { this.leapT = 0; if (w.actions.Jump) w.play('Jump', 0.08, true); }
    } else {
      this.leapT += dt; const u = Math.min(1, this.leapT / 0.5); w.root.position.copy(this.wTo); w.root.position.y += Math.sin(u * Math.PI) * 0.8;
      if (this.leapT >= 0.27) { w.mixer?.update(dt); return this.finishWalk(); }
    }
    w.mixer?.update(dt); return false;
  }
  /** Seats the rider at once (the walk finished, or the start sequence was skipped). */
  finishWalk(): boolean { if (this.mounted) return false; this.mounted = true; this.walker?.root.removeFromParent(); this.walker = null; this.syncRider(); this.ignite(); return true; }
  get hasWalker() { return !!this.walker; }
  /**
   * First-person mode swaps the exterior model for the purpose-built cockpit: clean sight lines, no canopy glass in
   * front of the eyes, and the HUD rendered on the dash screen.
   */
  firstPerson(on: boolean) {
    // In a headset the dash remains solid through ignition. The world-space
    // build front can pass through the rider's face and clip across both eyes.
    if (!this.dz) this.cockpitBuildRadius.value = this.ctx.xr.presenting ? BUILT : this.buildU.uBR.value;
    if (on === this.fp) return;
    this.fp = on;
    if (on) this.prepareCockpit();
    if (on && !this.cockpit) {
      const assets = this.ctx.assets, c = assets.instance('cockpit', { cloneMaterials: true }).root, sculpted = assets.has('console');
      c.traverse((o: any) => {
        if (!o.isMesh) return; o.castShadow = false; const name = o.material?.name;
        // with the sculpted console fitted, the scripted model only supplies the bodywork around and ahead of it
        if (sculpted && name !== 'Body') { o.visible = false; return; }
        // ...sunk so the console sits on top of it, and darkened so the eye goes to the console and the road
        if (sculpted) { o.position.y -= 0.21; o.material.color.setScalar(0.012); o.material.roughness = 0.55; o.material.metalness = 0.6; o.material.envMapIntensity = 0.35; }
        if (name === 'Screen') o.material = new THREE.MeshBasicMaterial({ map: this.ctx.hud.vrTexture, toneMapped: false });
        else if (name === 'Trim') { o.material.emissive = new THREE.Color(this.color); o.material.emissiveIntensity = TRIM_EMISSIVE; this.trims.push(o.material); }
      });
      if (sculpted) {
        // dash, display, yoke, bars and the rider's armoured hands in one generated piece: model -X is forward
        const k = assets.instance('console', { cloneMaterials: true }).root; k.scale.setScalar(1.1); k.rotation.y = Math.PI / 2; k.position.set(0, 0.94, 0.253);
        k.traverse((o: any) => { if (o.isMesh) { o.castShadow = false; o.frustumCulled = false; } }); accentTint(k, this.color, this.power, true); c.add(k); c.updateMatrixWorld(true);
        // the live instrument readout floats just above the console's display glass, found by sighting from the rider's eye
        const eye = new THREE.Vector3(0, EYE.y, EYE.z), hit = new THREE.Raycaster(eye, new THREE.Vector3(0, -0.25, 0.7).normalize(), 0.1, 2).intersectObject(k, true)[0];
        const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 0.175), new THREE.MeshBasicMaterial({ map: this.ctx.hud.vrTexture, toneMapped: false, transparent: true, opacity: 0.93, side: THREE.DoubleSide }));
        pane.position.copy(hit ? hit.point : new THREE.Vector3(0, 1.02, 0.5)).addScaledVector(eye.clone().sub(hit ? hit.point : pane.position).normalize(), 0.035); pane.position.y += 0.014; pane.lookAt(eye); pane.renderOrder = 5; c.add(pane);
      } else if (assets.has('hands')) for (const sx of [1, -1]) {
        // fallback: rigged gloves and forearms on the scripted bar grips
        const g = new GloveHand(assets, sx > 0 ? 'left' : 'right', this.color), a = new THREE.Vector3(sx * 0.33, 1.005, 0.17), b = new THREE.Vector3(sx * 0.4, 0.978, 0.075);
        const along = a.clone().sub(b).normalize(), fwd = new THREE.Vector3(0, 0.12, 1).normalize(), fingers = fwd.clone().addScaledVector(along, -fwd.dot(along)).normalize().add(fwd).normalize();
        g.gripBar(a.clone().lerp(b, 0.5), fingers, along); c.add(g.root);
        const wrist = g.root.position.clone().addScaledVector(fingers, -0.1), elbow = new THREE.Vector3(sx * 0.31, 0.93, -0.34), len = wrist.distanceTo(elbow);
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.041, 0.054, len, 14, 1, false), new THREE.MeshStandardMaterial({ color: 0x0b0e15, roughness: 0.5, metalness: 0.4 }));
        arm.position.copy(wrist).lerp(elbow, 0.5); arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), wrist.clone().sub(elbow).normalize()); arm.castShadow = false; c.add(arm);
      }
      this.cockpit = c; this.root.add(c);
    }
    if (this.cockpit) this.cockpit.visible = on;
    if (on) this.ctx.hud.skin = dashSkin(this.model, this.color);
    this.inst.root.visible = !on && !this.lodOn; if (this.lod) this.lod.root.visible = !on && this.lodOn; this.glow.visible = !on && this.built; this.syncRider();
  }
  /**
   * The Blender-built cockpit (scripts/blender/build_cockpit_v4.py, falling back to v3 / v2): a wrap-around binnacle
   * swept on an arc about the rider carrying a four-layer instrument stack and the gauges, raked A-pillars, a floor
   * pan with pedal plates, a yoke on one swept crossbar that rolls with the steering with the rider's gloved hands on
   * its knurled grips, and a glass canopy on a rear hinge.
   */
  /** Builds the cockpit up front (hidden), so its shaders compile during loading rather than on the first switch. */
  prepareCockpit() {
    const a = this.ctx.assets; if (this.cockpit || !['cockpit5', 'cockpit4', 'cockpit3', 'cockpit2'].some((k) => a.has(k))) return;
    this.cockpit = this.buildCockpit(); if (a.has('cockpit5') && !hasKit(this.model)) this.cockpit.add(binnacle(this.color),consoleFrame(this.color),bladeCluster(this.color, this.ctx.xr.presenting)); this.cockpit.visible = this.fp; this.root.add(this.cockpit);
  }
  private buildCockpit() {
    const assets = this.ctx.assets, key = ['cockpit5', 'cockpit4', 'cockpit3', 'cockpit2'].find((k) => assets.has(k))!, c = assets.instance(key, { cloneMaterials: true }).root, holo = key === 'cockpit5';
    c.traverse((o: any) => {
      if (!o.isMesh) return; o.castShadow = false; o.frustumCulled = false; const m = o.material, name = m?.name;
      // v5's display is a free-standing holographic pane; older cockpits set it behind dark glass, a little under full
      if (name === 'Screen') {
        // The v5 screen pivots at its centre, with 15 cm of clearance to either dial.
        if (holo) { o.scale.multiplyScalar(1.69); o.position.y += .057; }
        o.material = holo ? new THREE.MeshBasicMaterial({ map: this.ctx.hud.vrTexture, toneMapped: false, side: THREE.DoubleSide }) : new THREE.MeshBasicMaterial({ map: this.ctx.hud.vrTexture, color: 0xb8c4cc, toneMapped: false }); o.renderOrder = 5; }
      else if (name === 'Tyre') o.material = new THREE.MeshStandardMaterial({ name, color: 0x030405, metalness: 0.3, roughness: 0.38, envMapIntensity: 0.9 });
      else if (name === 'Trim') { m.color.setScalar(0); m.roughness = 0.6; m.envMapIntensity = 0; m.emissive = new THREE.Color(this.color); m.emissiveIntensity = TRIM_EMISSIVE; this.trims.push(m); }
      else if (name === 'Holo') { o.material = holoFrame(this.color); o.renderOrder = 4; }
      else if (name === 'WallLamp') { o.material = new THREE.MeshBasicMaterial({ color: 0x1a2430, toneMapped: false }); this.lamps.push(o.material); }
      else if (name === 'Glass') { o.material = new THREE.MeshStandardMaterial({ name: 'Glass', color: 0xcfeaff, metalness: 0, roughness: 0.03, transparent: true, opacity: 0.09, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 3 }); o.renderOrder = 6; }
      // black glass: near-black with a mirror-smooth coat, so the sun lights make small sharp highlights rather than a grey
      // sheen, and only a dim reflection of the sky; chrome stays as the bright accent (cockpit v3)
      // v5's cowl runs right under the key light: a satin-gloss finish keeps the sheen without a hot specular blob
      else if (name === 'Body') o.material = holo ? new THREE.MeshStandardMaterial({ name, color: 0x020203, metalness: 0.35, roughness: 0.36, envMapIntensity: 1.1 }) : BLACK_GLASS();
      // roughness well above a mirror finish on purpose: at 0.09 the key light puts a pinpoint specular on the display
      // hood that bloom then paints as a white disc across the instruments
      else if (name === 'Chrome') o.material = new THREE.MeshStandardMaterial({ name, color: 0x8e979f, metalness: 1, roughness: 0.2, envMapIntensity: 1.1 });
      else if (name === 'Lens') o.material = new THREE.MeshPhysicalMaterial({ name, color: 0x000000, metalness: 0, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 0.45, specularIntensity: 0.6 });
      else if (name === 'DisplayGlass') { o.material = new THREE.MeshPhysicalMaterial({ name, color: 0x000000, metalness: 0, roughness: 0.02, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, opacity: 0.3, depthWrite: false, envMapIntensity: 2.4 }); o.renderOrder = 3; }
      else if (name === 'Needle') o.material = new THREE.MeshBasicMaterial({ color: 0xf4fbff, toneMapped: false });
      else if (name === 'Rubber') { m.roughness = 0.62; m.envMapIntensity = 0.8; }
      else if (name === 'Satin') o.material = new THREE.MeshStandardMaterial({ name, color: 0x020203, metalness: 0.4, roughness: 0.7, envMapIntensity: 0.15 });
      else if (name === 'Alloy') m.envMapIntensity = 1.4;
    });
    // 🏍️ the machine's own bodywork takes the place of the sculpted one, on the same bars, hands and display
    const kit = key === COCKPIT ? cockpitKit(this.model, this.color, this.ctx.xr.presenting) : null;
    if (kit) {
      for (const n of ['Body', 'Satin', 'Trim']) { const o = c.getObjectByName(n); if (o) o.visible = false; }
      const w = c.getObjectByName('WheelF'), r = c.getObjectByName('WheelR'); if (r) r.visible = false; if (w) { w.visible = kit.wheel > 0; w.scale.multiplyScalar(kit.wheel || 1); }
      c.add(kit.body); if (kit.roof) c.add(kit.roof);
    } else if (key === COCKPIT && !c.getObjectByName("Canopy")) c.add(hatch(this.color));
    c.updateMatrixWorld(true); this.yoke = c.getObjectByName('Yoke') ?? null; this.yokeY = this.yoke?.position.y ?? 0; this.canopy = c.getObjectByName('Canopy') ?? null; // the dial nodes (left: speed, right: drive) carry the black-glass gauges' holographic graphics; the needles are retired
    this.gauges = (['DialL', 'DialR'] as const).flatMap((n, i) => { const d = c.getObjectByName(n); if (!d) return []; d.visible = false;
      const g = new HoloGauge(kit?.dial.r ?? 0.05, this.color, i ? 'DRIVE' : 'KM/H', kit?.dial.style), at = new THREE.Object3D(); at.position.copy(d.position); at.quaternion.copy(d.quaternion); d.parent!.add(at);
      // v5 panels are bare quads: aim the gauge straight at the eye. Older dial nodes have local -Z facing the eye, so the
      // disc is turned round to face it, and sunk to just in front of the dial face.
      if (holo) { at.position.x = Math.sign(at.position.x) * GAUGE_X; at.position.y += .046; at.lookAt(new THREE.Vector3(0, EYE.y, EYE.z)); g.mesh.position.z = 0.004; } else { g.mesh.rotation.y = Math.PI; g.mesh.position.z = 0.0045; }
      at.add(g.mesh); return [g]; });
    this.rings = (['WheelF', 'WheelR'] as const).flatMap((n) => { const w = c.getObjectByName(n); return w ? [w] : []; }); this.canopyK = this.canopyTarget === 1 && this.ctx.engine.elapsed - this.sealAt < 0.5 ? 0 : this.canopyTarget; this.poseCanopy();
    if (this.yoke && assets.has('hands')) for (const sx of [1, -1]) {
      // grip ends in cockpit space (glTF: x, y up, z forward), carried into the yoke's frame so the hands roll with it.
      // Each cockpit puts its grips somewhere different, so the anchors come from the model that was actually loaded.
      const G = GRIPS[key] ?? GRIPS.cockpit3;
      const a = new THREE.Vector3(sx * G.a[0], G.a[1], G.a[2]), b = new THREE.Vector3(sx * G.b[0], G.b[1], G.b[2]), mid = this.yoke.worldToLocal(a.clone().lerp(b, 0.5));
      const along = a.clone().sub(b).normalize(), fwd = new THREE.Vector3(0, 0.12, 1).normalize(), fingers = fwd.clone().addScaledVector(along, -fwd.dot(along)).normalize().add(fwd).normalize();
      const pivot = new THREE.Group(); pivot.position.copy(mid); this.yoke.add(pivot);
      const g = new GloveHand(assets, sx > 0 ? 'left' : 'right', this.color); g.gripBar(new THREE.Vector3(), fingers, along); pivot.add(g.root);
      const wrist = new THREE.Object3D(); wrist.position.copy(g.root.position).addScaledVector(fingers, -0.085); pivot.add(wrist);
      // armoured forearm with a lit cuff at the wrist
      // sculpted gauntlet: gloss black, a chrome band, a neon spine along the top and a lit cuff at the wrist
      const prof = [[0.0, -ARM / 2], [0.05, -ARM / 2], [0.058, -0.16], [0.057, -0.04], [0.05, 0.09], [0.041, 0.19], [0.043, ARM / 2 - 0.006], [0.0, ARM / 2]].map(([r, y]) => new THREE.Vector2(r, y));
      const arm = new THREE.Mesh(new THREE.LatheGeometry(prof, 28), BLACK_GLASS());
      const neon = new THREE.MeshBasicMaterial({ color: new THREE.Color(this.color).multiplyScalar(1.4) });
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.043, 0.0045, 6, 32), neon); cuff.rotation.x = Math.PI / 2; cuff.position.y = ARM / 2 - 0.03; arm.add(cuff);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.0515, 0.006, 8, 32), new THREE.MeshStandardMaterial({ color: 0x9aa3ad, metalness: 1, roughness: 0.09, envMapIntensity: 1 })); band.rotation.x = Math.PI / 2; band.position.y = 0.08; arm.add(band);
      // the forearm's local -Z ends up on top once it is aimed forward from the elbow
      const spine = new THREE.Mesh(new THREE.BoxGeometry(0.008, ARM * 0.55, 0.004), neon); spine.position.set(0, -0.06, -0.0575); arm.add(spine);
      arm.add(bracer(this.color)); arm.castShadow = false; c.add(arm);
      this.gloves.push({ g, pivot, wrist, arm, axis: along, elbow: new THREE.Vector3(sx * G.elbow[0], G.elbow[1], G.elbow[2]), side: sx });
    }
    buildMaterials(c, { ...this.buildU, uBR: this.cockpitBuildRadius }, this.color);
    this.glass=fracture();
    c.add(this.glass);
    this.driveArms();
    return c;
  }
  private poseCanopy() { if (this.canopy) { const e = this.canopyK * this.canopyK * (3 - 2 * this.canopyK); this.canopy.rotation.x = (1 - e) * CANOPY_OPEN; } }
  private driveArms() {
    for (const h of this.gloves) {
      const w = this.cockpit ? this.cockpit.worldToLocal(h.wrist.getWorldPosition(this.tv)) : h.wrist.getWorldPosition(this.tv);
      const dir = this.tv2.copy(w).sub(h.elbow).normalize(); h.arm.position.copy(w).addScaledVector(dir, -ARM / 2); h.arm.quaternion.setFromUnitVectors(UP, dir);
    }
  }
  /**
   * First-person controls, every frame: the yoke rolls with the steering, the right grip twists open with the throttle,
   * both hands bear down under braking. Keep the instruments vibration-free.
   */
  drive(steer: number, throttle: number, brake: number, speed01: number, boosting: boolean, dt: number, kmh = 0) {
    if (!this.fp || !this.yoke) return;
    this.steerV = damp(this.steerV, clamp(steer, -1, 1), 9, dt); this.throttleV = damp(this.throttleV, clamp(throttle, 0, 1), 7, dt); this.brakeV = damp(this.brakeV, clamp(brake, 0, 1), 9, dt);
    for (const r of this.rings) r.rotation.x += (kmh / 3.6) * dt / 0.57; // the rings roll with the road
    this.yoke.rotation.z = this.steerV * 0.34; this.yoke.position.y = this.yokeY - this.brakeV * 0.008;
    for (const h of this.gloves) { h.pivot.quaternion.setFromAxisAngle(h.axis, h.side < 0 ? -this.throttleV * 0.3 : 0); h.g.pose(0.88 + this.brakeV * 0.12); }
    this.driveArms();
    // gauges: left reads speed, right reads drive (throttle, pinned while boosting); light arcs fill 270° clockwise from bottom-left
    const target = [clamp(speed01, 0, 1), boosting ? 1 : this.throttleV * 0.8];
    const xr = this.ctx.xr.presenting; let due = -1; if (xr && (this.gaugeT -= dt) <= 0) { this.gaugeT = GAUGE_XR; due = this.gaugeNext; this.gaugeNext = (this.gaugeNext + 1) % Math.max(1, this.gauges.length); }
    this.gauges.forEach((g, i) => { this.dialV[i] = damp(this.dialV[i], target[i], 6, dt); if (!xr || i === due) g.set(this.dialV[i], i ? String(Math.round(this.dialV[i] * 100)).padStart(3, '0') : String(Math.round(kmh)).padStart(3, '0')); });
  }
  /** Light-wall lamps beside the display: off, recharging (k: 0..1), ready, or laying a wall (bright, strobing). */
  setWall(state: 'none' | 'charging' | 'ready' | 'on', k = 0) {
    if (!this.lamps.length) return; const tt = this.ctx.engine.elapsed;
    const col = state === 'on' ? this.lampCol.set(this.color).multiplyScalar(this.ctx.xr.presenting || this.ctx.engine.reducedFlashes ? 1.6 : Math.sin(tt * 22) > 0 ? 2.2 : 1.2) : state === 'ready' ? this.lampCol.set(0x2aff8a).multiplyScalar(0.9 + 0.3 * Math.sin(tt * 4)) : state === 'charging' ? this.lampCol.set(0x1a2430).lerp(LAMP_DIM.set(this.color), k * 0.35) : this.lampCol.set(0x1a2430);
    for (const m of this.lamps) m.color.copy(col);
    for (const m of this.trims) m.emissiveIntensity = TRIM_EMISSIVE * this.power.value * (state === 'on' ? 1.7 + 0.6 * Math.sin(tt * 22) : 1);
  }
  /** End of the event: the canopy lifts. */
  unseal() { if (this.canopyTarget !== 0) { this.canopyTarget = 0; if (this.inst.actions.CanopyOpen) { this.inst.play('CanopyOpen', 0.1, true); this.lod?.play('CanopyOpen', 0.1, true); this.fireT = this.inst.actions.CanopyOpen.getClip().duration; this.parked = true; } } }
  /** Start sequence, step 1: the canopy closes over the rider (models that have one). */
  seal() {
    if (this.canopyTarget === 1) return;
    this.canopyTarget = 1;
    this.sealAt = this.ctx.engine.elapsed;
    if (this.inst.actions.CanopyClose) { this.inst.play('CanopyClose', 0.1, true); this.lod?.play('CanopyClose', 0.1, true); this.fireT = this.inst.actions.CanopyClose.getClip().duration; }
  }
  /** Start sequence, step 2: the drive fires and the machine is released. */
  launch() { this.parked = false; if (this.inst.actions.Fire) { this.inst.play('Fire', 0.05, true); this.lod?.play('Fire', 0.05, true); this.fireT = Math.min(0.6, this.inst.actions.Fire.getClip().duration); } }
  /** First-person cockpit lighting level, 0..1: the instruments power up during the start sequence. */
  setPower(k: number) { this.power.value = k; for (const m of this.trims) m.emissiveIntensity = TRIM_EMISSIVE * k; }
  /** Use the same floor and yaw as the headset rig. Keep the instrument
   * panel level as the exterior banks or pitches with the track. */
  seatCockpit(yaw: number, floorY: number) {
    this.yaw = yaw;
    this.root.rotation.y = yaw;
    if (!this.cockpit) return;
    this.cockpit.position.y = floorY - this.root.position.y;
    this.cockpit.rotation.x = 0;
  }
  /** Desktop uses the same smoothed heading and height for both camera
   * and instruments. Speed effects belong to the world outside the cockpit. */
  seatDesktop(cam: THREE.PerspectiveCamera, yaw: number, floorY: number) {
    this.seatCockpit(yaw, floorY);
    const {x,z} = this.root.position;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    cam.position.set(x + fx * EYE.z, floorY + EYE.y, z + fz * EYE.z);
    cam.lookAt(x + fx * 30, floorY + .95, z + fz * 30);
    const fov = this.ctx.engine.reducedMotion ? 66 : 78;
    if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
  }
  private glass?: ReturnType<typeof fracture>;
  private impact=-1;
  /** Machine and rider dissolving into data (dir -1), gone, or printing back into the world (dir 1). */
  private dz: { t:number; dur:number; dir:-1|1; next:number } | null = null;
  /** 🧬 A light wall takes the machine apart: nose to tail from outside, and in toward the hands from the seat. */
  digitise(dur=1.15) { this.impact=-1; this.dz={t:0,dur,dir:-1,next:0}; }
  /** ...and the same sweep the other way builds it back round the rider. */
  rematerialise(dur=1.35) {
    this.impact=-1; if (this.glass) this.glass.visible=false; if (this.cockpit) this.cockpit.visible=this.fp;
    this.dz={t:0,dur,dir:1,next:0}; this.root.visible=true;
    if (!this.fp) { this.root.updateMatrixWorld(true); this.makeGuides(this.tv.set(0,.98,.32)); }
  }
  get digital() { return !!this.dz; }
  private stepDigital(dt:number) {
    const d=this.dz!, { vfx, engine, xr }=this.ctx, calm=engine.reducedMotion || engine.reducedFlashes;
    d.t+=dt; const k=clamp(d.t/d.dur,0,1), whole=d.dir>0 ? k : 1-k, e=whole*whole*(3-2*whole), p=this.root.position;
    this.root.visible=d.dir>0 || k<1; this.glow.visible=false;
    if (calm) { this.buildU.uBR.value=this.cockpitBuildRadius.value=whole>.5 ? BUILT : -1; this.reveal.value=whole>.5 ? 1e4 : p.y-1; this.root.visible=whole>.5; }
    else if (this.fp && this.cockpit) {
      // The sweep is centred on the hands, never the eye, and its lattice is narrow: nothing flickers across the face.
      this.root.updateMatrixWorld(true); this.cockpit.localToWorld(this.buildU.uBO.value.set(0,1,.45));
      this.buildU.uBW.value=.16; this.buildU.uBK.value=.3; /* dim: it runs right under the rider's eyes */ this.cockpitBuildRadius.value=e*2.15-.12;
      if (this.glass && d.dir<0) { const g=this.glass; g.visible=d.t<.5; g.geometry.setDrawRange(0,2*Math.floor(g.geometry.attributes.position.count*.5*Math.min(1,d.t/.14))); g.material.opacity=.9*clamp((.5-d.t)*3,0,1); }
    } else {
      // From behind the tail, so the nose goes first; the rider follows from the helmet down.
      const len=this.box.max.z-this.box.min.z; this.root.updateMatrixWorld(true);
      this.root.localToWorld(this.buildU.uBO.value.set(0,.6,this.box.min.z-.6)); this.buildU.uBW.value=.55; this.buildU.uBK.value=1;
      this.buildU.uBR.value=e*(len+1.9)-.1; this.reveal.value=p.y-.1+2.5*clamp(whole*1.5,0,1);
      for (const g of this.guides) g.mesh.geometry.setDrawRange(0,Math.floor(g.count*clamp((d.t-g.delay)/GUIDE_DUR,0,1)/6)*6);
      if (this.guideMat) this.guideMat.opacity=clamp((1-k)*3,0,1);
    }
    // 🧊 Loose data lifts off the edge of the sweep. From the seat it always streams up ahead of the rider.
    if (!calm && d.t>=d.next && k<.92) {
      d.next=d.t+.07; const fx=Math.sin(this.yaw), fz=Math.cos(this.yaw), at=this.fp ? 1.5+e*1.4 : this.box.min.z+e*(this.box.max.z-this.box.min.z);
      const side=(Math.random()-.5)*(this.fp ? 1.5 : .5), x=p.x+fx*at+fz*side, z=p.z+fz*at-fx*side;
      if (d.dir<0) vfx.derez(x,p.y+.2,z,this.color,{cubesOnly:true,count:xr.presenting ? 10 : 18,power:.7,height:.9,size:this.fp ? .55 : .8});
      if (this.fp) vfx.motes(p.x+fx*5+fz*side*2,p.y,p.z+fz*5-fx*side*2,this.color,1,1.6,3); else vfx.motes(x,p.y+.1,z,this.color,.55,1.5,14);
    }
    if (k<1) return;
    if (d.dir<0) { if (this.glass) this.glass.visible=false; return; } // gone, and it stays gone until it is rebuilt
    this.dz=null; this.whole();
  }
  private whole() { this.buildU.uBR.value=BUILT; this.cockpitBuildRadius.value=BUILT; this.buildU.uBW.value=.9; this.buildU.uBK.value=1; this.reveal.value=1e4; this.clearGuides(); this.glow.visible=!this.fp; }
  breakSeat() { this.impact=0; }
  restoreSeat() {
    if (this.dz) { this.dz=null; this.whole(); }
    this.impact=-1;
    if (this.glass) this.glass.visible=false;
    if (this.cockpit) this.cockpit.visible=this.fp;
  }
  updateImpact(dt:number) {
    if (this.dz) { this.stepDigital(dt); return; }
    if (this.impact<0 || !this.cockpit || !this.fp) return;
    const t=this.impact+=dt, eng=this.ctx.engine;
    this.root.visible=t<.94;
    this.cockpit.visible=t<.94;
    if (this.glass) {
      const g=this.glass;
      g.visible=t<.7;
      g.geometry.setDrawRange(0,2*Math.floor(g.geometry.attributes.position.count*.5*Math.min(1,t/.16)));
      g.material.opacity=(eng.reducedFlashes ? .35 : .92)*Math.min(1,Math.max(0,(.7-t)*2.6));
    }
    // Contract the ignition lattice around the instruments without displacing the eye.
    if (!eng.reducedMotion && !eng.reducedFlashes && !this.ctx.xr.presenting) {
      this.cockpit.localToWorld(this.buildU.uBO.value.set(0,1,.45));
      this.buildU.uBW.value=.16;
      this.cockpitBuildRadius.value=1.75-Math.max(0,t-.16)*2.4;
    }
  }

  private actor: Actor | null = null; private tauntAt = -100;
  /**
   * 🎭 Rider body language. Every few seconds a nearby rider looks across at the player; when `canTaunt` allows, one that
   * is close enough adds a taunt, which is returned on the frame it starts so the session can caption it.
   */
  reactToPlayer(x: number, z: number, time: number, dt: number, canTaunt: boolean): Gesture | null {
    if (!this.rider || !this.mounted || this.recovery?.root.visible) { this.actor?.stop(); return null; }
    const dx = x - this.root.position.x, dz = z - this.root.position.z, d2 = dx * dx + dz * dz;
    if (this.riderFar || d2 > 70 * 70) { this.actor?.stop(); return null; }
    this.actor ??= new Actor([this.rider, this.riderLo].flatMap((r) => (r ? [{ root: r.root, open: r.actions.TPose?.getClip() ?? this.rider!.actions.TPose?.getClip() }] : [])));
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw), look = Math.atan2(dx * c - dz * s, dx * s + dz * c);
    let began: Gesture | null = null;
    if (canTaunt && time - this.tauntAt > 11 && d2 < 24 * 24 && (!this.actor.playing || this.actor.playing === 'glance')) { this.tauntAt = time; began = this.actor.pick(look); this.actor.start(began); }
    this.actor.update(dt, look, d2 < 38 * 38, this.ctx.engine.reducedMotion); return began;
  }
  /** Plays one gesture now: a rider who has just gone past, or just been passed. */
  gesture(g: Gesture, time: number) { if (this.actor && this.rider && !this.riderFar) { this.tauntAt = time; this.actor.start(g); } }
  /** yaw: heading (0 = +z). snap=true applies heading instantly (classic 90° turns). */
  pose(x: number, y: number, z: number, yaw: number, dt: number, speed01: number, snap = false, pitch = 0) {
    if (this.wheels.length) { const d = this.placed ? Math.min(3, Math.hypot(x - this.lastX, z - this.lastZ)) : 0; for (const w of this.wheels) w.o.rotation.x += d / w.r; this.lastX = x; this.lastZ = z; this.placed = true; }
    this.root.position.set(x, y, z); this.yaw = snap ? yaw : angleLerp(this.yaw, yaw, 1 - Math.exp(-18 * dt)); this.root.rotation.y = this.yaw; this.stepBuild(dt);
    this.lean = damp(this.lean, 0, snap ? 7 : 0, dt); this.body.rotation.z = this.lean; this.body.rotation.x = pitch;
    if (this.cockpit) {
      this.cockpit.position.y = 0;
      this.cockpit.rotation.x = pitch;
    }
    this.fireT -= dt;
    if (this.canopy && this.canopyK !== this.canopyTarget) { if (!this.canopyMoving && this.fp) this.ctx.audio.sfx('canopy'); this.canopyMoving = true; this.canopyK = this.canopyTarget > this.canopyK ? Math.min(this.canopyTarget, this.canopyK + dt / 0.9) : Math.max(this.canopyTarget, this.canopyK - dt / 0.9); this.poseCanopy(); } else this.canopyMoving = false;
    if (this.fireT <= 0) { const a = this.parked ? (!this.canopyTarget && this.inst.actions.CanopyOpenIdle ? 'CanopyOpenIdle' : 'Idle') : this.inst.actions.DriveFast && speed01 > 0.75 ? 'DriveFast' : 'Drive'; this.inst.play(a, 0.3); this.lod?.play(a, 0.3); if (!this.parked && this.inst.actions[a]) this.inst.actions[a].timeScale = 0.4 + speed01 * 1.6; }
    // distance LOD, measured from last frame's eye: the machine swaps to its light copy and the rider drops out
    const eng = this.ctx.engine, vp = eng.viewPos, d = Math.hypot(x - vp.x, y - vp.y, z - vp.z), k = eng.lodScale * (this.ctx.xr.presenting ? XR_NEAR : 1), kr = Math.max(this.ctx.xr.presenting ? .3 : .6, k);
    const far = !!this.lod && !this.fp && d > (this.lodOn ? 26 : 30) * k; if (far !== this.lodOn) { this.lodOn = far; this.inst.root.visible = !far; this.lod!.root.visible = far; }
    this.riderDetail?.(d,k);
    const rf = !!this.riderLo && d > (this.riderFar ? 62 : 68) * Math.max(.6, eng.lodScale);
    const lo = !!this.riderLo && d > (this.riderLoOn ? 37 : 42) * kr; if (rf !== this.riderFar || lo !== this.riderLoOn) { this.riderFar = rf; this.riderLoOn = lo; this.syncRider(); }
    // Both meshes must complete the hinge motion even if the viewing distance changes.
    if (this.inst.actions.CanopyClose && (this.parked || this.fireT > 0)) {
      this.inst.mixer?.update(dt);
      this.lod?.mixer?.update(dt);
    } else (this.lodOn ? this.lod!.mixer : this.inst.mixer)?.update(dt);
  }
}
/**
 * Generated models carry their light accents painted in cyan. This re-keys them to a rider's colour and makes them
 * self-lit, so they read without bloom. `power` (0..1) scales the glow, for instruments that switch on.
 */
/**
 * The supplied cycles carry their light lines as a painted glow texture whose soft edges spread across the bodywork.
 * This keeps only the bright core of each line, as a crisp strip in the rider's colour, and renders everything else as
 * plain dark satin metal, so the machine reads as hard panels with inlaid light rather than a glowing smear.
 */
function cleanLines(root: THREE.Object3D, color: number, power: { value: number }) {
  const tint = { value: new THREE.Color(color) };
  root.traverse((o: any) => {
    if (!o.isMesh) return; const m = o.material as THREE.MeshStandardMaterial; if (!m?.emissiveMap || !/_Body$/.test(m.name)) return;
    m.metalness = 0.88; m.roughness = 0.36; m.metalnessMap = null; m.roughnessMap = null; m.envMapIntensity = 1.1; m.emissive.set(0xffffff); m.emissiveIntensity = 1;
    m.onBeforeCompile = (sh: any) => {
      sh.uniforms.uTint = tint; sh.uniforms.uPower = power;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uTint; uniform float uPower; float vLine;')
        .replace('#include <map_fragment>', 'vec3 emTex = texture2D(emissiveMap, vEmissiveMapUv).rgb; vLine = smoothstep(0.6, 0.8, max(emTex.r, max(emTex.g, emTex.b)));\ndiffuseColor.rgb = mix(vec3(0.02, 0.023, 0.03), uTint * 0.35, vLine);')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = uTint * vLine * 1.25 * uPower;');
    };
    m.customProgramCacheKey = () => 'clean-lines'; m.needsUpdate = true;
  });
}
function accentTint(root: THREE.Object3D, color: number, power: { value: number } = { value: 1 }, clean = false) {
  const tint = { value: new THREE.Color(color) };
  root.traverse((o: any) => {
    if (!o.isMesh) return; const m = o.material, prev = m.onBeforeCompile; m.metalness = Math.min(m.metalness ?? 1, 0.85);
    m.onBeforeCompile = (sh: any, rr: any) => {
      prev?.call(m, sh, rr); sh.uniforms.uTint = tint; sh.uniforms.uPower = power;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uTint; uniform float uPower; float vAccent;')
        .replace('#include <map_fragment>', clean
          // cockpit console: only the saturated core of a painted line glows, and the matt grey between the lines becomes dark gunmetal
          ? '#include <map_fragment>\nvAccent = smoothstep(0.2, 0.36, min(diffuseColor.g, diffuseColor.b) - diffuseColor.r); float lumC = dot(diffuseColor.rgb, vec3(0.33)); diffuseColor.rgb = mix(vec3(0.05, 0.056, 0.068) * (0.35 + 2.2 * lumC), uTint * 0.4, vAccent);'
          : '#include <map_fragment>\nvAccent = smoothstep(0.05, 0.22, min(diffuseColor.g, diffuseColor.b) - diffuseColor.r); diffuseColor.rgb = mix(diffuseColor.rgb, uTint * (0.35 + dot(diffuseColor.rgb, vec3(0.4))), vAccent);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uTint * vAccent * ' + (clean ? '0.95' : '1.7') + ' * uPower;');
    };
    if (clean) { m.roughness = 0.5; m.envMapIntensity = 1.2; } m.customProgramCacheKey = () => (prev ? 'reveal-accent' : 'accent') + (clean ? '-clean' : ''); m.needsUpdate = true;
  });
}
let gt: THREE.Texture | null = null;
function glowTex() { if (gt) return gt; const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!, g = x.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); gt = new THREE.CanvasTexture(c); gt.userData.shared = true; return gt; }

const MAX_SEG = 640, WALL_H = 1.55, CAP_W = 0.16, FLOOR_W = 1.65, VPS = 12; // vertices per segment: face, top cap, floor strip
/**
 * Hardlight wall built as one strip mesh per rider (never one mesh per segment). Each segment is three quads: the
 * vertical face, a lit cap along its top and a glowing strip on the floor at its foot. The face alone has no
 * thickness, so a wall running straight away from the camera (the one you are laying, seen from the chase camera or the
 * seat) was edge-on and invisible until you turned; the cap and the floor strip face up and always read.
 */
export class WallTrail {
  readonly mesh: THREE.Mesh; private pos = new Float32Array(MAX_SEG * VPS * 3); private uv = new Float32Array(MAX_SEG * VPS * 2); private built = -1; private uBuilt = 0; readonly mat: THREE.ShaderMaterial;
  constructor(color: number) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage));
    const idx = new Uint16Array(MAX_SEG * 18); for (let i = 0; i < MAX_SEG; i++) for (let k = 0; k < 3; k++) { const a = i * VPS + k * 4; idx.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], i * 18 + k * 6); }
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: 1 }, uChase: { value: 0 }, uLength: { value: 0 }, uTime: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      // uv.y: 0 at the foot and 1 at the top of the face; the cap is drawn at 1 (brightest) and the floor strip at -1 (a
      // soft glow that fades across its width)
      fragmentShader: `uniform vec3 uColor; uniform float uOpacity, uTime, uLength, uChase; varying vec2 vUv; void main(){
        // Soften only the last metres of the rider's own wall in chase view.
        float tail = smoothstep(.3,5.,uLength-vUv.x);
        float opacity = uOpacity * mix(1.,.13+.87*tail,uChase);
        if (vUv.y < -0.5) { float spill = 1.0 - abs(vUv.y + 2.0); gl_FragColor = vec4(uColor * 1.6, spill * spill * 0.72 * opacity); ${TONE} return; }
        float y = vUv.y, edge = min(y, 1.0 - y);
        float hot = 1.0 - smoothstep(0.005, 0.032, edge);
        float halo = exp2(-edge * 14.0);
        float bands = cos(y * 69.115) * (1.0 - smoothstep(0.012, 0.05, fwidth(y)));
        float wave = pow(0.5 + 0.5 * cos(vUv.x * 0.55 - uTime * 3.0), 8.0);
        vec3 light = uColor * (0.68 + halo * 1.6 + bands * 0.075 + wave * 0.23);
        light += hot * (uColor * 1.7 + vec3(0.48));
        gl_FragColor = vec4(light, min(1.0, 0.54 + y * 0.17 + halo * 0.42) * opacity); ${TONE} }` });
    this.mat.forceSinglePass = true;
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false;
  }
  // Write directly into the streaming buffers. No temporary arrays per vertex.
  private point(v: number, x: number, y: number, z: number, u: number, h: number) {
    this.pos[3*v] = x; this.pos[3*v+1] = y; this.pos[3*v+2] = z;
    this.uv[2*v] = u; this.uv[2*v+1] = h;
  }
  private end(v: number, x: number, z: number, y0: number, nx: number, nz: number, u: number) {
    const y1 = y0 + WALL_H, yf = y0 + .02, cw = CAP_W / 2, fw = FLOOR_W / 2;
    this.point(v, x, y0, z, u, 0); this.point(v+1, x, y1, z, u, 1);
    this.point(v+4, x-nx*cw, y1, z-nz*cw, u, 1); this.point(v+5, x+nx*cw, y1, z+nz*cw, u, 1);
    this.point(v+8, x-nx*fw, yf, z-nz*fw, u, -1); this.point(v+9, x+nx*fw, yf, z+nz*fw, u, -3);
  }
  private seg(i: number, ax: number, az: number, bx: number, bz: number, u0: number, y0 = 0) {
    // a gap in the trail (the cycle was in the air): collapse all three quads to nothing
    if (ax !== ax || bx !== bx) { const v = i * VPS; this.pos.fill(0, v * 3, (v + VPS) * 3); return u0; }
    const len = Math.hypot(bx - ax, bz - az), v = i * VPS, u1 = u0 + len;
    // across the segment (a zero-length head segment at the start of a run falls back to a fixed axis)
    const nx = len > 1e-4 ? -(bz - az) / len : 1, nz = len > 1e-4 ? (bx - ax) / len : 0;
    this.end(v, ax, az, y0, nx, nz, u0);
    this.end(v + 2, bx, bz, y0, nx, nz, u1);
    return u1;
  }
  /** pts: flat trail vertices; (hx,hz): current head position. Only the live segment is rewritten each frame. */
  /** lv: the level each vertex was laid on (raised decks), lvH: height of one level; the live segment uses the last vertex's level. */
  update(pts: number[], hx: number, hz: number, t: number, lv?: number[], lvH = 0, live = true) {
    const n = Math.min(MAX_SEG, pts.length / 2); let u = 0; const y = (i: number) => (lv?.[i] ?? 0) * lvH;
    const first = n === this.built ? n - 1 : 0;
    if (n !== this.built) { for (let i = 0; i < n - 1; i++) u = this.seg(i, pts[i * 2], pts[i * 2 + 1], pts[i * 2 + 2], pts[i * 2 + 3], u, y(i)); this.built = n; this.uBuilt = u; } else u = this.uBuilt;
    if (n > 0) { if (live) u = this.seg(n - 1, pts[(n - 1) * 2], pts[(n - 1) * 2 + 1], hx, hz, u, y(n - 1)); else this.seg(n - 1, NaN, 0, NaN, 0, u); }
    const g = this.mesh.geometry;
    // Preserve pending changes when several simulation updates precede a draw.
    if (n) for (const key of ['position', 'uv']) {
      const attr = g.getAttribute(key) as THREE.BufferAttribute;
      const stride = VPS * attr.itemSize;
      const start = Math.min(first * stride, attr.updateRanges[0]?.start ?? Infinity);
      attr.clearUpdateRanges();
      attr.addUpdateRange(start, n * stride - start);
      attr.needsUpdate = true;
    }
    this.mat.uniforms.uLength.value = u;
    g.setDrawRange(0, n * 18); this.mat.uniforms.uTime.value = t;
  }
}

/** Speed streaks around the camera: a cheap, bounded way to sell velocity without full-screen blur. */
export class SpeedLines {
  readonly mesh: THREE.LineSegments; private pos: Float32Array; private n = 90; private seeds: Float32Array;
  constructor(color: number) {
    this.pos = new Float32Array(this.n * 6); this.seeds = new Float32Array(this.n * 3); for (let i = 0; i < this.n * 3; i++) this.seeds[i] = Math.random();
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); this.mesh = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); this.mesh.frustumCulled = false;
  }
  update(x: number, y: number, z: number, yaw: number, speed: number, t: number, amount: number) {
    const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx; (this.mesh.material as THREE.LineBasicMaterial).opacity = amount * 0.5; if (amount < 0.01) return;
    for (let i = 0; i < this.n; i++) { const s = this.seeds, a = s[i * 3] * 6.283, r = 3 + s[i * 3 + 1] * 9, d = ((s[i * 3 + 2] * 90 - t * speed * 1.4) % 90 + 90) % 90 - 20, len = 1 + speed * 0.07; const ox = Math.cos(a) * r, oy = Math.abs(Math.sin(a)) * r * 0.7 + 0.3, o = i * 6;
      this.pos[o] = x + rx * ox + fx * d; this.pos[o + 1] = y + oy; this.pos[o + 2] = z + rz * ox + fz * d; this.pos[o + 3] = x + rx * ox + fx * (d + len); this.pos[o + 4] = y + oy; this.pos[o + 5] = z + rz * ox + fz * (d + len); }
    this.mesh.geometry.attributes.position.needsUpdate = true;
  }
}

/**
 * Start of a cycle event. Every rider jogs onto an empty mark carrying a light baton; on arrival the machine ignites
 * out of their hands as a lattice of light and solidifies around them. In a headset the player is already in the seat:
 * the baton is in their own throwing hand, and the machine forms around them when they squeeze (or on the count).
 */
/** Seconds into the intro at which the player's machine ignites (desktop: while the camera is on it). */
export const IGNITE_AT = 2.2;
/** Intro length for the cycle games: establishing shot, the player's ignition up close, then the glide to the start view. */
export const CYCLE_INTRO = 5.6;
/**
 * Desktop intro camera, in three moves that hand off to each other without a cut:
 *   0 - 1.9 s   establishing: a wide orbit in from behind the grid while the riders run to their marks
 *   1.6 - 3.9   hero: low and close beside the player's machine as it is drawn and built round the rider
 *   3.9 - 5.6   settle: glide to the start view (chase camera, or the cockpit eye)
 */
export function introCamera(cam: THREE.PerspectiveCamera, t: number, x: number, y: number, z: number, yaw: number, cockpit: boolean) {
  const sm = (v: number) => { const c = clamp(v, 0, 1); return c * c * (3 - 2 * c); }, fx = Math.sin(yaw), fz = Math.cos(yaw);
  const s1 = sm(t / 1.9), a1 = yaw + Math.PI + 2.6 - 1.4 * s1, r1 = 26 - 17 * s1, h1 = 12 - 8.5 * s1;
  const a2 = yaw + Math.PI * 0.6 + (t - 1.9) * 0.1, r2 = 4.7 - clamp(t - 1.9, 0, 2) * 0.3, h2 = 1.2 + clamp(t - 1.9, 0, 2) * 0.12;
  const pA = _ic.a.set(x + Math.sin(a1) * r1, y + h1, z + Math.cos(a1) * r1), pB = _ic.b.set(x + Math.sin(a2) * r2, y + h2, z + Math.cos(a2) * r2);
  const pC = cockpit ? _ic.c.set(x + fx * EYE.z, y + EYE.y, z + fz * EYE.z) : _ic.c.set(x - fx * 7.6, y + 3.1, z - fz * 7.6);
  const lA = _ic.la.set(x, y + 0.8, z), lC = cockpit ? _ic.lc.set(x + fx * 30, y + 0.95, z + fz * 30) : _ic.lc.set(x + fx * 10, y + 1.1, z + fz * 10);
  const w1 = sm((t - 1.6) / 0.5), w2 = sm((t - 3.9) / 1.7);
  cam.position.copy(pA).lerp(pB, w1).lerp(pC, w2); cam.lookAt(_ic.lb.copy(lA).lerp(lC, w2));
}
const _ic = { a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), la: new THREE.Vector3(), lb: new THREE.Vector3(), lc: new THREE.Vector3() };

export class StartSequence {
  seated: boolean; private seatT = 0; private called = false; private tmp = new THREE.Vector3(); private vrBaton = false; private prompt = false;
  constructor(private ctx: Ctx, private cv: CycleView[], private colors: number[], private player: number) {
    const xr = ctx.xr.presenting; this.seated = true;
    cv.forEach((v, i) => { if (xr && i === player) { v.unbuilt(); this.vrBaton = true; } else v.dismount(i === player ? 1 : -1); if (!v.hasWalker && !(xr && i === player)) v.unbuilt(); });
    if (this.vrBaton) { const xm = ctx.xr; cv[player].holdBaton(xm.handAnchor(xm.dominant)).rotation.set(Math.PI / 2, 0, 0); }
  }
  /** t: seconds since the intro began; squeeze: the headset's trigger/grip (0..1). */
  update(t: number, dt: number, squeeze = 0) {
    this.cv.forEach((v, i) => {
      // rivals land on their marks one after another (1.3 s on), the player last (1.9 s), while the camera is close
      const rank = i === this.player ? 0 : 1 + ((i - (i > this.player ? 1 : 0)) % 8), arrive = rank === 0 ? IGNITE_AT - 0.3 : 1.0 + rank * 0.11;
      const k = clamp((t - 0.25) / (arrive - 0.25), 0, 1);
      if (v.walk(k, dt)) this.onMount(i);
      // machines without a rider on foot (the sealed pod, the player's in a headset) ignite on their own cue
      else if (!v.built && !v.hasWalker && !(this.vrBaton && i === this.player) && t > arrive + 0.27) { v.ignite(); this.onMount(i); }
    });
    if (this.vrBaton && !this.cv[this.player].built && t > 0.9) {
      if (!this.prompt) { this.prompt = true; this.ctx.hud.coach('SQUEEZE TO IGNITE YOUR CYCLE'); }
      if (squeeze > 0.6 || t >= IGNITE_AT + 0.6) this.igniteVR();
    }
  }
  private igniteVR() { if (!this.vrBaton) return; this.vrBaton = false; const xm = this.ctx.xr, at = xm.handAnchor(xm.dominant).getWorldPosition(this.tmp); this.cv[this.player].ignite(at.clone()); this.ctx.hud.coach(null); xm.pulse('both', 0.9, 260); this.onMount(this.player); }
  /** Everyone mounted and the player seated: called when the countdown begins, however the intro ended. */
  finish() { this.cv.forEach((v, i) => { if (v.finishWalk()) this.onMount(i); else if (!v.built && !(this.vrBaton && i === this.player)) { v.ignite(); } }); this.igniteVR(); }
  /** True while the player's hands are still free (holding the baton) rather than on the grips. */
  get handsFree() { return this.vrBaton || !this.cv[this.player].built; }
  tick(dt: number) { if (this.seatT > 0) { this.seatT -= dt; if (this.seatT <= 0) { this.seated = true; this.ctx.engine.fadeTo(0, 3); } } }
  private onMount(i: number) {
    const { vfx, audio } = this.ctx, p = this.cv[i].root.position, col = this.colors[i];
    // a ring on the deck marks the landing; the build itself carries the moment, so nothing here hides it
    vfx.ring(p.x, p.y + 0.04, p.z, col, 0.4, 3.2, 0.7);
    if (i === this.player) audio.sfx('go');
    else if (!this.called) { this.called = true; audio.vo('jeer_intro', 'Rival: "Prepare yourself."', { x: p.x, y: p.y + 1.4, z: p.z }, 0.9); }
    else audio.sfx('spawn', { x: p.x, y: p.y + 1, z: p.z });
  }
  /** VR, before mounting: stands the viewer behind and beside their machine, facing it. `offset` = head position in rig space. */
  placeBeside(px: number, py: number, pz: number, yaw: number, offset: THREE.Vector3, turned = 0) {
    const rig = this.ctx.engine.rig, fx = Math.sin(yaw), fz = Math.cos(yaw), sx = px + fz * 4.4 - fx * 3, sz = pz - fx * 4.4 - fz * 3;
    rig.rotation.set(0, Math.atan2(-(px - sx), -(pz - sz)) - turned, 0); const off = this.tmp.copy(offset).setY(0).applyQuaternion(rig.quaternion); rig.position.set(sx - off.x, py + this.ctx.settings.vr.height, sz - off.z);
  }
}


export function recoveryHint(f:FallenRider, ctx:Ctx, device:string) {
  if (f.mount>0) return 'REMOUNTING';
  if (f.flip>0) return 'FLIPPING TO CYCLE';
  if (f.queued) return 'FLIP READY · LAUNCH ON LANDING';
  const key=(name:string)=>ctx.settings.bindings[name].replace(/^Key/,'').toUpperCase();
  if (device==='xr' || device==='pad') return 'STICK RUN · '+(device==='xr'?ctx.xr.labels.jump:'A')+' FLIP TO CYCLE';
  return key('moveLeft')+'/'+key('moveRight')+' MOVE · '+key('moveUp')+' RETURN · '+key('jump')+' FLIP TO CYCLE';
}
