import { test, expect } from 'vitest';
import * as THREE from 'three';
import { arenaFins, discRotors, district, raceSpans } from '../engine/architecture';
import { theme } from '../engine/env';
import { equipArmor, turbine } from '../engine/regalia';
import { buildRaceConfig } from '../progression/build';
import { RACE_TIERS } from '../progression/tiers/cycles';

test('venue additions stay beyond the walls in two material batches',()=>{
  for (const [group,limit] of [[arenaFins(70,0xff5300),70],[discRotors(20,0xff5300),20]] as const) {
    expect(group.children.length).toBe(2);
    group.updateMatrixWorld();
    const point=new THREE.Vector3();
    let nearest=Infinity;
    for(const child of group.children){
      const vertices=(child as THREE.Mesh).geometry.attributes.position;
      for(let i=0;i<vertices.count;i++) {
        point.fromBufferAttribute(vertices,i).applyMatrix4(child.matrixWorld);
        nearest=Math.min(nearest,Math.max(Math.abs(point.x),Math.abs(point.z)));
      }
    }
    expect(nearest).toBeGreaterThan(limit);
  }
});

test('tower placement is deterministic and stereo uses fewer instances',()=>{
  const build=(compact:boolean)=>district(140,theme('classic-grid'),23,compact);
  const dense=build(false);
  expect(build(true).count).toBeLessThan(dense.count);
  expect(build(false).instanceMatrix.array).toEqual(dense.instanceMatrix.array);
});

test('cantilevers merge and leave room over the racing surface',()=>{
  const {track}=buildRaceConfig(RACE_TIERS[0],'standard','blade');
  const spans=raceSpans(track,0x77ffff);
  expect(spans.children.length).toBe(2);
  for(const part of spans.children){
    const pos=(part as THREE.Mesh).geometry.attributes.position;
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i),z=pos.getZ(i);
      for(let j=0;j<track.n;j++){
        if((x-track.x[j])**2+(z-track.z[j])**2 < (track.width/2)**2)
          expect(pos.getY(i)-track.y[j]).toBeGreaterThan(3);
      }
    }
  }
});

test('Blade keeps ground clearance and rider plates follow the animated spine',()=>{
  const bounds=new THREE.Box3().setFromObject(turbine(0xffffff),true);
  expect(bounds.min.y).toBeGreaterThan(0);
  const root=new THREE.Group(), head=new THREE.Bone(), spine=new THREE.Bone();
  head.name='Head'; spine.name='Spine2'; root.add(head,spine);
  equipArmor(root,0x88ffff,'rider');
  expect(spine.children[0].children.length).toBe(2);
});
