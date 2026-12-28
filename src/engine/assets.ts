import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

// Elite suit finishes share the ivory rig and maps. Tint only the instance materials.
const suitColors: Record<string, number> = { 'char:aurora': 0x46ffbd, 'char:solar': 0xffad3c, 'char:abyss': 0x38d8ff, 'char:dominion': 0xff3a2c, 'char:monsoon': 0xff5fc0, 'char:chrono': 0xffb04a };
const sourceKey = (key: string) => suitColors[key] ? 'char:ivory' : key;
const BASE = import.meta.env.BASE_URL + 'game-assets/';
export const ASSET_PATHS: Record<string, string> = {
  'char:azure': 'characters/player/runner-azure.glb', 'char:cobalt': 'characters/player/runner-cobalt.glb', 'char:ivory': 'characters/enemies/runner-ivory.glb', 'char:crimson': 'characters/bosses/runner-crimson.glb',
  'cycle:blade': 'vehicles/player/cycle-blade.glb', 'cycle:azure': 'vehicles/player/cycle-azure.glb', 'cycle:violet': 'vehicles/player/cycle-violet.glb', 'cycle:jade': 'vehicles/enemies/cycle-jade.glb', 'cycle:ember': 'vehicles/enemies/cycle-ember.glb',
  'cycle:wraith': 'vehicles/enemies/cycle-wraith.glb', 'cycle:bulwark': 'vehicles/enemies/cycle-bulwark.glb',
  'cycle:halberd': 'vehicles/enemies/cycle-halberd.glb', 'cycle:solstice': 'vehicles/enemies/cycle-solstice.glb', 'cycle:chronos': 'vehicles/enemies/cycle-chronos.glb', 'cycle:carousel': 'vehicles/enemies/cycle-carousel.glb',
  'cycle:argon': 'vehicles/enemies/cycle-argon.glb', 'cycle:moto': 'vehicles/enemies/cycle-moto.glb',
  'cycle:monolith': 'vehicles/enemies/cycle-monolith.glb', 'cycle:agile': 'vehicles/enemies/cycle-agile.glb', 'cycle:flynn': 'vehicles/player/cycle-flynn.glb',
  cockpit: 'vehicles/player/cockpit.glb', cockpit2: 'vehicles/player/cockpit-v2.glb', cockpit3: 'vehicles/player/cockpit-v3.glb', cockpit4: 'vehicles/player/cockpit-v4.glb', cockpit5: 'vehicles/player/cockpit-v5.glb', console: 'vehicles/player/cockpit-console.glb', stand: 'environments/cycle-arenas/stand.glb', pylon: 'environments/cycle-arenas/pylon.glb', arena: 'environments/cycle-arenas/lightcycle-arena.glb', craft: 'vehicles/air/patrol-craft.glb', drone: 'vehicles/air/drone.glb', carrier: 'vehicles/air/carrier.glb', hauler: 'vehicles/air/hauler.glb', recognizer: 'vehicles/air/recognizer.glb', jet: 'vehicles/air/light-jet.glb',
  'disc:azure': 'weapons/discs/disc-azure.glb', 'disc:ivory': 'weapons/discs/disc-ivory.glb', 'disc:crimson': 'weapons/discs/disc-crimson.glb', 'disc:identity': 'weapons/discs/disc-identity.glb', sword: 'weapons/melee/arc-sword.glb',
  hands: 'characters/player/glove-hands.glb', pedestal: 'environments/disc-arenas/pedestal.glb', coliseum: 'environments/disc-arenas/coliseum.glb', frame: 'environments/disc-arenas/arena-frame.glb', gantry: 'environments/cycle-arenas/start-gantry.glb', sentry: 'environments/cycle-arenas/sentry.glb', city: 'environments/cycle-arenas/city.glb',
  ...Object.fromEntries(['cargo-pod', 'parked-flyer', 'kiosk', 'vending', 'tram', 'reactor', 'light-tree', 'monument', 'dj-booth', 'crash-rail', 'weapon-pod'].map((k) => ['prop:' + k, `environments/props/${k}.glb`])),
  ...Object.fromEntries(['staff', 'lance', 'cleaver', 'launcher', 'trident'].map((k) => ['arm:' + k, `weapons/${k}.glb`])), gunship: 'vehicles/air/gunship.glb',
};
/** Low-detail copies built by scripts/build-lods.mjs (geometry only: they borrow the full model's materials). */
for (const m of ['ember', 'jade', 'wraith', 'argon', 'moto', 'agile', 'flynn', 'azure', 'violet', 'monolith', 'halberd', 'solstice', 'chronos', 'carousel']) ASSET_PATHS['lod:' + m] = ASSET_PATHS['cycle:' + m].replace(/\.glb$/, '.lod.glb');
for (const m of ['azure', 'cobalt', 'ivory', 'crimson']) { ASSET_PATHS['lodchar:' + m] = ASSET_PATHS['char:' + m].replace(/\.glb$/, '.lod.glb'); ASSET_PATHS['lod2char:' + m] = ASSET_PATHS['char:' + m].replace(/\.glb$/, '.lod2.glb'); }
/** Switch the body geometry alone. The animated skeleton, maps, props and
 * role-specific armor remain on the original instance throughout the fight. */
export function characterDetail(root: THREE.Object3D, light?: THREE.Object3D) {
  if (!light) return;
  const parts: {mesh:THREE.SkinnedMesh; full:THREE.BufferGeometry; low:THREE.BufferGeometry}[] = [];
  root.traverse(mesh=>{
    if (!(mesh instanceof THREE.SkinnedMesh) || !mesh.material.emissiveMap) return;
    const other = light.getObjectByName(mesh.name);
    if (!(other instanceof THREE.SkinnedMesh) || other.skeleton.bones.length !== mesh.skeleton.bones.length ||
      other.skeleton.bones.some((b,i)=>b.name!==mesh.skeleton.bones[i].name)) return;
    mesh.geometry.userData.shared = other.geometry.userData.shared = true;
    parts.push({mesh,full:mesh.geometry,low:other.geometry});
  });
  if (!parts.length) return;
  let reduced=false;
  return (distance:number, scale:number)=>{
    // Hold full detail inside normal duelling range. Hysteresis avoids popping at the boundary.
    const far=distance>(reduced ? 26 : 31)*Math.max(.6,scale);
    if (far===reduced) return;
    reduced=far;
    for(const p of parts) p.mesh.geometry=far ? p.low : p.full;
  };
}
export const PANORAMA = 'panoramas/disc-arena/arena-360.jpg';
/** Supplied city panoramas, used as a mirrored band around the horizon. */
export const CITY_PANO = { halo: 'panoramas/city/city-halo.jpg', arteries: 'panoramas/city/city-arteries.jpg', wire: 'panoramas/city/city-wire.jpg', dome: 'panoramas/city/city-dome.jpg' } as const;

export interface Instance { root: THREE.Object3D; mixer: THREE.AnimationMixer | null; actions: Record<string, THREE.AnimationAction>; current: string; play(name: string, fade?: number, once?: boolean): void; missing: boolean }

/** Loads, caches and instantiates GLB assets. A missing/corrupt file degrades to a visible placeholder instead of failing the scene. */
export class Assets {
  private loader = new GLTFLoader(); private cache = new Map<string, Promise<GLTF | null>>(); private ready = new Map<string, GLTF | null>(); private tex = new Map<string, THREE.Texture>();
  errors: string[] = [];
  /** Owner-supplied files found by the asset sync (see assets/ASSET-GUIDE.md): panoramas by environment name. */
  private panos: Record<string, string> = {}; private uiArt: Record<string, string> = {};
  async loadDropins() { try { const r = await fetch(BASE + 'dropins.json'); if (r.ok) { const d = await r.json(); this.panos = d.panoramas ?? {}; this.uiArt = d.ui ?? {}; } } catch { /* none supplied */ } }
  /** URL of supplied interface art ('logo', 'key-art'), if there is one. */
  ui(name: string): string | null { return this.uiArt[name] ? BASE + this.uiArt[name] : null; }
  /** A supplied 360° picture for an environment ('menu', 'classic-grid', …), if there is one. */
  envPano(env: string): string | null { return this.panos[env] ?? null; }
  constructor() { this.loader.setMeshoptDecoder(MeshoptDecoder); }

  load(keys: string[], onProgress?: (done: number, total: number) => void): Promise<void> {
    let done = 0; const uniq = [...new Set(keys.map(sourceKey))];
    return Promise.all(uniq.map((k) => this.one(k).then(() => onProgress?.(++done, uniq.length)))).then(() => undefined);
  }
  /** Forget downloads that never finished, so the next attempt asks for them again. */
  dropPending() { for (const k of [...this.cache.keys()]) if (!this.ready.has(k)) this.cache.delete(k); }
  private one(key: string): Promise<GLTF | null> {
    let p = this.cache.get(key);
    if (!p) {
      p = this.loader.loadAsync(BASE + ASSET_PATHS[key]).then((g) => { this.prepare(g); this.ready.set(key, g); return g; }).catch((e) => { this.errors.push(`${key}: ${e?.message ?? e}`); console.warn('[assets] missing', key, e); this.ready.set(key, null); return null; });
      this.cache.set(key, p);
    }
    return p;
  }
  private prepare(g: GLTF) {
    g.scene.traverse((o: any) => {
      if (o.isMesh) {
        o.castShadow = true; o.receiveShadow = false; o.frustumCulled = true; o.userData.shared = true;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) { m.userData.shared = true; for (const k of ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) if (m[k]) m[k].userData.shared = true; }
      }
    });
  }
  detailFor(root:THREE.Object3D, key:string) {
    return characterDetail(root,this.ready.get('lod'+key)?.scene);
  }
  has(key: string) { return !!this.ready.get(sourceKey(key)); }
  texture(path: string): THREE.Texture {
    let t = this.tex.get(path);
    if (!t) { t = new THREE.TextureLoader().load(BASE + path, undefined, undefined, () => console.warn('[assets] missing texture', path)); t.colorSpace = THREE.SRGBColorSpace; t.userData.shared = true; this.tex.set(path, t); }
    return t;
  }

  /** Clones a loaded model (skeleton-safe) with its own materials and an animation controller. */
  instance(key: string, opts: { cloneMaterials?: boolean } = {}): Instance {
    const g = this.ready.get(sourceKey(key));
    // a LOD copy carries geometry only: materials (by name) and clips come from the full model it was built from
    const lc = /^lod2?char:(.+)$/.exec(key), src = lc ? this.ready.get('char:' + lc[1]) : null;
    if (!g) { const root = new THREE.Group(); const ph = new THREE.Mesh(new THREE.OctahedronGeometry(0.6), new THREE.MeshBasicMaterial({ color: 0xff00aa, wireframe: true })); ph.position.y = 0.8; root.add(ph); return { root, mixer: null, actions: {}, current: '', play() {}, missing: true }; }
    const root = SkeletonUtils.clone(g.scene);
    if (src) { const mats = new Map<string, THREE.Material>(); src.scene.traverse((o: any) => { if (o.isMesh) mats.set(o.material.name, o.material); }); root.traverse((o: any) => { if (o.isMesh) { const m = mats.get(o.material?.name); if (m) o.material = m; } }); }
    const tint = suitColors[key] ? new THREE.Color(suitColors[key]) : null;
    if (opts.cloneMaterials || tint) {
      // Material.clone copies userData, including the cache flag. Only the maps and geometry remain shared.
      const clone = (source: THREE.Material) => {
        const copy = source.clone();
        copy.userData.shared = false;
        if (tint && copy instanceof THREE.MeshStandardMaterial) {
          if (copy.emissiveMap || copy.emissive.getHex()) {
            copy.emissive.copy(tint);
            copy.emissiveIntensity = 2.8;
          } else {
            copy.color.multiplyScalar(0.3).lerp(tint, 0.09);
            copy.metalness = 0.65;
          }
        }
        return copy;
      };
      root.traverse(o => {
        if (!(o instanceof THREE.Mesh)) return;
        o.material = Array.isArray(o.material) ? o.material.map(clone) : clone(o.material);
        o.userData.shared = false;
        o.geometry.userData.shared = true;
      });
    }
    root.traverse((o: any) => { if (o.isMesh) { const gd = o.geometry.dispose.bind(o.geometry); void gd; o.geometry.dispose = () => {}; } });
    cullSkinned(root);
    const clips = g.animations.length ? g.animations : src?.animations ?? [];
    const mixer = clips.length ? new THREE.AnimationMixer(root) : null; const actions: Record<string, THREE.AnimationAction> = {};
    if (mixer) for (const c of clips) actions[c.name] = mixer.clipAction(c);
    const inst: Instance = {
      root, mixer, actions, current: '', missing: false,
      play(name, fade = 0.15, once = false) {
        const a = actions[name]; if (!a || (inst.current === name && !once)) return;
        const prev = actions[inst.current]; a.reset(); a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity); a.clampWhenFinished = once; a.enabled = true; a.setEffectiveWeight(1);
        if (prev && prev !== a) a.crossFadeFrom(prev, fade, false); a.play(); inst.current = name;
      },
    };
    return inst;
  }
}

/**
 * Skinned meshes used to skip frustum culling entirely, so every rider on the field was skinned and drawn every
 * frame (twice in a headset) even when behind the camera. three culls a SkinnedMesh by its own bounding sphere; this
 * computes it once in the rest pose and pads it generously, so a reaching arm or a lunge never pops out of view.
 */
function cullSkinned(root: THREE.Object3D) {
  let any = false; root.traverse((o: any) => { if (o.isSkinnedMesh) any = true; }); if (!any) return;
  root.updateMatrixWorld(true);
  root.traverse((o: any) => {
    if (!o.isSkinnedMesh) return;
    try { o.skeleton.update(); o.computeBoundingSphere(); const s = o.boundingSphere as THREE.Sphere; if (!(s.radius > 0) || !Number.isFinite(s.radius)) throw 0; s.radius = s.radius * 1.5 + 0.4; o.frustumCulled = true; }
    catch { o.frustumCulled = false; }
  });
}

/** Scales emissive output of a model so hardlight details read through bloom without washing out. */
export function tuneEmissive(root: THREE.Object3D, k: number) { root.traverse((o: any) => { if (o.isMesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m.emissive && (m.emissiveMap || m.emissive.getHex() !== 0)) m.emissiveIntensity = (m.userData.baseEmissive ??= m.emissiveIntensity) * k; }); }
