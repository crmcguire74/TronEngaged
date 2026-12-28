import { Actor } from '../../engine/acting';
import { speak } from '../../app/lines';
import { district, discRotors } from '../../engine/architecture';
import { courtFrame, glassDeck, sideGlass } from './glassCourt';
import { grandstand } from '../../engine/grandstand';
import { meridianVault, vaultDeck } from './meridian';
import { ordnanceView } from './ordnanceView';
import { siegeView } from './siegeView';
import { deckFace, deckTier } from './deck';
import { skyline } from '../../engine/skyline';
import { equipArmor, armorProfile, suitLight } from '../../engine/regalia';
import { cityStreet, type StreetView } from './city';
import { STREET_ASSETS } from './streetKit';
import { monolithView } from './monolithView';
import { Bolts } from './weaponsView';
import { CollapseView } from './collapseView';
import { FallShaft, deckCracks, fallFade } from './fallView';
import { WeaponsView, armFighter, flyingArms, heldWeapon, toolModel, type Tool } from './weaponsView';
import { foundryVenue, orbitVenue } from './farVenues';
import { stormVenue, toppleVenue } from './skyVenues';
import { PLUNGE } from './turbulence';
import { descentVenue, expressVenue, type MovingVenue } from './movingVenue';
import { ARMS, BLAST, SLAM_REACH, WELL, STAFF_HITS, WAVE_COST } from './melee';
import { CONTACT } from './arena';
import { discClock, dressDisc, fitDisc, poseHeldDisc } from './discModel';
import { eventLabel } from '../../progression/types';
import { DiscHands } from './discHands';
import { mergeStatic } from '../../engine/merge';
import { disposeTree } from '../../engine/engine';
import * as THREE from 'three';
import { BaseSession, ctl, type Ctx, type SessionResult } from '../../app/context';
import type { Actions } from '../../input/input';
import type { Instance } from '../../engine/assets';
import { tuneEmissive } from '../../engine/assets';
import { Crowd, edgeBlock, gridFloor, hardlight, lights, venueFor, arenaSky, theme, type Theme } from '../../engine/env';
import { Ribbon } from '../../engine/vfx';
import { Wonder, ringSpots } from '../../engine/wonders';
import { Ambient } from '../../engine/ambient';
import { Drones, Patrol } from '../../engine/patrol';
import { angleLerp, clamp, damp, lerp, smooth, wrapAngle } from '../../engine/math';
import { buildDiscConfig } from '../../progression/build';
import { discFinalScore } from '../../progression/scoring';
import { DIFFICULTIES, type DifficultyId, type TierDefinition } from '../../progression/types';
import { fallDepth, DiscSim, emptyIntent, type Fighter } from './sim';
import type { SimEvent } from '../../engine/events';

const ION = 0x4fe3ff;
const GLYPH: Record<string, string> = { sentinel: '▲', guardian: '■', striker: '◆', ricochet: '◣', hunter: '◎', disruptor: '✕', commander: '★', bombard: '●', weaver: '∞', hive: '⁂', flicker: '✦', bastion: '⬢', duelist: '⚔' };

/** Injects a world-height reveal into a model's materials: used for materialise / de-materialise sequences. */
/**
 * Materialise-from-the-floor effect, plus an optional fresnel rim in the glow colour (`rim` > 0): the rim lets a dark
 * rider read against a dark machine at a distance, at no extra draw call or skinning pass.
 */
export function revealMaterials(root: THREE.Object3D, uni: { value: number }, glow = new THREE.Color(0.4, 0.9, 1), rim = 0.38, fracture?: THREE.Vector2) {
  root.traverse((o: any) => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      // chained, not replaced: a hook set earlier (the cycles' crisp light lines, cleanLines in view.ts) used to be
      // silently dropped here, so those machines rendered their soft painted glow instead
      const prev = m.onBeforeCompile, prevKey = prev && m.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : null;
      m.onBeforeCompile = (sh: any, r: any) => {
        prev?.call(m, sh, r);
        sh.uniforms.uReveal = uni; sh.uniforms.uRevealGlow = { value: glow }; sh.uniforms.uRim = { value: rim };
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vRY;').replace('#include <project_vertex>', '#include <project_vertex>\nvRY = (modelMatrix * vec4(transformed, 1.0)).y;');
        if (fracture) {
          sh.uniforms.uFracture = { value: fracture };
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCell;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCell = position;');
        }
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying float vRY; uniform float uReveal, uRim; uniform vec3 uRevealGlow;' + (fracture ? ' varying vec3 vCell; uniform vec2 uFracture;' : ''))
          .replace('#include <opaque_fragment>', `
            if (vRY > uReveal) discard;
            ${fracture ? `
            if (uFracture.x > 0.0) {
              // Anchor the fracture pattern to the bind pose. A ragged wave eats outwards from the chest.
              vec3 cell = vCell * 18.0;
              vec3 h = fract(floor(cell) * vec3(.1031,.1030,.0973));
              h += dot(h,h.yzx + 33.33);
              float noise = fract((h.x+h.y)*h.z);
              float front = uFracture.x * 1.65 - abs(vRY-uFracture.y) - noise*.43;
              if (front > .16) discard;
              vec3 edge = abs(fract(cell)-.5);
              float seam = smoothstep(.435,.495,max(edge.x,max(edge.y,edge.z)));
              outgoingLight += (uRevealGlow + vec3(.14)) *
                (seam * smoothstep(-.65,0.,front)*2.7 + smoothstep(-.09,.15,front)*2.2);
            }` : ''}

            #ifdef STANDARD
              // Narrow lacquer highlight over a softer coloured bounce, in linear space for both XR and desktop.
              float grazing = 1.0 - clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0);
              float g2 = grazing * grazing;
              outgoingLight += uRim * g2 * (uRevealGlow * (0.32 + 0.9 * g2) + vec3(0.13) * g2 * g2);
            #endif
            outgoingLight += uRevealGlow * (1.0 - smoothstep(0.0, 0.22, uReveal - vRY)) * 2.1;
            #include <opaque_fragment>
          `);
      };
      m.customProgramCacheKey = () => (prevKey ? prevKey() + '+' : '') + (rim > 0 ? 'reveal-rim' : 'reveal') + (fracture ? '-fracture' : ''); m.needsUpdate = true;
    }
  });
}

interface FighterView { actor?: Actor; tauntAt?: number; arm?: THREE.Group | null; armKey?: string; fracture: THREE.Vector2; detail?: (distance:number,scale:number)=>void; crystal?: THREE.Group; hitShell?: THREE.Mesh; hitFlash?: number; travel?: boolean; id: number; inst: Instance; root: THREE.Group; reveal: { value: number }; marker: THREE.Sprite | null; markerCtx: CanvasRenderingContext2D | null; markerTex: THREE.CanvasTexture | null; hpShown: number; shield: THREE.Mesh; tell: THREE.Mesh; tellT: number; tellDur: number; throwT: number; hitT: number; props: { hand?: THREE.Object3D; back?: THREE.Object3D; shield?: THREE.Object3D }; ring: THREE.Mesh; height: number; late: boolean; hold: number; greeted: boolean; yaw?: number; dead?: boolean; deathT: number; deathDur?: number; burst?: boolean; baseY?: number; hx?: number; hz?: number; popT?: number; scrub?: boolean; run?: boolean; lean?: number }
/** Seconds a staff swing is held back before it throws a blade of light. */
const WAVE_HOLD = 0.45;
/** Letting go of the grip mid-swing throws the staff: how long it must have been held, and how fast the hand must move. */
const HURL_GRIP = 0.2, HURL_SPEED = 1.7;
interface DiscView { id: number; root: THREE.Group; model: THREE.Object3D; /** alternate bodies for re-armed rivals */ lance: THREE.Object3D | null; arc: THREE.Object3D | null; found?: { kind: string; g: THREE.Group }; ribbon: Ribbon; rise: Ribbon | null; glow: THREE.Mesh; rim: THREE.MeshBasicMaterial | null; mark: THREE.Sprite | null; color: number; hostile: boolean; shown: number }
/** Rival discs are always this colour, whatever the rival's own colour: red means "this one can hurt you". */
const HOSTILE = 0xff4018, HOMING = 0xff2bd0, AMP = 0xffc23a;
let reticleTex: THREE.CanvasTexture | null = null;
/** A camera-facing bracket drawn round a rival disc, so it still reads when the disc itself is edge-on to you. */
function reticle(): THREE.CanvasTexture {
  if (reticleTex) return reticleTex; const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!; x.translate(64, 64); x.strokeStyle = '#fff'; x.lineCap = 'butt';
  x.lineWidth = 7; for (let i = 0; i < 4; i++) { x.beginPath(); x.arc(0, 0, 50, i * Math.PI / 2 + 0.3, (i + 1) * Math.PI / 2 - 0.3); x.stroke(); }
  x.lineWidth = 9; for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; x.beginPath(); x.moveTo(Math.cos(a) * 60, Math.sin(a) * 60); x.lineTo(Math.cos(a) * 38, Math.sin(a) * 38); x.stroke(); }
  return (reticleTex = new THREE.CanvasTexture(c));
}
/** A rival's disc: a black core in a bright serrated rim, so it reads as a coloured ring rather than a white glow. */
/**
 * A rival's disc: a black core in a bright rim, so it reads as a coloured shape rather than a white glow. The shape
 * escalates with the tier: a serrated ring early, a triangle from tier 11, a four-point star from tier 21 and on
 * every boss. Geometry is built once per form and shared.
 */
/**
 * A wide hexagonal deck: a dark slab with a bevelled lit rim, two inset hex rings and spokes of light from the centre,
 * so a wide arena reads as a different kind of place from the floating discs. A few hundred triangles.
 */
function hexDeck(r: number, color: number): THREE.Group {
  const g = new THREE.Group(), lit = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.4) }), dim = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(0.55) });
  const slab = new THREE.Mesh(deckTier(r,r*.9,.9,6), new THREE.MeshStandardMaterial({ color: 0x06080c, metalness: 0.55, roughness: 0.62 })); slab.position.y = -0.47; g.add(slab);
  const ring = (rr: number, w: number, m: THREE.Material, y: number) => { const t = new THREE.Mesh(new THREE.TorusGeometry(rr, w, 4, 6), m); t.rotation.x = Math.PI / 2; t.rotation.z = Math.PI / 6; t.position.y = y; g.add(t); };
  ring(r - 0.06, 0.07, lit, 0.0); ring(r * 0.66, 0.035, dim, 0.01); ring(r * 0.33, 0.035, dim, 0.01);
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2, sp = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, r * 0.94), dim); sp.position.set(Math.sin(a) * r * 0.47, 0.012, Math.cos(a) * r * 0.47); sp.rotation.y = a; g.add(sp); }
  return g;
}
let hazardTex: THREE.CanvasTexture | null = null;
/** Hazard sign for a failing deck: a red-rimmed warning triangle with a down arrow. */
function hazardSign(): THREE.CanvasTexture {
  if (hazardTex) return hazardTex; const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!;
  x.lineJoin = 'round'; x.beginPath(); x.moveTo(64, 10); x.lineTo(120, 110); x.lineTo(8, 110); x.closePath(); x.fillStyle = 'rgba(30,4,2,0.9)'; x.fill(); x.lineWidth = 9; x.strokeStyle = '#ff3a1c'; x.stroke();
  x.fillStyle = '#ffd23c'; x.beginPath(); x.moveTo(64, 96); x.lineTo(44, 66); x.lineTo(56, 66); x.lineTo(56, 40); x.lineTo(72, 40); x.lineTo(72, 66); x.lineTo(84, 66); x.closePath(); x.fill();
  return (hazardTex = new THREE.CanvasTexture(c));
}
/** What each hazard is called when it hurts you, and how to beat it when it ends a run. */
/** The opening banner carries the first two sentences; the briefing screen has the rest. */
const firstWords = (brief: string) => (brief.match(/[^.!?]+[.!?]+/g) ?? [brief]).slice(0, 2).join('').trim();
const VENUES = ['express', 'storm', 'descent', 'topple', 'orbit', 'foundry'] as const;
const VENUE_NAME = { express: 'EXPRESS DUEL', storm: 'STORM CONVOY', descent: 'FREEFALL LIFT', topple: 'FALLING TOWER', orbit: 'ZERO-G STATION', foundry: 'DISC FOUNDRY' } as const;
const CAUSE: Readonly<Record<string, readonly [string, string]>> = {
  strike: ['DRONE BLAST', 'a drone blast. Step out of the red circle, hold your shield, or shoot the drone'], airStrike: ['AIR STRIKE', 'an air strike. Leave the red ring before it closes'],
  sweep: ['RAIL SWEEP', 'a rail sweep. Jump it or stand to the side'], surge: ['DECK SURGE', 'a deck surge. Jump when the deck flashes yellow'], vent: ['STEAM VENT', 'a reactor vent. Stay off glowing circles'], beat: ['BEAT PAD', 'a beat pad. Step off when it fills'],
  slam: ['TOWER SLAM', 'the tower slamming into the city. Jump just before it lands'], gantry: ['TRACK BEAM', 'a beam on the express line. Jump the low ones, and stand in the blue half of the deck for a gate'], vents: ['FURNACE VENT', 'a furnace vent. Stand in the blue lane before the deck fires'], staff: ['CLOSE HIT', 'a rival up close. When the ring closes on it, block late to parry, dodge, or step back'], blade: ['PENDULUM', 'the pendulum. Jump as it reaches you'], monolith: ['TOWER', 'a falling tower. Step out of the red strip before it lands'], burn: ['BURNING DECK', 'burning deck. Keep moving'],
  mortar: ['MORTAR', 'a mortar shell. Leave the ring'], tether: ['TETHER', 'a tether. Jump it'], beam: ['CUTTER BEAM', 'a cutter beam. Do not walk through a red trail'], explosion: ['EXPLOSION', 'an exploding cell. Keep clear of red crystals'], fall: ['FALL', 'a fall. Hop off a deck once it starts to shake'],
};
export type DiscForm = 'ring' | 'tri' | 'star';
export const discForm = (tierId: number, boss: boolean): DiscForm => (boss || tierId > 20 ? 'star' : tierId > 10 ? 'tri' : 'ring');
const formGeo = new Map<DiscForm, { rim: THREE.BufferGeometry; core: THREE.BufferGeometry }>();
function formShapes(form: DiscForm) {
  let f = formGeo.get(form); if (f) return f;
  const outline = (r: number, pts: number, inner: number, round: number) => { const sh = new THREE.Shape(); const n = pts * (inner < 1 ? 2 : 1); for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2 + Math.PI / 2, rr = inner < 1 && i % 2 ? r * inner : r; const x = Math.cos(a) * rr, y = Math.sin(a) * rr; if (i === 0) sh.moveTo(x, y); else sh.lineTo(x, y); } void round; return sh; };
  const make = (sh: THREE.Shape, depth: number) => { const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1, curveSegments: 4 }); g.translate(0, 0, -depth / 2); g.rotateX(-Math.PI / 2); return g; };
  const shape = form === 'tri' ? (r: number) => outline(r, 3, 1, 0) : (r: number) => outline(r, 4, 0.48, 0);
  const rimSh = shape(0.5); rimSh.holes.push(new THREE.Path(shape(0.36).getPoints()));
  f = { rim: make(rimSh, 0.06), core: make(shape(0.37), 0.045) }; formGeo.set(form, f); return f;
}
function hostileDisc(form: DiscForm = 'ring'): { group: THREE.Group; rim: THREE.MeshBasicMaterial } {
  const g = new THREE.Group(), rim = new THREE.MeshBasicMaterial({ color: HOSTILE }), dark = new THREE.MeshBasicMaterial({ color: 0x06080b });
  if (form !== 'ring') { const f = formShapes(form); g.add(new THREE.Mesh(f.core, dark), new THREE.Mesh(f.rim, rim)); const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.08, 12), rim); g.add(hub); return { group: g, rim }; }
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 24), dark), ring = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.055, 8, 36), rim); ring.rotation.x = Math.PI / 2; g.add(core, ring);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.07, 12), rim); g.add(hub);
  const tooth = new THREE.ConeGeometry(0.075, 0.2, 3); tooth.rotateZ(-Math.PI / 2); tooth.scale(1, 0.35, 1);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, t = new THREE.Mesh(tooth, rim); t.position.set(Math.cos(a) * 0.43, 0, -Math.sin(a) * 0.43); t.rotation.y = a + 0.5; g.add(t); }
  return { group: g, rim };
}
/**
 * Every live cutter beam in one mesh: each beam point becomes a short upright blade of light, joined into a ribbon
 * that fades toward its tail. Rebuilt each frame from the sim's points (a few dozen at most), one draw call.
 */
class BeamView {
  readonly mesh: THREE.Mesh; private pos: Float32Array; private al: Float32Array; private idx: Uint16Array; private max = 400;
  constructor() {
    this.pos = new Float32Array(this.max * 2 * 3); this.al = new Float32Array(this.max * 2); this.idx = new Uint16Array(this.max * 6);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aA', new THREE.BufferAttribute(this.al, 1).setUsage(THREE.DynamicDrawUsage)); g.setIndex(new THREE.BufferAttribute(this.idx, 1).setUsage(THREE.DynamicDrawUsage)); g.setDrawRange(0, 0);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uColor: { value: new THREE.Color(0xff2a14) } },
      vertexShader: 'attribute float aA; varying float vA; void main(){ vA = aA; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 uColor; varying float vA; void main(){ gl_FragColor = vec4(uColor * 2.2, vA); }' });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4;
  }
  /** Each beam is its own strip: quads join consecutive points of one beam only, never one beam to the next. */
  update(discs: readonly { beam?: number[] }[], now: number) {
    let v = 0, n6 = 0; const P = this.pos, A = this.al, I = this.idx;
    for (const d of discs) {
      const b = d.beam; if (!b || b.length < 8) continue; const n = b.length / 4; if (v + n > this.max) break;
      for (let i = 0; i < n; i++) {
        const k = (v + i) * 2, a = Math.max(0, 1 - (now - b[i * 4 + 3]) / 1.1) * 0.85; P.set([b[i * 4], b[i * 4 + 1] - 0.13, b[i * 4 + 2], b[i * 4], b[i * 4 + 1] + 0.13, b[i * 4 + 2]], k * 3); A[k] = a * 0.6; A[k + 1] = a;
        if (i > 0) { const q = k - 2; I.set([q, q + 1, q + 2, q + 1, q + 3, q + 2], n6); n6 += 6; }
      }
      v += n;
    }
    const g = this.mesh.geometry; g.attributes.position.needsUpdate = true; g.attributes.aA.needsUpdate = true; g.index!.needsUpdate = true; g.setDrawRange(0, n6); this.mesh.visible = n6 > 0;
  }
}
interface PlatView { buzz?: number; cracks: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>; sign?: THREE.Sprite; klaxon?: number; root: THREE.Group; ring: THREE.Mesh; surge: THREE.Mesh; sink: number; beam: THREE.Mesh }

export class DiscSession extends BaseSession {
  readonly mode = 'discs' as const; sim: DiscSim; private th: Theme; private intent = emptyIntent();
  private fv = new Map<number, FighterView>(); private dv = new Map<number, DiscView>(); private pv: PlatView[] = []; private bv: THREE.Object3D[] = []; private av: { shutter?: THREE.Mesh<THREE.PlaneGeometry,THREE.ShaderMaterial>; label: THREE.Sprite; g: THREE.Group; fill: THREE.MeshBasicMaterial; mast: THREE.Mesh }[] = []; private ampSeen = false;
  private nextTaunt = 6; private wonder?: Wonder; private yaw = Math.PI; private pitch = -0.027; private crowd?: Crowd; private drones?: Drones; private look = new THREE.Vector3(); private sky: THREE.Mesh; private floor: THREE.Mesh; private wallMats: THREE.ShaderMaterial[] = []; private timed: THREE.ShaderMaterial[] = [];
  private v = new THREE.Vector3(); private v2 = new THREE.Vector3(); private camPos = new THREE.Vector3(); private camLook = new THREE.Vector3();
  private hopFade = false; private offset = new THREE.Vector3(); private recentred = -1; private vrDisc: THREE.Object3D | null = null; private introDone = false; private bossName = ''; private totalEnemies: number; private interfere = false; private lastHp: number; private early: boolean; private threw = false; private shielded = false; private drawT = 9; private called = false; private eye = new THREE.Vector3(); private arrows: THREE.Mesh[] = []; private slowT = 0; private slowDur = 1; private slowMin = 1; private tickAt = 0;

  private hangar?: Patrol;
  private street?: StreetView; private venue?: MovingVenue; private shaft?: FallShaft; private hole = new THREE.Vector3(); private quake?: ReturnType<typeof deckCracks>; private weapons!: WeaponsView;
  /** The found weapon in the player's hand, or null for a disc. */ private get tool(): Tool | null { const P = this.sim.player; return P.staffOut && P.staff ? 'staff' : P.arms?.kind ?? null; }
  private swingHeld = false; /** seconds the swing has been held back */ private waveT = 0; private waveWas = 0; private bolts!: Bolts; private drawMonoliths?: (time: number) => void; private fallPitch = 0; private gripT = 0; private collapse?: CollapseView; private ringT = 0;
  private contactTime = 0;
  private edgeAlert = false;
  private target?: THREE.Group;
  private sweep?: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
  private spin = new THREE.Quaternion();
  private drawSiege?: ReturnType<typeof siegeView>;
  static assets(tier: TierDefinition, skin: string): string[] { return ['char:' + skin, 'char:ivory', 'char:crimson', 'lodchar:ivory', 'lodchar:crimson', 'disc:azure', 'disc:ivory', 'disc:crimson', 'disc:identity', 'sword', 'hands', 'drone', ...(tier.modifiers.includes('roam') ? ['craft', 'arm:staff', ...STREET_ASSETS] : ['arm:staff', 'prop:weapon-pod', ...(VENUES.some((v) => tier.modifiers.includes(v)) ? ['prop:tram', 'prop:cargo-pod'] : [])]), 'arm:lance', 'arm:cleaver', 'arm:launcher', 'arm:trident']; }

  constructor(ctx: Ctx, tier: TierDefinition, diff: DifficultyId, seedSalt = 0) {
    super(ctx, tier, diff);
    this.sim = new DiscSim(buildDiscConfig(tier, diff, seedSalt)); this.th = theme(tier.environment);
    const glass = this.sim.cfg.arena.barriers.find(b=>b.glass && b.x>0);
    const skybridge = tier.modifiers.includes('skybridge');
    if (glass) this.th = {...this.th,accent:skybridge ? 0x75ffeb : 0xc4ebff,accent2:0xff724c};
    const vault = tier.modifiers.includes('meridian');
    if (vault) this.th = {...this.th,accent:0x87e4ff,accent2:0xff5927};
    this.totalEnemies = this.sim.enemiesRemaining(); this.lastHp = this.sim.player.hp; this.early = !tier.endless && tier.id <= 4; ctx.hud.vrMode = 'belt';
    const A = this.sim.cfg.arena, W = this.world, th = this.th, eng = ctx.engine;
    this.arms = ordnanceView(this.sim, W); this.bolts = new Bolts(W); if (this.sim.monoliths) this.drawMonoliths = monolithView(this.sim.monoliths, W, this.th.accent, 0xff5a34);
    if (tier.modifiers.includes('siege')) this.drawSiege = siegeView(W,tier.modifiers.includes('salvo') ? 2 : 1);
    this.sky = arenaSky(th, ctx.assets, venueFor(tier)); W.add(this.sky); this.timed.push(this.sky.material as THREE.ShaderMaterial);
    const L = lights(W, th, !A.districts && ctx.settings.quality === 'high' && !ctx.xr.presenting, 34, ctx.xr.presenting); L.key.position.set(10, 34, 16);
    const city = district(A.radius*2.35,th,tier.id,ctx.xr.presenting || ctx.settings.quality==='low');
    W.add(city);
    this.timed.push(city.material);
    if (!A.districts) W.add(discRotors(A.radius,th.accent));
    if (A.districts) {
      this.floor = gridFloor(A.radius * 2.5, th, 4, { sky: this.sky, fade: 135, glow: .25, hole: this.hole });
      this.street = cityStreet(A, this.sim.cfg.seed, this.bv, this.timed, ctx.assets);
      this.shaft = new FallShaft(-.02, th.accent, 0xff7a3c, this.hole); this.quake = deckCracks(8.5); (this.quake.material as THREE.MeshBasicMaterial).polygonOffset = true; W.add(this.floor, this.street.group, this.shaft.group, this.quake); if (this.sim.plunge) { this.collapse = new CollapseView(this.sim.plunge, th.accent, ION); W.add(this.collapse.group); }
      if (A.districts.some(d=>d.zone==='hangar') && !eng.reducedMotion && ctx.settings.quality!=='low') {
        this.hangar=new Patrol(ctx.assets,{cx:0,cz:0,radius:12,height:8,floorY:0,count:1,color:ION,scale:1.25});
        W.add(this.hangar.group);
      }
      this.target=new THREE.Group();
      const rim=new THREE.MeshBasicMaterial({color:0xff451f,side:THREE.DoubleSide});
      const iris=new THREE.Mesh(new THREE.RingGeometry(3.11,3.2,64),rim);
      const fill=new THREE.Mesh(new THREE.CircleGeometry(3.2,64),new THREE.MeshBasicMaterial({
        transparent:true,opacity:.22,color:0xff3712,depthWrite:false,side:THREE.DoubleSide
      }));
      this.target.add(iris,fill);
      for (let j=0;j<4;j++) {
        const arc=new THREE.Mesh(new THREE.RingGeometry(3.31,3.44,20,1,0,1.18),rim);
        arc.rotation.z=j*Math.PI/2;
        this.target.add(arc);
      }
      this.target.rotation.x=-Math.PI/2;
      this.target.visible=false;
      W.add(this.target);
      this.sweep = new THREE.Mesh(new THREE.BoxGeometry(16,.09,.14), new THREE.MeshBasicMaterial({color:0xff3815}));
      this.sweep.visible=false;
      W.add(this.sweep);
      const streetFloor = this.floor.material as THREE.ShaderMaterial;
      streetFloor.uniforms.uMix = { value: .27 };
      this.timed.push(streetFloor);
    } else {
      // pit floor far below the platforms
      const venue = VENUES.find((v) => tier.modifiers.includes(v)), lite = ctx.xr.presenting || ctx.settings.quality === 'low';
      this.shaft = new FallShaft(A.floor, th.accent, 0xff7a3c, this.hole, venue === 'storm'); W.add(this.shaft.group); this.floor = gridFloor(440, th, 7, { sky: this.sky, fade: 205, glow: 0.12, hole: this.hole }); this.floor.visible = !venue; this.floor.position.y = A.floor; W.add(this.floor); this.timed.push(this.floor.material as THREE.ShaderMaterial);
      const frameMat = new THREE.MeshStandardMaterial({ color: 0x070a11, roughness: 0.56, metalness: 0.7 });
      if (venue) {
        this.venue = venue === 'express' ? expressVenue(A, th, ctx.assets, lite, this.hole) : venue === 'storm' ? stormVenue(A, th, ctx.assets, lite, this.hole) : venue === 'topple' ? toppleVenue(A, th, ctx.assets, lite) : venue === 'orbit' ? orbitVenue(A, th, ctx.assets, lite) : venue === 'foundry' ? foundryVenue(A, th, ctx.assets, lite) : descentVenue(A, th, ctx.assets);
        W.add(this.venue.group); this.timed.push(...this.venue.timed); this.wallMats.push(...this.venue.timed); city.visible = false; if (venue === 'orbit' || venue === 'foundry') this.sky.visible = false; if (venue === 'storm') this.sky.position.y = -330; // up here the skyline sits below the cloud tops
      } else if (glass) {
        W.add(courtFrame(glass,skybridge));
        // Keep the outer ricochet boundary visible through the glass.
        const boundary = new THREE.Group();
        const wall = hardlight(th.accent,.026,.34,.0014);
        const span = 2*A.radius*Math.tan(Math.PI/A.sides);
        const height = A.ceiling-A.floor;
        for (const {nx,nz} of this.sim.walls) {
          const pane = new THREE.Mesh(new THREE.PlaneGeometry(span,height),wall);
          pane.position.set(nx*A.radius,A.floor+height*.5,nz*A.radius);
          pane.lookAt(0,pane.position.y,0);
          boundary.add(pane);
        }
        this.wallMats.push(wall); this.timed.push(wall);
        W.add(mergeStatic(boundary));
        if (skybridge) W.add(skyline(venueFor(tier),A.radius*2.2));
        else {
          const {bowl,audience}=grandstand(A.radius*1.37,5,tier.id%8<4 ? undefined : th.accent);
          W.add(bowl); this.timed.push(audience);
        }
      } else {
        // chamber: translucent hardlight walls on a structural frame — every ricochet surface is real, visible geometry
        const H = A.ceiling - A.floor, side = 2 * A.radius * Math.tan(Math.PI / A.sides), R = A.radius;
        const frame = new THREE.Group(), m = hardlight(this.th.accent, vault ? .095 : .18, 1.2, 0.004);
        this.wallMats.push(m); this.timed.push(m);
        const trim = new THREE.MeshBasicMaterial({ color: new THREE.Color(this.th.accent).multiplyScalar(1.8) });
        for (let i = 0; i < A.sides; i++) {
          const a = ((i + 0.5) / A.sides) * Math.PI * 2;
          const wall = new THREE.Mesh(new THREE.PlaneGeometry(side, H), m); wall.position.set(Math.cos(a) * R, A.floor + H / 2, Math.sin(a) * R); wall.lookAt(0, wall.position.y, 0); frame.add(wall);
          const ca = (i / A.sides) * Math.PI * 2, cr = R / Math.cos(Math.PI / A.sides);
          if (Math.abs(Math.sin(ca)) < .999) {
            const post = new THREE.Mesh(new THREE.BoxGeometry(.75, H + 6, .85), frameMat);
            post.position.set(Math.cos(ca) * cr, A.floor + H / 2, Math.sin(ca) * cr); post.rotation.y = -ca; frame.add(post);
            const strip = new THREE.Mesh(new THREE.BoxGeometry(.085, H, .085), trim);
            strip.position.set(Math.cos(ca) * (cr - .54), A.floor + H / 2, Math.sin(ca) * (cr - .54)); frame.add(strip);
          }
          for (const [y, t] of [[A.floor + 0.2, 0.3], [-1.5, 0.1]] as const) { const beam = new THREE.Mesh(new THREE.BoxGeometry(side + 0.6, t, 0.5), y === -1.5 ? trim : frameMat); beam.position.set(Math.cos(a) * (R + 0.2), y, Math.sin(a) * (R + 0.2)); beam.lookAt(0, y, 0); frame.add(beam); }
        }
        if (vault) {
          const {hall,crowd}=meridianVault(A);
          W.add(mergeStatic(frame),hall);
          this.timed.push(crowd);
        } else {
          // ceiling halo and light shafts
          const halo = new THREE.Mesh(new THREE.TorusGeometry(R * 0.55, 0.22, 8, A.sides * 8), trim); halo.rotation.x = Math.PI / 2; halo.position.y = A.ceiling - 0.6; frame.add(halo);
          const halo2 = new THREE.Mesh(new THREE.TorusGeometry(R * 0.2, 0.12, 8, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(th.accent2).multiplyScalar(1.6) })); halo2.rotation.x = Math.PI / 2; halo2.position.y = A.ceiling - 0.4; frame.add(halo2);
          W.add(mergeStatic(frame),skyline(venueFor(tier),R*1.95));
          this.crowd = new Crowd(R + 7, -4, 2, 75, th, A.sides); W.add(this.crowd.mesh);
          // broadcast drones circle just outside the hardlight walls, lenses on the player
          this.drones = new Drones(ctx.assets, ctx.xr.presenting || ctx.settings.quality === 'low' ? 0 : 2, th.accent, 1.1); W.add(this.drones.group);
        }
      }
      // Each playable surface follows the corresponding collision disc.
      this.sim.platforms.forEach((p) => {
        const root = new THREE.Group(); const col = p.side === 0 ? ION : th.accent2 === ION ? 0xff8a3c : th.accent2;
        // wide arenas stand on hexagonal slabs, not the round pedestals: a different place, not a bigger copy of the same one
        if (glass) root.add(glassDeck(p.r,glass));
        else if (vault) root.add(vaultDeck(p.r,col));
        else if (p.r > 8) root.add(hexDeck(p.r, p.side === 0 ? ION : th.accent2));
        else {
          // Stepped, solid decks with a recessed light band and a polished playing surface.
          const shell = new THREE.Group();
          const edge = new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(2.2) });
          for (const [r, y, h, mat] of [[1, -.12, .24, frameMat], [.98, -.29, .1, edge], [.96, -.52, .36, frameMat],
            [.78, -.74, .08, edge], [.68, -1.08, .6, frameMat]] as const) {
            const segment = new THREE.Mesh(deckTier(p.r*r,p.r*r*.99,h,56), mat);
            segment.position.y = y; shell.add(segment);
          }
          // Directional markings make the footing and distance to the rim legible in VR.
          for (const r of [.42,.87]) {
            const rail = new THREE.Mesh(new THREE.RingGeometry(p.r*r-.014,p.r*r+.014,56),edge);
            rail.rotation.x=-Math.PI/2; rail.position.y=.009; shell.add(rail);
          }
          for (let j=0; j<48; j++) {
            const a = j*Math.PI/24, key=j%4===0;
            const tick = new THREE.Mesh(new THREE.BoxGeometry(key?.074:.03,.012,p.r*(key?.075:.033)),edge);
            tick.rotation.y=a; tick.position.set(Math.sin(a)*p.r*.82,.008,Math.cos(a)*p.r*.82); shell.add(tick);
            if (key) {
              const fin = new THREE.Mesh(new THREE.BoxGeometry(.22,.7,p.r*.29),frameMat);
              fin.position.set(Math.sin(a)*p.r*.83,-.74,Math.cos(a)*p.r*.83); fin.rotation.set(.24,a,0,'YXZ'); shell.add(fin);
            }
          }
          root.add(mergeStatic(shell));
        }
        const ring = new THREE.Mesh(new THREE.TorusGeometry(p.r - (glass ? .038 : .12), glass ? .026 : .06, 6, 72), new THREE.MeshBasicMaterial({ color: col })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.04; root.add(ring);
        const surge = new THREE.Mesh(deckFace(p.r - .3, 48), new THREE.MeshBasicMaterial({ color: 0xffe14a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); surge.position.y = 0.06; root.add(surge);
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.9, 30, 12, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false })); beam.position.y = -17; root.add(beam);
        const cracks = deckCracks(p.r * .97); root.add(cracks);
        if (!p.def.ghost) W.add(root); this.pv.push({ root, ring, surge, sink: 0, beam, cracks });
      });
    }
    this.sim.barriers.forEach((b, i) => { if (!b.def.street) this.addBarrierView(i); });
    this.sim.amps.forEach(() => this.addAmpView());
    if (this.sim.core) this.buildCore();
    if (this.tier.modifiers.includes('cutter')) { this.beams = new BeamView(); this.world.add(this.beams.mesh); }
    for (const f of this.sim.fighters) this.addFighter(f);
    // VR: the held disc sits in the tracked throwing hand
    const equipped = 'disc:' + ctx.settings.disc;
    { const key = ctx.assets.has(equipped) ? equipped : 'disc:azure'; this.vrDisc = fitDisc(dressDisc(ctx.assets.instance(key).root, key.slice(5))); } this.vrDisc.visible = false; this.vrDisc.userData.shared = true;
    this.hands = new DiscHands(ctx.assets, ctx.settings.disc);
    W.add(this.hands.root);
    this.weapons = new WeaponsView(ctx.assets, W, this.sim, suitLight(ctx.settings.skin));
    // moving venues carry their own world, and a closed hall has no weather
    if (!this.venue && !vault) { this.wonder = new Wonder(venueFor(tier), th, { cx: 0, cz: 0, ground: A.floor, radius: A.radius * 1.35, spots: glass || A.districts ? [] : ringSpots(8, A.radius * 1.62, 8, Math.max(46, A.radius * 1.7), Math.PI / 8), seed: tier.id, lite: ctx.xr.presenting || ctx.settings.quality === 'low', calm: eng.reducedMotion, open: !glass }); W.add(this.wonder.group); }
    if (!vault && !glass && !this.venue) { this.ambient = new Ambient(th, { cx: 0, cz: 0, groundY: A.floor, rMin: 55, rMax: 150, hMin: 25, hMax: 70, seed: tier.id * 37, xr: ctx.xr.presenting, quality: ctx.settings.quality }); W.add(this.ambient.group); }
    W.add(ctx.vfx.group); ctx.vfx.clear();
    eng.setWorld(W);
    eng.scene.fog = glass ? new THREE.FogExp2(skybridge ? 0x062635 : 0x0b1931,.014) : vault ? new THREE.FogExp2(0x081322,.012) : new THREE.FogExp2(th.fog, th.fogDensity);
    ctx.hud.show('discs'); ctx.input.setPointerLock(true);
    ctx.audio.playMusic(tier.boss ? 'boss' : 'discs'); ctx.audio.ambience(tier.environment); ctx.audio.intensity = 0.3; ctx.audio.setCrowdBed(A.districts ? 0 : 0.015);
    this.introDur = tier.boss ? 5.5 : 4.2; this.outroDur = tier.boss ? 4.2 : 3.2;
    ctx.hud.banner(`${eventLabel(tier)} — ${tier.name.toUpperCase()}`, (this.venue ? VENUE_NAME[VENUES.find((v) => tier.modifiers.includes(v))!] + '  /  ' : '')+(glass ? skybridge ? 'SKYBRIDGE  /  ' : 'ICEHOUSE  /  ' : vault ? 'MERIDIAN VAULT  /  ' : '')+firstWords(tier.brief), this.introDur * 1000 - 400); if (tier.boss) ctx.audio.say('Warning. Prime opponent detected.'); if (tier.boss) setTimeout(() => ctx.audio.vo('final_round'), 1400);
    if (tier.boss) ctx.audio.sfx('boss');
    this.view(0, 1, ctx.input.actions);
  }

  /** Amplifier ring: a gold hoop with inward chevrons and a faint membrane, so it reads as "throw through here". */
  private addAmpView() {
    const g = new THREE.Group(), gold = new THREE.MeshBasicMaterial({ color: AMP, side: THREE.DoubleSide }), dim = new THREE.MeshBasicMaterial({ color: new THREE.Color(AMP).multiplyScalar(0.45) });
    g.add(new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.07, 10, 56), gold), new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.025, 6, 56), dim));
    const fill = new THREE.Mesh(new THREE.CircleGeometry(1.2, 48), new THREE.MeshBasicMaterial({ color: AMP, transparent: true, forceSinglePass: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })); g.add(fill);
    const chev = new THREE.Shape(); chev.moveTo(0, 0); chev.lineTo(-0.16, 0.2); chev.lineTo(-0.09, 0.2); chev.lineTo(0, 0.09); chev.lineTo(0.09, 0.2); chev.lineTo(0.16, 0.2); chev.closePath();
    const cg = new THREE.ShapeGeometry(chev); cg.translate(0, 0.98, 0);
    for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(cg, gold); m.rotation.z = (i / 6) * Math.PI * 2; g.add(m); }
    // a slim mast down to the floor so the ring is anchored in space, not floating trivia
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 6), dim);
    const sheet=document.createElement('canvas');
    sheet.width=512; sheet.height=80;
    const c=sheet.getContext('2d')!;
    c.fillStyle='#100e08'; c.fillRect(0,0,512,80);
    c.fillStyle='#ffc347'; c.fillRect(0,74,512,6);
    c.font='bold 34px monospace'; c.textAlign='center';
    c.fillText(this.sim.iris?'GOLD BOOST · RED RECALL':'THROW THROUGH ×1.6 DMG',256,53);
    const map=new THREE.CanvasTexture(sheet);
    map.colorSpace=THREE.SRGBColorSpace;
    const label=new THREE.Sprite(new THREE.SpriteMaterial({map,depthWrite:false}));
    label.scale.set(3.25,.51,1);
    // One transparent pass for the twelve beveled shutter blades and their moving edge.
    const shutter=this.sim.iris ? new THREE.Mesh(new THREE.PlaneGeometry(2.5,2.5),new THREE.ShaderMaterial({
      uniforms:{radius:{value:1.25}}, transparent:true, depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
      vertexShader:`varying vec2 p;
        void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 p; uniform float radius;
        void main(){
          float d=length(p);
          if(d>1.25 || d<radius) discard;
          float blade=fract(atan(p.y,p.x)*1.90986+d*.67);
          vec3 metal=mix(vec3(.16,.005,.02),vec3(.96,.055,.018),blade);
          if(blade<.065) metal=vec3(1.,.24,.13);
          if(d-radius<.055) metal=radius<.8 ? vec3(1.,.92,.56) : vec3(1.,.64,.07);
          gl_FragColor=vec4(metal,.91);
        }`
    })) : undefined;
    if (shutter) this.world.add(shutter);
    this.world.add(mergeStatic(g), mast,label); this.av.push({ shutter, label, g, fill: fill.material as THREE.MeshBasicMaterial, mast });
  }
  private addBarrierView(i: number) {
    const b = this.sim.barriers[i], d = b.def; let obj: THREE.Object3D;
    if (d.glass) obj = sideGlass(d);
    else if (d.pillar) obj = edgeBlock(d.hx * 2, d.hy * 2, d.hz * 2, this.th.accent);
    else if (d.volatile) {
      const g = new THREE.Group(); const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.75), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff5533).multiplyScalar(2) }));
      const shell = new THREE.Mesh(new THREE.OctahedronGeometry(1.15), new THREE.MeshBasicMaterial({ color: 0xffd0a0, wireframe: true, transparent: true, opacity: 0.8 })); g.add(core, shell); obj = g;
    } else {
      const col = d.lift ? 0xff3920 : d.hp > 0 ? 0xffb62e : d.orbit ? this.th.accent2 : 0xbfe9ff; const mat = hardlight(col, d.hp > 0 ? 0.5 : 0.3, 1.5, 0.035); this.timed.push(mat);
      const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.BoxGeometry(d.hx * 2, d.hy * 2, d.hz * 2), mat); g.add(m);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: new THREE.Color(col).multiplyScalar(1.6) })); g.add(edges);
      if (d.lift) {
        const ribs = new THREE.Group();
        const metal = new THREE.MeshStandardMaterial({color:0x1d2635,metalness:.7,roughness:.25});
        for (const s of [-1,1]) {
          const spar = new THREE.Mesh(new THREE.BoxGeometry(.2,2*d.hy,.52),metal);
          spar.position.x=s*(d.hx-.1); ribs.add(spar);
          for (let k=0;k<7;k++) {
            const blade = new THREE.Mesh(new THREE.BoxGeometry(.48,.095,.5),metal);
            blade.position.set(s*(d.hx-.3),k*.56-1.68,0); blade.rotation.z=s*.45; ribs.add(blade);
          }
        }
        g.add(mergeStatic(ribs));
      }
      obj = g;
    }
    obj.position.set(b.x, b.y, b.z); obj.rotation.y = b.yaw; this.world.add(obj); this.bv[i] = obj;
  }

  private addFighter(f: Fighter) {
    const key = 'char:' + (f.isPlayer ? this.ctx.settings.skin : f.arch.model);
    const inst = this.ctx.assets.instance(key, { cloneMaterials: true }); const root = new THREE.Group(); root.add(inst.root); inst.root.scale.setScalar(f.arch.scale);
    const detail = f.isPlayer || f.arch.boss ? undefined : this.ctx.assets.detailFor(inst.root,key);

    // rivals built on the pale runner carry their archetype colour in their circuit lines, so each type reads at a glance
    if (!f.isPlayer && f.arch.model === 'ivory' && !inst.missing) inst.root.traverse((o: any) => { if (o.isMesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m.emissive && (m.emissiveMap || m.emissive.getHex() !== 0)) { m.emissive.set(f.arch.tint); m.emissiveIntensity = Math.max(m.emissiveIntensity, 3); } else if (m.color) m.color.lerp(new THREE.Color(f.arch.tint), 0.14); });
    const accent = f.isPlayer ? suitLight(this.ctx.settings.skin) : f.arch.tint;
    equipArmor(inst.root, accent, f.isPlayer ? 'pilot' : armorProfile(f.kind,!!f.arch.boss), key==="char:ivory");
    const fracture = new THREE.Vector2();
    const reveal = { value: f.isPlayer ? 50 : -5 };
    if (!inst.missing) revealMaterials(inst.root, reveal, new THREE.Color(accent).multiplyScalar(.72), f.arch.boss ? .45 : .24, fracture);
    const props: FighterView['props'] = {}; inst.root.traverse((o) => { if (o.name === 'PropDiscMesh') props.hand = o; else if (o.name === 'PropDiscBackMesh') props.back = o; else if (o.name === 'PropShieldMesh') props.shield = o; });
    const col = f.isPlayer ? ION : f.arch.tint;
    const shield = new THREE.Mesh(new THREE.CircleGeometry(1.05, 48), hardlight(col, 0.9, 3, 0.07, { radial: true, body: 0.2 })); shield.visible = false; root.add(shield); this.timed.push(shield.material as THREE.ShaderMaterial);
    const tell = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.36, 4, 1, 0.25, Math.PI * 2 - 0.5), new THREE.MeshBasicMaterial({ color: HOSTILE, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })); tell.visible = false; root.add(tell);
    const ring = new THREE.Mesh(new THREE.RingGeometry(f.isPlayer ? 0.62 : 0.82, f.isPlayer ? 0.72 : 1.0, f.isPlayer ? 40 : f.arch.boss ? 6 : 3 + (Object.keys(GLYPH).indexOf(f.kind) % 4)), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.07; root.add(ring);
    let marker: THREE.Sprite | null = null, markerCtx: CanvasRenderingContext2D | null = null, markerTex: THREE.CanvasTexture | null = null;
    if (!f.isPlayer) { const c = document.createElement('canvas'); c.width = 256; c.height = 96; markerCtx = c.getContext('2d')!; markerTex = new THREE.CanvasTexture(c); marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: markerTex, transparent: true, depthWrite: false, depthTest: false, sizeAttenuation: false })); marker.scale.set(0.16, 0.06, 1); marker.position.y = 2.15 * f.arch.scale + 0.35; marker.renderOrder = 50; root.add(marker); }
    this.world.add(root);
    // the player's hit shell: a red glow that wraps the body for a beat when a disc lands, so the blow is seen on the body
    let hitShell: THREE.Mesh | undefined; if (f.isPlayer) { hitShell = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); hitShell.scale.set(0.55, 1.05, 0.55); hitShell.position.y = 1.0; hitShell.visible = false; root.add(hitShell); }
    const fvv: FighterView = { fracture, detail, hitShell, hitFlash: 0, id: f.id, inst, root, reveal, marker, markerCtx, markerTex, hpShown: -1, shield, tell, tellT: 0, tellDur: 1, throwT: 0, hitT: 0, props, ring, height: 1.85 * f.arch.scale, late: false, hold: 0, greeted: false, deathT: 0 };
    if(f.kind==='prism'){
      const crystal=new THREE.Group();
      const glass=new THREE.MeshBasicMaterial({color:0xcb71ff});
      for (let j=0;j<6;j++) {
        const a=j*Math.PI/3;
        const shard=new THREE.Mesh(new THREE.OctahedronGeometry(1),glass);
        shard.scale.set(.065,.46,.09);
        shard.position.set(.73*Math.cos(a),1.13+.23*Math.sin(2*a),.73*Math.sin(a));
        shard.rotation.z=.27; crystal.add(shard);
      }
      mergeStatic(crystal); root.add(crystal); fvv.crystal=crystal;
    }
    this.fv.set(f.id, fvv); inst.play('Idle', 0);
    for (const id of f.discIds) this.addDisc(id, f);
  }
  // ---------------------------------------------------------------- core breach and power nodes
  private seenNode = false; private fallFrom = new THREE.Vector3(); /** >0 while the player is falling: seconds since they went over the edge */ private fallCam = 0; private hands: DiscHands; private beams: BeamView | null = null; private seenCut = false; private locked = new Set<number>(); private ambient?: Ambient;
  private coreV: { root: THREE.Group; shell: THREE.Group; core: THREE.Mesh; coreMat: THREE.MeshBasicMaterial; halo: THREE.Mesh; pips: THREE.MeshBasicMaterial[] } | null = null;
  private nodeV = new Map<number, { g: THREE.Group; kind: string }>();
  /**
   * The core: a white-hot sphere inside a ring shield of hardlight slats with one open gap, turning slowly. A beam drops
   * from it, and six pips under it count down what is left.
   */
  private buildCore() {
    const c = this.sim.core!, root = new THREE.Group(), shell = new THREE.Group(), col = this.th.accent2;
    const coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffffff) }); const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.3, 2), coreMat);
    const halo = new THREE.Mesh(new THREE.SphereGeometry(1.7, 20, 14), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false })); root.add(core, halo);
    // slats fill the circle except the gap, which is centred on local +X (the sim measures the gap from +X)
    const slat = hardlight(col, 0.42, 1.4, 0.03); this.timed.push(slat); const N = 26, gap = c.gap;
    for (let i = 0; i < N; i++) { const a = gap / 2 + (i + 0.5) * ((Math.PI * 2 - gap) / N); const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.6, ((Math.PI * 2 - gap) / N) * 2.5 * 0.86), slat); m.position.set(Math.cos(a) * 2.5, 0, Math.sin(a) * 2.5); m.rotation.y = -a; shell.add(m); }
    for (const y of [-1.85, 1.85]) { const r = new THREE.Mesh(new THREE.TorusGeometry(2.5, 0.05, 6, 64, Math.PI * 2 - gap), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(1.4) })); r.rotation.x = Math.PI / 2; r.rotation.z = gap / 2; r.position.y = y; shell.add(r); }
    // gap markers: two bright posts either side of the opening, so it reads as a doorway at any distance
    for (const sgn of [-1, 1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 4.2, 0.16), new THREE.MeshBasicMaterial({ color: 0xffffff })); post.position.set(Math.cos(sgn * gap / 2) * 2.5, 0, Math.sin(sgn * gap / 2) * 2.5); shell.add(post); }
    root.add(mergeStatic(shell));
    const pips: THREE.MeshBasicMaterial[] = []; for (let i = 0; i < c.max; i++) { const m = new THREE.MeshBasicMaterial({ color: col }); const p = new THREE.Mesh(new THREE.OctahedronGeometry(0.22), m); p.position.set((i - (c.max - 1) / 2) * 0.65, -3, 0); root.add(p); pips.push(m); }
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.9, 30, 12, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false })); beam.position.y = -16; root.add(beam);
    root.position.set(c.x, c.y, c.z); this.world.add(root); this.coreV = { root, shell, core, coreMat, halo, pips };
  }
  private animateObjectives(dt: number, _a: Actions) {
    const t = this.ctx.engine.elapsed, c = this.sim.core, cv = this.coreV;
    // three's rotation.y turns +X towards -Z, the sim's angle turns +X towards +Z: hence the minus
    if (c && cv) { cv.shell.rotation.y = -c.rot; cv.core.rotation.y = t * 0.8; cv.core.scale.setScalar(1 + 0.06 * Math.sin(t * 5) + c.flash * 0.5); cv.coreMat.color.setScalar(1 + c.flash * 2); (cv.halo.material as THREE.MeshBasicMaterial).opacity = 0.16 + 0.08 * Math.sin(t * 3) + c.flash; }
    for (const n of this.sim.nodes) { const v = this.nodeV.get(n.id); if (!v) continue; v.g.position.set(n.x, n.y, n.z); v.g.children[0].rotation.y = t * 2.4; v.g.children[0].position.y = 1.2 + Math.sin(t * 3 + n.id) * 0.12; v.g.visible = n.life > 3 || Math.sin(t * 18) > 0; }
  }
  private nodeMesh(kind: string): THREE.Group {
    const col = kind === 'split' ? 0x6dffb0 : kind === 'pierce' ? 0xff4fd8 : 0xffd23c, g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(1.4) });
    const gem = new THREE.Mesh(kind === 'split' ? new THREE.TetrahedronGeometry(0.42) : kind === 'pierce' ? new THREE.ConeGeometry(0.22, 0.8, 4) : new THREE.OctahedronGeometry(0.4), m); gem.position.y = 1.2; g.add(gem);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.95, 32), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04; g.add(ring);
    const col2 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 6, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false })); col2.position.y = 1.2; g.add(col2);
    return g;
  }
  // Reuse the geometry, material, glow and both trail buffers on subsequent volleys.
  private spareBlades: DiscView[] = [];
  private addDisc(id: number, f: Fighter) {
    const blade = this.sim.disc(id);
    if (!blade) return;
    if (blade.temp) {
      const idx = this.spareBlades.findIndex(v => v.hostile !== f.isPlayer);
      if (idx >= 0) {
        const [view] = this.spareBlades.splice(idx,1);
        view.id = id;
        view.shown = 0;
        this.dv.set(id,view);
        return;
      }
    }
    const d = blade; const hostile = !f.isPlayer, color = hostile ? HOSTILE : ION; const root = new THREE.Group();
    // yours keeps the supplied model and a cool blue trail; a rival's is a red serrated ring with a cross-shaped trail and a bracket that faces you
    let model: THREE.Object3D, rim: THREE.MeshBasicMaterial | null = null, mark: THREE.Sprite | null = null, rise: Ribbon | null = null;
    if (hostile) { const h = hostileDisc(discForm(this.tier.id, !!f.arch.boss)); model = h.group; rim = h.rim; mark = new THREE.Sprite(new THREE.SpriteMaterial({ map: reticle(), color: HOSTILE, transparent: true, opacity: 0, depthWrite: false })); mark.renderOrder = 40; root.add(mark); rise = new Ribbon(color, 18, 0.5, true, 0.25); }
    else if (d.temp) {
      // Split grants two narrow shards. Only the centre projectile carries the equipped model.
      model = new THREE.Mesh(new THREE.OctahedronGeometry(.115), new THREE.MeshBasicMaterial({color:0x69ffbd}));
    } else {
      // the player throws whichever disc is equipped; rivals keep their own kind
      const key = 'disc:' + (f.isPlayer ? this.ctx.settings.disc || d.kind : d.kind);
      const have = this.ctx.assets.has(key) ? key : 'disc:' + d.kind; model = fitDisc(dressDisc(this.ctx.assets.instance(have).root, have.slice(5)));
    }
    root.add(model);
    // Rivals can re-arm mid-fight, so each projectile carries all three bodies and shows whichever is in flight: the
    // ring, a slim lance bolt, or the arc blade. Swapping visibility costs nothing next to rebuilding the node.
    let lance: THREE.Object3D | null = null, arc: THREE.Object3D | null = null;
    if (hostile && !d.temp) {
      const lg = new THREE.Group();
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.02, 1.5, 8), new THREE.MeshBasicMaterial({ color: 0xcfe9ff }));
      shaft.rotation.x = Math.PI / 2; lg.add(shaft);
      const halo = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.03, 1.1, 8, 1, true), new THREE.MeshBasicMaterial({ color: HOSTILE, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      halo.rotation.x = Math.PI / 2; halo.position.z = -0.2; lg.add(halo);
      lance = lg; lg.visible = false; root.add(lg);
      if (this.ctx.assets.has('sword')) {
        const sw = this.ctx.assets.instance('sword', { cloneMaterials: true }).root;
        // the blade file is four units long down +X: lay it across the flight path and bring it to about a metre
        sw.scale.setScalar(0.26); sw.rotation.set(0, 0, Math.PI / 2); sw.position.set(0, 0, 0);
        tuneEmissive(sw, 2.2); arc = new THREE.Group(); arc.add(sw); arc.visible = false; root.add(arc);
      }
    }
    const glow = new THREE.Mesh(new THREE.RingGeometry(hostile ? 0.4 : 0.22, hostile ? 0.52 : 0.34, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: hostile ? 0.4 : 0.55, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })); glow.rotation.x = -Math.PI / 2; root.add(glow);
    const ribbon = new Ribbon(color, hostile ? 14 : 26, 0.3, false, 0.3); this.world.add(root, ribbon.mesh); if (rise) this.world.add(rise.mesh); root.visible = false; ribbon.mesh.visible = false; if (rise) rise.mesh.visible = false;
    this.dv.set(id, { id, root, model, lance, arc, ribbon, rise, glow, rim, mark, color, hostile, shown: 0 });
  }
  /**
   * In a headset there is no screen edge to put a warning on, so a disc bearing down from outside your view gets a red
   * chevron floating at the edge of vision on that side. Discs you can already see are marked by their own bracket.
   */
  private drawIncoming(list: { x: number; y: number; z: number; tca: number; homing: boolean }[], t: number) {
    const cam = this.ctx.engine.camera, { audio } = this.ctx; let soonest = 9;
    for (const d of list) soonest = Math.min(soonest, d.tca);
    // a quickening tick as the nearest one closes, so you can hear it without looking
    if (soonest < 1.1 && this.phase === 'play' && t > this.tickAt) { this.tickAt = t + 0.09 + soonest * 0.28; audio.sfx('prox'); }
    if (!this.xr) { for (const m of this.arrows) m.visible = false; return; }
    while (this.arrows.length < 3) { const sh = new THREE.Shape(); sh.moveTo(0, 0.05); sh.lineTo(0.034, -0.012); sh.lineTo(0.014, -0.012); sh.lineTo(0, 0.018); sh.lineTo(-0.014, -0.012); sh.lineTo(-0.034, -0.012); sh.closePath(); const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), new THREE.MeshBasicMaterial({ color: HOSTILE, transparent: true, depthTest: false, depthWrite: false })); m.renderOrder = 9000; m.visible = false; cam.add(m); this.arrows.push(m); }
    list.sort((a, b) => a.tca - b.tca); const inv = this.v2;
    this.arrows.forEach((m, i) => {
      const d = list[i]; if (!d) { m.visible = false; return; }
      inv.set(d.x, d.y, d.z); cam.worldToLocal(inv); const off = Math.atan2(Math.hypot(inv.x, inv.y), -inv.z); if (off < 0.5) { m.visible = false; return; } // in view: its bracket does the job
      const a = Math.atan2(inv.y, inv.x), urge = clamp(1 - d.tca / 1.5, 0, 1); m.visible = true; m.position.set(Math.cos(a) * 0.3, Math.sin(a) * 0.24, -0.85); m.rotation.z = a - Math.PI / 2; m.scale.setScalar(1 + urge * 1.3);
      const mm = m.material as THREE.MeshBasicMaterial; mm.color.setHex(d.homing ? HOMING : HOSTILE); mm.opacity = 0.55 + 0.45 * Math.abs(Math.sin(t * (6 + urge * 16)));
    });
  }
  /** A held beat: play slows to `min` speed, then eases back over `dur` seconds. Kills use it so the eye can find them. */
  private slow(dur: number, min: number) { if (min <= this.slowMin || this.slowT <= 0) { this.slowT = dur; this.slowDur = dur; this.slowMin = min; } }
  private drawMarker(v: FighterView, f: Fighter) {
    const x = v.markerCtx!; x.clearRect(0, 0, 256, 96); const hex = '#' + new THREE.Color(f.arch.tint).getHexString();
    x.font = '600 34px "Saira Condensed", sans-serif'; x.textAlign = 'center'; x.fillStyle = hex; x.fillText(f.arch.boss ? '♛' : GLYPH[f.kind] ?? '▲', 128, 36);
    const w = f.arch.boss ? 220 : 130, x0 = 128 - w / 2; x.fillStyle = 'rgba(8,12,18,0.8)'; x.fillRect(x0 - 2, 50, w + 4, 14); x.fillStyle = hex; x.fillRect(x0, 52, w * clamp(f.hp / f.maxHp, 0, 1), 10);
    x.strokeStyle = 'rgba(255,255,255,0.5)'; x.lineWidth = 1; x.strokeRect(x0 - 2.5, 49.5, w + 5, 15);
    if (f.shieldLock > 0) { x.fillStyle = '#fff'; x.font = '600 18px "Saira Condensed", sans-serif'; x.fillText('SHIELD DOWN', 128, 86); }
    v.markerTex!.needsUpdate = true; v.hpShown = f.hp + (f.shieldLock > 0 ? 0.5 : 0);
  }

  // ------------------------------------------------------------ lifecycle
  protected intro(k: number, dt: number) {
    const P = this.sim.player, cam = this.ctx.engine.camera;
    for (const f of this.sim.fighters) { const v = this.fv.get(f.id); if (!v || f.isPlayer) continue; const t = clamp((k - 0.5) / 0.4, 0, 1); v.reveal.value = f.y - 0.2 + t * 2.8 * f.arch.scale; if (t > 0 && t < 1 && Math.random() < 0.5) this.ctx.vfx.motes(f.x, f.y, f.z, f.arch.tint, 0.6, 2, 3); if (t >= 1) v.reveal.value = 50;
      // once formed, each rival draws its disc; the first one calls the player out
      if (t >= 1 && !v.greeted) { v.greeted = true; v.inst.play('GrabDisc', 0.15, true); v.hold = 1.5; if (!this.called) { this.called = true; this.ctx.audio.vo('jeer_intro', `${f.arch.label}: "Prepare yourself."`, { x: f.x, y: f.y + 1.6, z: f.z }, 1, 'jeer_intro_' + f.kind); } }
    }
    if (this.xr) return;
    if (this.sim.district) {
      this.camPos.set(0, lerp(6, 2.2, smooth(k)), P.z + 4.5);
      cam.position.copy(this.camPos); cam.lookAt(0, 1.45, P.z - 22);
      return;
    }
    // camera travels through the stadium, reveals the layout, then settles behind the player
    const e = smooth(k), a = lerp(Math.PI * 0.85, 0, e), r = lerp(30, 4.6, e), h = lerp(13, 2.3, e);
    this.camPos.set(P.x + Math.sin(a) * r + 0.9 * e, P.y + h, P.z + Math.cos(a) * r);
    this.camLook.set(lerp(0, P.x, e), lerp(2, P.y + 1.6, e), lerp(-4, P.z - 8, e));
    cam.position.copy(this.camPos); cam.lookAt(this.camLook);
  }
  protected onCountdown() { this.introDone = true; for (const v of this.fv.values()) v.reveal.value = 50; this.ctx.audio.sfx('spawn'); const P = this.sim.player; this.ctx.vfx.ring(P.x, P.y + 1.3, P.z, ION, 0.1, 1, 0.5); }
  private low = false;
  protected onStart() {
    this.ctx.audio.intensity = 0.6; const v = VENUES.find((n) => this.tier.modifiers.includes(n)), set = this.sim.district ? 'street' : v === 'express' ? 'express' : v === 'orbit' ? 'weightless' : v === 'foundry' ? 'furnace' : null;
    if (set) setTimeout(() => { if (this.phase === 'play') speak(this.ctx.audio, set); }, 2600);
  }
  /** 🩸 One warning each time the player drops under a third, not one per hit. */
  private callHurt(hp: number, max: number) { const low = hp > 0 && hp < max * .34; if (low && !this.low) speak(this.ctx.audio, 'hurt'); if (hp > max * .5 || low) this.low = low; }

  protected step(dt: number, a: Actions, first: boolean) {
    const it = this.intent, P = this.sim.player, xr = this.ctx.xr;
    let fy: number, mx = a.moveX, my = a.moveY;
    if (this.xr) {
      fy = xr.headYaw(); const s = this.ctx.settings.vr;
      // aim is settled once per rendered frame; the frame the hand opens is the throw
      if (first) {
        const releasing = this.wasHeld && !a.throwHeld && P.winding; this.wasHeld = a.throwHeld;
        if (releasing) this.throwAim(); else { this.aim.copy(xr.aimDir); this.aimPower = 1; }
      }
      // while only shielding, defence faces where the head faces; while throwing, the hand aims
      const guard = a.shieldHeld && !a.throwHeld && !P.winding, dir = this.aim;
      // the shield rides the off-hand forearm, so it blocks where that arm presents it (head direction if it is held flat)
      let gx = Math.sin(fy), gz = Math.cos(fy);
      if (guard) { const n = this.v2.set(xr.offhand === 'left' ? -1 : 1, 0, 0).applyQuaternion(xr.handAnchor(xr.offhand).getWorldQuaternion(this.qa)), hl = Math.hypot(n.x, n.z); if (hl > 0.4) { gx = n.x / hl; gz = n.z / hl; } }
      it.ax = guard ? gx : dir.x; it.ay = guard ? 0 : dir.y; it.az = guard ? gz : dir.z; it.power = this.aimPower; it.ox = xr.aimOrigin.x; it.oy = xr.aimOrigin.y; it.oz = xr.aimOrigin.z;
      mx *= s.moveSpeed; my *= s.moveSpeed;
    } else {
      fy = this.yaw; const cp = Math.cos(this.pitch);
      // aim converges on the reticle point so the throw goes where the crosshair is
      const fx = Math.sin(this.yaw) * cp, fyv = Math.sin(this.pitch), fz = Math.cos(this.yaw) * cp;
      const tx = this.camPos.x + fx * 55 - P.x, ty = this.camPos.y + fyv * 55 - (P.y + 1.4), tz = this.camPos.z + fz * 55 - P.z, l = Math.hypot(tx, ty, tz) || 1;
      it.ax = tx / l; it.ay = ty / l; it.az = tz / l; it.power = 1; it.ox = undefined;
    }
    const sx = Math.sin(fy), sz = Math.cos(fy); it.mx = sx * my + -sz * mx; it.mz = sz * my + sx * mx;
    const ml = Math.hypot(it.mx, it.mz); if (ml > 1) { it.mx /= ml; it.mz /= ml; }
    // hop target: in a headset the platform being looked at, whatever the stick is doing; elsewhere the direction pushed comes first
    if (first) {
      const g = this.xr ? xr.headForward(this.v2) : this.v2.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)), gl = Math.hypot(g.x, g.z) || 1, look = [g.x / gl, g.z / gl], push = ml < 0.3 ? look : [it.mx / Math.min(1, ml), it.mz / Math.min(1, ml)];
      this.hopTo = -1; for (const [x, z] of this.xr ? [look, push] : [push, look]) { this.hopTo = this.sim.hopTarget(P, x, z); this.hopDir.set(x, 0, z); if (this.hopTo >= 0) break; }
      if (a.jump) {
        this.jumpT = 0.5; const why = this.hopTo < 0 || this.sim.interfereT > 0 ? this.sim.hopRefused(P, look[0], look[1]) : '';
        if (why) this.ctx.hud.toast({ jammed: 'TRANSFER JAMMED', down: 'THAT PLATFORM IS GONE', far: 'TOO FAR TO JUMP · WAIT FOR IT TO COME CLOSER' }[why], 'warn');
      }
    }
    // ⏱️ a press made mid-jump or while staggered is kept for a moment instead of being lost
    this.jumpT = Math.max(0, this.jumpT - dt); const wantJump = this.jumpT > 0 && !P.falling && !P.hop;
    if (wantJump && this.hopTo >= 0) { it.mx = this.hopDir.x; it.mz = this.hopDir.z; }
    // in a headset the same squeeze that grips the next disc would also recall one in flight, so recall waits for an empty hand
    it.throwHeld = a.throwHeld; it.shield = a.shieldHeld; it.jump = wantJump; it.dodge = first && a.dodge; it.recall = first && a.recall && (!this.xr || this.sim.heldDiscs(P) === 0 || (a.shieldHeld && this.sim.ordnance.focus >= 1));
    if (this.ctx.settings.autoRecall && first && this.sim.heldDiscs(P) === 0 && this.sim.discs.some((d) => d.owner === P.id && d.state === 'flying' && d.age > 1.8)) it.recall = true;
    // the weapon in hand decides what the throw button does. It never changes by itself: only a pickup, a last charge or the swap button does that
    if (first && a.disc) this.sim.melee.stow();
    const staff = !!P.staffOut && !P.falling && this.phase === 'play'; it.swing = it.wave = it.thrust = it.hurl = false;
    if (staff) { it.recall = false;
      const charging = this.xr ? xr.trigger : a.throwHeld; this.waveT = charging ? this.waveT + dt : 0; const armed = this.waveT > WAVE_HOLD;
      if (this.xr) { // a real swing strikes; the same swing with the trigger held long enough lets the blade go
        const hit = first && xr.handVel.length() > 2.3; it.ax = Math.sin(fy); it.az = Math.cos(fy); it.ay = 0; if (hit && armed) { it.wave = true; const g = xr.headForward(this.v2); it.ax = g.x; it.ay = g.y * .6; it.az = g.z; this.waveT = 0; } else it.swing = hit;
        // a stab along the line of sight is a thrust; opening the grip mid-swing lets the staff go
        if (it.swing) { const g = xr.headForward(this.v2); it.thrust = (xr.handVel.x * g.x + xr.handVel.z * g.z) / ((Math.hypot(g.x, g.z) || 1) * xr.handVel.length()) > .84; }
        if (!xr.grip && this.gripT > HURL_GRIP && xr.handVel.length() > HURL_SPEED) { this.throwAim(); it.hurl = true; it.swing = it.wave = false; it.ax = this.aim.x; it.ay = 0; it.az = this.aim.z; }
        this.gripT = xr.grip ? this.gripT + dt : 0;
      } else { it.swing = a.throwHeld && !this.swingHeld; it.thrust = a.shieldHeld; it.hurl = first && a.recall; if (!a.throwHeld && this.waveWas > WAVE_HOLD) it.wave = true; }
      it.throwHeld = false; this.waveWas = this.waveT;
    } else this.waveT = this.waveWas = 0;
    this.swingHeld = a.throwHeld;
    this.sim.step(dt, it);
    for (const e of this.sim.events) { if (e.id === P.id && (e.type === 'jump' || e.type === 'hop' || e.type === 'fall')) this.jumpT = 0; if (this.sim.roam) this.learn(e); this.onEvent(e); } this.sim.events.length = 0;
  }
  private jumpT = 0; private qa = new THREE.Quaternion(); private qb = new THREE.Quaternion(); private releaseTimes = new Map<THREE.AnimationClip, number>();
  /** Time in a Throw clip at which the disc leaves the hand: where its hand prop is scaled away. */
  private releaseAt(I: Instance) {
    const clip = I.actions.Throw?.getClip(); if (!clip) return 0; let t = this.releaseTimes.get(clip);
    if (t === undefined) { t = clip.duration * 0.45; const tr = clip.tracks.find((k) => /PropDisc(?!Back)/.test(k.name) && k.name.endsWith('.scale')); if (tr) for (let i = 0; i < tr.times.length; i++) if (tr.values[i * 3] < 0.5) { t = tr.times[i]; break; } this.releaseTimes.set(clip, t); }
    return t;
  }
  /** 🎓 Staff moves the player has already pulled off, kept between streets so a lesson learned is never repeated. */ private static readonly known = new Set<string>();
  /**
   * 🥢 What to do with the staff right now. Danger first (someone is swinging at you), then the opening in front of you,
   * then the next move you have not tried yet. Each lesson stays up until you have done it.
   */
  private staffCoach(): string | null {
    const dev = this.ctx.input.actions.device, xr = this.ctx.xr, sim = this.sim, P = sim.player, known = DiscSession.known, hitKey = ctl(dev, 'LEFT CLICK', 'RT', 'SWING YOUR HAND');
    const foe = sim.fighters.find((f) => f.strike && f.team === 1 && f.alive && Math.hypot(f.x - P.x, f.z - P.z) < 4);
    if (foe) return `INCOMING SWING · ${ctl(dev, 'RIGHT CLICK', 'LT', 'RAISE YOUR SHIELD')} AS THE RING CLOSES, OR ${ctl(dev, 'SHIFT', 'B', xr.labels.dodge)} AWAY`;
    if (sim.approaching && known.has('swing')) return null;
    const near = sim.melee.mark(P);
    if (near?.f.stagger && near.f.stagger > .4) return `THEY ARE STUNNED · ${hitKey} NOW`;
    if (!known.has('swing')) return near ? `STRIKE:  ${hitKey} · THE RING MARKS WHO YOU WILL HIT` : `LIGHT STAFF IN HAND · WALK UP TO A RIVAL, THEN ${hitKey}`;
    const next = ([
      ['finish', `THREE STRIKES IN A ROW BREAK A SHIELD:  ${hitKey} ×3`],
      ['parry', 'PARRY:  ' + ctl(dev, 'RIGHT CLICK', 'LT', 'RAISE YOUR SHIELD') + ' JUST AS THEIR RING CLOSES · IT STUNS THEM'],
      ['hurl', 'THROW THE STAFF:  ' + ctl(dev, 'R', 'RB', 'HOLD THE GRIP, SWING, LET GO') + ' · IT COMES BACK'],
      ['slam', 'GROUND SLAM:  ' + ctl(dev, 'SPACE, THEN LEFT CLICK', 'A, THEN RT', xr.labels.jump + ', THEN SWING') + ' · HITS ALL AROUND YOU'],
      ['wave', `LIGHT BLADE (${WAVE_COST} CHARGES):  ` + ctl(dev, 'HOLD LEFT CLICK until it flares, let go', 'HOLD RT until it flares, let go', 'HOLD THE TRIGGER until it flares, then SWING')],
      ['stow', 'SWAP TO YOUR DISCS AND BACK:  ' + ctl(dev, 'Q', 'Y', 'TAP ' + xr.labels.menu)],
    ] as const).find(([k]) => !known.has(k));
    return next && !sim.approaching ? next[1] : null;
  }
  /** Marks a staff move as learned when it happens. */
  private learn(e: any) {
    const P = this.sim.player, known = DiscSession.known; if (e.id !== undefined && e.id !== P.id) return;
    const k = e.type === 'swing' ? (e.combo === 2 && !e.move ? '' : e.combo === 2 ? 'finish' : 'swing') : ({ parry: 'parry', staffHurl: 'hurl', staffSlam: 'slam', staffWave: 'wave', staffStow: 'stow' } as Record<string, string>)[e.type]; if (k) { known.add(k); if (k === 'finish') known.add('swing'); }
  }
  private hopTo = -1; private hopDir = new THREE.Vector3();
  private aim = new THREE.Vector3(0, 0, -1); private aimPower = 1; private wasHeld = false;
  /**
   * Direction and strength of a VR throw. A real swing throws along the hand's peak velocity; a release with no swing
   * throws where the hand points. Either way the line is flattened (a disc flies flat), leaned toward where the player
   * is looking, and then steered onto a rival if it already passes close to one. Wide throws are left alone, so a
   * deliberate bank shot stays the player's own.
   */
  private throwAim() {
    const xr = this.ctx.xr, dir = this.aim, vel = xr.releaseVelocity(this.v), speed = vel.length();
    if (speed > 1) dir.copy(vel).divideScalar(speed); else dir.copy(xr.aimDir);
    dir.y *= 0.55; dir.normalize();
    const gaze = xr.headForward(this.v2); gaze.y *= 0.4; gaze.normalize(); dir.lerp(gaze, speed > 1 ? 0.3 : 0.12).normalize();
    const FULL = 0.314, EDGE = 0.61; let angle = Math.PI; const to = this.camLook;
    for (const f of this.sim.fighters) {
      if (f.team !== 1 || !f.alive || f.falling) continue;
      this.v2.set(f.x - xr.aimOrigin.x, f.y + 1.15 - xr.aimOrigin.y, f.z - xr.aimOrigin.z).normalize(); const k = Math.acos(clamp(dir.dot(this.v2), -1, 1));
      if (k < angle) { angle = k; to.copy(this.v2); }
    }
    for (const d of this.sim.drones) {
      this.v2.set(d.x-xr.aimOrigin.x,d.y-xr.aimOrigin.y,d.z-xr.aimOrigin.z).normalize();
      const k=Math.acos(clamp(dir.dot(this.v2),-1,1));
      if (k < angle && k < FULL) { angle=k; to.copy(this.v2); }
    }
    const help = angle <= FULL ? 0.85 : angle >= EDGE ? 0 : 0.85 * (1 - (angle - FULL) / (EDGE - FULL));
    if (help > 0) dir.lerp(to, help).normalize();
    this.aimPower = speed > 1 ? clamp(0.82 + speed * 0.09, 0.82, 1.3) : 1;
  }
  protected ended() { return this.sim.state !== 'active'; }
  protected finish(): SessionResult {
    const s = this.sim.stats, won = this.sim.state === 'won', fs = discFinalScore(s, won, this.tier.scoreMul, DIFFICULTIES[this.diff].scoreMul);
    this.ctx.audio.intensity = 0.2; this.ctx.input.setPointerLock(false); this.ctx.hud.coach(null);
    if (won) { this.ctx.audio.sfx('win'); this.ctx.audio.cheer(1.6); this.crowd?.excite(1.6); speak(this.ctx.audio, s.damageTaken < 1 ? 'flawless' : 'discWon', true); } else { this.ctx.audio.sfx('lose'); speak(this.ctx.audio, this.sim.lastCause === 'fall' ? 'lostVoid' : 'discLost', true); const e = this.sim.fighters.find((f) => f.team === 1 && f.alive); if (e && this.tier.id > 4) setTimeout(() => this.ctx.audio.vo('jeer_win', '', { x: e.x, y: e.y + 1.6, z: e.z }, 0.9), 1500); }
    this.contractRun.update(this.sim.stats).bank(fs, won);
    return { won, score: fs.total, lines: fs.lines, time: s.time, headline: won ? 'SECTOR COMPLETE' : 'RUNNER OFFLINE', detail: won ? this.tier.name : `Taken out by ${CAUSE[this.sim.lastCause]?.[1] ?? 'a rival disc. Move sideways, or shield just before it lands'}.`,
      stats: [['Accuracy', s.throws ? Math.round(Math.min(1,s.hits / s.throws) * 100) + '%' : '—'], ['Ricochet hits', String(s.ricochetHits)], ['Parries', String(s.parries)], ['Best combo', '×' + s.maxCombo], ['Damage taken', String(Math.round(s.damageTaken))], ['Time', s.time.toFixed(1) + ' s']] };
  }

  private arms: ReturnType<typeof ordnanceView>;
  /** First-meeting tips already given this fight. */ private taught = new Set<string>();
  private teach(key: string, text: string) { if (this.taught.has(key)) return; this.taught.add(key); this.ctx.hud.toast(text, 'warn'); }

  private onEvent(e: any) {
    const { vfx, audio, hud, xr, input, engine } = this.ctx, P = this.sim.player, f = e.id ? this.sim.fighter(e.id) : undefined, v = e.id ? this.fv.get(e.id) : undefined;
    const pos = f ? { x: f.x, y: f.y + 1.2, z: f.z } : undefined, mine = f?.isPlayer;
    switch (e.type) {
      case 'spawn': if (f && !this.fv.has(f.id)) { this.addFighter(f); const nv = this.fv.get(f.id)!; nv.late = true; nv.reveal.value = f.y - 0.2; audio.sfx('spawn', pos); if (e.summoned) this.totalEnemies++; } break;
      case 'ready': if (mine) { this.threw = true; audio.sfx('ready'); xr.pulse(xr.dominant, 0.2, 30); } break;
      case 'tell': if (f?.kind === 'siphon') hud.toast('SIPHON · PARRY OR DODGE','warn'); if (f?.kind === 'specter') hud.toast('SPECTER · FAN INCOMING', 'warn'); if (v) { v.tell.visible = true; v.tellT = 0; v.tellDur = e.dur; (v.tell.material as THREE.MeshBasicMaterial).color.setHex(e.homing ? HOMING : HOSTILE); audio.sfx(e.homing ? 'tellHoming' : 'tell', pos, e.dur / 0.6); } break;
      case 'throw': { if (v) { v.throwT = 0.45; v.tell.visible = false; } audio.sfx(e.weapon === 'lance' ? 'lanceFire' : e.weapon === 'arc' ? 'arcBlade' : 'throw', pos); if (e.weapon && e.weapon !== 'disc') audio.sfx('throw', pos, 0.5); if (mine) { xr.pulse(xr.dominant, 0.7, 60); input.rumble(0.3, 0.6, 80); this.drawT = 0; } const dvv = this.dv.get(e.disc); if (dvv) { dvv.ribbon.reset(e.x, e.y, e.z); dvv.rise?.reset(e.x, e.y, e.z); const hc = mine && e.weapon === 'lance' ? 0x79ffcd : e.homing ? mine ? AMP : HOMING : dvv.color; dvv.ribbon.setColor(hc); dvv.rise?.setColor(hc); } break; }
      case 'glassBank':
        audio.sfx('boost', e); xr.pulse(xr.dominant,.38,50);
        hud.toast('BANK LOCK'); vfx.sparks(e.x,e.y,e.z,0x8cecff,26,8,.42);
        break;
      case 'bounce': audio.sfx('ricochet', e, e.kind === 'barrier' ? 1.3 : e.kind === 'platform' ? 0.8 : 1); vfx.sparks(e.x, e.y, e.z, this.dv.get(e.disc)?.color ?? ION, 18, 8, 0.4, e); vfx.ring(e.x + e.nx * 0.05, e.y + e.ny * 0.05, e.z + e.nz * 0.05, this.th.accent, 0.2, 2.2, 0.4, e); for (const m of this.wallMats) m.uniforms.uFlash.value = Math.max(m.uniforms.uFlash.value, e.kind === 'wall' ? 0.05 : 0); break;
      case 'catch': if (mine) { audio.sfx('catch'); xr.pulse(xr.dominant, 0.5, 50); input.rumble(0.2, 0.4, 60); } break;
      case 'recall': if (mine) audio.sfx('recall'); break;
      case 'hit': vfx.sparks(e.x, e.y, e.z, mine ? HOSTILE : ION, 30, 10, 0.5, { x: e.dx, y: 0.4, z: e.dz }); vfx.ring(e.x, e.y, e.z, mine ? HOSTILE : ION, 0.1, 1.4, 0.25, { x: e.dx, y: 0, z: e.dz }); audio.sfx(mine ? 'hurt' : 'hit', mine ? undefined : e); if (e.staff) audio.sfx('crack', e); if (mine) { audio.sfx('grunt'); engine.hurt(0.95, { x: -e.dx, y: 0, z: -e.dz }, true); if (v) v.hitFlash = 1; vfx.sparks(e.x, e.y, e.z, 0xffffff, 50, 12, 0.35, { x: e.dx, y: 0.3, z: e.dz }); vfx.ring(e.x, e.y, e.z, 0xff3020, 0.2, 2.6, 0.35, { x: e.dx, y: 0, z: e.dz }); this.slow(0.2, 0.15); engine.addShake(0.8); } if (v) { v.hitT = 0.4; v.hx = e.dx; v.hz = e.dz; } if (!mine) { this.crowd?.excite(e.bounces > 0 ? 1 : 0.7); if (e.bounces > 0) audio.cheer(0.6); } break;
      case 'damage': if (mine) { const why = CAUSE[e.cause]; if (why) hud.toast(`${why[0]} · −${Math.round(e.amount ?? 0)} HEALTH`, 'danger'); if (e.cause !== 'disc') { audio.sfx('grunt'); engine.hurt(0.8); } hud.flash('hurt'); engine.addShake(0.6); xr.pulse('both', 0.9, 160); input.rumble(1, 0.8, 220); audio.intensity = Math.min(1, audio.intensity + 0.15); } break;
      case 'block': audio.sfx('block', e); vfx.sparks(e.x, e.y, e.z, 0xbfe9ff, 14, 6, 0.3); vfx.ring(e.x, e.y, e.z, 0xbfe9ff, 0.2, 1.4, 0.3, f ? { x: f.ax, y: 0, z: f.az } : undefined); if (mine) { xr.pulse(xr.offhand, 0.8, 90); input.rumble(0.6, 0.3, 100); } break;
      case 'parry': if(mine) hud.toast('ARC LINK · HIT WITHIN 6s','good'); audio.sfx('parry', e); vfx.sparks(e.x, e.y, e.z, 0xffffff, 40, 13, 0.6); vfx.ring(e.x, e.y, e.z, 0xffffff, 0.3, 3.4, 0.45, f ? { x: f.ax, y: 0, z: f.az } : undefined); vfx.flash(e.x, e.y, e.z, 0xffffff, 14); if (mine) { hud.flash('good'); xr.pulse(xr.offhand, 1, 140); input.rumble(0.9, 0.9, 140); this.crowd?.excite(1.2); audio.cheer(0.9); } break;
      case 'shieldUp': if (mine) this.shielded = true; audio.sfx('shieldUp', pos); if (mine) xr.pulse(xr.offhand, 0.3, 40); break;
      case 'shieldDown': if (mine) audio.sfx('shieldDown'); break;
      case 'shieldBreak': audio.sfx('shieldBreak', pos); if (f) vfx.sparks(f.x, f.y + 1.2, f.z, 0xbfe9ff, 40, 9, 0.7); if (mine) hud.toast('SHIELD BROKEN', 'danger'); else hud.toast('SHIELD BROKEN — STRIKE NOW', 'good'); break;
      case 'clash': audio.sfx('clash', e); vfx.sparks(e.x, e.y, e.z, 0xffffff, 26, 10, 0.4); vfx.ring(e.x, e.y, e.z, 0xffffff, 0.1, 1.6, 0.3); break;
      case 'jump': audio.sfx('jump', pos); break;
      case 'hop': audio.sfx('jump', pos); if (mine) { audio.sfx('whoosh', undefined, 0.8); xr.pulse('both', 0.5, 90); } break;
      case 'land': audio.sfx('land', pos); if (f) { vfx.ring(f.x, f.y + 0.05, f.z, mine ? ION : f.arch.tint, 0.3, mine ? 2.6 : 1.6, 0.4); if (v && !mine && v.inst.actions.Land) { v.inst.play('Land', 0.06, true); v.hold = 0.28; } } if (mine) { vfx.motes(P.x, P.y, P.z, ION, 1.6, 0.6, 30); xr.pulse('both', 0.7, 70); } break;
      case 'dodge': audio.sfx('dodge', pos); break;
      case 'chain': hud.toast(`${e.combo} HITS · AMPLIFIED THROW · 4s`, 'score'); audio.sfx('ready'); break;
      case 'counterReady': hud.toast('COUNTERFLOW · THROW WITHIN 3s', 'good'); audio.sfx('ready'); break;
      case 'counter': hud.toast('AMPLIFIED COUNTER', 'score'); break;
      case 'rebound': hud.toast('REBOUND · +10 SHIELD', 'good'); break;
      case 'evade': if (mine) hud.toast('EVADED', 'good'); break;
      case 'fall': audio.sfx('platformDown', pos); audio.sfx('scream', mine ? undefined : pos); if (mine) { hud.toast('FALLING', 'danger'); this.fallCam = 0.001; if (this.xr && engine.reducedMotion) engine.fadeTo(1, 1.4); xr.pulse('both', 0.9, 1700); audio.sfx('whoosh', undefined, 0.5); input.rumble(0.8, 0.6, 700); } break;
      case 'respawn': if (mine) { hud.toast('FALL · −30 HEALTH','danger'); this.fallCam = 0; engine.fadeTo(0, 3); } if (f) { vfx.motes(f.x, f.y, f.z, mine ? ION : f.arch.tint, 0.7, 2, 40); audio.sfx('spawn', pos); } if (mine) engine.derezTo(0, 2.2); break;
      case 'shatter': {
        // the blow lands first: a white flash and a held beat. The body overloads and bursts a moment later (see the fighter view).
        vfx.sparks(e.x, e.y + 1.1, e.z, 0xffffff, 40, 13, 0.3); vfx.flash(e.x, e.y + 1.2, e.z, e.player ? ION : e.tint, 36); engine.addShake(e.boss ? 0.9 : e.player ? 0.8 : 0.4);
        this.slow(e.player ? 1.6 : e.boss ? 1.5 : 0.55, e.player ? 0.12 : e.boss ? 0.1 : 0.2);
        // a fall already screamed on the way down; only a disc kill screams here
        if (!e.player) { this.crowd?.excite(e.boss ? 1.6 : 1.1); audio.cheer(e.boss ? 1.6 : e.cause === 'fall' ? 1.2 : 0.8); } else { if (e.cause !== 'fall') audio.sfx('scream'); xr.pulse('both', 1, 900); input.rumble(1, 1, 900); }
        break;
      }
      case 'score': hud.toast(`${e.label}  +${e.points}`, 'score'); break;
      case 'lastEnemy': speak(audio, 'lastRival'); break;
      case 'fracture':
        hud.toast('PRISM OPEN · HIT AGAIN','good'); audio.sfx('clash',pos);
        vfx.sparks(e.x,e.y,e.z,0xcb71ff,24,6,.35); break;
      case 'arcLink':
        for (let j=0;j<=12;j++){
          const u=j/12;
          vfx.sparks(lerp(e.x,e.tx,u),lerp(e.y,e.ty,u),lerp(e.z,e.tz,u),0x81ffe8,3,1,.23);
        }
        hud.toast('ARC LINK · SECOND TARGET','good'); audio.sfx('power'); break;
      case 'strikeBlocked': hud.toast('BLAST BLOCKED · −30 SHIELD', 'good'); audio.sfx('block', e, 0.7); vfx.ring(e.x, e.y, e.z, 0xbfe9ff, .3, 3, .4); xr.pulse('both', .9, 160); break;
      case 'staff': hud.toast(`LIGHT STAFF · IN HAND UNTIL THE CHARGE RUNS OUT`, 'good'); audio.sfx('rearm'); audio.sfx('power'); vfx.ring(e.x, .1, e.z, ION, .4, 4, .5); vfx.motes(e.x, .2, e.z, ION, .6, 2.4, 40); xr.pulse('both', .8, 180); audio.say('Light staff acquired.'); break;
      case 'staffDive': hud.toast('GROUND SLAM', 'score'); audio.sfx('swing'); break;
      case 'staffSlam': { const col = suitLight(this.ctx.settings.skin); vfx.ring(e.x, e.y + .08, e.z, col, .4, SLAM_REACH, .4); vfx.ring(e.x, e.y + .1, e.z, 0xffffff, .2, SLAM_REACH * .7, .28); vfx.sparks(e.x, e.y + .2, e.z, col, 60, 13, .5, { x: 0, y: 1, z: 0 }); vfx.shatter(e.x, e.y + .1, e.z, 0x9fdcff, 40, .5, undefined, 6); vfx.flash(e.x, e.y + 1, e.z, col, 18); audio.sfx('crack'); audio.sfx('explosion', { x: e.x, y: e.y, z: e.z }); engine.addShake(.5); xr.pulse('both', 1, 180); input.rumble(1, .7, 200); break; }
      case 'staffHurl': audio.sfx('swing'); audio.sfx('throw'); xr.pulse(xr.dominant, .9, 110); input.rumble(.5, .7, 110); break;
      case 'staffTurn': if (e.wall) { audio.sfx('crack', e); vfx.sparks(e.x, e.y, e.z, 0xffffff, 24, 8, .3); } break;
      case 'staffCaught': audio.sfx('catch'); xr.pulse(xr.dominant, .8, 80); input.rumble(.3, .5, 80); break;
      case 'staffSpent': hud.toast('STAFF OUT OF CHARGE · DISCS BACK IN HAND', 'warn'); audio.sfx('shieldBreak'); this.drawT = 0; break;
      case 'staffStow': hud.toast(e.out ? `STAFF IN HAND · ${P.staff} CHARGES` : 'STAFF STOWED · DISCS IN HAND', 'info'); audio.sfx('rearm'); this.drawT = 0; xr.pulse(xr.dominant, .4, 60); break;
      case 'staffWave': audio.sfx('lanceFire'); audio.sfx('power'); engine.addShake(.15); vfx.flash(P.x, P.y + 1.2, P.z, suitLight(this.ctx.settings.skin), 14); xr.pulse('both', 1, 160); input.rumble(.6, .8, 160); break;
      case 'swing': if (f) { const own = !!mine, col = own ? suitLight(this.ctx.settings.skin) : f.arch.tint; if (own) audio.sfx('swing'); else audio.sfx('arcBlade', pos); const yaw = Math.atan2(f.ax, f.az); this.weapons.slash(f.x, f.y + 1.15, f.z, yaw, e.combo, col, own);
        if (e.move === 'thrust') { const h = Math.hypot(f.ax, f.az) || 1; for (const k of [1.6, 3, 4.6]) vfx.ring(f.x + f.ax / h * k, f.y + 1.2, f.z + f.az / h * k, col, .1, .9, .22 + k * .03, { x: f.ax, y: 0, z: f.az }); }
        if (e.move === 'spin') { vfx.ring(f.x, f.y + 1, f.z, col, 1.2, 3.8, .3); vfx.ring(f.x, f.y + 1.3, f.z, 0xffffff, .8, 3.6, .22); for (const k of [2.1, 4.2]) this.weapons.slash(f.x, f.y + 1.15, f.z, yaw + k, 2, col, false); }
 if (v) { v.tell.visible = false; if (v.inst.actions.Throw) { v.inst.play('Throw', .04, true); v.inst.actions.Throw.paused = false; v.inst.actions.Throw.timeScale = 2.6; v.hold = .34; } } if (own) { xr.pulse(xr.dominant, .7, 70); input.rumble(.2, .5, 70); } } break;
      case 'meleeTell': if (v) { v.tell.visible = true; v.tellT = 0; v.tellDur = e.dur; (v.tell.material as THREE.MeshBasicMaterial).color.setHex(HOSTILE); } audio.sfx('tellHoming', pos); this.teach('duelist', 'IT IS SWINGING · BLOCK AS THE RING CLOSES, OR STEP BACK'); break;
      case 'deflect': vfx.sparks(e.x, e.y, e.z, 0xffffff, 30, 12, .4); vfx.ring(e.x, e.y, e.z, 0xffffff, .2, 2.6, .3); audio.sfx('parry', e); hud.toast('DISC BATTED BACK', 'score'); xr.pulse(xr.dominant, 1, 90); break;
      case 'podDrop': { const p = this.sim.melee.pods.find((q) => q.kind === e.kind); if (p) this.weapons.dropPod(p.id, p.kind); audio.sfx('whoosh', e); hud.toast(`WEAPON DROP · ${ARMS[p?.kind ?? 'javelin'].name}`, 'good'); break; }
      case 'arms': { const a = ARMS[e.kind as keyof typeof ARMS]; hud.toast(`${a.name} ×${a.ammo} · ${a.note}`, 'good'); audio.sfx('rearm'); audio.sfx('power'); speak(audio, 'armed'); vfx.ring(e.x, e.y + .2, e.z, AMP, .4, 3.4, .45); xr.pulse('both', .7, 150); break; }
      case 'armsSpent': hud.toast('WEAPON SPENT · BACK TO DISCS', 'warn'); break;
      case 'padLive': if (this.sim.district && Math.abs(P.z - e.z) < 40) { if (e.zone === 'club') { audio.sfx('surge', e, .8); vfx.ring(e.x, .1, e.z, 0xff3fd0, e.r * .6, e.r * 1.1, .35); } else { audio.sfx('explosion', e, 1.3); vfx.sparks(e.x, .2, e.z, 0xffa53a, 40, 11, .6, { x: 0, y: 2, z: 0 }); } } break;
      case 'gustWarn': audio.sfx('warn'); hud.toast(`CROSSWIND ${e.dir > 0 ? '▶▶▶' : '◀◀◀'}`, 'warn'); xr.pulse(e.dir > 0 ? 'left' : 'right', .4, 260); break;
      case 'gust': audio.sfx('whoosh', undefined, .45); audio.sfx('scrape', undefined, .5); xr.pulse('both', .25, 900); break;
      case 'slamWarn': audio.sfx('warn'); audio.sfx('scrape', undefined, .6); hud.toast('IMPACT COMING · JUMP', 'danger'); xr.pulse('both', .35, 500); break;
      case 'slam': audio.sfx('explosion'); audio.sfx('boss', undefined, .7); xr.pulse('both', 1, 420); input.rumble(1, .8, 420); engine.addShake(1); for (const p of this.sim.platforms) { vfx.ring(p.x, p.y + .15, p.z, 0xff8a3a, 1, p.r * 1.7, .55); vfx.sparks(p.x, p.y - 2, p.z, 0xffa04a, 14, 10, .7, { x: 0, y: 1, z: 0 }); } break;
      case 'slamHit': if (mine) hud.toast('THROWN BY THE IMPACT', 'danger'); vfx.sparks(e.x, e.y + .2, e.z, 0xff8a3a, 18, 7, .4, { x: 0, y: 1, z: 0 }); break;
      case 'floatWarn': audio.sfx('warn'); audio.sfx('shieldDown'); hud.toast('GRAVITY CUTTING OUT', 'warn'); xr.pulse('both', .3, 400); break;
      case 'float': audio.sfx('power', undefined, .6); audio.sfx('whoosh', undefined, .6); hud.toast('WEIGHTLESS · RIVALS CANNOT SHIELD', 'good'); xr.pulse('both', .5, 200); break;
      case 'floatEnd': audio.sfx('land'); audio.sfx('platformUp'); if (P.jumpT <= 0) engine.addShake(.25); xr.pulse('both', .6, 90); break;
      case 'ventWarn': audio.sfx('warn'); audio.sfx('scrape', undefined, .5); hud.toast('VENTS · STAND IN THE BLUE LANE', 'danger'); xr.pulse('both', .4, 400); break;
      case 'vents': audio.sfx('explosion'); audio.sfx('surge', undefined, .6); engine.addShake(.5); xr.pulse('both', .7, 300); input.rumble(.7, .5, 300); break;
      case 'ventHit': vfx.sparks(e.x, e.y + .4, e.z, 0xff7a26, 40, 10, .6, { x: 0, y: 2, z: 0 }); if (!mine) audio.sfx('hit', e); break;
      case 'maul': vfx.ring(e.x, e.y - .7, e.z, 0xffa53a, .4, BLAST.reach, .4); vfx.ring(e.x, e.y - .6, e.z, 0xffffff, .2, BLAST.reach * .7, .28); vfx.sparks(e.x, e.y, e.z, 0xff8a2a, 90, 15, .7); vfx.shatter(e.x, e.y, e.z, 0xffc27a, 40, .6, undefined, 8); vfx.flash(e.x, e.y, e.z, 0xffa53a, 40); audio.sfx('explosion', e); audio.sfx('crack', e); engine.addShake(.6); xr.pulse('both', .8, 160); break;
      case 'vortex': vfx.ring(e.x, e.y, e.z, 0xb78bff, WELL.reach, .3, .7); vfx.flash(e.x, e.y, e.z, 0xb78bff, 26); audio.sfx('surge', e, .5); audio.sfx('power', e); break;
      case 'noDisc': if (mine) { hud.toast('DISCS COMING BACK · KEEP HOLDING TO THROW', 'info'); xr.pulse(xr.dominant, .3, 50); } break;
      case 'staffCharged': hud.toast(`STAFF RECHARGED · ${e.left}`, 'good'); audio.sfx('rearm'); break;
      case 'lunge': audio.sfx('dodge'); xr.pulse(xr.dominant, .5, 60); break;
      case 'arc': this.bolts.strike(e.x, e.y, e.z, e.tx, e.ty, e.tz, 0x9fd0ff); vfx.sparks(e.tx, e.ty, e.tz, 0xbfe4ff, 26, 8, .4); vfx.flash(e.tx, e.ty, e.tz, 0x9fd0ff, 26); audio.sfx('zap', { x: e.tx, y: e.ty, z: e.tz }); break;
      case 'monolithHit': vfx.shatter(e.x, e.y, e.z, 0xffa060, 26, .6, undefined, 6); audio.sfx('crack', e); audio.sfx('towerFall', e); hud.toast('TOWER LOOSE', 'score'); break;
      case 'monolithCall': audio.sfx('warn'); audio.sfx('quake', e); hud.toast('TOWER FALLING · LEAVE THE RED STRIP', 'danger'); xr.pulse('both', .5, 300); this.teach('monolith', 'RIVAL TOWERS FALL TOO · HIT ONE WITH A DISC'); break;
      case 'monolithFall': audio.sfx('towerFall', e); break;
      case 'monolithLand': vfx.sparks(e.x, e.y + .3, e.z, 0xffb070, 70, 12, .7, { x: 0, y: 1, z: 0 }); vfx.shatter(e.x, e.y + .4, e.z, 0x9fb4cc, 60, 1, undefined, 8); vfx.ring(e.x, e.y + .15, e.z, 0xffa060, 1, 9, .5); audio.sfx('explosion', e); engine.addShake(e.side ? .35 : .8); if (!e.side) { xr.pulse('both', .9, 220); input.rumble(.9, .6, 220); } this.crowd?.excite(1); break;
      case 'monolithCrush': vfx.flash(e.x, e.y + 1, e.z, 0xffa060, 30); break;
      case 'quake': audio.sfx('quake'); audio.sfx('platformDown'); audio.vo('the_street_is_giving_way_run', 'The street is giving way. Run!'); hud.toast('RUN FOR THE BLUE LINE', 'danger'); hud.flash('warn'); xr.pulse('both', .8, 900); input.rumble(.8, .5, 900); break;
      case 'collapse': audio.sfx('quake', { x: P.x, y: 0, z: this.sim.plunge!.start }); audio.sfx('explosion', { x: 0, y: 0, z: this.sim.plunge!.start }); engine.addShake(.4); break;
      case 'outran': hud.banner('OUTRAN IT', 'Shield restored', 1600); audio.sfx('power'); audio.cheer(1.4); this.crowd?.excite(1.4); vfx.ring(e.x, .1, e.z, ION, .6, 7, .6); xr.pulse('both', .6, 160); break;
      case 'gap': if (!e.ahead) hud.toast('ROAD GONE · BRIDGE FORMING', 'info'); break;
      case 'bridge': hud.toast('LIGHT BRIDGE UP · CROSS NOW', 'good'); audio.sfx('platformUp'); break;
      case 'plunge': audio.sfx('explosion'); audio.sfx('whoosh', undefined, .5); this.fallCam = .001; if (engine.reducedMotion) engine.fadeTo(1, 5); vfx.shatter(e.x, .3, e.z, 0x7fc8ff, 90, 5); break;
      case 'plungeSky': this.fallCam = 0; if (!engine.reducedMotion) engine.fadeTo(0, 4); audio.sfx('whoosh', undefined, .7); hud.toast(this.sim.district!.name.toUpperCase(), 'good'); break;
      case 'plungeLand': this.fallCam = 0; engine.fadeTo(0, 3); audio.sfx('explosion'); audio.sfx('land'); vfx.ring(e.x, .1, e.z, ION, 1, 16, .8); vfx.ring(e.x, .1, e.z, 0xffffff, .6, 8, .45); vfx.sparks(e.x, .2, e.z, ION, 50, 14, .6, { x: 0, y: 1, z: 0 }); xr.pulse('both', 1, 320); input.rumble(1, 1, 320); engine.addShake(1); break;
      case 'gantryHorn': audio.sfx('warn'); audio.sfx('boss', undefined, 1.6); hud.toast(e.kind === 'half' ? 'GATE COMING · STAND IN THE BLUE HALF' : e.kind === 'double' ? 'TWO LOW BEAMS · JUMP TWICE' : 'LOW BEAM COMING · JUMP OVER IT', 'danger'); xr.pulse('both', .5, 300); break;
      case 'gantryHit': vfx.sparks(e.x, e.y, e.z, 0xffa02c, 40, 12, .5, { x: -1.4, y: .5, z: 0 }); audio.sfx('clash', e); break;
      case 'targeted':
        this.teach('drone', 'DRONE LOCK · LEAVE THE CIRCLE OR HOLD SHIELD'); audio.sfx('warn',e); xr.pulse('both',.25,70); break;
      case 'strike':
        this.drawSiege?.fire(e.x, e.y, e.z, e.radius, Math.hypot(P.x - e.x, P.z - e.z) < e.radius + .4); vfx.flash(e.x, e.y + 1, e.z, 0xff6a2c, 14); engine.addShake(.4);
        vfx.ring(e.x,e.y+.12,e.z,HOSTILE,.15,e.radius,.26);
        vfx.sparks(e.x,e.y+.1,e.z,HOSTILE,26,6,.45);
        audio.sfx('explosion',e); break;
      case 'wardenPulse':
        vfx.ring(e.x,e.y+.8,e.z,0xffb535,.15,1.6,.46); break;
      case 'intercept':
        vfx.shatter(e.x,e.y,e.z,HOSTILE,36,.7);
        hud.toast(e.warden ? 'WARDEN · RIVALS STUNNED · RAIL READY' : 'INTERCEPT +150 · RAIL SHOT READY','good'); audio.sfx('ready'); break;
      case 'drain': hud.toast('SIPHON DRAIN · PARRY OR DODGE','warn'); audio.sfx('shieldBreak',e); break;
      case 'siphonStun': hud.toast('SIPHON STUNNED · STRIKE NOW','good'); break;
      case 'echoReady': hud.toast('ECHO ARMED · NEXT THROW SEEKS', 'good'); audio.sfx('ready'); break;
      case 'split': { for (const id of e.discs) {
        if (!f || this.dv.has(id)) continue;
        this.addDisc(id,f);
        const view=this.dv.get(id);
        view?.ribbon.reset(e.x,e.y,e.z);
        view?.rise?.reset(e.x,e.y,e.z);
      } hud.toast(!mine ? f?.arch.weapon === 'swarm' ? 'SEEKERS LOOSE' : 'FAN INCOMING' : 'SPLIT · TWO SHARDS', mine ? 'good' : 'warn'); audio.sfx('throw', pos); break; }
      case 'discGone': { const v = this.dv.get(e.disc); if (v && !this.sim.disc(e.disc)) { v.root.visible = v.ribbon.mesh.visible = false;
        if (v.rise) v.rise.mesh.visible = false;
        this.spareBlades.push(v); this.dv.delete(e.disc); vfx.sparks(e.x ?? 0, e.y ?? 0, e.z ?? 0, ION, 14, 5, 0.35); } break; }
      case 'nodeSpawn': { const g = this.nodeMesh(e.kind); g.position.set(e.x, e.y, e.z); this.world.add(g); this.nodeV.set(e.node, { g, kind: e.kind }); vfx.motes(e.x, e.y, e.z, 0xffffff, 0.8, 2, 12); audio.sfx('pickup', e); if (!this.seenNode) { this.seenNode = true; hud.toast('POWER NODE ON YOUR SIDE — HOP TO IT', 'info'); } break; }
      case 'node': { const v = this.nodeV.get(e.node); if (v) { this.world.remove(v.g); this.nodeV.delete(e.node); } vfx.ring(e.x, e.y + 0.1, e.z, 0xffffff, 0.3, 3, 0.4); vfx.sparks(e.x, e.y + 1, e.z, 0xffffff, 30, 6, 0.5); audio.sfx('power'); xr.pulse('both', 0.5, 80);
        hud.toast(e.kind === 'split' ? 'SPLIT CHARGED — NEXT THROW FANS INTO THREE' : e.kind === 'pierce' ? 'PIERCE CHARGED — NEXT THROW GOES THROUGH SHIELDS' : 'MENDED  +30', 'good'); break; }
      case 'nodeGone': { const v = this.nodeV.get(e.node); if (v) { this.world.remove(v.g); this.nodeV.delete(e.node); } break; }
      case 'rally': if (e.broken) hud.toast('RALLY BROKEN', 'danger'); else if (e.value >= 1.15) { hud.toast(`RALLY ×${e.value.toFixed(1)}`, 'score'); if (e.value >= 1.59) audio.cheer(0.8); } break;
      case 'coreHit': { const cv = this.coreV; if (cv) cv.pips.forEach((m, i) => m.color.setHex(i < e.hp ? this.th.accent2 : 0x222831)); vfx.shatter(e.x, e.y, e.z, 0xffffff, 30, 1, undefined, 6); vfx.ring(this.sim.core!.x, this.sim.core!.y, this.sim.core!.z, 0xffffff, 1, 6, 0.5); audio.sfx('shatter', e); audio.cheer(0.6);
        hud.toast(e.hp > 0 ? `CORE HIT — ${e.hp} LEFT` : 'CORE BREACHED', 'score'); xr.pulse('both', 0.7, 120); break; }
      case 'coreDown': { const cv = this.coreV; if (cv) { vfx.derez(e.x, e.y - 2, e.z, this.th.accent2, { height: 4, count: 500, power: 12, big: true }); this.world.remove(cv.root); this.coreV = null; } hud.banner('CORE BREACHED', 'The rival side is wired to it', 2200); audio.sfx('explosion'); audio.cheer(1.4); engine.addShake(0.8); break; }
      case 'beamCut': vfx.sparks(e.x, e.y, e.z, 0xff2a14, 26, 7, 0.4); audio.sfx('shieldBreak'); hud.toast('CUT BY A BEAM — HOP OR DODGE ACROSS IT', 'danger'); if (!this.seenCut) { this.seenCut = true; audio.say('Beam contact.'); } break;
      case 'contact':
        this.contactTime=this.sim.time;
        hud.toast(e.name.toUpperCase() + ' · PATROL DETECTED', 'danger');
        xr.pulse('both', .22, 70); break;
      case 'streetOpen':
        audio.sfx('ready'); hud.toast('ROUTE OPEN · ' + e.name.toUpperCase(), 'good');
        vfx.ring(0, .08, e.z, ION, 1, 14, .7); xr.pulse('both', .3, 80); speak(audio, 'streetOpen');
        if (this.sim.plunge?.ahead) { hud.toast('CRACKED ROAD AHEAD · GET READY TO RUN', 'warn'); audio.sfx('quake', { x: 0, y: 0, z: e.z - 14 }); } break;
      case 'wave': hud.banner(`WAVE ${e.index + 1} / ${e.total}`, 'Reinforcements materialising', 2000); speak(audio, 'wave'); break;
      case 'bossIntro': this.bossName = e.title; break;
      case 'bossPhase': if (!e.first) { hud.banner(`PHASE ${e.index + 1} — ${String(e.name).toUpperCase()}`, this.bossName, 2200); audio.sfx('boss'); audio.intensity = 1; if (f) { vfx.ring(f.x, f.y + 1, f.z, f.arch.tint, 0.5, 9, 0.9); vfx.flash(f.x, f.y + 1, f.z, f.arch.tint, 30); } this.crowd?.excite(1.3); audio.cheer(1); } break;
      case 'command': if (f) { vfx.ring(f.x, f.y + 0.2, f.z, 0xffb62e, 0.5, 12, 0.8); audio.sfx('warn', pos); hud.toast('VOLLEY CALLED', 'danger'); } break;
      case 'disruptTell': if (f) { vfx.ring(f.x, f.y + 1.2, f.z, 0xb77bff, 0.3, 5, 1.1); audio.sfx('warn', pos); } break;
      case 'interference': this.interfere = e.on; if (e.on) { audio.sfx('interfere'); hud.toast('PLATFORM TRANSFER JAMMED', 'danger'); } else hud.toast('Transfer restored', 'good'); break;
      case 'platformWarn': audio.sfx('warn', this.platPos(e.index)); if (this.sim.platforms[e.index].side === 0) hud.toast(e.breaking ? 'DECK FAILING — HOP OFF' : 'PLATFORM UNSTABLE — MOVE', 'danger'); break;
      // breakable decks: every hit chips the deck, and the last one takes it out of the fight for good
      case 'deckHit': { vfx.sparks(e.x, e.y + 0.1, e.z, 0xffd9a0, 10, 5, 0.3); audio.sfx('scrape', e); audio.sfx('deckCrack', e); if (e.left <= 1 && this.sim.platforms[e.index].side === 0) hud.toast('DECK CRACKING', 'warn'); break; }
      case 'platformBreak': { const p = this.sim.platforms[e.index]; vfx.shatter(e.x, e.y, e.z, 0x9ad8ff, 90, p.r * 0.5); vfx.ring(e.x, e.y, e.z, 0x9ad8ff, 0.5, p.r * 2, 0.6); audio.sfx('shatter', e); audio.sfx('platformDown', e); audio.sfx('deckBreak', e); engine.addShake(0.5); if (p.side === 0) { hud.toast('DECK DESTROYED', 'danger'); audio.say('Deck destroyed.'); } else { hud.toast('ENEMY DECK DESTROYED', 'score'); audio.say('Their footing is gone.'); } break; }
      // a rival re-arming: the weapon change is announced so the counter-play can change with it
      case 'rearm': { vfx.ring(e.x, e.y + 1, e.z, e.tint, 0.5, 4.5, 0.6); vfx.flash(e.x, e.y + 1.2, e.z, e.tint, 18); audio.sfx('power', e); audio.sfx('rearm', e); hud.toast(`${String(e.name).toUpperCase()} — ${e.weapon === 'lance' ? 'UNBLOCKABLE BOLTS' : e.weapon === 'arc' ? 'DECK-BREAKING BLADES' : e.weapon === 'mortar' ? 'MORE SHELLS' : e.weapon === 'tether' ? 'FASTER TETHERS' : 'RE-ARMED'}`, 'danger'); audio.say(e.weapon === 'lance' ? 'Lance array online.' : e.weapon === 'arc' ? 'Arc blades online.' : 'Opponent re-armed.'); break; }
      case 'pierce': { vfx.sparks(e.x, e.y, e.z, 0x9fd8ff, 22, 9, 0.35); audio.sfx('hit', e); audio.sfx('lanceImpact', e); if (e.id === 0) { hud.flash('hurt'); hud.toast('LANCE PIERCED YOUR SHIELD — DODGE IT', 'danger'); engine.addShake(0.4); } break; }
      case 'platformDown': audio.sfx('platformDown', this.platPos(e.index)); break;
      case 'platformUp': audio.sfx('platformUp', this.platPos(e.index)); break;
      case 'surgeWarn': audio.sfx('warn', this.platPos(e.index)); if (P.platform === e.index) hud.toast('SURGE — JUMP', 'danger'); break;
      case 'surge': { const p = this.sim.platforms[e.index]; audio.sfx('surge', this.platPos(e.index)); vfx.sparks(p.x, p.y + 0.2, p.z, 0xffe14a, 60, 7, 0.5, { x: 0, y: 1.5, z: 0 }); vfx.ring(p.x, p.y + 0.1, p.z, 0xffe14a, 0.5, p.r, 0.35); break; }
      case 'shift': audio.sfx('shift'); hud.toast('ARENA RECONFIGURING', 'warn'); break;
      case 'barrierBreak': { audio.sfx(e.volatile ? 'explosion' : 'shieldBreak', e); vfx.shatter(e.x, e.y, e.z, e.volatile ? 0xff5533 : 0xffb62e, 40, 0.5); break; }
      case 'barrierAdd': this.addBarrierView(e.index); break;
      case 'airStrike':
        audio.sfx('crash',e);
        vfx.ring(e.x,e.y,e.z,0xff5832,.2,3.2,.4);
        vfx.sparks(e.x,e.y,e.z,0xffb934,50,9,.55);
        break;
      case 'shutter':
        audio.sfx('ram',e,.48);
        vfx.sparks(e.x,e.y,e.z,0xff4622,16,6,.32);
        if (e.team===0) hud.toast('SHUTTER HIT · DISC RETURNING','danger');
        break;
      case 'amp': audio.sfx('boost', e, 1.2); vfx.ring(e.x, e.y, e.z, AMP, 0.6, 2.4, 0.35, { x: 0, y: 0, z: 1 }); vfx.sparks(e.x, e.y, e.z, AMP, 26, 9, 0.4); if (e.team === 0) { xr.pulse(xr.dominant, 0.4, 40); this.ampSeen=true; hud.toast(e.precision?'PRECISION · RAIL SHOT READY':this.sim.cfg.modifiers.includes('pulse-ring') ? '×1.6 DAMAGE · SHIELD RECHARGE' : '+30% SPEED · +60% DAMAGE','score'); } else hud.toast('RIVAL DISC AMPLIFIED', 'danger'); break;
      // the outer regions
      case 'shell': audio.sfx('arcBlade', e); vfx.sparks(e.x, e.y, e.z, 0xff9a3c, 16, 7, 0.4, { x: 0, y: 1.4, z: 0 }); this.teach('shell', 'SHELL · LEAVE THE RING OR SHOOT IT DOWN'); break;
      case 'shellLand': audio.sfx('explosion', e); vfx.ring(e.x, e.y + 0.1, e.z, 0xff9a3c, 0.3, 3.4, 0.4); vfx.sparks(e.x, e.y + 0.2, e.z, 0xffb45a, 46, 9, 0.6, { x: 0, y: 1.5, z: 0 }); vfx.flash(e.x, e.y + 0.8, e.z, 0xff8a2c, 26); engine.addShake(0.35); break;
      case 'shellBurst': audio.sfx('shatter', e); vfx.shatter(e.x, e.y, e.z, 0xff9a3c, 40, 0.8); vfx.ring(e.x, e.y, e.z, 0xffd08a, 0.3, 3, 0.35); audio.cheer(0.6); break;
      case 'bolas': audio.sfx('whoosh', e, 1.2); this.teach('bolas', 'TETHER · JUMP IT OR CUT THE BEAM'); break;
      case 'bolasGone': vfx.sparks(e.x, e.y, e.z, 0xa8f4ff, e.cut ? 40 : 14, 8, 0.4); audio.sfx(e.cut ? 'shatter' : 'shieldBreak', e); break;
      case 'snared': vfx.ring(e.x, e.y + 0.5, e.z, 0xa8f4ff, 1.8, 0.4, 0.5); audio.sfx('interfere'); hud.toast('SNARED · JUMP THE NEXT ONE', 'danger'); break;
      case 'bladeHit': vfx.sparks(e.x, e.y + 0.5, e.z, 0xff3a1a, 34, 9, 0.45); audio.sfx('surge', e); hud.toast('PENDULUM · JUMP AS IT REACHES YOU', 'danger'); break;
      case 'blinkTell': this.arms.blinkMark(e.x, e.y, e.z); audio.sfx('tellHoming', e, 0.8); this.teach('blink', 'FLICKER MOVES TO THE LIGHT'); break;
      case 'blink': vfx.motes(e.x0, e.y0, e.z0, 0xffe9a8, 0.7, 2.2, 34); vfx.flash(e.x, e.y + 1.2, e.z, 0xffe9a8, 20); vfx.sparks(e.x, e.y + 1, e.z, 0xffe9a8, 30, 7, 0.35); audio.sfx('whoosh', e); if (v) v.ring.visible = false; break;
      case 'warded': vfx.ring(e.x, e.y, e.z, 0xff4a4a, 0.4, 1.7, 0.3); audio.sfx('block', e); this.teach('ward', 'SHIELDED BY BASTION · TAKE IT DOWN FIRST'); break;
      case 'focusReady': hud.toast(`FOCUS READY · ${this.xr ? 'SHIELD + SQUEEZE' : 'RECALL WITH ALL DISCS IN HAND'}`, 'good'); audio.sfx('power'); xr.pulse('both', 0.3, 90); break;
      case 'focus': if (e.on) { hud.toast('FOCUS', 'score'); audio.sfx('shift'); vfx.ring(P.x, P.y + 0.6, P.z, 0x9fe8ff, 0.5, 14, 0.8); xr.pulse('both', 0.6, 160); } else audio.sfx('shieldDown'); break;
      case 'nova': vfx.ring(e.x, e.y, e.z, 0xffffff, 0.4, 9, 0.5); vfx.ring(e.x, e.y - 0.8, e.z, ION, 0.4, 9, 0.6); vfx.sparks(e.x, e.y, e.z, ION, 60, 14, 0.5); if (e.cleared) hud.toast(`NOVA · ${e.cleared} CLEARED`, 'score'); break;
      case 'explosion': vfx.ring(e.x, e.y, e.z, 0xff8844, 0.5, e.r, 0.5); vfx.sparks(e.x, e.y, e.z, 0xffaa55, 90, 16, 0.9); vfx.flash(e.x, e.y, e.z, 0xff8844, 60); engine.addShake(0.8); break;
    }
  }
  private platPos(i: number) { const p = this.sim.platforms[i]; return { x: p.x, y: p.y, z: p.z }; }

  // ------------------------------------------------------------ presentation
  protected view(dt: number, alpha: number, a: Actions) {
    this.drawSiege?.update(this.sim.drones, this.sim.time, dt); this.venue?.update(dt, this.sim, this.ctx.engine.reducedMotion); this.arms.update(this.sim.time, dt); this.bolts.update(dt); this.drawMonoliths?.(this.sim.time); this.ctx.engine.calm = this.sim.ordnance.focusT > 0 ? 1 : 0;
    this.animateObjectives(dt, a); this.beams?.update(this.sim.discs, this.sim.time);
    const { engine, hud, audio, vfx, xr } = this.ctx, sim = this.sim, P = sim.player, t = engine.elapsed, cam = engine.camera;
    if (!this.xr && a.camera && this.phase === 'play') this.ctx.settings.discCamera = this.ctx.settings.discCamera === 'first' ? 'chase' : 'first';
    const first = !this.xr && this.ctx.settings.discCamera === 'first' && this.phase !== 'intro' && this.phase !== 'outro';
    this.hands.root.visible = first;
    this.wonder?.update(t, dt, engine.viewPos); this.ambient?.update(t, this.phase === 'play' ? clamp(0.35 + this.sim.activeAttackers() * 0.2 + (this.sim.rally - 1), 0, 1) : 0.2);
    for (const m of this.timed) { m.uniforms.uTime.value = t; if (m.uniforms.uFlash) m.uniforms.uFlash.value *= Math.exp(-6 * dt); }
    if (this.slowT > 0) { this.slowT -= dt; const k = clamp(1 - this.slowT / this.slowDur, 0, 1); this.timeScale = this.slowT <= 0 ? 1 : lerp(this.slowMin, 1, smooth(clamp((k - 0.45) / 0.55, 0, 1))); if (this.slowT <= 0) this.slowMin = 1; }
    this.crowd?.update(dt, t); this.drones?.orbit(dt, 0, 4, 0, sim.cfg.arena.radius + 3.5, this.look.set(P.x, P.y + 1.2, P.z)); vfx.update(dt); if (!this.xr && this.vrDisc) this.vrDisc.visible = false;
    const home=sim.platforms[P.platform];
    const atEdge=!sim.roam && !P.hop && !P.falling && home.r-Math.hypot(P.x-home.x,P.z-home.z)<2.1;
    if (this.hangar) {
      const d=sim.district;
      this.hangar.group.visible=d?.zone==='hangar';
      if (d && this.hangar.group.visible) {
        this.hangar.group.position.z=d.z;
        this.hangar.update(dt);
      }
    }
    if (atEdge && !this.edgeAlert && this.phase==='play') {
      xr.pulse('both',.18,70);
      this.ctx.input.rumble(.14,.14,70);
    }
    this.edgeAlert=atEdge;
    this.street?.update(sim.player.z, engine.elapsed, (i) => sim.padState(i), sim.wave);
    if (this.target) {
      const mark=sim.strikeZone;
      this.target.visible=!!mark;
      if (mark) {
        this.target.position.set(mark.x,.065,mark.z);
        this.target.children[0].scale.setScalar(mark.left/2);
        if (!engine.reducedMotion) this.target.rotation.z=mark.left*1.85;
      }
    }
    if (this.sweep) {
      const z=sim.sweepZ;
      this.sweep.visible=z!==null;
      if(z!==null) {
        this.sweep.position.set(0,.43,z);
        this.sweep.material.color.setHex(sim.sweepAge<4.5 ? 0xffac24 : 0xff230a).multiplyScalar(2.4);
      }
    }
    // platforms
    if (!sim.roam) sim.platforms.forEach((p, i) => {
      const v = this.pv[i]; v.sink = p.state === 'down' ? 1 : damp(v.sink, 0, 5, dt);
      // intro: the arena assembles round the player. Their own deck is already there; every other deck rises out of the
      // void in turn and locks in with a ring of light, before the rivals form on them
      let rise = 0; if (this.phase === 'intro' && i !== this.sim.player.platform) { const order = this.pv.length > 1 ? i / (this.pv.length - 1) : 0, k = clamp((this.t - 0.25 - order * 1.1) / 0.9, 0, 1), e = 1 - Math.pow(1 - k, 3); rise = (1 - e) * 22;
        if (k >= 1 && !this.locked.has(i)) { this.locked.add(i); this.ctx.vfx.ring(p.x, p.y + 0.05, p.z, this.th.accent, p.r * 0.6, p.r * 1.6, 0.5); this.ctx.audio.sfx('platformUp', { x: p.x, y: p.y, z: p.z }); } }
      // a failing deck shakes harder and harder, then drops on the same curve as anyone standing on it. It pulls a little
      // ahead after a moment, so from on top you see it go and the shaft open under you
      const down = p.state === 'down', ease = Math.min(1, p.warnT / 2.4), amp = p.state === 'warn' ? 0.012 + 0.09 * ease * ease : 0, calm = engine.reducedMotion ? 0.35 : 1;
      const drop = down ? fallDepth(p.dropT) * (1 + 0.5 * Math.max(0, p.dropT - 0.3)) : v.sink * 16;
      v.root.position.set(p.x + amp * calm * Math.sin(t * 71 + i), p.y - drop - rise + amp * calm * 0.6 * Math.sin(t * 93), p.z + amp * calm * Math.sin(t * 83 + 2)); v.root.visible = down ? p.dropT < 1.9 : v.sink < 0.97;
      const tilt = down ? 0.55 * p.dropT * p.dropT : amp * 0.35 * Math.sin(t * 47); v.root.rotation.set(calm * tilt, 0, calm * tilt * (i % 2 ? 0.7 : -0.7));
      v.cracks.visible = amp > 0 || (down && p.dropT < 1.9); v.cracks.material.opacity = down ? 1 : ease * (0.7 + 0.3 * Math.sin(t * 40));
      if (amp > 0 && Math.random() < 0.25 + ease * 0.6) { const a = Math.random() * 6.283; vfx.sparks(p.x + Math.sin(a) * p.r, p.y - 0.2, p.z + Math.cos(a) * p.r, 0xffb45a, 2 + Math.round(ease * 4), 3, 0.5, { x: 0, y: -1, z: 0 }); }
      if (amp > 0 && i === P.platform && !P.hop && Math.floor(t * 12) !== v.buzz) { v.buzz = Math.floor(t * 12); xr.pulse('both', 0.15 + 0.7 * ease, 60); engine.addShake(0.05 + 0.12 * ease); }
      const rm = v.ring.material as THREE.MeshBasicMaterial, warn = p.state === 'warn';
      // a deck about to go carries a hazard sign over it, pulsing, and the player's own deck sounds a klaxon
      if (warn && !v.sign) { v.sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: hazardSign(), transparent: true, depthWrite: false, depthTest: false })); v.sign.scale.set(2.4, 2.4, 1); v.sign.renderOrder = 30; v.root.add(v.sign); }
      if (v.sign) { v.sign.visible = warn; if (warn) { v.sign.position.y = 3.4 + 0.25 * Math.sin(t * 6); (v.sign.material as THREE.SpriteMaterial).opacity = 0.6 + 0.4 * Math.abs(Math.sin(t * 8)); if (i === P.platform && Math.floor(t * 2.5) !== v.klaxon) { v.klaxon = Math.floor(t * 2.5); this.ctx.audio.sfx('warn'); } } }
      v.ring.scale.setScalar(warn ? 1 + 0.03 * Math.sin(t * 28) : 1); rm.color.setHex(warn ? (Math.sin(t * 28) > 0 ? 0xffffff : 0xff3b30) : p.side === 0 ? (this.interfere ? 0xb77bff : ION) : this.th.accent2 === ION ? 0xff8a3c : this.th.accent2);
      if (!warn && atEdge && i===P.platform) rm.color.setHex(0xff420e).multiplyScalar(2);
      const sm = v.surge.material as THREE.MeshBasicMaterial, target = i === this.hopTo && !P.hop && !P.falling;
      // deck wash: red and quickening = this platform is about to drop; yellow = a surge is charging; soft blue = your hop target
      if (warn) { sm.color.setHex(0xff2a2a); sm.opacity = 0.2 + 0.3 * Math.abs(Math.sin(t * 9)); } else if (p.surgeArmed) { sm.color.setHex(0xffe14a); sm.opacity = 0.18 + 0.3 * Math.abs(Math.sin(t * (10 + (1.5 - p.surge) * 14))); } else if (target) { sm.color.setHex(ION); sm.opacity = 0.1 + 0.07 * Math.sin(t * 5); } else sm.opacity = 0;
      v.surge.visible = sm.opacity > .001;
      (v.beam.material as THREE.MeshBasicMaterial).opacity = target ? 0.3 : 0.07; if (target) rm.color.setHex(0xffffff);
    });
    sim.amps.forEach((a, i) => {
      const v = this.av[i]; if (!v) return;
      v.label.visible = !sim.approaching && !this.ampSeen && this.phase==='play' && (sim.time<12 || sim.roam) && i===Math.floor(sim.amps.length/2);
      if (v.shutter) {
        v.shutter.visible=!sim.approaching && a.r<1.249;
        v.shutter.position.set(a.x,a.y,a.z);
        v.shutter.material.uniforms.radius.value=a.r;
        v.shutter.rotation.z=a.phase-sim.time*.57;
      }
      v.label.position.set(a.x,a.y+1.94,a.z);
      v.g.visible = v.mast.visible = !sim.approaching; v.g.position.set(a.x, a.y, a.z); v.g.rotation.z = t * 0.6 + i; const k = a.flash / 0.5; v.g.scale.setScalar(1 + 0.25 * k); v.fill.opacity = 0.07 + 0.04 * Math.sin(t * 3 + i) + 0.4 * k; const base = sim.cfg.arena.floor, h = a.y - 1.25 - base; v.mast.scale.y = Math.max(0.01, h); v.mast.position.set(a.x, base + h / 2, a.z); });
    sim.barriers.forEach((b, i) => { const o = this.bv[i]; if (!o) return; o.visible = b.alive; if (!b.alive) return; o.position.set(b.x, b.y, b.z); o.rotation.y = b.yaw; if (b.def.volatile) { o.rotation.x = t * 0.9; o.scale.setScalar(1 + 0.12 * Math.sin(t * 7)); } else if (!b.def.pillar) { const m = (o.children[0] as THREE.Mesh).material as THREE.ShaderMaterial; if (b.def.glass) m.uniforms.uTarget.value = sim.glassTarget(b); m.uniforms.uFlash.value = Math.max(m.uniforms.uFlash.value, b.flash > 0 ? 0.5 : 0); if (b.def.hp > 0) m.uniforms.uOpacity.value = 0.2 + 0.35 * (b.hp / b.def.hp); } });
    // fighters
    for (const f of sim.fighters) {
      const v = this.fv.get(f.id); if (!v) continue;
      if (!f.alive) {
        const boss = !!f.arch.boss, col = f.isPlayer ? ION : f.arch.tint, fell = f.y < (sim.platforms[f.platform]?.y ?? f.y) - 1.5;
        if (!v.dead) { v.dead = true; v.deathT = fell ? 0.01 : f.isPlayer ? .85 : boss ? 1.45 : .72; v.deathDur = v.deathT; v.baseY = v.root.position.y; v.popT = 0; v.inst.play('HitFall', 0.05, true); v.shield.visible = false; v.tell.visible = false; v.ring.visible = false; if (v.marker) v.marker.visible = false; if (v.hx === undefined) { const l = Math.hypot(f.x - P.x, f.z - P.z) || 1; v.hx = f.isPlayer ? 0 : (f.x - P.x) / l; v.hz = f.isPlayer ? 0 : (f.z - P.z) / l; } }
        if (v.deathT > 0) {
          const before = 1 - v.deathT / v.deathDur!;
          v.deathT -= dt;
          const k = clamp(1 - v.deathT / v.deathDur!, 0, 1);
          const recoil = 1 - (1-k)**3, lift = (boss ? .55 : .18) * Math.sin(k*Math.PI);
          const x = f.x + (v.hx ?? 0)*recoil*.38, z = f.z + (v.hz ?? 0)*recoil*.38;
          v.root.position.set(x, v.baseY! + lift, z);
          v.inst.mixer?.update(dt * (.85 - .72*k));
          if (v.crystal) v.crystal.visible = false;
          if (v.hitShell) v.hitShell.visible = false;
          const chest = v.root.position.y + v.height*.58;
          v.fracture.set(smooth(clamp((k-.14)/.86,0,1))*f.arch.scale,chest);
          // Release fragments from the moving fracture fronts, independent of frame rate.
          if (!(f.isPlayer && (this.xr || first)) && !fell) {
            for (const beat of [.22,.38,.54,.7,.86]) {
              if (before >= beat || k < beat) continue;
              const radius = (beat-.22)*v.height*.72;
              for (const sign of [-1,1]) {
                const y = chest + radius*sign;
                vfx.derez(x,y,z,col,{height:.085,count:boss?24:12,power:1.8,size:.37,cubesOnly:true,floorR:0});
                vfx.sparks(x,y,z,col,10,3,.35, {x:v.hx??0,y:sign*.35,z:v.hz??0});
              }
            }
          }
          // a boss cracks apart in stages before it goes
          if (boss) { v.popT! -= dt; if (v.popT! <= 0) { v.popT = 0.2 - 0.12 * k; const a = Math.random() * 6.283, hy = v.baseY! + lift + (0.3 + Math.random() * 0.7) * v.height; vfx.sparks(v.root.position.x, hy, v.root.position.z, col, 26, 11, 0.5, { x: Math.cos(a), y: 0.2, z: Math.sin(a) }); vfx.ring(v.root.position.x, hy, v.root.position.z, 0xffffff, 0.2, 2.4 + k * 2, 0.3, { x: Math.cos(a), y: 0, z: Math.sin(a) }); vfx.flash(v.root.position.x, hy, v.root.position.z, col, 22); audio.sfx('hit', { x: f.x, y: hy, z: f.z }); engine.addShake(0.2); } }
        } else if (!v.burst) {
          v.burst = true; v.root.visible = false; const plat = sim.platforms[f.platform], x = v.root.position.x, z = v.root.position.z;
          // in a headset this is your own body going: keep the pieces below eye level and start them clear of your face
          const own = f.isPlayer && (this.xr || first);
          vfx.derez(x, fell ? v.root.position.y : v.baseY!, z, col, { height: own ? 1.25 : v.height, dir: { x: (v.hx ?? 0) * (f.isPlayer ? 0.5 : 1), z: (v.hz ?? 0) * (f.isPlayer ? 0.5 : 1) }, count: boss ? 620 : f.isPlayer ? 420 : 240, power: boss ? 12 : f.isPlayer ? 9 : 7.5, floorR: fell ? 0 : plat?.r ?? 5, big: boss || f.isPlayer, inner: own ? 0.3 : 0 });
          audio.sfx('shatter', { x, y: v.baseY!, z }); if (boss || f.isPlayer) audio.sfx('explosion', { x, y: v.baseY!, z }); engine.addShake(boss ? 1 : f.isPlayer ? 0.9 : 0.5); if (f.isPlayer) { xr.pulse('both', 1, 500); this.ctx.input.rumble(1, 1, 500); }
        }
        continue;
      }
      const x = lerp(f.px, f.x, alpha), y = lerp(f.py, f.y, alpha), z = lerp(f.pz, f.z, alpha);
      if(v.crystal) {v.crystal.visible=sim.hasShell(f); v.crystal.rotation.y=t*1.6;}
      const self = f.isPlayer && (this.xr || first); v.root.position.set(x, y, z);
      // anyone on the move, player or rival, turns to run the way they are going, then turns back to face the target
      // to throw or guard (hysteresis keeps a fighter from flicking between the two at walking pace)
      const travel = !f.winding && v.throwT <= 0 && !f.shieldUp && f.dodgeT <= 0 && f.moving > (v.travel ? 1.3 : 2), face = travel ? Math.atan2(f.vx, f.vz) : f.yaw; v.travel = travel;
      v.yaw = angleLerp(v.yaw ?? f.yaw, face, 1 - Math.exp(-(travel ? 10 : 14) * dt)); v.inst.root.rotation.y = v.yaw;
      v.run = f.moving > (v.run ? 3 : 3.8); v.lean = damp(v.lean ?? 0, v.run && travel ? 0.09 : 0, 6, dt); v.inst.root.rotation.set(v.lean,v.yaw,0);
      // Rotate around the hips in the direction of travel. Keep the camera and aim independent.
      const body=v.inst.root;
      body.position.set(0,0,0);
      if (f.vault && !self && !engine.reducedMotion) {
        const u=smooth(clamp((.55-f.jumpT)/.55,0,1));
        this.spin.setFromAxisAngle(this.v.set(f.ddz,0,-f.ddx),2*Math.PI*u);
        body.quaternion.premultiply(this.spin);
        const pivot=.48*v.height;
        body.position.set(0,-pivot,0).applyQuaternion(this.spin).y+=pivot;
      }
       v.inst.root.visible = !self; v.ring.visible = !self;
      if (f.spawnT > 0 && this.introDone && v.late) { v.reveal.value = f.y - 0.2 + (1 - f.spawnT / 1.4) * 2.8 * f.arch.scale; if (Math.random() < 0.6) vfx.motes(f.x, f.y, f.z, f.arch.tint, 0.6, 2, 2); } else if (this.introDone) v.reveal.value = 50;
      v.detail?.(engine.viewPos.distanceTo(v.root.position),engine.lodScale);
      // animation state from simulation state
      v.throwT -= dt; v.hitT -= dt; v.hold -= dt; const I = v.inst;
      if (v.hitShell) { v.hitFlash = Math.max(0, (v.hitFlash ?? 0) - dt * 3.2); v.hitShell.visible = !self && v.hitFlash > 0.01; (v.hitShell.material as THREE.MeshBasicMaterial).opacity = 0.55 * v.hitFlash; v.hitShell.scale.set(0.55 + 0.15 * (1 - v.hitFlash), 1.05 + 0.1 * (1 - v.hitFlash), 0.55 + 0.15 * (1 - v.hitFlash)); }
      if (v.hold > 0) { /* a staged one-shot is playing */ } else if (f.falling) I.play('Fall'); else if (f.hop || f.jumpT > 0) I.play('Jump'); else if (v.hitT > 0.12) I.play('HitAir', 0.1); else if (f.dodgeT > 0) I.play('Dodge', 0.06); else if (f.winding && I.actions.Throw) {
        // the wind-up scrubs the throw clip, so the arm reaches its release pose exactly as the disc leaves
        const a = I.actions.Throw; if (!v.scrub) { I.play('Throw', 0.12, true); v.scrub = true; } a.paused = true; a.time = this.releaseAt(I) * clamp(f.wind / Math.max(0.2, f.isPlayer ? 0.5 : f.arch.windup), 0, 1);
      } else if (v.throwT > 0 && I.actions.Throw) { const a = I.actions.Throw; if (I.current !== 'Throw') { I.play('Throw', 0.05, true); a.time = this.releaseAt(I); } a.paused = false; a.timeScale = 1.2; v.scrub = false; }
      else if (f.shieldUp) I.play('Block', 0.08);
      else if (f.moving > 1.2) { const run = !!v.run, n = run ? 'Run' : 'Walk'; I.play(n, 0.28); if (I.actions[n]) I.actions[n].timeScale = clamp(f.moving / (run ? 4.8 : 2), 0.65, 1.6); }
      else I.play(sim.heldDiscs(f) > 0 && !f.isPlayer && f.throwCd <= 0.6 ? 'HoldDisc' : 'Idle', 0.35);
      if (!f.winding && v.throwT <= 0) v.scrub = false;
      I.mixer?.update(dt);
      // 🎭 between throws a rival has time to talk with its hands
      if (!f.isPlayer) {
        const free = this.introDone && (I.current === 'Idle' || I.current === 'HoldDisc') && !f.winding && !f.shieldUp && v.throwT <= 0 && v.hold <= 0 && v.hitT <= 0 && f.spawnT <= 0 && engine.viewPos.distanceTo(v.root.position) < 60;
        if (free) {
          v.actor ??= new Actor([{ root: I.root, open: I.actions.TPose?.getClip() }]); const look = Math.atan2(Math.sin(f.yaw - v.yaw!), Math.cos(f.yaw - v.yaw!));
          if (sim.time >= this.nextTaunt && sim.time - (v.tauntAt ?? -99) > 14 && !v.actor.playing) { v.tauntAt = sim.time; this.nextTaunt = sim.time + 7 + Math.random() * 6; v.actor.start(v.actor.pick(look)); }
          v.actor.update(dt, look, false, engine.reducedMotion);
        } else if (v.actor?.playing) v.actor.stop();
      }
      const arm = f.isPlayer ? (this.tool ? toolModel(this.tool) : undefined) : heldWeapon(f);
      if (arm !== v.armKey) { v.armKey = arm; v.arm?.removeFromParent(); v.arm = arm ? armFighter(this.ctx.assets, v.inst.root, arm, f.isPlayer ? suitLight(this.ctx.settings.skin) : f.arch.tint) : null; }
      if (v.arm) v.arm.visible = !self && (!f.isPlayer || this.tool === 'staff' || this.drawT > .5);
      const held = sim.heldDiscs(f); if (v.props.hand) v.props.hand.visible = f.winding && !v.arm?.visible; if (v.props.back) v.props.back.visible = held > (f.winding ? 1 : 0); if (v.props.shield) v.props.shield.visible = false;
      v.shield.visible = f.shieldUp; if (f.shieldUp) { if (self && this.xr) {
          // strapped to the off-hand forearm: its face lies along the arm and it goes wherever the arm goes
          const an = xr.handAnchor(xr.offhand), sg = xr.offhand === 'left' ? -1 : 1; an.updateWorldMatrix(true, false);
          v.shield.position.copy(this.v2.set(sg * 0.08, 0.02, 0.11).applyMatrix4(an.matrixWorld)).sub(v.root.position); v.shield.scale.setScalar(0.4);
          v.shield.quaternion.copy(an.getWorldQuaternion(this.qa)).multiply(this.qb.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, sg * Math.PI / 2)).multiply(this.qb.setFromAxisAngle(this.v2.set(0, 0, 1), t * 0.7));
        } else if (self) {
          // Keep the guard at the extended glove so its rim stays visible around the aiming point.
          v.shield.position.copy(this.v2.set(-.115, -.065, -.71).applyQuaternion(cam.quaternion)).add(cam.position).sub(v.root.position);
          v.shield.scale.setScalar(.28); v.shield.quaternion.copy(cam.quaternion); v.shield.rotateZ(t * .7);
        } else { v.shield.position.set(f.ax * 0.8, 1.25, f.az * 0.8); v.shield.scale.setScalar(1); v.shield.rotation.set(0, f.yaw, t * 0.7, 'YXZ'); } const u = (v.shield.material as THREE.ShaderMaterial).uniforms; u.uOpacity.value = 0.5 + 0.5 * (f.shield / f.maxShield); u.uFlash.value = f.shieldT < 0.22 ? 0.6 : 0; }
      if (v.tell.visible) { v.tellT += dt; const k = clamp(v.tellT / v.tellDur, 0, 1); v.tell.position.set(f.ax * 0.5, 1.5, f.az * 0.5); v.tell.lookAt(cam.getWorldPosition(this.v)); v.tell.scale.setScalar(3.2 - 2.4 * k); v.tell.rotateZ(k * 3); (v.tell.material as THREE.MeshBasicMaterial).opacity = 0.3 + 0.7 * k; if (!f.winding && !f.strike && v.tellT > 0.1) v.tell.visible = false; }
      v.ring.visible = !self && !f.falling && !f.hop && f.jumpT <= 0; (v.ring.material as THREE.MeshBasicMaterial).opacity = f.invuln > 0 ? 0.3 + 0.5 * Math.abs(Math.sin(t * 20)) : 0.85;
      if (v.marker && Math.abs(v.hpShown - (f.hp + (f.shieldLock > 0 ? 0.5 : 0))) > 0.01) this.drawMarker(v, f);
    }
    // discs
    const hums: { x: number; y: number; z: number; pitch: number; gain: number }[] = [], incoming: { x: number; y: number; z: number; tca: number; homing: boolean }[] = [];
    cam.getWorldPosition(this.eye);
    for (const d of sim.discs) {
      const v = this.dv.get(d.id); if (!v) continue; const fly = d.state !== 'held';
      // The shader halo is larger than the disc. Keep the near hand path free
      // of overlapping bright rings, including the return and redraw.
      const ownXR = this.xr && !v.hostile;
      v.glow.visible = !ownXR && (v.hostile || !d.temp);
      const launched = !ownXR || !d.temp || d.age > .06;
      v.root.visible = fly && launched; v.ribbon.mesh.visible = fly && (!ownXR || (d.age > .09 && d.state === 'flying')); if (v.rise) v.rise.mesh.visible = fly; if (!fly) { v.shown = 0; continue; }
      // show the body that matches what was actually thrown
      if (v.lance || v.arc) { const w = d.weapon ?? 'disc'; v.model.visible = w === 'disc'; if (v.lance) v.lance.visible = w === 'lance'; if (v.arc) v.arc.visible = w === 'arc'; }
      if (!v.hostile) { // a found weapon flies as itself, not as a disc
        if (d.arms !== v.found?.kind) { if (v.found) { v.found.g.removeFromParent(); disposeTree(v.found.g); } v.found = d.arms ? { kind: d.arms, g: flyingArms(this.ctx.assets, d.arms, d.arms === 'wave' ? suitLight(this.ctx.settings.skin) : AMP) } : undefined; if (v.found) v.root.add(v.found.g); }
        v.model.visible = !v.found; if (v.found) { v.found.g.rotation.y = d.arms === 'cleaver' ? t * 20 : Math.atan2(d.vx, d.vz); v.glow.visible = false; }
      }
      const x = lerp(d.px, d.x, alpha), y = lerp(d.py, d.y, alpha), z = lerp(d.pz, d.z, alpha);
      // Entering or leaving XR during a round must not retain the spectator-size disc.
      if (!v.hostile) v.model.scale.setScalar(this.xr ? 1 : .51 / .28);
      v.root.position.set(x, y, z); if (d.temp && !v.hostile) {
        v.model.rotation.y = Math.atan2(d.vx,d.vz);
        v.model.scale.set(.65,.65,2.2);
      } else v.model.rotation.y = t * (v.hostile ? 22 : 30);
      if (v.ribbon.mesh.visible) v.ribbon.push(x, y, z);
      else if (d.state === 'flying') v.ribbon.reset(x,y,z);
      v.rise?.push(x, y, z);
      const homing = d.homing > 0 && d.age < 1.7, gm = v.glow.material as THREE.MeshBasicMaterial;
      if (v.hostile) {
        // live = still able to hurt you. A parried or spent disc goes dull so it stops asking for attention.
        const live = d.state === 'flying' && !d.parried, col = !live ? 0x6a3a30 : homing ? HOMING : HOSTILE; v.rim!.color.setHex(col); gm.color.setHex(col); gm.opacity = live ? 0.4 : 0.12; v.glow.scale.setScalar(homing ? 1.2 + 0.25 * Math.sin(t * 24) : 1);
        // bracket: steady and small while the disc is loose, then large and closing as it bears down on you
        const ex = this.eye.x - x, ey = this.eye.y - 0.35 - y, ez = this.eye.z - z, sp2 = d.vx * d.vx + d.vy * d.vy + d.vz * d.vz || 1, tca = (ex * d.vx + ey * d.vy + ez * d.vz) / sp2;
        const miss = Math.hypot(ex - d.vx * tca, ey - d.vy * tca, ez - d.vz * tca), bearing = live && tca > 0 && tca < 1.5 && (miss < 1.5 || homing), mm = v.mark!.material as THREE.SpriteMaterial;
        v.shown = damp(v.shown, bearing ? 1 : 0, bearing ? 30 : 8, dt); const urge = clamp(1 - tca / 1.5, 0, 1);
        mm.color.setHex(homing ? HOMING : bearing && urge > 0.6 && Math.sin(t * 40) > 0 ? 0xffe9c0 : HOSTILE); mm.opacity = live ? 0.3 + 0.7 * v.shown : 0; mm.rotation = t * (bearing ? 5 : 1.2);
        v.mark!.scale.setScalar(lerp(1.05, lerp(3.4, 1.15, urge), v.shown));
        if (bearing) incoming.push({ x, y, z, tca, homing });
      } else { v.glow.scale.setScalar(1.1); gm.color.setHex(d.parried ? 0xffffff : v.color); }
      // amplified: a gold corona that throbs, whichever side threw it
      if (d.amped && d.state === 'flying') { gm.color.setHex(AMP); gm.opacity = 0.55; v.glow.scale.setScalar(1.6 + 0.3 * Math.sin(t * 30)); }
      if (d.team === 1 && d.state === 'flying') hums.push({ x, y, z, pitch: homing ? 330 : 220, gain: 0.05 });
    }
    audio.hums(hums.slice(0, 4));
    this.drawIncoming(incoming, t);
    // camera
    if (this.xr) {
      xr.showRays = false;
      // the held disc sits in the glove, edge-forward. A throw empties the hand; the next disc is drawn a beat later.
      discClock.value = t; const palm = xr.handAnchor(xr.dominant), vd = this.vrDisc!; if (vd.parent !== palm) palm.add(vd); this.drawT += dt;
      const draw = clamp((this.drawT - 0.55) / 0.22, 0, 1); vd.visible = sim.heldDiscs(P) > 0 && draw > 0 && !this.tool; this.weapons.update(dt, t, cam, true, this.tool, sim.heldDiscs(P) > 0 ? draw : 0, clamp(this.waveT / WAVE_HOLD, 0, 1), palm); xr.swapTap = !!P.staff;
      poseHeldDisc(vd, xr.dominant, draw, P.winding ? t * 24 : 0); xr.showHands = true;
      if (this.recentred !== xr.originMoves) { const h = xr.headPose(); if (h) { if (this.recentred < 0) engine.rig.rotation.set(0, 0, 0); this.recentred = xr.originMoves; this.offset.set(h.x, 0, h.z); } }
      const rig = engine.rig, off = this.v.copy(this.offset).applyQuaternion(rig.quaternion);
      const px = lerp(P.px, P.x, alpha), pz = lerp(P.pz, P.z, alpha), plat = sim.platforms[P.platform];
      const seatY = (this.ctx.settings.vr.seated ? 0.45 : 0) + this.ctx.settings.vr.height;
      const fy = P.hop || P.falling ? rig.position.y : (P.jumpT > 0 ? plat?.y ?? P.y : P.y) + (this.ctx.settings.vr.seated ? 0.45 : 0) + this.ctx.settings.vr.height;
      // comfort: hops and falls are a fade + relocation, never an arc or an uncontrolled drop
      // a hop is a quick level glide to the next platform under a comfort vignette: no arc, and never a blackout
      if (P.hop) { const h = P.hop, q = sim.platforms[h.to]; const k = clamp(h.t, 0, 1); rig.position.set(px - off.x, lerp(h.sy, q.y, smooth(k)) + Math.sin(Math.PI * k) * 0.45 + seatY, pz - off.z); if (Math.random() < 0.8) vfx.motes(px, lerp(h.sy, q.y, k) + 0.2, pz, ION, 0.5, 0.3, 3); }
      // a fall is ridden down: the deck goes, the floor irises open and the shaft rushes past until the grid catches you.
      // Reduced motion keeps the old cut to black
      else if (P.falling) { if (!engine.reducedMotion) rig.position.set(px - off.x, lerp(P.py, P.y, alpha) + seatY, pz - off.z); }
      else rig.position.set(px - off.x, fy, pz - off.z);
      xr.update(dt, true); engine.vignetteAmount = P.hop ? this.ctx.settings.vr.vignette * 0.9 : P.falling ? this.ctx.settings.vr.vignette * 0.8 : 0;
    } else if (this.phase !== 'intro') {
      const pad = a.device === 'pad'; let k = 1;
      if (pad && this.ctx.settings.aimAssist) for (const f of sim.fighters) if (f.team === 1 && f.alive) { const tx = f.x - this.camPos.x, ty = f.y + 1.1 - this.camPos.y, tz = f.z - this.camPos.z, l = Math.hypot(tx, ty, tz) || 1, cp = Math.cos(this.pitch); if ((tx / l) * Math.sin(this.yaw) * cp + (ty / l) * Math.sin(this.pitch) + (tz / l) * Math.cos(this.yaw) * cp > 0.9985) k = 0.55; }
      this.yaw -= a.lookX * k; this.pitch = clamp(this.pitch - a.lookY * k, -0.75, 0.9);
      const px = lerp(P.px, P.x, alpha), py = lerp(P.py, P.y, alpha), pz = lerp(P.pz, P.z, alpha), cp = Math.cos(this.pitch);
      const fx = Math.sin(this.yaw) * cp, fyv = Math.sin(this.pitch), fz = Math.cos(this.yaw) * cp, rx = -Math.cos(this.yaw), rz = Math.sin(this.yaw);
      const out = this.phase === 'outro' ? 1 + this.t * 0.5 : 1, dist = 4.7 * out;
      this.v.set(px - fx * dist + rx * 0.95, py + 2.05 - fyv * dist * 0.8, pz - fz * dist + rz * 0.95);
      if (first) this.v.set(px, py + 1.55, pz);
      else if (sim.district) {
        // Retract the shoulder camera at street corners so solid cover cannot hide the player.
        const start = this.v2.set(px, py + 1.6, pz);
        for (let i = 0; i < 9 && sim.blocked(px, start.y, pz, this.v.x, this.v.y, this.v.z); i++) this.v.lerp(start, .3);
      }
      if (this.v.y < py + 0.5) this.v.y = py + 0.5;
      this.camPos.x = this.v.x; this.camPos.z = this.v.z; this.camPos.y = P.falling && first ? this.v.y : damp(this.camPos.y, this.v.y, 14, dt); this.fallPitch = damp(this.fallPitch, P.falling && first ? -0.62 : 0, 5, dt);
      cam.position.copy(this.camPos); cam.lookAt(this.camPos.x + fx * 20, this.camPos.y + fyv * 20 + 28 * this.fallPitch, this.camPos.z + fz * 20);
      // falling: a beat at the rim, then the camera dives after the body with the shaft opening beyond it
      if (this.fallCam > 0 && !first) { if (this.fallCam < 0.05) this.fallFrom.copy(cam.position); this.fallCam += dt; const dive = smooth(clamp((this.fallCam - 0.18) / 0.7, 0, 1)); cam.position.set(lerp(this.fallFrom.x, P.x + (this.fallFrom.x - P.x) * 0.42, dive), lerp(this.fallFrom.y, P.y + 4.6, dive), lerp(this.fallFrom.z, P.z + (this.fallFrom.z - P.z) * 0.42, dive)); cam.lookAt(P.x, P.y - 1.2 * dive + 0.9, P.z); }
      if (first) {
        this.drawT += dt;
        this.hands.update(cam, dt, this.drawT, sim.heldDiscs(P) > 0 && !this.tool, P.winding, P.shieldUp, sim.counterUntil > sim.time, this.tool ? this.weapons.grip : null);
      }
      this.weapons.update(dt, t, cam, first, this.tool, sim.heldDiscs(P) > 0 ? clamp((this.drawT - .4) / .25, 0, 1) : 0, clamp(this.waveT / WAVE_HOLD, 0, 1), null);
      const tf = P.falling ? 78 : first ? (P.winding && !engine.reducedMotion ? 59 : 64) : P.winding ? 50 : 56; if (Math.abs(cam.fov - tf) > 0.1) { cam.fov = damp(cam.fov, tf, 8, dt); cam.updateProjectionMatrix(); }
    }
    if (this.collapse) { this.collapse.update(t, dt); const pl = sim.plunge!; if (pl.phase === 'run') { if (!this.xr && !engine.reducedMotion) { cam.position.x += Math.sin(t * 67) * .02; cam.position.y += Math.sin(t * 79) * .02; } if (Math.random() < dt * 24) vfx.sparks((Math.random() - .5) * 34, .2, pl.front, 0xff7a34, 8, 6, .5, { x: 0, y: 1, z: 0 }); if (this.phase === 'play' && t > this.ringT) { this.ringT = t + .32; xr.pulse('both', .35, 90); } } }
    if (this.quake) { // the road cracks open round the player's feet before it goes
      if (this.street) this.street.group.visible = P.y > -1.2; // foundations would cut through the shaft
      const pl = sim.plunge, on = pl?.phase === 'shake' || pl?.phase === 'down'; this.quake.visible = !!on;
      if (on) { const k = pl!.phase === 'shake' ? clamp(pl!.t / PLUNGE.shake, 0, 1) : 1, m = this.quake.material; if (pl!.phase === 'shake') { this.quake.position.set(P.x, .09, P.z); if (!this.xr && !engine.reducedMotion) { cam.position.x += Math.sin(t * 71) * .05 * k; cam.position.y += Math.sin(t * 83) * .045 * k; } if (Math.random() < .5) vfx.motes(P.x, .1, P.z, 0xff8a3a, 6, .9, 5); } m.opacity = pl!.phase === 'shake' ? k * (.75 + .25 * Math.sin(t * 40)) : Math.max(0, 1 - pl!.t * 4); this.quake.scale.setScalar(.35 + .65 * k); }
    }
    this.shaft?.update(P.falling ? P.fallT : 0, P.x, lerp(P.py, P.y, alpha), P.z, t); if (P.falling && !engine.reducedMotion && fallFade(P.fallT) > 0) engine.fadeTo(1, 4);
    if (this.phase === 'outro' && sim.state === 'lost') { this.outroDur = 3.6; engine.derez = Math.max(0.22 * Math.exp(-this.t * 5) , smooth(clamp((this.t - 1.7) / 1.5, 0, 1)) * 0.97); engine.derezTarget = engine.derez; }
    cam.getWorldPosition(this.v); cam.getWorldDirection(this.v2); audio.listener(this.v.x, this.v.y, this.v.z, this.v2.x, this.v2.y, this.v2.z);
    // music follows risk: more attackers / low integrity raise the percussion layers
    if (this.phase === 'play') audio.intensity = damp(audio.intensity, clamp(0.45 + sim.enemiesAlive() * 0.1 + (P.hp < P.maxHp * 0.4 ? 0.25 : 0) + (this.tier.boss ? 0.2 : 0), 0, 1), 1.5, dt);
    this.lastHp = P.hp; if (this.phase === 'play') this.callHurt(P.hp, P.maxHp);
    // coaching for the opening tiers: the goal, then each core control until it has been used
    const dev = a.device; hud.menuHint = ctl(dev, 'ESC — MENU · C — VIEW', 'START — MENU', `HOLD ${xr.labels.menu} — MENU / EXIT`);
    const failing = this.phase === 'play' && sim.platforms[P.platform]?.state === 'warn' && !P.hop;
    const danger = sim.drones.length && sim.drones.find(o=>Math.hypot(P.x-o.tx,P.z-o.tz)<o.radius);
    const strike = danger && this.phase==='play' ? (danger.warden ? 'WARDEN BLAST · STEP OUT OR SHOOT IT · ' : 'DRONE BLAST · STEP OUT OR HOLD SHIELD · ')+(danger.start+danger.duration-sim.time).toFixed(1)+'s' : '';
    const quake = sim.plunge?.phase === 'shake' || sim.plunge?.phase === 'run' || sim.plunge?.active, staffTip = this.phase === 'play' && this.tool === 'staff' && !quake ? this.staffCoach() : null;
    const rack = this.phase === 'play' && !P.staff && !quake ? sim.melee.racks.find((r) => r.wait <= 0 && Math.hypot(r.x - P.x, r.z - P.z) < 16) : undefined;
    const cyaw = this.xr ? xr.headYaw() : this.yaw;
    if (failing) hud.coach('THIS PLATFORM IS ABOUT TO DROP — ' + ctl(dev, 'MOVE TOWARD ANOTHER AND PRESS SPACE', 'PUSH TOWARD ANOTHER AND PRESS A', 'LOOK AT ANOTHER AND PRESS ' + xr.labels.jump));
    // the staff explains itself, one idea at a time, and warns of the blow that is about to land
    else if (staffTip) hud.coach(staffTip);
    else if (rack) hud.coach(`LIGHT STAFF · WALK INTO THE GLOWING PILLAR · ${Math.ceil(Math.hypot(rack.x - P.x, rack.z - P.z))} M`);
    else if (this.phase === 'play' && (sim.plunge?.phase === 'shake' || sim.plunge?.phase === 'run')) hud.coach(P.z > sim.plunge.start ? 'STAY BACK · THE ROAD IS FALLING' : `RUN! BLUE LINE ${Math.ceil(sim.plunge.left)} m · ${ctl(dev, 'SHIFT', 'B', xr.labels.dodge)} TO DASH`);
    else if (this.phase === 'play' && sim.plunge?.phase === 'gone') hud.coach('BRIDGE FORMING · WAIT AT THE EDGE');
    else if (this.phase === 'play' && sim.plunge?.ahead) hud.coach('CRACKED ROAD AHEAD · WHEN IT SHAKES, RUN FOR THE BLUE LINE');
    else if (this.phase === 'play' && sim.plunge?.active) hud.coach(null);
    else if (this.phase === 'play' && sim.turbulence?.due && this.tier.modifiers.includes('topple')) hud.coach('IMPACT · ' + ctl(dev, 'SPACE', 'A', xr.labels.jump) + ' TO JUMP · ' + sim.turbulence.due.toFixed(1) + 's');
    else if (this.phase === 'play' && sim.turbulence?.windDir) hud.coach(`CROSSWIND ${sim.turbulence.windDir > 0 ? '▶▶▶' : '◀◀◀'} LEAN INTO IT · SHIELD HOLDS YOU · AIM UPWIND`);
    else if (this.phase === 'play' && sim.monoliths?.threat) hud.coach(`TOWER FALLING · ${sim.monoliths.threat.left.toFixed(1)}s · STEP OUT OF THE RED STRIP`);
    else if (this.phase === 'play' && sim.turbulence?.kind === 'foundry' && sim.turbulence.due > 0) { const s = sim.turbulence.coldSide(P), go = s * Math.cos(cyaw); hud.coach(s === 0 ? `COLD LANE · STAY HERE · ${sim.turbulence.due.toFixed(1)}s` : `${go > 0 ? '▶▶' : '◀◀'} MOVE TO THE BLUE LANE · ${sim.turbulence.due.toFixed(1)}s`); }
    else if (this.phase === 'play' && sim.turbulence?.float) hud.coach('WEIGHTLESS · RIVALS CANNOT SHIELD · ' + ctl(dev, 'HOLD RIGHT CLICK', 'HOLD LT', 'RAISE YOUR SHIELD') + ' TO GRIP THE DECK');
    else if (this.phase === 'play' && sim.gantryIn > 0) hud.coach(sim.gantryKind === 'half' ? ((P.z - sim.platforms[P.platform].z) * sim.gantrySide < .15 ? 'GATE COMING · YOU ARE CLEAR · STAY IN THE BLUE HALF' : `GATE COMING · STEP ${(sim.gantrySide > 0) === (Math.cos(cyaw) < 0) ? 'FORWARD' : 'BACK'} INTO THE BLUE HALF · ${sim.gantryIn.toFixed(1)}s`) : sim.gantryIn < .45 ? 'JUMP NOW · ' + ctl(dev, 'SPACE', 'A', xr.labels.jump) : `LOW BEAM · ${ctl(dev, 'SPACE', 'A', xr.labels.jump)} WHEN IT REACHES YOU · ${sim.gantryIn.toFixed(1)}s`);
    else if (this.phase==='play' && atEdge) hud.coach('OPEN EDGE · MOVE BACK TOWARD THE CENTRE');
    else if (this.phase==='play' && sim.strikeZone)
      hud.coach('AIR STRIKE · LEAVE RED · LURE RIVALS IN TO STUN');
    else if (this.phase==='play' && sim.sweepZ!==null && sim.sweepZ<P.z+.5 && Math.abs(P.x)<8)
      hud.coach('RAIL SWEEP · '+ctl(dev,'SPACE','A',xr.labels.jump)+' TO JUMP OR MOVE TO THE SIDE');
    else if (this.phase==='play' && sim.amps.length && !sim.approaching && !this.ampSeen && sim.time<7)
      hud.coach(sim.iris?'RED RETURNS DISCS · HIT NARROW GOLD FOR RAIL SHOT':'THROW THROUGH GOLD · +30% SPEED · +60% DAMAGE'+(sim.cfg.modifiers.includes('pulse-ring')?' · +18 SHIELD':''));
    else if (this.phase === 'play' && sim.drones.length) {
      hud.coach(strike ? null : 'CLEAR OF THE BLAST · SHOOT THE DRONE FOR A RAIL SHOT');
    }
    else if (this.phase === 'play' && sim.district) {
      const d = sim.district, heading = this.xr ? xr.headYaw() : this.yaw;
      const bearing = (x: number, z: number) => {
        const delta = wrapAngle(heading - Math.atan2(x - P.x, z - P.z));
        if (Math.abs(delta) > 2.45) return 'BEHIND';
        if (Math.abs(delta) < .48) return 'AHEAD';
        return delta < 0 ? 'LEFT' : 'RIGHT';
      };
      if (sim.approaching) {
        const remaining = Math.ceil(P.z - d.z - CONTACT);
        const last = sim.cfg.arena.districts![sim.wave - 1];
        const split = last && P.z <= last.z - 8 && P.z > last.z - 34;
        const lane = split ? (P.x < last.fork ? -10 : 10) : 0;
        const targetZ = split ? Math.max(last.z - 35, P.z - 7) : d.z + CONTACT;
        const hint = sim.wave === 0 ? ctl(dev, 'WASD', 'LEFT STICK', xr.labels.move) + ' · ' : '';
        const turn = split && Math.abs(P.x - last.fork) < 5.5 ? 'TAKE EITHER ALLEY' : bearing(lane, targetZ);
        hud.coach(`${hint}${d.name.toUpperCase()} · ${turn} · ${remaining} M`);
      } else {
        let nearest: Fighter | undefined, range = Infinity;
        for (const rival of sim.fighters) if (rival.alive && rival.team === 1) {
          const dist = Math.hypot(rival.x - P.x, rival.z - P.z);
          if (dist < range) { nearest = rival; range = dist; }
        }
        if (sim.district.zone==='market' && sim.time-this.contactTime<3.5) hud.coach(ctl(dev,'SHIFT','B',xr.labels.dodge)+' · VAULT CYAN COUNTERS');
        else hud.coach(nearest ? `${nearest.arch.label.toUpperCase()} · ${bearing(nearest.x, nearest.z)} · ${Math.ceil(range)} M` : null);
      }
    }

    else if (this.phase === 'play' && this.early) hud.coach(sim.time < 4 ? (sim.fighters.some(f=>f.kind==='prism') ? 'PRISM · BANK A SHOT OR HIT TWICE' : 'HIT EVERY RIVAL · BANK SHOTS OFF WALLS') : !this.threw ? 'THROW:  ' + ctl(dev, 'aim with the MOUSE · hold and release LEFT CLICK', 'aim RIGHT STICK · hold and release RT', 'close your hand on the TRIGGER, swing or point at a rival, and let go') : !this.shielded && sim.time > 9 ? 'SHIELD:  ' + ctl(dev, 'hold RIGHT CLICK — raise it late to parry', 'hold LT — raise it late to parry', 'hold the other hand\'s TRIGGER — raise it late to parry') : (this.tier.id === 2 || this.tier.id === 4) && sim.time < 24 ? 'HOP PLATFORMS:  ' + ctl(dev, 'SPACE + a direction (the lit platform is where you will land)', 'A + a direction', 'look at a platform (it lights up) and press ' + xr.labels.jump) : null);
    else if (this.phase === 'play') hud.coach(null);
    // HUD model
    const threats: { a: number; homing: boolean; near: number }[] = [], cy = this.xr ? xr.headYaw() : this.yaw;
    for (const d of sim.discs) if (d.state === 'flying' && d.team === 1) { const rx = P.x - d.x, rz = P.z - d.z, dist = Math.hypot(rx, rz), sp = Math.hypot(d.vx, d.vz) || 1; if ((d.vx * rx + d.vz * rz) / (sp * (dist || 1)) > 0.8 && dist < 40) threats.push({ a: Math.atan2(-rx, -rz) - cy, homing: d.homing > 0, near: clamp(1 - dist / 40, 0, 1) }); }
    let boss: any = null; for (const f of sim.fighters) if (f.arch.boss && f.alive) boss = { name: f.arch.boss.title, frac: f.hp / f.maxHp, phase: f.phase + 1, phases: f.arch.boss.phases.length, phaseName: f.arch.boss.phases[Math.max(0, f.phase)].name };
    hud.update({ contract: this.contractRun.update(this.sim.stats), tier: this.tier, rail:sim.railReady, strike, link: Math.ceil(Math.max(0,sim.linkUntil-sim.time)), echo: sim.echo, focus: sim.ordnance.focusOn ? sim.ordnance.focusT > 0 ? -sim.ordnance.focusT : sim.ordnance.focus : null, hp: P.hp, maxHp: P.maxHp, shield: P.shield, maxShield: P.maxShield, shieldLock: P.shieldLock > 0, shieldUp: P.shieldUp, discs: P.discIds.map((id) => sim.disc(id)!.state), weapon: this.tool === 'staff' ? { name: 'LIGHT STAFF', left: P.staff, max: STAFF_HITS } : P.arms ? { name: ARMS[P.arms.kind].name, left: P.arms.ammo, max: ARMS[P.arms.kind].ammo } : P.staff ? { name: 'STAFF STOWED', left: P.staff, max: STAFF_HITS } : null, enemies: sim.enemiesRemaining(), score: Math.round(sim.stats.score), combo: sim.combo, charge: P.winding ? clamp(P.wind / 0.5, 0, 1) : 0, interfere: this.interfere, threats, boss, locked: this.ctx.input.locked || this.xr || a.device === 'pad', phase: this.phase, street: sim.roam, wave: sim.cfg.waves.length > 1 ? `${sim.wave + 1}/${sim.cfg.waves.length}` : '' });
    hud.drawVR(dt);
  }

  dispose() { this.weapons.dispose(); this.ctx.xr.swapTap = false; this.ctx.engine.calm = 0; this.vrDisc?.removeFromParent(); this.vrDisc?.scale.setScalar(1); for (const m of this.arrows) { m.removeFromParent(); m.geometry.dispose(); } this.ctx.xr.showRays = false; this.ctx.input.setPointerLock(false); this.ctx.audio.hums([]); this.ctx.engine.fadeTo(0); this.ctx.engine.derez = 0; this.ctx.engine.derezTo(0); const c = this.ctx.engine.camera; c.fov = 62; c.updateProjectionMatrix(); this.world.remove(this.ctx.vfx.group); }
}
