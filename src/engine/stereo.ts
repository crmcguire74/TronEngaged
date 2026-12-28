import type { Settings } from '../persistence/store';

/**
 * Swapchain size, refresh rate and foveation are fixed for a session. Never change them while it runs.
 * Foveation especially: neon on black is the worst case for it (hard edges break into blocks towards the lens rim), and
 * stepping it with the load made those blocks jump about mid-race. Load is shed with detail and effects instead.
 */
export function stereoProfile(settings: Settings, nativeScale = 1) {
  const stable = settings.vr.stableStereo !== false;
  const scale = stable ? { low: .7, medium: .82, high: .92 } : { low: .8, medium: 1, high: 1.1 };
  return {
    scale: Math.min(nativeScale > 0 ? nativeScale : 1, scale[settings.quality]),
    rate: stable || settings.quality !== 'high' ? 72 : 90,
    foveation: stable ? 0 : .34,
  };
}
/** Track the fraction of time lost over a short window. Alternating missed frames
 * matter as much as a contiguous stall. A lone asset upload shouldn't drop detail. */
export class StereoBudget {
  level = 0;
  private elapsed = 0;
  private late = 0;
  private clear = 0;
  reset() { this.level = this.elapsed = this.late = this.clear = 0; }
  sample(dt:number, hz:number) {
    this.elapsed += dt;
    const period = 1 / Math.max(60, hz || 72);
    if (dt > period * 1.3) this.late += dt - period;
    if (this.elapsed < .6) return false;
    const before = this.level;
    if (this.late > .1 * this.elapsed) this.level = Math.min(2, before + 1);
    this.clear = this.late < .015 * this.elapsed ? this.clear + this.elapsed : 0;
    if (this.clear >= 10) { this.level = Math.max(0, before-1); this.clear = 0; }
    this.elapsed = this.late = 0;
    return this.level !== before;
  }
}

// An eye at either side of the nose sees the same angular mask. Discard the
// translation of head-locked meshes, retaining each eye's asymmetric projection.
export const angularOverlay = `
  varying vec3 vP;
  void main() {
    vP = position;
    gl_Position = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.);
  }`;
