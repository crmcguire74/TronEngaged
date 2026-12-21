import * as THREE from 'three';
import { mergeStatic } from '../../engine/merge';
import { fairing } from '../../engine/fairing';
import { TONE } from '../../engine/env';
import { deckTier } from './deck';
import type { ArenaDef } from './arena';

const tau = 2*Math.PI;

/** Meridian Vault. The collision cage stays inside the balconies. An opaque
 * procedural crowd gives the terraces depth without thousands of alpha cards. */
export function meridianVault(arena:ArenaDef) {
  const hall = new THREE.Group(), R = arena.radius;
  const steel = new THREE.MeshStandardMaterial({color:0x182436,metalness:.68,roughness:.29});
  const white = new THREE.MeshBasicMaterial({color:new THREE.Color(.65,1.12,1.38)});
  const amber = new THREE.MeshBasicMaterial({color:new THREE.Color(1.9,.21,.042)});
  const crowd = new THREE.ShaderMaterial({
    side:THREE.BackSide,
    uniforms:{uTime:{value:0}},
    vertexShader:`varying vec2 vUv;
      void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 vUv; uniform float uTime;
      float hash(vec2 n){ vec3 p=fract(n.xyx*vec3(.1031,.103,.0973));
        p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z); }
      void main(){
        vec2 grid=vUv*vec2(396.,5.);
        vec2 id=floor(grid), p=fract(grid)-.5;
        float seed=hash(id);
        p.x+=.3*(seed-.5);
        p.y+=.095*sin(seed*66.+uTime*2.) + .21*(hash(id.yx+.7)-.5);
        float head=1.-smoothstep(.06,.18,length((p-vec2(0.,.16))*vec2(.8,1.5)));
        float collar=abs(p.y+.015+.27*abs(p.x));
        float chest=(1.-smoothstep(.015,.08,collar))*(1.-smoothstep(.19,.28,abs(p.x)));
        float body=(1.-smoothstep(.18,.26,abs(p.x)))*step(-.38,p.y)*step(p.y,.01);
        float lit=max(head*.75,max(chest,body*.13));
        float wave=.75+.25*sin(uTime*1.7+vUv.x*37.+seed*6.);
        vec3 light=mix(vec3(.23,.66,.96),vec3(1.,.24,.055),step(.93,seed));
        vec3 base=vec3(.009,.019,.033)*(.4+vUv.y);
        gl_FragColor=vec4(base+light*lit*wave*seed*seed*.34,1.);
        ${TONE}
      }`,
  });
  function ring(r:number,y:number,h:number,w:number,mat:THREE.Material) {
    const m=new THREE.Mesh(new THREE.TorusGeometry(r,w,6,96),mat);
    m.position.y=y;
    m.rotation.x=Math.PI/2;
    m.scale.z=h/w;
    hall.add(m);
  }
  for (const y of [-13,-6,5.8,12.8,19.8]) {
    const gallery=new THREE.Mesh(new THREE.CylinderGeometry(R+13,R+7,5.5,96,1,true),crowd);
    gallery.position.y=y+2.75; hall.add(gallery);
    ring(R+7,y,.67,2.6,steel);
    ring(R+4.43,y+.07,.052,.052,white);
    ring(R+4.55,y-.23,.025,.028,white);
  }
  // Offset a pair of inclined buttresses around each entrance.
  for (let i=0;i<12;i++) {
    const a=tau*(i+.5)/12, bay=new THREE.Group();
    bay.position.set(Math.sin(a)*(R+3.4),0,Math.cos(a)*(R+3.4));
    bay.rotation.y=a; hall.add(bay);
    for (const s of [-1,1]) {
      const blade = new THREE.Mesh(fairing([-23,s*3,0,.52,.91],[-1,s*1.38,0,1.15,2.1],
        [8,s*1.2,0,.67,1.2],[22,s*5,1,.45,1.3]),steel);
      blade.rotation.x=-Math.PI/2;
      bay.add(blade);
      const line=new THREE.Mesh(fairing([-22,s*3,1,.047,.05],[-1,s*1.38,2.14,.072,.052],
        [8,s*1.2,1.26,.057,.05],[22,s*5,2.38,.05,.05]),i%3===1 ? white : amber);
      line.rotation.x=-Math.PI/2; bay.add(line);
      const rib=new THREE.Mesh(new THREE.BoxGeometry(.42,.6,20),steel);
      rib.position.set(s*2,20,-9); rib.rotation.y=s*.126; bay.add(rib);
      for (let k=0;k<4;k++) {
        const bar=new THREE.Mesh(new THREE.BoxGeometry(.8,.082,.13),white);
        bar.position.set(s*1.35,5.5+k*.32,-1.75); bay.add(bar);
      }
    }
  }
  for (const [r,y] of [[13,20],[20,-19],[7,-21]]) {
    ring(r,y,.85,1.38,steel);
    ring(r-1.22,y-.29,.09,.12,white);
    ring(r+1,y-.54,.08,.11,amber);
  }
  return {hall:mergeStatic(hall),crowd};
}

/** A shallow black ceramic playing surface on a segmented suspension collar. */
export function vaultDeck(radius:number, color:number) {
  const g=new THREE.Group();
  const obsidian=new THREE.MeshStandardMaterial({color:0x0c1725,metalness:.56,roughness:.18});
  const light=new THREE.MeshBasicMaterial({color:new THREE.Color(color).multiplyScalar(1.55)});
  const slab=new THREE.Mesh(deckTier(radius,radius*.94,.34,64),obsidian);
  slab.position.y=-.17; g.add(slab);
  for (const [factor,y,w] of [[.95,-.32,.046],[.71,-.9,.03],[.75,.008,.009]]) {
    const rim=new THREE.Mesh(new THREE.TorusGeometry(radius*factor,w,5,64),light);
    rim.rotation.x=Math.PI/2; rim.position.y=y; g.add(rim);
  }
  for (let i=0;i<16;i++) {
    const a=i*tau/16, shoe=new THREE.Group();
    shoe.rotation.y=a; g.add(shoe);
    shoe.add(new THREE.Mesh(fairing([radius*.42,0,-1.13,.25,.065],
      [radius*.77,0,-.62,.56,.39],[radius*.97,0,-.37,.48,.12]),obsidian));
    const pin=new THREE.Mesh(new THREE.BoxGeometry(.052,.015,radius*.21),light);
    pin.position.set(0,.009,radius*.815); shoe.add(pin);
  }
  return mergeStatic(g);
}
