import * as THREE from 'three';
import { fairing } from '../../engine/fairing';
import { mergeStatic } from '../../engine/merge';
import type { StrikeDrone } from './sim';

/** A swept interceptor with a central optic. Mark the actual blast radius with
 * a stationary perimeter, then count down with a second contracting ring. */
export function siegeView(world: THREE.Object3D, count: number) {
  const alloy = new THREE.MeshStandardMaterial({color:0x242a35,metalness:.72,roughness:.26});
  const red = new THREE.MeshBasicMaterial({color:new THREE.Color(2.6,.042,.012)});
  const body = new THREE.Group();
  body.add(new THREE.Mesh(fairing([-.83,0,.06,.06,.05],[-.2,0,.04,.47,.31],[.44,0,0,.33,.17]),alloy));
  for (const s of [-1,1]) {
    body.add(new THREE.Mesh(fairing([-.65,s*.98,.25,.03,.05],[-.15,s*.57,.1,.28,.2],[.33,s*.32,0,.12,.11]),alloy));
    body.add(new THREE.Mesh(fairing([-.65,s*.99,.295,.03,.018],[-.14,s*.59,.3,.17,.022],[.36,s*.32,.11,.08,.018]),red));
  }
  const lens = new THREE.Mesh(new THREE.TorusGeometry(.22,.045,6,28),red);
  lens.position.z=.46;
  const slit = new THREE.Mesh(new THREE.BoxGeometry(.93,.035,.05),red);
  slit.position.z=.49;
  body.add(lens,slit);
  mergeStatic(body);
  // A split crown frames the optic without hiding the red targeting beam.
  const gold = new THREE.MeshBasicMaterial({color:new THREE.Color(2.2,.62,.04)});
  const slots = Array.from({length:count},()=>{
    const ship=body.clone(), zone=new THREE.Group();
    const crown = new THREE.Group();
    for (let k=0;k<3;k++) {
      const arc=new THREE.Mesh(new THREE.TorusGeometry(.67,.045,5,20,1.78),gold);
      arc.rotation.z=k*2*Math.PI/3;
      crown.add(arc);
    }
    mergeStatic(crown);
    crown.position.z=.35;
    ship.add(crown);
    const edge=new THREE.Mesh(new THREE.RingGeometry(.95,1,48),red);
    const clock=new THREE.Mesh(new THREE.RingGeometry(.97,1,48),red);
    const fill=new THREE.Mesh(new THREE.CircleGeometry(1,48),
      new THREE.MeshBasicMaterial({color:0xff2314,transparent:true,opacity:.18,depthWrite:false}));
    edge.rotation.x=clock.rotation.x=fill.rotation.x=-Math.PI/2;
    clock.position.y=.012;
    zone.add(edge,clock,fill);
    const beam=new THREE.Mesh(new THREE.BoxGeometry(.019,.019,1),red);
    ship.visible=zone.visible=beam.visible=false;
    world.add(ship,zone,beam);
    return {ship,zone,clock,beam,crown};
  });
  return (drones:StrikeDrone[], time:number)=>{
    for (let i=0;i<slots.length;i++) {
      const {ship,zone,clock,beam,crown}=slots[i], d=drones[i];
      ship.visible=zone.visible=beam.visible=!!d;
      if (!d) continue;
      crown.visible=!!d.warden;
      crown.rotation.z=time*2.5;
      clock.material=d.warden ? gold : red;
      ship.position.set(d.x,d.y,d.z);
      zone.position.set(d.tx,d.ty+.09,d.tz);
      zone.scale.setScalar(d.radius);
      clock.scale.setScalar(Math.max(.01,1-(time-d.start)/d.duration));
      ship.lookAt(zone.position);
      beam.position.lerpVectors(ship.position,zone.position,.5);
      beam.scale.z=ship.position.distanceTo(zone.position);
      beam.lookAt(zone.position);
    }
  };
}
