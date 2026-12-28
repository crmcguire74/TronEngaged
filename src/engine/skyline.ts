import * as THREE from 'three';
import type { venueFor } from './env';
import { mergeStatic } from './merge';

/** Faceted pylons, elevated conduits and orbital bearings outside the bounds of play.
 * Built once in normalized space. Two batches independent of the number of supports. */
export function skyline(venue:ReturnType<typeof venueFor>, radius:number) {
  const root = new THREE.Group();
  const hot = venue === 'rift' || venue === 'foundry' || venue === 'dominion', orbital = venue === 'orbit' || venue === 'helios' || venue === 'horizon' || venue === 'chrono', urban = venue === 'tempest' || venue === 'vault' || venue === 'monsoon';
  const iron = new THREE.MeshStandardMaterial({color:0x172635,metalness:.74,roughness:.28});
  const neon = new THREE.MeshBasicMaterial({color:new THREE.Color(venue==='foundry'?0xff9a3c:venue==='abyss'?0x38ffcf:venue==='horizon'?0xb79cff:venue==='monsoon'?0xff5fc0:venue==='canopy'?0x6dffb8:venue==='carnival'?0xffc83c:hot ? 0xff4523 : orbital || venue==='umbra' ? 0xffc373 : venue==='aurora'?0x66ffcf:venue==='vault'?0xff68b9:0x8ccfff).multiplyScalar(1.65)});
  const box = (parent:THREE.Object3D,x:number,y:number,z:number,w:number,h:number,d:number,light=false) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),light ? neon : iron);
    m.position.set(x,y,z);parent.add(m);return m;
  };
  const n=orbital || venue==='aurora' ? 8 : hot || venue==='umbra' ? 12 : 16;
  for (let i=0;i<n;i++) {
    const a=(i+.5)*2*Math.PI/n, h=hot ? 32+16*(i%3) : orbital ? 29 : 46;
    const g=new THREE.Group();
    g.position.set(Math.sin(a)*100,0,Math.cos(a)*100);
    g.rotation.y=a;root.add(g);
    const stack=new THREE.Group();g.add(stack);
    stack.rotation.z=hot ? (i%2 ? .18:-.18) : 0;
    box(stack,0,h/2-14,0,5,h+28,6);
    for (const s of [-1,1]){
      box(stack,3*s,h/2-12,0,1.8,h+18,8);
      box(stack,2.7*s,h/2-8,-4.08,.21,h+8,.15,true);
      box(stack,s*1.8,h-.8,0,.45,4,1,true);
      for (let j=0;j<4;j++) box(stack,1.6*s,10+j*1.4,-3.1,1.1,.28,.2,true);
    }
    if (venue==='aurora') {
      for(const s of [-1,1]) {
        box(stack,6*s,13,0,2,61,3).rotation.z=s*.13;
        box(stack,6*s,13,-1.54,.16,61,.12,true).rotation.z=s*.13;
      }
    }
    if (hot || venue==='umbra') continue;
    const b=Math.PI/n, length=200*Math.sin(b)+.1;
    const rail=new THREE.Group();
    rail.position.set(length*.5*Math.cos(b),orbital ? 24 : urban ? 38 : 30,-length*.5*Math.sin(b));
    rail.rotation.y=b; g.add(rail);
    box(rail,0,0,0,length,2.6,6);
    box(rail,0,-.8,-3.04,length,.25,.13,true);
    box(rail,0,1.3,-2.4,length,.14,.24,true);
    for(const s of [-1,1]) box(rail,s*(length/2-5),-4,0,1.2,12,2.5).rotation.z=-s*.96;
  }
  if(urban || orbital) {
    const hub=new THREE.Group();
    hub.position.set(0,urban?20:52,-102);
    if(orbital) hub.rotation.x=-1.12;
    const r=urban?14:44;
    for(const [k,w,m] of [[1,.95,iron],[.935,.18,neon],[1.14,.4,iron],[1.19,.08,neon]] as const) {
      hub.add(new THREE.Mesh(new THREE.TorusGeometry(k*r,w,6,64),m));
    }
    for(let i=0;i<24;i++){
      const a=i*Math.PI/12;
      box(hub,Math.sin(a)*r,Math.cos(a)*r,0,.48,3,2).rotation.z=-a;
    }
    root.add(hub);
  }
  root.scale.setScalar(radius/100);
  return mergeStatic(root);
}
