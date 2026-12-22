import * as THREE from 'three';

/** Rear hinge, swept A-pillars and an inset luminous gasket. +Z is forward. */
export function hatch(color:number) {
  const pivot=new THREE.Group();
  pivot.name='Canopy';
  pivot.position.set(0,1.57,0);
  const frame=new THREE.MeshStandardMaterial({color:0x253345,metalness:.82,roughness:.23});
  const gasket=new THREE.MeshBasicMaterial({color:new THREE.Color(color).multiplyScalar(1.35)});
  const path=[[.46,-.58,.43],[.69,-.3,.61],[.83,.11,.72],[.68,.31,.77],[.31,.39,.8]];
  const arch=[...path,[0,.395,.81],...path.slice().reverse().map(([x,y,z])=>[-x,y,z])];
  for(const inset of [false,true]) {
    const curve=new THREE.CatmullRomCurve3(arch.map(([x,y,z])=>new THREE.Vector3(x,y,z-(inset?.035:0))));
    pivot.add(new THREE.Mesh(new THREE.TubeGeometry(curve,80,inset?.005:.034,8),inset?gasket:frame));
  }
  for(const sign of [-1,1]) {
    const lock=new THREE.Mesh(new THREE.BoxGeometry(.075,.14,.086),frame);
    lock.position.set(.51*sign,-.51,.475);
    lock.rotation.z=-sign*.7;
    pivot.add(lock);
    for(let i=-1;i<=1;i++){
      const key=new THREE.Mesh(new THREE.BoxGeometry(.052,.009,.005),gasket);
      key.position.set(0,i*.024,-.044);
      lock.add(key);
    }
  }
  return pivot;
}

/** A single glass fracture batch. Order by distance so the cracks race out from the strike. */
export function fracture() {
  const verts:number[]=[];
  const point=(i:number,j:number)=>{
    const a=i*2*Math.PI/19+.11*Math.sin(i*4+j*13);
    const r=j*.115*(1+.24*Math.cos(i*73+j));
    const x=.21+Math.cos(a)*r, y=.07+Math.sin(a)*r;
    return [x,1.27+y,.67-.22*x*x-.14*y*y];
  };
  for(let j=1;j<=9;j++) for(let i=0;i<19;i++) {
    const tip=point(i,j);
    verts.push(...point(i,j-1),...tip);
    if ((i+j)%3===0 || j===1) verts.push(...tip,...point((i+1)%19,j));
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
  const glass=new THREE.LineSegments(geo,new THREE.LineBasicMaterial({
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,color:0xc5faff
  }));
  glass.visible=false;
  return glass;
}
