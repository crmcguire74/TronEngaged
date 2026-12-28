import * as THREE from 'three';

/**
 * 👁️ Sends every changed texture to the GPU before either eye is drawn.
 *
 * three uploads a texture the first time a draw needs it. In a headset the eyes are drawn one after the other into one
 * buffer, so all of it (bone poses, the dash, the dials) used to land inside the LEFT eye's pass and none in the right.
 * On a tile-based GPU that can cut the pass in two, and only the left eye pays for it.
 */
const SLOTS = ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'alphaMap', 'bumpMap', 'lightMap'] as const;
type Slots = Partial<Record<(typeof SLOTS)[number], THREE.Texture | null>>;
const NONE: readonly THREE.IUniform[] = [];
/** Uniforms that can hold a texture. Found once per material: sessions swap the value, never the uniform. */
const samplers = new WeakMap<THREE.Material, readonly THREE.IUniform[]>();
const samplersOf = (m: THREE.Material): readonly THREE.IUniform[] => {
  const known = samplers.get(m); if (known) return known;
  const u = (m as THREE.ShaderMaterial).uniforms, found = u ? Object.values(u).filter((x) => x && (x.value === null || x.value?.isTexture)) : NONE;
  samplers.set(m, found); return found;
};

/** Every texture a material reads. */
export function eachTexture(m: THREE.Material, visit: (t: THREE.Texture) => void) {
  for (const k of SLOTS) { const t = (m as Slots)[k]; if (t) visit(t); }
  for (const u of samplersOf(m)) if (u.value?.isTexture) visit(u.value);
}

const eachMaterial = (o: THREE.Object3D, visit: (m: THREE.Material) => void) => {
  const m = (o as THREE.Mesh).material; if (!m) return; if (Array.isArray(m)) m.forEach(visit); else visit(m);
};

export class TextureUploads {
  /** Version of each texture already on the GPU. */ private sent = new WeakMap<THREE.Texture, number>();
  constructor(private renderer: Pick<THREE.WebGLRenderer, 'initTexture'>) {}
  private send = (t: THREE.Texture) => {
    // render targets are written by the GPU itself, and version 0 means the picture has not arrived yet
    if (t.version === 0 || t.isRenderTargetTexture || t.source.data == null || this.sent.get(t) === t.version) return;
    this.sent.set(t, t.version); this.renderer.initTexture(t);
  };
  /** Everything visible that changed since the last call. Run it after the scene is sorted and before the first eye. */
  flush(root: THREE.Object3D) {
    root.traverseVisible((o) => {
      eachMaterial(o, (m) => eachTexture(m, this.send));
      const bones = (o as THREE.SkinnedMesh).skeleton?.boneTexture; if (bones) this.send(bones);
      const morph = (o as THREE.InstancedMesh).morphTexture; if (morph) this.send(morph);
    });
  }
  /** Everything in a new scene, hidden objects included, while the loading screen is still up. */
  preload(root: THREE.Object3D) { root.traverse((o) => eachMaterial(o, (m) => eachTexture(m, this.send))); }
}

/**
 * 🪞 three draws a transparent double-sided surface twice, back then front, and marks its material as changed both
 * times: per eye, per frame, it looks its shader up again. For sheets of light that write no depth, one pass looks the
 * same and costs a quarter as much.
 */
export function singlePass(root: THREE.Object3D) {
  root.traverse((o) => eachMaterial(o, (m) => { if (m.transparent && !m.depthWrite && m.side === THREE.DoubleSide) m.forceSinglePass = true; }));
}
