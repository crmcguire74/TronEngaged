import * as THREE from 'three';
import type { Assets } from '../../engine/assets';
import type { StreetProp } from './arena';

const TEX = import.meta.env.BASE_URL + 'game-assets/environments/textures/';
const cache = new Map<string, THREE.Texture>();
/** Shared street texture, repeating unless it is an atlas. Kept for the life of the page: every street reuses all four. */
export function streetTexture(name: 'shopfronts' | 'facade' | 'panels' | 'holo-ads'): THREE.Texture {
  let t = cache.get(name); if (t) return t;
  t = new THREE.TextureLoader().load(`${TEX}${name}.webp`); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (name !== 'holo-ads') t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.userData = { shared: true }; cache.set(name, t); return t;
}

export type Finish = Readonly<Record<string, THREE.Material>>;
/** The six materials every kit model is painted with. Light and Hot take the district's colours. */
export function kitFinish(light: number, hot: number, gain = 1): Finish {
  const metal = (color: number, metalness: number, roughness: number, emissive = 0x000000) => new THREE.MeshStandardMaterial({ color, metalness, roughness, emissive });
  return {
    Body: metal(0x2c3f58, 0.62, 0.36, 0x03060b), Dark: metal(0x101824, 0.5, 0.45), Steel: metal(0x8094ac, 0.85, 0.28, 0x05080c), Glass: metal(0x0d2434, 0.35, 0.08, 0x04101a),
    Light: new THREE.MeshBasicMaterial({ color: new THREE.Color(light).multiplyScalar(1.5 * gain) }), Hot: new THREE.MeshBasicMaterial({ color: new THREE.Color(hot).multiplyScalar(1.5 * gain) }),
  };
}
/** Places a kit model under `root` with shared materials, so `mergeStatic` can fold a whole district into six draws. */
export function placeKit(assets: Assets, key: string, finish: Finish, root: THREE.Object3D, x: number, y: number, z: number, face = 0, scale = 1): THREE.Group | null {
  if (!assets.has(key)) return null;
  const g = new THREE.Group(), src = assets.instance(key).root;
  const parts: THREE.Mesh[] = []; src.updateMatrixWorld(true); src.traverse((o: any) => { if (o.isMesh) parts.push(o); });
  for (const o of parts) { const m = new THREE.Mesh(o.geometry, finish[(o.material as THREE.Material).name] ?? finish.Body); m.applyMatrix4(o.matrixWorld); g.add(m); }
  g.position.set(x, y, z); g.rotation.y = face; g.scale.setScalar(scale); root.add(g); return g;
}
export const propKey = (p: StreetProp) => 'prop:' + p;
export const STREET_ASSETS = ['cargo-pod', 'parked-flyer', 'kiosk', 'vending', 'tram', 'reactor', 'light-tree', 'monument', 'dj-booth', 'crash-rail'].map((p) => 'prop:' + p);

/** A textured box whose faces repeat a tile of the given size in metres. Cheap: no lighting, the light is in the art. */
export function clad(w: number, h: number, d: number, tileW: number, tileH: number, u0 = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < 24; i++) { const side = i < 8 ? d : w, tall = i >= 8 && i < 16 ? d : h; uv.setXY(i, u0 + uv.getX(i) * side / tileW, uv.getY(i) * tall / tileH); }
  return g;
}
/** One of the eight panels of the hologram atlas. */
export function adPanel(index: number, size: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(size, size), uv = g.attributes.uv as THREE.BufferAttribute, c = index % 4, r = Math.floor(index / 4) % 2;
  for (let i = 0; i < 4; i++) uv.setXY(i, (c + 0.01 + uv.getX(i) * 0.98) / 4, (1 - r + 0.01 + uv.getY(i) * 0.98) / 2);
  return g;
}
