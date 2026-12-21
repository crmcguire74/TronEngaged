import { expect, test, vi } from 'vitest';
import * as THREE from 'three';
import { characterDetail } from '../engine/assets';
import { equipArmor, armorProfile } from '../engine/regalia';
import { Vfx } from '../engine/vfx';

function suit(name='Spine2') {
  const mesh = new THREE.SkinnedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({emissiveMap:new THREE.Texture()}));
  mesh.name = 'Body';
  const bone = new THREE.Bone();
  bone.name = name;
  mesh.add(bone);
  mesh.bind(new THREE.Skeleton([bone]));
  return mesh;
}

test('only distant compatible bodies simplify, retaining the original rig and finish',()=>{
  const model=suit(), low=suit();
  const {geometry,material,skeleton}=model;
  expect(characterDetail(model,suit('Other'))).toBeUndefined();
  const update=characterDetail(model,low)!;
  update(28,1);
  expect(model.geometry).toBe(geometry);
  update(35,1);
  update(28,1);
  expect(model.geometry).toBe(low.geometry);
  expect(model.geometry.userData.shared).toBe(true);
  update(15,.3);
  expect(model.geometry).toBe(geometry);
  expect(model.material).toBe(material);
  expect(model.skeleton).toBe(skeleton);
});

test('role silhouettes differ while preserving the imported helmet',()=>{
  const counts=['guardian','lancer','specter','boss-eclipse'].map(kind=>{
    const model=suit(), head=new THREE.Bone();
    head.name='Head';
    model.add(head);
    equipArmor(model,0xff6644,armorProfile(kind,kind.startsWith('boss')));
    expect(head.children).toHaveLength(0);
    return (model.getObjectByName('Spine2')!.children[0].children[0] as THREE.Mesh).geometry.attributes.position.count;
  });
  expect(new Set(counts).size).toBe(4);
});

test('cycle impact travels front to rear and cockpit debris starts ahead without a flash',()=>{
  const fx=new Vfx();
  const burst=vi.spyOn(fx,'derez').mockImplementation(()=>{});
  fx.cycleBreak(10,4,0,0xffffff,1,0,false);
  fx.update(.09);
  fx.update(.09);
  expect(burst.mock.calls.map(args=>args[0])).toEqual([11.15,10,8.85]);
  burst.mockClear();
  fx.cycleBreak(10,4,0,0xffffff,-1,0,true);
  fx.update(.2);
  expect(burst).toHaveBeenCalledTimes(1);
  expect(burst.mock.calls[0][0]).toBeLessThan(7);
  expect(burst.mock.calls[0][4]?.cubesOnly).toBe(true);
});
