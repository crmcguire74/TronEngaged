import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { singlePass, TextureUploads } from '../engine/uploads';

const tex = () => { const t = new THREE.DataTexture(new Uint8Array(4), 1, 1); t.needsUpdate = true; return t; };
const rig = () => { const sent: THREE.Texture[] = []; return { sent, up: new TextureUploads({ initTexture: (t: THREE.Texture) => void sent.push(t) }) }; };
const mesh = (m: THREE.Material) => new THREE.Mesh(new THREE.BufferGeometry(), m);

describe('texture uploads stay out of the eye passes', () => {
  it('sends each change once, from maps, shader uniforms and bones', () => {
    const { sent, up } = rig(), root = new THREE.Group(), map = tex(), uni = tex();
    const skin = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial()), sk = new THREE.Skeleton([new THREE.Bone()]); skin.bind(sk); sk.computeBoneTexture(); sk.update();
    root.add(mesh(new THREE.MeshBasicMaterial({ map })), mesh(new THREE.ShaderMaterial({ uniforms: { uT: { value: uni }, uK: { value: 1 } } })), skin);
    up.flush(root); expect(new Set(sent)).toEqual(new Set([map, uni, sk.boneTexture])); expect(sent).toHaveLength(3);
    up.flush(root); expect(sent).toHaveLength(3);
    map.needsUpdate = true; up.flush(root); expect(sent).toHaveLength(4); expect(sent[3]).toBe(map);
  });
  it('picks up a texture swapped into a uniform that started empty', () => {
    const { sent, up } = rig(), root = new THREE.Group(), m = new THREE.ShaderMaterial({ uniforms: { uT: { value: null } } }); root.add(mesh(m));
    up.flush(root); expect(sent).toHaveLength(0); m.uniforms.uT.value = tex(); up.flush(root); expect(sent).toHaveLength(1);
  });
  it('skips hidden objects in a frame, sends them while loading, and leaves pictures that have not arrived', () => {
    const { sent, up } = rig(), root = new THREE.Group(), a = tex(), hidden = mesh(new THREE.MeshBasicMaterial({ map: a })), waiting = mesh(new THREE.MeshBasicMaterial({ map: new THREE.Texture() }));
    hidden.visible = false; root.add(hidden, waiting); up.flush(root); expect(sent).toEqual([]); up.preload(root); expect(sent).toEqual([a]);
  });
});

describe('sheets of light are drawn once', () => {
  it('only when they write no depth, so solid glass still sorts its two sides', () => {
    const root = new THREE.Group(), sheet = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }), glass = new THREE.MeshStandardMaterial({ transparent: true, side: THREE.DoubleSide });
    root.add(mesh(sheet), mesh(glass)); singlePass(root); expect(sheet.forceSinglePass).toBe(true); expect(glass.forceSinglePass).toBe(false);
  });
});
