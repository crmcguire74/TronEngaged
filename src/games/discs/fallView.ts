import * as THREE from 'three';
import { clamp } from '../../engine/math';
import { PLAYER_FALL } from './sim';

const DEPTH = 96, RADIUS = 7.5;
const TUBE = 'varying vec2 vUv; varying float vY; void main(){ vUv = uv; vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }';
/**
 * What the player falls through. The pit floor irises open under them onto a lit shaft: ribs and panel lights rush up
 * past, wind streaks whip by close to the body, and a white core waits at the bottom. Three draws, only while falling.
 */
export class FallShaft {
  readonly group = new THREE.Group();
  private wall: THREE.ShaderMaterial; private wind: THREE.ShaderMaterial; private streaks: THREE.Mesh; private rim: THREE.Mesh; private core: THREE.Mesh;
  constructor(private top: number, color: number, hot: number, private hole?: THREE.Vector3, /** open air below: wind only, no shaft */ private open = false) {
    const colors = { uTime: { value: 0 }, uA: { value: new THREE.Color(color) }, uB: { value: new THREE.Color(hot) } };
    this.wall = new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: colors, vertexShader: TUBE, fragmentShader: `
      varying vec2 vUv; varying float vY; uniform vec3 uA, uB; uniform float uTime;
      void main(){ float d = -vY / ${DEPTH.toFixed(1)}; vec2 g = vec2(vUv.x * 24., vY / 2.4), c = floor(g), f = fract(g);
        float n = fract(sin(dot(c, vec2(12.9, 78.2))) * 43758.5), rib = smoothstep(.86,.93,f.y), joint = smoothstep(.93,.98,f.x);
        float lamp = step(.72, n) * smoothstep(.2,.26,f.x) * smoothstep(.2,.26,1.-f.x) * smoothstep(.3,.36,f.y) * smoothstep(.3,.36,1.-f.y);
        float ring = smoothstep(.9,.97,fract(vY / 12.)); vec3 lit = mix(uA, uB, step(.9, n));
        vec3 col = vec3(.012,.02,.035) * (1. + n) + uA * (rib * .16 + joint * .05) + lit * lamp * 1.5 + uA * ring * 2.2;
        col = mix(col, vec3(.75,.95,1.) * 1.2, pow(clamp(d,0.,1.), 2.6)); gl_FragColor = vec4(col, 1.); }` });
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(RADIUS, RADIUS, DEPTH, 48, 1, true).translate(0, -DEPTH / 2, 0), this.wall);
    this.wind = new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, uGain: { value: 0 }, uA: colors.uA }, vertexShader: TUBE, fragmentShader: `
      varying vec2 vUv; uniform float uTime, uGain; uniform vec3 uA;
      void main(){ float x = vUv.x * 64., c = floor(x), n = fract(sin(c * 91.7) * 4375.5); float line = smoothstep(.42,.5,fract(x)) * smoothstep(.42,.5,1.-fract(x)) * step(.45, n);
        float run = fract(vUv.y * (1.2 + n) - uTime * (1.6 + n * 1.5) + n * 7.); float a = line * smoothstep(0.,.1,run) * smoothstep(.5,.1,run) * smoothstep(0.,.25,vUv.y) * smoothstep(0.,.25,1.-vUv.y);
        gl_FragColor = vec4(mix(uA, vec3(1.), .5) * 1.4, a * uGain); }` });
    this.streaks = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 15, 32, 1, true), this.wind); this.streaks.renderOrder = 20;
    this.rim = new THREE.Mesh(new THREE.TorusGeometry(RADIUS, 0.16, 8, 64), new THREE.MeshBasicMaterial({ color: new THREE.Color(hot).multiplyScalar(2.4) })); this.rim.rotation.x = Math.PI / 2;
    this.core = new THREE.Mesh(new THREE.CircleGeometry(RADIUS, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.85, 1.05, 1.15) })); this.core.rotation.x = -Math.PI / 2; this.core.position.y = -DEPTH + 0.1;
    for (const m of [tube, this.streaks, this.rim, this.core]) m.frustumCulled = false;
    if (open) for (const m of [tube, this.rim, this.core]) m.visible = false;
    this.group.add(tube, this.rim, this.core, this.streaks); this.group.visible = false;
  }
  /** `fallT` is seconds since the drop began; 0 hides everything and closes the floor. */
  update(fallT: number, x: number, y: number, z: number, time: number) {
    const on = fallT > 0; this.group.visible = on; if (this.hole) this.hole.z = 0; if (!on) return;
    const open = clamp(fallT / 0.55, 0, 1), e = 1 - (1 - open) ** 3; if (fallT < 0.05) this.group.position.set(x, this.top - 0.02, z);
    const at = this.group.position; if (this.hole && !this.open) this.hole.set(at.x, at.z, RADIUS * e); this.rim.scale.setScalar(Math.max(0.01, e));
    this.streaks.position.set(x - at.x, y + 1 - at.y, z - at.z); this.wind.uniforms.uTime.value = time; this.wind.uniforms.uGain.value = clamp((fallT - 0.25) / 0.5, 0, 0.85);
  }
}
/** How dark the last moments of a fall go: the picture holds until the grid takes the body apart. */
export const fallFade = (fallT: number) => clamp((fallT - (PLAYER_FALL - 0.32)) / 0.3, 0, 1);

let crackTex: THREE.CanvasTexture | null = null;
/** Fractures running from the middle of a deck to its rim, drawn once and shared. */
export function deckCracks(r: number): THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial> {
  if (!crackTex) {
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d')!; g.translate(256, 256); g.lineCap = 'round'; let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const branch = (x: number, y: number, a: number, len: number, w: number) => { for (let k = 0; k < len; k++) { const nx = x + Math.cos(a) * 17, ny = y + Math.sin(a) * 17; g.lineWidth = w * (1 - k / len * 0.7); g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke(); x = nx; y = ny; a += (rnd() - 0.5) * 1.1; if (w > 2 && rnd() < 0.3) branch(x, y, a + (rnd() < 0.5 ? 1 : -1) * 0.8, 5, w * 0.55); } };
    g.shadowColor = '#fff'; g.shadowBlur = 9; for (let i = 0; i < 9; i++) branch((rnd() - 0.5) * 40, (rnd() - 0.5) * 40, i * 0.7 + rnd() * 0.4, 15, 6);
    crackTex = new THREE.CanvasTexture(c); crackTex.userData = { shared: true };
  }
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 40), new THREE.MeshBasicMaterial({ map: crackTex, color: new THREE.Color(2.6, 0.7, 0.2), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.075; m.visible = false; return m;
}
