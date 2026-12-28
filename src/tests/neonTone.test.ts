import { expect, it } from 'vitest';
import * as THREE from 'three';
import { installNeonTone, toneFor } from '../engine/neonTone';

it('🌈 fits its curve into three, once, and only the headset uses it', () => {
  expect(installNeonTone()).toBe(true); expect(installNeonTone()).toBe(true); // a three upgrade that renames the hook fails here, not in a headset
  expect(THREE.ShaderChunk.tonemapping_pars_fragment.match(/vec3 CustomToneMapping\(/g)).toHaveLength(1);
  expect(toneFor(true)).toBe(THREE.CustomToneMapping); expect(toneFor(false)).toBe(THREE.ACESFilmicToneMapping);
});
