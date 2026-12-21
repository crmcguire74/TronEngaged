import * as THREE from 'three';
import { wrapIdx, type Track } from './track';
import type { FluxField } from './flux';

/** A pair of luminous, broken hoops and an inset ring. One draw per course. */
export function fluxView(fields: FluxField[], world: THREE.Object3D, track?:Track, indices?:readonly number[]) {
  const shape = new THREE.RingGeometry(.90,1,64,1,0,Math.PI*.45);
  shape.rotateX(-Math.PI/2);
  const mesh = new THREE.InstancedMesh(shape,new THREE.MeshBasicMaterial({
    color:new THREE.Color(0xff3069).multiplyScalar(1.7), side:THREE.DoubleSide,
  }),fields.length*12);
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  world.add(mesh);
  const m = new THREE.Matrix4();
  const surface = new THREE.Matrix4();
  const scale = new THREE.Vector3();
  return (time:number) => {
    let i = 0;
    for (const [index,f] of fields.entries()) {
      if (track && indices) {
        // Races use a flush, unspinning inlay. Match the road bank even
        // as the centre slides across the lane.
        const t=track,k=indices[index],dx=t.tx[k],dz=t.tz[k];
        const slope=(t.y[wrapIdx(t,k+1)]-t.y[wrapIdx(t,k-1)])/(2*t.step);
        surface.set(-dz,0,dx,f.x, t.bank[k],1,slope,f.y+.08, dx,0,dz,f.z, 0,0,0,1);
      }
      for (let j=0;j<12;j++) {
        const r = f.radius * (j<4 ? 1 : j<8 ? .9 : .54);
        m.makeRotationY(j*Math.PI/2 + (track ? 0 : time*(j<8 ? 1 : -2)));
        m.scale(scale.set(r,1,r));
        if (track && indices) m.premultiply(surface);
        else m.setPosition(f.x,f.y+(j<4 ? .16 : j<8 ? .54 : .29),f.z);
        mesh.setMatrixAt(i++,m);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
}
