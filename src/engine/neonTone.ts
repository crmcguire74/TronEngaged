import * as THREE from 'three';

/**
 * 🌈 The headset's tone curve.
 *
 * On a monitor, bloom puts the colour back around a neon tube after the film curve has bleached its core. The headset
 * draws straight to the eyes with no bloom, so every tube, rail and suit line came out as the same flat white. This
 * curve is the monitor's for anything near grey. The more saturated a colour is, the more its own hue is kept, and only
 * light well past full brightness runs to white, the way a real tube does at its hottest.
 */
const CURVE = /* glsl */ `
vec3 CustomToneMapping( vec3 color ) {
  vec3 film = ACESFilmicToneMapping( color );
  float peak = max( color.r, max( color.g, color.b ) ), low = min( color.r, min( color.g, color.b ) );
  if ( peak < 1e-4 ) return film;
  float v = peak * toneMappingExposure / 0.6;
  float level = clamp( ( v * ( v + 0.0245786 ) - 0.000090537 ) / ( v * ( 0.983729 * v + 0.4329510 ) + 0.238081 ), 0.0, 1.0 );
  vec3 pure = mix( color / peak, vec3( 1.0 ), 0.75 * smoothstep( 1.6, 6.0, peak ) ) * level;
  return mix( film, pure, 0.85 * smoothstep( 0.25, 0.85, ( peak - low ) / peak ) );
}
`;
const STOCK = /vec3 CustomToneMapping\( vec3 color \) \{ return color; \}/;

/** Puts the curve in three's shader library. Runs once, before any shader is built. False means three has changed its source. */
export function installNeonTone(): boolean {
  const lib = THREE.ShaderChunk as unknown as Record<string, string>, src = lib.tonemapping_pars_fragment;
  if (!STOCK.test(src)) return src.includes('vec3 film = ACESFilmicToneMapping');
  lib.tonemapping_pars_fragment = src.replace(STOCK, CURVE); return true;
}

/** Which curve a frame is drawn with: the headset's own, or the monitor's. */
export const toneFor = (presenting: boolean): THREE.ToneMapping => (presenting && installNeonTone() ? THREE.CustomToneMapping : THREE.ACESFilmicToneMapping);
