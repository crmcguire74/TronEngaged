import * as THREE from 'three';
import { TONE } from '../../engine/env';
import type { Hazard } from './race';
import { wrapIdx, type Track } from './track';

/** Road-level warning plates follow the slope and lateral bank. The outer ring
 * is the hazard radius. The centre cross and raised tips read at grazing angles. */
export function hazardView(t:Track, hazards:Hazard[], world:THREE.Group) {
  if (!hazards.length) return () => {};
  const mat = new THREE.ShaderMaterial({
    side:THREE.DoubleSide, transparent:true, depthWrite:false,
    vertexShader:`varying vec2 p;
      void main(){p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 p;
      void main(){
        float r=length(p);
        float crossbar=1.-smoothstep(.11,.15,abs(abs(p.x)-abs(p.y)));
        float rim=1.-smoothstep(.045,.09,abs(r-.934));
        float mark=max(rim,crossbar*(1.-smoothstep(.57,.63,r)));
        gl_FragColor=vec4(1.,.018+.19*mark,.014,(.34+.66*mark)*(1.-smoothstep(.98,1.,r)));
        ${TONE}
      }`
  });
  const plates = new THREE.InstancedMesh(new THREE.PlaneGeometry(2,2),mat,hazards.length);
  const tips = new THREE.InstancedMesh(new THREE.BoxGeometry(.11,.46,.11),
    new THREE.MeshBasicMaterial({color:0xff4123}),hazards.length*2);
  for (const m of [plates,tips]) {
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled=false; world.add(m);
  }
  const matrix=new THREE.Matrix4();
  // Static mines never move. Upload their transforms once, and only
  // rebuild transforms for sweeping hazards after the first frame.
  let initial=true;
  const moving = hazards.some(h=>h.amp);
  return () => {
    if (!initial && !moving) return;
    hazards.forEach(({x,y,z,idx:i,r,amp},j)=>{
      if (!initial && !amp) return;
      const dx=t.tx[i], dz=t.tz[i], bank=t.bank[i];
      const slope=(t.y[wrapIdx(t,i+1)]-t.y[wrapIdx(t,i-1)])/(2*t.step);
      matrix.set(-dz*r,dx*r,0,x, bank*r,slope*r,1,y+.075, dx*r,dz*r,0,z, 0,0,0,1);
      plates.setMatrixAt(j,matrix);
      for(let k=0;k<2;k++){
        const d=(2*k-1)*r;
        tips.setMatrixAt(2*j+k,matrix.makeTranslation(x-dz*d,y+bank*d+.23,z+dx*d));
      }
    });
    initial=false;
    plates.instanceMatrix.needsUpdate=tips.instanceMatrix.needsUpdate=true;
  };
}
