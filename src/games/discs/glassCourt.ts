import * as THREE from 'three';
import { TONE } from '../../engine/env';
import { mergeStatic } from '../../engine/merge';
import { deckFace, deckTier } from './deck';
import type { BarrierDef } from './arena';

export function sideGlass(b:BarrierDef) {
  const mat = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, side:THREE.DoubleSide,
    uniforms:{uTarget:{value:0},uFlash:{value:0}},
    vertexShader:`varying vec2 p;void main(){
      p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader:`varying vec2 p; uniform float uTarget,uFlash;
      void main(){
        vec2 q=p+vec2(uTarget,${b.hy-2});
        float r=length(q), a=atan(q.y,q.x);
        float edge=abs(r-1.94);
        float ink=1.-smoothstep(.016,.052,edge);
        ink+=step(.18,fract(a*1.91))*(1.-smoothstep(.04,.066,abs(r-1.66)));
        ink+=1.-smoothstep(.16,.2,r);
        float halo=.055/(.055+edge);
        float wash=pow(.5+.5*sin(p.x*.43+p.y*.65),6.);
        vec3 col=mix(vec3(.18,.34,.56),vec3(.015,.31,.94),min(1.,ink+halo));
        gl_FragColor=vec4(col+ink*.14,min(1.,.06+.09*wash+ink+halo*.56+step(r,1.95)*(.11+uFlash)));
        ${TONE}
      }`
  });
  const group=new THREE.Group();
  group.add(new THREE.Mesh(new THREE.PlaneGeometry(b.hx*2,b.hy*2),mat));
  return group;
}

/** Camera-dependent reflections of the bank rails, end portals and overhead
 * aperture, evaluated in world coordinates without secondary XR cameras. */
export function glassDeck(r:number, wall:BarrierDef) {
  const group=new THREE.Group();
  const finish=new THREE.ShaderMaterial({
    uniforms:{radius:{value:r},extent:{value:new THREE.Vector3(wall.x,wall.hy*2,wall.hx)}},
    vertexShader:`varying vec3 world; varying vec2 local;
      void main(){local=position.xz; vec4 w=modelMatrix*vec4(position,1.);
        world=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader:`varying vec3 world; varying vec2 local;uniform float radius;uniform vec3 extent;
      float line(float d,float w){float aa=max(.002,fwidth(d)); return 1.-smoothstep(w,w+aa,abs(d));}
      float oct(vec2 p){p=abs(p);return max(max(p.x,p.y),.707107*(p.x+p.y));}
      void main(){
        vec2 p=abs(local);
        float tile=oct(local);
        float seam=min(abs(tile-radius*.78),min(abs(p.x-.33),abs(p.y+.48*p.x-radius*.58)));
        vec3 ray=reflect(normalize(world-cameraPosition),vec3(0,1,0));
        vec3 t=(extent-sign(ray)*world)/max(abs(ray),vec3(.0001));
        vec3 q=abs(world+ray*min(min(t.x,t.z),t.y));
        float rail=min(abs(q.y-.18),abs(q.y-extent.y+.23));
        float frame=min(abs(q.z-extent.z*.28),abs(q.z-extent.z*.91));
        float rim=abs(length(q.xz)-extent.x*.58);
        float d=t.y<min(t.z,t.x) ? min(frame,rim) :
          (t.z<t.x ? min(abs(length(vec2(q.x,q.y-2.7))-2.24),abs(q.x-extent.x+.45)) : min(rail,frame));
        float glint=.026/(.052+d)+.085/(.4+d);
        vec3 c=vec3(.006,.018,.037)+vec3(.18,.39,.67)*glint*(1.-.65*ray.y);
        c+=vec3(.015,.032,.061)*step(radius*.78,tile);
        c*=1.-.78*line(seam,.023);
        float ink=line(tile-radius*.88,.01)+line(tile-radius*.89,.003)
          +line(length(local)-radius*.31,.014)+line(seam-.032,.003)*.32;
        ink+=line(p.x-.36,.012)*step(radius*.31,p.y)*step(p.y,radius*.89);
        ink+=line(p.y-.21,.011)*step(radius*.31,p.x)*step(p.x,radius*.88);
        gl_FragColor=vec4(c+vec3(.23,.5,.74)*ink,1.);
        ${TONE}
      }`
  });
  group.add(new THREE.Mesh(deckFace(r,64),finish));
  const steel=new THREE.MeshStandardMaterial({color:0x122139,roughness:.18,metalness:.73});
  const ice=new THREE.MeshBasicMaterial({color:0xb2ecff});
  for(const [size,y,h,mat] of [[1,-.16,.3,steel],[.98,-.334,.045,ice],[.975,-.59,.46,steel],[.84,-.85,.04,ice]] as const){
    const slab=new THREE.Mesh(deckTier(size*r,size*r-h*.55,h,16),mat);
    slab.position.y=y;group.add(slab);
  }
  return mergeStatic(group);
}

/** Suspended paired glass bays. All supports are outside the bank plane and
 * the lower rails run underneath the gap so the sightline stays clear. */
export function courtFrame(wall:BarrierDef, sky:boolean) {
  const g=new THREE.Group(), w=wall.x, h=2*wall.hy, l=wall.hx;
  const shell = new THREE.MeshStandardMaterial({color:0x101b2a,metalness:.62,roughness:.16});
  const frost = new THREE.MeshBasicMaterial({color:new THREE.Color(sky ? 0x5cffe8 : 0xc1eeff).multiplyScalar(.72)});
  const trim = new THREE.MeshBasicMaterial({color:sky ? 0x238f91 : 0x507ba1});
  const glass = new THREE.MeshBasicMaterial({color:0x5389b6,transparent:true,depthWrite:false,opacity:.06,side:THREE.DoubleSide});
  function box(x:number,y:number,z:number,a:number,b:number,c:number,mat:THREE.Material){
    const m=new THREE.Mesh(new THREE.BoxGeometry(a,b,c),mat);m.position.set(x,y,z);g.add(m);return m;
  }
  function frame(z:number,width:number,depth:number,margin:number,mat:THREE.Material){
    const x=w+margin, low=-.39-margin, top=h+margin, cut=Math.min(2.18,h*.28);
    const path=[[-x+cut,low],[x-cut,low],[x,low+cut],[x,top-cut],[x-cut,top],[-x+cut,top],[-x,top-cut],[-x,low+cut]];
    path.forEach(([ax,ay],i)=>{
      const [bx,by]=path[(i+1)%path.length];
      box((ax+bx)/2,(ay+by)/2,z,Math.hypot(bx-ax,by-ay)+width*.4,width,depth,mat).rotation.z=Math.atan2(by-ay,bx-ax);
    });
  }
  for(const s of [-1,1]){
    for(const k of [.28,.91]){
      const z=s*l*k;
      frame(z,.65,1.28,.48,shell);
      frame(z,.043,.12,.13,frost);
      frame(z,.094,.14,.85,trim);
      frame(z+s*.76,.024,.032,.04,trim);
    }
    box(s*(w+.17),.1,0,.37,.41,2*l,shell);
    box(s*w,.19,0,.055,.062,2*l,frost);
    box(s*w,h-.19,0,.099,.06,2*l,frost);
    box(s*(w-1.8),h+.06,0,1.17,.46,2*l,shell);
    box(s*(w-2.22),h-.175,0,.102,.031,2*l,frost);
    box(s*(w-1.85),-.65,0,.78,.38,l*1.9,shell);
    box(s*(w-1.48),-.49,0,.067,.058,l*1.9,frost);
    const screen=new THREE.Mesh(new THREE.PlaneGeometry(w*2,h),glass);
    screen.position.set(0,h*.5,s*l); g.add(screen);
    for(const r of [2.24,2.34,.41]){
      const arc=new THREE.Mesh(new THREE.TorusGeometry(r,r===2.34?.014:.036,6,80),trim);
      arc.position.set(0,2.7,s*(l-.04));g.add(arc);
    }
    for(const j of [-1,1]){
      box(j*(w/2+1.19),2.7,s*l,w-2.38,.034,.055,trim);
      for(let i=0;i<5;i++)box(j*(w-.6),2.4+i*.18,s*l,.37,.067,.1,frost);
    }
    if(sky) {
      // Offset training bays high and low beyond the transparent wall.
      for(let i=0;i<4;i++){
        const x=s*(w+15+5*i), y=i%2 ? 9 : -9, z=(i-1.5)*17;
        for(const k of [-1,1]){
          box(x,y+k*2.6,z,10,.65,15,shell);
          box(x,y+k*2.22,z,10.1,.085,15.1,frost);
          for(const j of [-1,1])box(x+k*5,y,z+j*6,.48,5.3,.58,shell).rotation.z=k*.22;
        }
      }
    }
  }
  for(const r of [.49,.58,.64,.92]){
    const ring=new THREE.Mesh(new THREE.TorusGeometry(w*r,r===.58?.088:.025,8,96),r===.92?trim:frost);
    ring.position.y=h+.1;ring.rotation.x=Math.PI/2;g.add(ring);
  }
  return mergeStatic(g);
}
