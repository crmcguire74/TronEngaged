import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { XRManager } from '../../engine/xr';
import { poseHeldDisc } from '../discs/discModel';

/** Same grip, scale and controller mapping in the cockpit and in chase view. */
export class HandDisc {
  private ring?: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

  update(xr: XRManager, time: number, ready: boolean) {
    if (!xr.presenting || !xr.discHeld || !ready) {
      if (this.ring) this.ring.visible = false;
      return;
    }
    const ring = this.ring ??= new THREE.Mesh(discGeometry(),new THREE.MeshBasicMaterial({vertexColors:true}));
    // The vehicle hides the rigged glove while it shows the hands on the bars.
    const anchor = xr.hands[xr.dominant].grip;
    if (ring.parent !== anchor) anchor.add(ring);
    ring.visible = true;
    poseHeldDisc(ring,xr.dominant,1,time*4);
    ring.rotateX(Math.PI/2);
  }

  dispose() {
    this.ring?.removeFromParent();
    this.ring?.geometry.dispose();
    this.ring?.material.dispose();
  }
}

// Bake the graphite grip, cutting edge and rotating charge segments into one draw.
export function discGeometry(flight=false) {
  const parts: THREE.BufferGeometry[] = [];
  function add(g:THREE.BufferGeometry, color:number) {
    const colors = new THREE.BufferAttribute(new Float32Array(g.attributes.position.count*3),3);
    const c = new THREE.Color(color);
    for (let i=0;i<colors.count;i++) colors.setXYZ(i,c.r,c.g,c.b);
    g.setAttribute('color',colors);
    parts.push(g);
  }
  add(new THREE.TorusGeometry(.108,.023,8,48),0x182637);
  add(new THREE.TorusGeometry(.131,.006,6,48),flight ? 0xffffff : 0xbfffff);
  add(new THREE.TorusGeometry(.086,.004,5,48),flight ? 0xffffff : 0x36dcff);
  for (let i=0;i<6;i++) {
    for (const face of [-1,1]) {
      const arc = new THREE.TorusGeometry(.111,.003,5,8,.82);
      arc.rotateZ(i*Math.PI/3).translate(0,0,face*.022);
      add(arc, flight || i===0 ? 0xffffff : 0x38ceff);
    }
  }
  const geometry=mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return geometry;
}

/** One shared batch per event. The field-wide rival cooldown outlasts a
 * projectile and the player can only shorten cooldowns at limited gates. */
export function flightDiscs(world:THREE.Group, scale:number) {
  const mesh = new THREE.InstancedMesh(discGeometry(true).rotateX(Math.PI/2),
    new THREE.MeshBasicMaterial({vertexColors:true}),16);
  const pose = new THREE.Object3D(), tint = new THREE.Color();
  pose.scale.setScalar(scale);
  mesh.frustumCulled=false;
  mesh.count=0;
  mesh.setColorAt(0,tint);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
  world.add(mesh);
  return {
    begin(){ mesh.count=0; },
    add(x:number,y:number,z:number,time:number,color:number) {
      pose.position.set(x,y,z);
      pose.rotation.set(.18*Math.sin(time*3),time*22,0);
      pose.updateMatrix();
      mesh.setMatrixAt(mesh.count,pose.matrix);
      mesh.setColorAt(mesh.count++,tint.setHex(color).multiplyScalar(2));
    },
    end(){
      mesh.visible=mesh.count>0;
      if (mesh.visible) mesh.instanceMatrix.needsUpdate=mesh.instanceColor!.needsUpdate=true;
    },
  };
}
