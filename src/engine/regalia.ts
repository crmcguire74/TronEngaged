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

type Profile = 'pilot'|'rider'|'guard'|'bulwark'|'specter'|'lance'|'crown'|'eclipse';

export function suitLight(skin:string) {
  const colors:Record<string,number> = {
    cobalt:0x45ffdf, crimson:0xff4226, ivory:0xd3edff, aurora:0x46ffbd, solar:0xffad3c, abyss:0x38d8ff, dominion:0xff3a2c,
  };
  return colors[skin] ?? 0x5ddfff;
}

export function armorProfile(kind:string,boss:boolean):Profile {
  if (kind==='boss-eclipse' || kind==='boss-regent' || kind==='prism') return 'eclipse';
  if (kind==='boss-helion' || kind==='boss-mirage' || kind==='boss-loom') return 'eclipse';
  if (boss || kind==='commander') return 'crown';
  if (['specter','striker','hunter','flicker','weaver'].includes(kind)) return 'specter';
  if (['guardian','breaker','vanguard','bombard','bastion'].includes(kind)) return 'bulwark';
  if (['lancer','disruptor','siphon','hive'].includes(kind)) return 'lance';
  return 'guard';
}

/** Keep the imported visor, facial contours, chest art and gloves exposed.
 * Fit the plates in bone space so they follow the existing animation clips. */
export function equipArmor(root:THREE.Object3D, color:number, style:Profile, ivory=false) {
  const head=root.getObjectByName('Head');
  if(ivory && head) {
    // Trace the ivory helmet's brow in head space, leaving the face open.
    const visor=tooling(color);
    const path:Point[]=[[-.157,.114,.065],[-.126,.108,.113],[-.083,.098,.141],
      [-.042,.087,.148],[.002,.101,.136],[.023,.11,.112],[.036,.115,.068]];
    visor.line(path,.009,false);
    visor.line(path.map(([x,y,z])=>[x,y+.005,z+.009]),.0038);
    visor.line([[-.15,.094,.078],[-.126,.09,.112],[-.105,.085,.128]],.0026);
    head.add(visor.finish());
  }
  const torso=root.getObjectByName('Spine2');
  if(!torso) return;
  const heavy=style==='bulwark'||style==='crown';
  const runner=style==='pilot'||style==='rider';
  const p=tooling(color);
  for(const s of [-1,1]) {
    // The lateral collar tapers into a pair of sockets flanking the disc.
    p.part(fairing([-.148,s*.158,.068,.014,.019],[-.104,s*.153,.144,.033,.055],
      [-.024,s*.136,.178,.048,.035],[.067,s*.13,.168,.038,.031],
      [.116,s*.102,.119,.011,.008]),[0,0,0]);
    p.line([[s*.169,.097,-.145],[s*.169,.187,-.104],[s*.142,.214,-.028],
      [s*.136,.198,.07],[s*.104,.125,.116]],.0038);
    // Overlapping scapular scales with recessed illuminated vents.
    for(let i=0;i<3;i++){
      const y=.104-i*.052,x=s*(.162-i*.009);
      p.part(fairing([-.156,x,y-.017,.011,.008],[-.12,x,y,.036,.024],
        [-.064,x,y+.012,.042,.036],[-.012,x,y+.01,.022,.016]),[0,0,0]);
      p.line([[x,y-.011,-.16],[x+s*.031,y+.012,-.13],[x+s*.04,y+.028,-.087]],.003);
    }
    if(style==='crown'||style==='specter'||style==='lance'){
      // Commanders carry a split mantle, lancers a single tall asymmetric vane.
      const count=style==='crown'? 3 : style==='specter'? 2 : s>0? 1 : 0;
      for(let i=0;i<count;i++){
        const x=s*(.19+i*.054),y=(style==='specter' ? .215:.4)-i*.058;
        const tip=x+s*(style==='specter' ? .155:.065);
        p.part(fairing([-.265,tip,y,.004,.009],[-.179,x,.212-i*.025,.029,.082],
          [-.092,x*.83,.134,.038,.052],[-.036,x*.75,.109,.018,.022]),[0,0,0]);
        p.line([[tip,y,-.266],[x+s*.026,.249-i*.025,-.179],[x*.83+s*.04,.147,-.091]],.004);
      }
    }
    if(style==='eclipse'){
      // A broken orbital collar sits behind the head, open above the visor.
      for(let i=0;i<3;i++){
        const angle=s===1 ? .64*i-.52 : Math.PI-.07-.64*i;
        p.arc([0,.27,-.205],.296,.017,.093,false).rotation.z=angle;
        p.arc([0,.27,-.188],.296,.005,.093).rotation.z=angle;
      }
    }
    const side=s===1?'Left':'Right';
    const arm=root.getObjectByName(side+'Arm');
    if(!arm) continue;
    // Local +Y runs towards the elbow. Local X points across the body.
    const cap=tooling(color), outer=-s;
    const length=heavy? .153 : runner? .094 : .115;
    for(let i=0;i<(heavy?3:2);i++){
      const x=outer*(.043+i*.009),y=i*.056;
      cap.part(fairing([-.113,x,y+.016,.009,.012],[-.054,x,y,.051,.043],
        [.019,x,y-.009,.055,.05],[.087,x*.82,y+.01,.031,.026],
        [.105,x*.71,y+.036,.012,.008]),[0,0,0]);
    }
    cap.part(fairing([-.125,outer*length,.028,.006,.014],
      [-.042,outer*length*.76,.012,.029,.05],[.04,outer*length*.74,.018,.031,.056],
      [.099,outer*.04,.053,.013,.012]),[0,0,0]);
    cap.line([[outer*length,.026,-.13],[outer*(length*.76+.03),.002,-.04],
      [outer*(length*.74+.03),.005,.04],[outer*.051,.052,.105]],runner ? .003:.005);
    arm.add(cap.finish());
  }
  if(style==='rider'){
    // A restrained mechanical lock fits under the original stowed disc.
    p.arc([0,.076,-.136],.129,.012,1,false);
    p.arc([0,.076,-.15],.124,.003);
  }
  torso.add(p.finish());
  if(runner) return;
  // The throwing hand remains free. The shield arm carries the stacked bracer.
  const arm=root.getObjectByName('LeftForeArm');
  if(!arm) return;
  const cuff=tooling(color);
  for(let i=0;i<(heavy?4:3);i++){
    const y=.063+i*.043;
    cuff.part(fairing([-.064,-.024,y,.016,.008],[-.012,-.058,y,.023,.029],
      [.04,-.05,y,.024,.021],[.069,-.014,y+.013,.009,.006]),[0,0,0]);
    cuff.line([[-.044,y,-.057],[-.082,y-.005,-.009],[-.074,y,.041],[-.024,y+.013,.07]],.0028);
  }
  arm.add(cuff.finish());
}

/** Rear nacelles and split wheel rims on the hubless chassis. +Z is forward. */
export function turbine(color:number) {
  const p=tooling(color);
  for (const s of [-1,1]) {
    // Sweep the front forks up from the keel. Wheel centres are measured
    // on Blade in metres. Keep the side blades clear of the tyre contact patch.
    p.part(fairing([-.85,s*.35,.39,.043,.078],[.1,s*.39,.29,.093,.154],
      [.82,s*.36,.405,.112,.16],[1.42,s*.265,.57,.06,.094],
      [1.83,s*.20,.68,.023,.032]),[0,0,0]);
    p.line([[s*.39,.34,-.8],[s*.48,.205,.13],[s*.46,.31,.84],[s*.32,.56,1.42],[s*.22,.675,1.83]],.013);
    for(const z of [-1.30,1.45]){
      const fender=p.arc([s*.205,.57,z],.584,.048,.36,false);
      fender.rotation.set(.44,Math.PI/2,0,'XYZ');
      const edge=p.arc([s*.25,.57,z],.585,.009,.36);
      edge.rotation.copy(fender.rotation);
    }
    const x=s*.275;
    p.part(fairing([-1.64,x,.755,.104,.119],[-1.19,s*.282,.701,.155,.165],
      [-.58,s*.304,.586,.105,.128],[.22,s*.28,.45,.042,.061]),[0,0,0]);
    p.line([[s*.354,.47,.12],[s*.414,.55,-.58],[s*.44,.714,-1.19],[s*.38,.76,-1.62]],.011);
    p.line([[s*.39,.72,-.55],[s*.36,.775,-1.1],[x,.89,-1.68]],.023);
    p.line([[s*.37,.62,-.67],[s*.395,.65,-1.1],[s*.35,.72,-1.56]],.009);
    // Recess the exhaust below a pair of rearward swept fins.
    p.part(fairing([-1.83,s*.44,.98,.015,.032],[-1.39,s*.403,.856,.05,.121],
      [-.65,s*.35,.662,.042,.066]),[0,0,0]);
    p.line([[s*.449,.995,-1.83],[s*.45,.927,-1.4],[s*.395,.7,-.66]],.009);
    const axis:Point=[x,.755,-1.65];
    p.arc(axis,.086,.026,1,false);
    p.arc([x,.755,-1.677],.079,.009);
    p.arc([x,.755,-1.673],.042,.014);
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
    // Split wind deflectors frame the gauges below the horizon.
    p.part(fairing([.42,s*.44,.964,.058,.039],[.56,s*.42,1.035,.106,.072],
      [.77,s*.35,1.079,.092,.071],[1.09,s*.246,1.02,.018,.028]),[0,0,0]);
    p.line([[s*.415,1.004,.42],[s*.376,1.108,.566],[s*.303,1.15,.77],[s*.23,1.042,1.09]],.004);
    for(let j=0;j<5;j++){
      const slot=p.part(new THREE.BoxGeometry(.062,.006,.012),[s*(.448-.008*j),1.102+j*.009,.56+j*.036],j===0);
      slot.rotation.set(-.24,-s*.23,0);
    }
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
    // Split tail vanes fit each imported chassis after unit conversion.
    p.part(fairing([end-.045,s*w*.96,h+.17,.014,.031],
      [end+.29,s*w*1.09,h+.115,.061,.101],[end+.84,s*w*.96,h-.08,.022,.07]),[0,0,0]);
    p.line([[s*w*.96,h+.195,end-.045],[s*w*1.12,h+.217,end+.29],[s*w,h-.023,end+.83]],.009);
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
