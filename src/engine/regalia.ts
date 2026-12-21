import * as THREE from 'three';
import { fairing } from './fairing';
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
    return part(new THREE.TubeGeometry(curve,Math.min(12,(path.length-1)*4),width,5),[0,0,0],lit);
  }
  function oval(at:Point, radii:Point) {
    const small=Math.max(...radii)<.08;
    const o=part(new THREE.SphereGeometry(1,small ? 10 : 16,small ? 6 : 10),at);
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
  // Taper the jaw under a continuous smoked faceplate.
  h.part(fairing([-.092,0,.052,.117,.102],[.076,0,.06,.133,.131],
    [.149,0,.058,.094,.105],[.184,0,.067,.045,.078]),[0,0,0]);
  const visor = h.part(fairing([.025,0,.117,.139,.061],[.153,0,.109,.105,.056],
    [.193,0,.099,.044,.042]),[0,0,0]);
  visor.material = new THREE.MeshStandardMaterial({color:0x060b14,metalness:.46,roughness:.12});
  h.line([[-.138,.108,.054],[-.108,.088,.155],[0,.071,.196],[.108,.088,.155],[.138,.108,.054]],.003);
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
  // The arm bones point down local Y. Keep the cuffs free of the hand props.
  for (const side of ['Left','Right']) {
    const s = side==='Left' ? 1 : -1;
    const cap = tooling(color);
    cap.oval([0,.047,0],[.108,.136,.118]);
    cap.arc([s*.091,.044,0],.062,.014,1,false).rotation.y=Math.PI/2;
    cap.arc([s*.104,.044,0],.056,.004,.85).rotation.y=Math.PI/2;
    cap.line([[0,-.07,-.046],[s*.058,.019,-.099],[s*.084,.104,-.065],[s*.071,.194,-.02]],.008);
    root.getObjectByName(side+'Arm')?.add(cap.finish());
    if(style==='rider') continue;
    const cuff=tooling(color);
    cuff.oval([0,.101,0],[.074,.13,.071]);
    cuff.line([[s*.045,.004,-.027],[s*.075,.076,-.011],[s*.069,.153,.002],[s*.041,.208,.015]],.006);
    cuff.arc([0,.18,0],.056,.005).rotation.x=Math.PI/2;
    root.getObjectByName(side+'ForeArm')?.add(cuff.finish());
  }
  if(style==='rider') return;
  const torso=root.getObjectByName('Spine2');
  if(!torso) return;
  const p=tooling(color);
  for(const s of [-1,1]) {
    const reach = boss ? .16 : .116;
    p.part(fairing([-.18,s*.218,.119,.045,.024],[-.034,s*.2,.119,reach,.1],
      [.10,s*.165,.096,reach,.071],[.153,s*.115,.054,.065,.042]),[0,0,0]);
    p.line([[s*.216,.144,-.175],[s*.212,.22,-.04],[s*.156,.165,.108]],.005);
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
    p.part(fairing([-1.64,x,.755,.104,.119],[-1.19,s*.282,.701,.155,.165],
      [-.58,s*.304,.586,.105,.128],[.22,s*.28,.45,.042,.061]),[0,0,0]);
    p.line([[s*.354,.47,.12],[s*.414,.55,-.58],[s*.44,.714,-1.19],[s*.38,.76,-1.62]],.011);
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

/** Palm-relative dorsal shell. Fingers remain skinned and free to curl around the bar. */
export function gauntlet(side:'left'|'right',color:number) {
  const s=side==='left'?-1:1, p=tooling(color);
  const shell=p.oval([s*.026,0,.013],[.014,.045,.061]);
  shell.rotation.y=-s*.12;
  for (let i=0;i<4;i++) {
    const y=(i-1.5)*.021;
    p.oval([s*.029,y,-.023],[.013,.011,.022]).rotation.x=y*3;
    p.line([[s*.039,y,-.03],[s*.043,y,-.017],[s*.039,y,-.009]],.0017);
  }
  for(const a of [-1,1]) {
    p.line([[s*.03,a*.036,-.007],[s*.038,a*.028,.023],[s*.029,a*.014,.066]],.002);
  }
  p.arc([s*.041,0,.021],.017,.003).rotation.y=Math.PI/2;
  p.arc([s*.042,0,.021],.009,.0014).rotation.y=Math.PI/2;
  return p.finish();
}

export function bracer(color:number) {
  const p=tooling(color);
  for(const s of [-1,1]) {
    p.line([[s*.038,-.084,-.038],[s*.034,.04,-.048],[s*.03,.133,-.034]],.008,false);
    p.line([[s*.034,-.078,-.046],[s*.031,.038,-.056],[s*.027,.132,-.041]],.0022);
  }
  for(let i=0;i<5;i++){
    const y=.04+i*.021;
    p.part(new THREE.BoxGeometry(.04,.012,.012),[0,y,-.055+i*.002],i===4).rotation.x=-.24;
  }
  p.arc([0,.158,0],.045,.004,1,false).rotation.x=Math.PI/2;
  p.arc([0,.151,0],.045,.0018).rotation.x=Math.PI/2;
  return p.finish();
}

/** Folded rails under the screen, recessed cooling fins and two floating steering grips. */
export function consoleFrame(color:number) {
  const p=tooling(color);
  for(const s of [-1,1]){
    const rail:Point[]=[[s*.235,.99,.31],[s*.176,.959,.20],[s*.10,.952,.103],[s*.067,.937,.052]];
    p.line(rail,.023,false);
    p.line(rail.map(([x,y,z])=>[x,y+.018,z-.015]),.0028);
    for(let i=0;i<6;i++){
      const x=.063+i*.019;
      p.part(new THREE.BoxGeometry(.012,.012,.096),[s*x,.987,.219],false).rotation.set(-.14,s*.32,0);
    }
    // Short scale on each shoulder of the cowl.
    for(let j=0;j<5;j++) p.part(new THREE.BoxGeometry(.009,.004,.023),[s*(.094+j*.013),.992,.158+j*.008],true).rotation.y=-s*.32;
    p.oval([s*.34,.95,.388],[.044,.043,.056]);
    p.arc([s*.35,.958,.354],.03,.004).rotation.y=s*.39;
    p.line([[s*.29,.963,.38],[s*.349,1.005,.427],[s*.46,1.011,.40],[s*.486,.973,.298]],.012,false);
    p.line([[s*.29,.976,.38],[s*.349,1.018,.427],[s*.46,1.024,.40],[s*.486,.986,.298]],.003);
  }
  return p.finish();
}

/** Fitted in world metres before conversion back to imported machine coordinates. */
export function tailKit(root:THREE.Object3D,color:number) {
  root.updateMatrixWorld(true);
  const box=new THREE.Box3().setFromObject(root);
  if(box.isEmpty()) return;
  const w=THREE.MathUtils.clamp((box.max.x-box.min.x)*.38,.18,.48);
  const h=THREE.MathUtils.clamp(box.max.y*.63,.48,.88);
  const end=box.min.z, p=tooling(color);
  for(const s of [-1,1]){
    p.part(fairing([end+.018,s*w*.54,h+.046,.052,.043],
      [end+.31,s*w*.87,h+.012,.112,.101],[end+.64,s*w,h-.09,.086,.096],
      [end+1.06,s*w*.91,h-.21,.028,.026]),[0,0,0]);
    const path:Point[]=[[s*w,h-.14,end+.83],[s*w*1.08,h+.04,end+.54],[s*w*.8,h+.09,end+.24],[s*w*.55,h+.07,end+.03]];
    p.line(path,.045,false);
    p.line(path.map(([x,y,z])=>[x,y+.041,z-.023]),.009);
    for(let i=0;i<3;i++) p.part(new THREE.BoxGeometry(.065,.024,.085),[s*(w*.55+i*.067),h+.058-i*.037,end+.045+i*.076],true).rotation.y=-s*.58;
  }
  const kit=p.finish();
  kit.applyMatrix4(root.matrixWorld.clone().invert());
  root.add(kit);
}
