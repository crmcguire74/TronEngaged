import { flightDiscs } from '../games/cycles/handDisc';
import { expect, test } from 'vitest';
import * as THREE from 'three';
import { Vfx } from '../engine/vfx';
import { WallTrail } from '../games/cycles/view';
import { disposeTree } from '../engine/engine';

test('moving wall uploads only its live segment and retains pending turns until drawn', () => {
  const wall = new WallTrail(0x44eeff);
  const { position, uv } = wall.mesh.geometry.attributes as Record<string, THREE.BufferAttribute>;
  const path = [0, 0, 0, 4];
  wall.update(path, 1, 4, 0);
  wall.update(path, 2, 4, 1);
  expect(position.updateRanges).toEqual([{ start: 0, count: 72 }]);
  position.clearUpdateRanges();
  uv.clearUpdateRanges();
  wall.update(path, 3, 4, 2);
  expect(wall.mat.uniforms.uLength.value).toBe(7);
  expect(position.updateRanges).toEqual([{ start: 36, count: 36 }]);
  expect(uv.updateRanges).toEqual([{ start: 24, count: 24 }]);
  wall.update([], 0, 0, 3);
  expect(wall.mesh.geometry.drawRange.count).toBe(0);
  wall.update([1, 1], 1, 2, 4);
  expect(position.updateRanges).toEqual([{ start: 0, count: 36 }]);
});

test('effect pools wake after idle and disappear when cleared or expired', () => {
  const fx = new Vfx();
  const pools = fx.group.children.filter(o => o instanceof THREE.InstancedMesh);
  expect(pools).toHaveLength(2);
  expect(pools.every(o => !o.visible)).toBe(true);
  fx.derez(0, 0, 0, 0xffffff);
  fx.shatter(0, 0, 0, 0xffffff);
  fx.update(0.016);
  expect(pools.every(o => o.visible)).toBe(true);
  fx.clear();
  expect(pools.every(o => !o.visible)).toBe(true);
  fx.shatter(0, 0, 0, 0xffffff);
  for (let i = 0; i < 120; i++) fx.update(0.05);
  expect(pools.every(o => !o.visible)).toBe(true);
});

test('scene disposal preserves cached model geometry while releasing cloned materials', () => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  mesh.geometry.userData.shared = true;
  const disposed: string[] = [];
  mesh.geometry.addEventListener('dispose', () => disposed.push('geometry'));
  mesh.material.addEventListener('dispose', () => disposed.push('material'));
  disposeTree(mesh);
  expect(disposed).toEqual(['material']);
});

test('cycle projectiles share one batch and discard inactive slots',()=>{
  const world=new THREE.Group();
  const batch=flightDiscs(world,3.6);
  batch.begin();
  batch.add(1,2,3,0,0xff0000);
  batch.add(2,3,4,1,0x00ffff);
  batch.end();
  expect(world.children).toHaveLength(1);
  const mesh=world.children[0] as THREE.InstancedMesh;
  expect(mesh.count).toBe(2);
  expect(mesh.geometry.getAttribute('color').count).toBe(mesh.geometry.getAttribute('position').count);
  batch.begin();
  batch.end();
  expect(mesh.visible).toBe(false);
  disposeTree(world);
});
