import * as THREE from 'three';
import { mergeStatic } from './merge';

type Point = [number,number,number];
const tau = 2*Math.PI;

/** Polished casing and continuous light inlays. Bake each finish together before mounting. */
function tooling(color:number) {
  const group = new THREE.Group();
  const carbon = new THREE.MeshStandardMaterial({color:0x142336, metalness:.72, roughness:.23, envMapIntensity:1.6});
  const light = new THREE.MeshBasicMaterial({color:new THREE.Color(color).multiplyScalar(1.9)});
  function part(g:THREE.BufferGeometry, pos:Point, lit=false) {
    const m = new THREE.Mesh(g,lit ? light : carbon);
    m.position.set(...pos); group.add(m); return m;
  }
  function line(path: Point[], width:number, lit=true) {
    const curve=new THREE.CatmullRomCurve3(path.map(p=>new THREE.Vector3(...p)));
    return part(new THREE.TubeGeometry(curve,12,width,5),[0,0,0],lit);
  }
  function oval(at:Point, radii:Point) {
    const o=part(new THREE.SphereGeometry(1,16,10),at);
    o.scale.set(...radii); return o;
  }
  function arc(at:Point,r:number,w:number,span=1,lit=true) {
    return part(new THREE.TorusGeometry(r,w,5,Math.ceil(span*32),tau*span),at,lit);
  }
  return {part,oval,line,arc,finish:()=>mergeStatic(group)};
}

/** Fit to the runner's head joint in bind space, so all animation clips drive the visor. */
export function helm(root:THREE.Object3D, color:number, style:'rider'|'guard'|'crown'|'specter') {
  const head = root.getObjectByName('Head');
  if(!head) return;
  const h=tooling(color), boss=style==='crown', split=style==='specter';
  h.oval([0,.087,-.014],[.132,.165,.153]);
  h.oval([0,.074,.063],[.13,.118,.124]);
  h.line([[-.126,.106,.06],[-.092,.088,.154],[0,.07,.188],[.092,.088,.154],[.126,.106,.06]],.007);
  for(const side of [-1,1]) {
    const s=side;
    h.line([[s*.036,-.021,.138],[s*.072,.004,.159],[s*.094,.087,.155],[s*.09,.19,.065],[s*.06,.23,-.063]],.005);
    h.line([[s*.12,.126,-.057],[s*.088,.12,-.137],[0,.12,-.168]],.006);
    h.oval([s*.121,.068,-.016],[.028,.064,.073]);
    h.arc([s*.144,.068,-.016],.032,.005).rotation.y=Math.PI/2;
    if(boss||split) {
      const y= boss ? .34 : .2;
      h.line([[s*.123,.07,-.02],[s*.17,.15,-.09],[s*.20,y,-.22]],.026,false);
      h.line([[s*.147,.07,-.02],[s*.193,.15,-.09],[s*.224,y,-.22]],.008);
    }
  }
  head.add(h.finish());
  if(style==='rider') return;
  const torso=root.getObjectByName('Spine2');
  if(!torso) return;
  const p=tooling(color);
  for(const s of [-1,1]) {
    p.oval([s*.183,.115,0],[boss?.16:.108,.091,.135]).rotation.z=-s*.2;
    p.line([[s*.26,.105,.09],[s*.185,.137,.145],[s*.09,.106,.169],[s*.038,.024,.174]],.01);
    if(boss || split) {
      p.line([[s*.1,.08,-.11],[s*.28,.13,-.16],[s*.37,.27,-.22]],.055,false);
      p.line([[s*.18,.057,-.11],[s*.32,.108,-.129],[s*.419,.27,-.22]],.014);
    }
  }
  p.arc([0,.084,.175],.046,.007);
  torso.add(p.finish());
}

/** Rear nacelles and split wheel rims on the hubless chassis. +Z is forward. */
export function turbine(color:number) {
  const p=tooling(color);
  for (const s of [-1,1]) {
    const x=s*.275;
    p.oval([x,.65,-1.08],[.123,.135,.56]).rotation.x=.17;
    p.line([[s*.39,.72,-.55],[s*.36,.775,-1.1],[x,.89,-1.68]],.023);
    p.line([[s*.37,.62,-.67],[s*.395,.65,-1.1],[s*.35,.72,-1.56]],.009);
    const axis:Point=[x,.755,-1.59];
    p.arc(axis,.086,.026,1,false);
    p.arc([x,.755,-1.616],.079,.009);
    p.arc([x,.755,-1.612],.042,.014);
    for(let j=0;j<5;j++) {
      const m=p.part(new THREE.BoxGeometry(.07,.016,.06),[s*.394,.67,-.78-j*.074]);
      m.rotation.x=-.48;
    }
    for(const z of [1.45,-1.3]){
      for(let k=0;k<3;k++){
        const ring=p.arc([s*.083,.53,z],.419,.016,.27);
        ring.rotation.set(0,Math.PI/2,k*tau/3);
      }
    }
  }
  return p.finish();
}

/** Instrument binnacle with twin swept struts, recessed indicator slots and dial bezels. */
export function binnacle(color:number) {
  const p=tooling(color);
  for(const s of [-1,1]){
    for(const [r,w,lit] of [[.048,.009,false],[.042,.002,true]] as const) {
      p.arc([s*.209,1.058,.31],r,w,1,lit).rotation.x=.41;
    }
    const path:Point[]=[[s*.115,.843,.04],[s*.244,.972,.194],[s*.297,1.015,.33],[s*.305,1.02,.48],[s*.22,.908,.84]];
    p.line(path,.031,false);
    p.line(path.map(([x,y,z])=>[x-s*.009,y+.024,z-.019]),.004);
    p.line([[s*.046,.968,.055],[s*.153,.999,.19],[s*.236,1.005,.28]],.009,false);
    for(let j=0;j<6;j++){
      const slot=p.part(new THREE.BoxGeometry(.035,.003,.009),[s*(.233+j*.009),.998+j*.006,.20+j*.015],j===5);
      slot.rotation.set(-.33,-s*.38,s*.1);
    }
    p.line([[s*.33,.91,.32],[s*.398,.907,.43],[s*.479,.95,.361],[s*.49,1,.24]],.016,false);
    p.line([[s*.33,.925,.32],[s*.398,.922,.43],[s*.479,.965,.361],[s*.49,1.015,.24]],.003);
  }
  return p.finish();
}
