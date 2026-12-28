import * as THREE from 'three';

/** Seconds, shared by every finished surface: one write a frame moves the light on all of them. */
export const finishClock = { value: 0 };

/** Shared model materials come back with every instance: each is finished once. */
const finished = new WeakSet<THREE.Material>();

/**
 * Coachwork for machines and suits, drawn inside their own shaders so it costs no geometry, texture or draw call:
 * shut lines cut in object space, a satin break-up between panels, and a soft light that travels nose to tail.
 * `size` is a panel's length in metres; `scale` is metres per model unit, so files built at any scale match.
 * The seams fade out before they are finer than a pixel, which keeps a headset from shimmering.
 */
export function coachwork(root: THREE.Object3D, color: THREE.Color, scale = 1, size = 0.34, phase = 0) {
  root.traverse((o: any) => {
    if (!o.isMesh) return;
    for (const m of (Array.isArray(o.material) ? o.material : [o.material]) as THREE.MeshStandardMaterial[]) {
      if (!m.isMeshStandardMaterial || m.transparent || finished.has(m)) continue; finished.add(m);
      const prev = m.onBeforeCompile, own = m.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey, prevKey = own ? m.customProgramCacheKey.bind(m) : null;
      m.onBeforeCompile = (sh: any, r: any) => {
        prev?.call(m, sh, r);
        Object.assign(sh.uniforms, { uFinT: finishClock, uFin: { value: new THREE.Vector3(scale / size, phase, scale) }, uFinC: { value: color } });
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFin, vFinN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFin = position; vFinN = normal;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
          varying vec3 vFin, vFinN; uniform float uFinT; uniform vec3 uFin, uFinC;
          float finHash(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.55); }
          /* x: seam, y: raised lip beside it, z: this panel's own shade */
          vec3 finPanel(vec3 p, vec3 n) {
            vec3 q = p * uFin.x; q.z += .22 * q.y; q.y *= 1.25; q.x *= 1.1; vec3 w = fwidth(q) + 1e-4, a = abs(n);
            float row = floor(q.y); q.z += .37 * mod(row, 3.);
            vec3 d = .5 - abs(fract(q) - .5), px = d / w; d.x += step(.6, a.x) * 9.; d.y += step(.75, a.y) * 9.; d.z += step(.75, a.z) * 9.;
            float near = min(d.x, min(d.y, d.z)), fw = max(w.x, max(w.y, w.z)), keep = 1. - smoothstep(.05, .2, fw);
            return vec3((1. - smoothstep(.007, .007 + fw * 1.4, near)) * keep, (smoothstep(.007, .016, near) - smoothstep(.016, .05, near)) * keep, finHash(floor(q)) * keep);
          }`)
          .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          vec3 finP = finPanel(vFin, normalize(vFinN)); roughnessFactor = clamp(roughnessFactor + (finP.z - .5) * .16 + finP.x * .3, .06, 1.); diffuseColor.rgb *= 1. - .72 * finP.x;`)
          .replace('#include <opaque_fragment>', `{
            float finZ = vFin.z * uFin.z, sweep = fract(uFinT * .16 + uFin.y) * 9. - 4.5, band = exp(-pow((finZ - sweep) * 2.6, 2.)), rimF = pow(1. - clamp(abs(dot(normalize(vViewPosition), normal)), 0., 1.), 2.);
            outgoingLight += uFinC * (finP.y * .05 + band * (.03 + .3 * rimF + .16 * finP.y)) * (1. - finP.x);
          }
          #include <opaque_fragment>`);
      };
      m.customProgramCacheKey = () => (prevKey ? prevKey() + '+' : '') + 'coachwork'; m.needsUpdate = true;
    }
  });
}
