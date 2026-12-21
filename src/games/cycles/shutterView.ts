import * as THREE from 'three';
import type { Shutter } from './shutter';

/** Thin rails preserve visibility of other riders and trails on approach. */
export function shutterView(gates: Shutter[], world: THREE.Object3D) {
  if (!gates.length) return () => {};
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), gates.length*16);
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  world.add(mesh);
  const mat = new THREE.Matrix4();
  const gold = new THREE.Color(0xffb535), alloy = new THREE.Color(0x233542);
  const red = new THREE.Color(0xff3946), mint = new THREE.Color(0x52ffce), white = new THREE.Color(0xe2fff7);
  let colored = false;
  let i = 0;
  function bar(g:Shutter, mid:number, width:number, y:number, h:number, color:THREE.Color) {
    const {ax,az,bank} = g;
    mat.set(ax*width,0,-az*.14,g.x+ax*mid,
      bank*width,h,0,g.y+bank*mid+y,
      az*width,0,ax*.14,g.z+az*mid, 0,0,0,1);
    if (!colored) mesh.setColorAt(i,color);
    mesh.setMatrixAt(i++,mat);
  }
  return (time:number) => {
    i=0;
    for (const g of gates) {
      const center = g.opening(time);
      for (let sign=-1; sign<=1; sign+=2) {
        const edge = center + sign*g.gap;
        const w = g.half-sign*edge, mid = edge+sign*w*.5;
        bar(g, edge+sign*.22,.28,.72,1.44,alloy);
        bar(g, center+sign*g.core,.095,.21,.42,gold);
        bar(g, mid,w,.18,.08,red);
        bar(g, mid,w,.78,.045,red);
        bar(g, edge,.15,.88,1.76,mint);
        bar(g, edge-sign*.32,.7,1.73,.11,mint);
        bar(g, edge,.16,1.95,.18,white);
      }
      bar(g,center,g.gap*2,.04,.04,mint);
      bar(g,center,g.core*2,.09,.055,gold);
    }
    colored = true;
    mesh.instanceMatrix.needsUpdate=true;
  };
}
