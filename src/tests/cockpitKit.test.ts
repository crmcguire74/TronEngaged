import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { cockpitKit, KIT_MODELS } from '../games/cycles/cockpitKit';
import { VEHICLES } from '../games/cycles/race';

const EYE = new THREE.Vector3(0, 1.27, -.2);
describe('a cockpit for each cycle', () => {
  it('every machine but the blade, which keeps the sculpted one, brings its own', () => {
    for (const m of Object.keys(VEHICLES)) expect(m === 'blade' || KIT_MODELS.includes(m), m).toBe(true);
    expect(cockpitKit('blade', 0xffffff)).toBeNull();
  });
  it.each(KIT_MODELS)('%s: road in clear view, and few draws', (m) => {
    const k = cockpitKit(m, 0x4fe3ff)!; const v = new THREE.Vector3(); let draws = 0;
    for (const part of [k.body, k.roof]) part?.traverse((o: any) => {
      if (!o.isMesh) return; draws++; if (o.name === 'Screenglass') return;
      part.updateMatrixWorld(true); const p = o.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); expect(Number.isFinite(v.x + v.y + v.z)).toBe(true); v.sub(EYE); if (v.z < .15) continue;
        const side = Math.abs(Math.atan2(v.x, v.z)) * 57.3, up = Math.atan2(v.y, Math.hypot(v.x, v.z)) * 57.3;
        if (side < 14) expect(up < -2 || up > 24, `${m} blocks the road at ${side.toFixed()} across, ${up.toFixed()} up`).toBe(true);
      }
    });
    expect(draws).toBeLessThanOrEqual(12);
  });
});
