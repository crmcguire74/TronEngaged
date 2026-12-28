import * as THREE from 'three';
import { mergeStatic } from '../../engine/merge';
import { fairing } from '../../engine/fairing';
import type { Apex } from './slalom';
import type { Track } from './track';

/** Broken, inward-sloping lintels keep sight lines open through the next bend. */
export function slalomView(t:Track,gates:Apex[]) {
  const group = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({color:0x172131,metalness:.7,roughness:.28});
  const light = new THREE.MeshBasicMaterial({color:new THREE.Color(.15,1.8,2.2)});
  for (const {idx:i,offset,half} of gates) {
    const arch = new THREE.Group();
    arch.position.set(t.x[i]-t.tz[i]*offset,t.y[i]+t.bank[i]*offset,t.z[i]+t.tx[i]*offset);
    arch.rotation.set(0,Math.atan2(t.tx[i],t.tz[i])+Math.PI,Math.atan(t.bank[i]),'YXZ');
    group.add(arch);
    for (const s of [-1,1]) {
      const x=s*half;
      const post = new THREE.Mesh(fairing([0,x,0,.065,.11],[1.75,x,0,.11,.16],
        [2.45,x-s*.37,0,.16,.21],[2.85,x-s*1.27,0,.065,.15]),shell);
      post.rotation.x=-Math.PI/2;
      arch.add(post);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(.063,1.84,.065),light);
      strip.position.set(x,.93,.17);
      arch.add(strip);
      for (let k=0;k<3;k++) {
        const slash = new THREE.Mesh(new THREE.BoxGeometry(.12,.42,.07),light);
        slash.rotation.z=s*.55;
        slash.position.set(s*(half-.43-k*.3),2.43+k*.12,.21);
        arch.add(slash);
      }
    }
    const line = new THREE.Mesh(new THREE.BoxGeometry(half*2,.042,.27),light);
    line.position.y=.055;
    arch.add(line);
  }
  return mergeStatic(group);
}

/** The luminous fault across all four faces identifies destructible cover. */
export function breachPylon(hx:number,hz:number) {
  const g=new THREE.Group();
  const graphite=new THREE.MeshStandardMaterial({color:0x222a35,metalness:.66,roughness:.28});
  const hot=new THREE.MeshBasicMaterial({color:new THREE.Color(2.4,.21,.045)});
  for (const s of [-1,1]) {
    const casing=new THREE.Mesh(fairing([-hz,0,0,hx*.93,1.28],[0,0,0,hx,1.39],[hz,0,0,hx*.93,1.28]),graphite);
    casing.position.y=s*1.55;
    g.add(casing);
    for (let i=0;i<3;i++) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(2*hx,.066,2*hz),hot);
      band.position.y=s*(.07+i*.14);
      g.add(band);
    }
    for (const axis of [0,1]) {
      const glyph = new THREE.Mesh(new THREE.TorusGeometry(.68,.076,4,4),hot);
      glyph.position.set(axis?s*(hx+.03):0,-1.76,axis?0:s*(hz+.03));
      glyph.rotation.y=axis?Math.PI/2:0;
      g.add(glyph);
    }
  }
  return mergeStatic(g);
}

/** A bank of suspended lights follows the racing line. No supports enter
 * the roadway, even on the inside of a switchback or above a jump. */
export type GalleryStyle = 'canopy'|'halo'|'fins'|'strings';
/** Overhead light on the road, a different fitting for each kind of place. */
export const GALLERY:Partial<Record<string,GalleryStyle>>={
  foundry:'fins',glacier:'halo',abyss:'strings',helios:'halo',dominion:'fins',horizon:'halo',orbit:'halo',rift:'fins',sundown:'strings',
  aurora:'halo',umbra:'fins',canopy:'strings',chrono:'canopy',carnival:'strings',
};

export function lightGallery(t:Track, style:GalleryStyle='canopy', tint=0xace7ff) {
  const group=new THREE.Group();
  const steel=new THREE.MeshStandardMaterial({color:0x19293c,metalness:.64,roughness:.25});
  const white=new THREE.Color(1,1,1), ink=new THREE.Color(tint);
  const trim=new THREE.MeshBasicMaterial({color:ink.clone().lerp(white,.3)});
  const lamp=new THREE.MeshBasicMaterial({color:ink.clone().lerp(white,.55).multiplyScalar(1.2)});
  const step=Math.max(1,Math.round(17/t.step));
  for(let i=step;i<t.n;i+=step) {
    if(t.features.some(f=>i>=f.i0-step && i<=f.i1+step)) continue;
    const k=Math.floor(i/step)%13;
    if (k>=7) continue;
    const span = new THREE.Group();
    span.position.set(t.x[i],t.y[i]+10.8,t.z[i]);
    span.rotation.y=Math.atan2(t.tx[i],t.tz[i]);
    group.add(span);
    const hw=t.width/2;
    if(style==='halo') {
      // a slim lit hoop over every lane block, no roof
      const hoop=new THREE.Mesh(new THREE.TorusGeometry(hw*1.18,.2,6,48,2.2),steel); hoop.rotation.z=.47; hoop.position.y=-hw*.72;
      const glow=new THREE.Mesh(new THREE.TorusGeometry(hw*1.15,.055,5,48,2.2),k%2 ? trim:lamp); glow.rotation.z=.47; glow.position.y=-hw*.72;
      span.add(hoop,glow); continue;
    }
    if(style==='fins') {
      // raked blades on alternate sides, each with one hard edge of light
      const side=k%2 ? 1:-1, blade=new THREE.Mesh(new THREE.BoxGeometry(hw*1.35,.5,2.2),steel), edge=new THREE.Mesh(new THREE.BoxGeometry(hw*1.3,.07,.1),lamp);
      for(const [m,y] of [[blade,0],[edge,-.3]] as const) { m.position.set(side*hw*.72,y+1.1,0); m.rotation.set(0,side*.34,side*.3,'YXZ'); span.add(m); }
      continue;
    }
    if(style==='strings') {
      // bulbs strung from side to side, sagging in the middle
      for(let j=-6;j<=6;j++) { const x=j/6*hw*1.15, y=1.7*(j*j/36)-.9; const bulb=new THREE.Mesh(new THREE.OctahedronGeometry(.2),j%2 ? trim:lamp); bulb.position.set(x,y,0); span.add(bulb);
        if(j<6) { const x2=(j+1)/6*hw*1.15, y2=1.7*((j+1)**2/36)-.9, wire=new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(x2-x,y2-y),.035,.035),steel); wire.position.set((x+x2)/2,(y+y2)/2+.16,0); wire.rotation.z=Math.atan2(y2-y,x2-x); span.add(wire); } }
      for(const e of [-1,1]) { const post=new THREE.Mesh(new THREE.CylinderGeometry(.11,.17,13,7),steel); post.position.set(e*(hw*1.15+.3),-5.6,0); span.add(post); }
      continue;
    }
    for(const side of [-1,1]){
      const arm = new THREE.Group();
      arm.position.x=side*(hw+.6);
      arm.rotation.z=-side*.19;
      span.add(arm);
      const block=new THREE.Mesh(new THREE.BoxGeometry(hw*1.48,1.3,3.6),steel);
      arm.add(block);
      const slit=new THREE.Mesh(new THREE.BoxGeometry(hw*1.48,.076,3.62),trim);
      slit.position.y=-.49; arm.add(slit);
      for(let j=0;j<4;j++) {
        const slot=new THREE.Mesh(new THREE.BoxGeometry(hw*.175,.042,1.04),lamp);
        slot.position.set(side*(j*.21-.524)*hw,-.659,0); arm.add(slot);
      }
    }
  }
  return mergeStatic(group);
}
