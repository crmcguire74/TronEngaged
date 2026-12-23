import * as THREE from 'three';
import { TONE, type Theme } from './env';
import { fairing } from './fairing';
import { mergeStatic } from './merge';
import { inFeature, type Track } from '../games/cycles/track';

/** A parallax layer between the playfield and the panorama. Each tower and
 * its stepped crown share one batch. Fade window detail before it aliases. */
export function district(radius:number, th:Theme, seed:number, compact:boolean) {
  const form=th.form ?? {sides:4,taper:.84,glass:1};
  const count=compact ? 32 : 56;
  const mat=new THREE.ShaderMaterial({
    uniforms:{uTime:{value:0},glass:{value:form.glass},ink:{value:new THREE.Color(th.accent)},rim:{value:new THREE.Color(th.accent2)}},
    vertexShader:`varying vec2 face; varying float key, side, turned;
      void main(){
        face=uv; side=abs(normal.z); turned=.5+.5*dot(normalize(normal.xz+1e-4),vec2(.6,.8));
        key=fract(float(gl_InstanceID)*.618034);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`varying vec2 face; varying float key,side,turned;
      uniform vec3 ink,rim; uniform float uTime,glass;
      void main(){
        vec2 grid=face*vec2(13.,104.);
        vec2 cell=floor(grid);
        float random=fract(52.982*fract(dot(cell,vec2(.06711,.005838))+key));
        float edge=min(face.x,1.-face.x);
        float aa=max(fwidth(face.x),.002);
        float spine=1.-smoothstep(.012,.012+aa,abs(edge-.09));
        float band=smoothstep(.92,.99,face.y);
        float detail=1.-smoothstep(.38,1.4,fwidth(grid.y));
        float pane=step(.25,fract(grid.x))*step(.66,fract(grid.y))*step(.86-.3*step(.82,fract(key*7.3+floor(face.y*9.)*.37)),random);
        vec3 signal=mix(ink,rim,step(.75,key));
        float pulse=1.-smoothstep(.0,.075,abs(fract(face.y+key-uTime*.09)-.5));
        // planes catch the sky unevenly, so a tower reads as a solid rather than a lit card
        vec3 col=mix(vec3(.004,.006,.012),vec3(.02,.03,.044)+signal*.05,turned*turned*(.35+.65*face.y));
        col+=signal*(spine*(.2+pulse*.9)+band*.16+detail*pane*.62*glass*(.35+.65*random));
        col+=mix(vec3(.03,.05,.075),signal,.3)*.42*pow(1.-face.y,3.);
        gl_FragColor=vec4(col,1.);
        ${TONE}
      }`
  });
  const mesh=new THREE.InstancedMesh(towerForm(form.sides,form.taper),mat,count*2);
  const pose=new THREE.Object3D();
  for(let i=0;i<count;i++){
    const a=(i+.5)*Math.PI*2/count+seed*.073;
    const r=radius*(1.04+(i%4)*.074);
    const h=radius*(.33+.46*Math.pow(.5+.5*Math.sin(17*i+seed),3));
    const w=radius*(.036+.042*(i%5)/4);
    pose.rotation.y=a;
    for(let k=0;k<2;k++){
      pose.position.set(Math.sin(a)*r,h*(k ? .57:.28)-radius*.17,Math.cos(a)*r);
      pose.scale.set(w*(k ? .56:1),h*(k ? .32:.78),w*(k ? .58:1.28));
      pose.updateMatrix();
      mesh.setMatrixAt(i*2+k,pose.matrix);
    }
  }
  return mesh;
}

/** A unit prism with flat faces and its own 0..1 UVs on every face; `taper` is the width left at the top. */
function towerForm(sides:number,taper:number) {
  const g=new THREE.CylinderGeometry(.62*taper,.62,1,sides,1).toNonIndexed();
  g.rotateY(Math.PI/sides);
  g.computeVertexNormals();
  const uv=g.attributes.uv, n=sides*6;
  // the side wall comes first: six vertices a face
  for(let i=0;i<n;i++) { const at=uv.getX(i)*sides-Math.floor(i/6); uv.setX(i,at); }
  for(let i=n;i<uv.count;i++) uv.setXY(i,.5,.95);
  return g;
}

function foundry(color:number) {
  const group=new THREE.Group();
  const shell=new THREE.MeshStandardMaterial({color:0x24364b,metalness:.76,roughness:.29});
  const light=new THREE.MeshBasicMaterial({color:new THREE.Color(color).multiplyScalar(1.65)});
  function mount(g:THREE.BufferGeometry,x:number,y:number,z:number,lit=false) {
    const m=new THREE.Mesh(g,lit?light:shell);
    m.position.set(x,y,z); group.add(m); return m;
  }
  return {group,mount};
}

/** Opposing suspended rotors, clear of the ricochet planes. Leave the sight
 * line through their open centres free for the opposing team's markers. */
export function discRotors(radius:number, color:number) {
  const {group,mount}=foundry(color);
  for(const s of [-1,1]){
    const z=s*1.28;
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6;
      const x=Math.sin(a), y=Math.cos(a);
      mount(new THREE.BoxGeometry(.133,.095,.124),x*.414,.16+y*.414,z).rotation.z=-a;
      mount(new THREE.BoxGeometry(.116,.012,.012),x*.409,.16+y*.409,z-s*.064,true).rotation.z=-a;
      if(i%3===0) mount(new THREE.BoxGeometry(.042,.35,.08),x*.62,.16+y*.62,z).rotation.z=-a;
    }
    for(const [r,w,lit] of [[.35,.014,false],[.334,.003,true],[.488,.004,true]] as const)
      mount(new THREE.TorusGeometry(r,w,5,72),0,.16,z,lit);
  }
  mergeStatic(group);
  group.scale.setScalar(radius);
  return group;
}

/** Four banks of raked fins stand behind the square collision fence. */
export function arenaFins(half:number,color:number) {
  const {group,mount}=foundry(color);
  for(let wall=0;wall<4;wall++){
    const angle=wall*Math.PI/2;
    for(let i=-5;i<=5;i++){
      const x=i*.18*half, h=half*(.15+.31*Math.pow(i/5,2)+(i===0 ? .21:0));
      const z=half+7;
      const wx=x*Math.cos(angle)+z*Math.sin(angle), wz=z*Math.cos(angle)-x*Math.sin(angle);
      const width=half*.04;
      for(const lit of [false,true]){
        const w=lit ? .065 : width;
        const g=fairing([ -6,0,0,w,2],[h*.64,0,1,w,1.6],[h,0,5,w*.42,.6]);
        const m=mount(g,wx,0,wz,lit);
        m.rotation.set(-Math.PI/2,angle,0,'YXZ');
        if(lit) m.translateX(width*.25).translateY(.15);
      }
    }
  }
  return mergeStatic(group);
}

/** Streamlined paired cantilevers outside the road. Test against every
 * other part of the route so no post stands on a nearby hairpin. */
export function raceSpans(t:Track,color:number) {
  const {group,mount}=foundry(color);
  const half=t.width*.5;
  const spacing=Math.max(55,t.length/24);
  for(let i=Math.round(32/t.step);i<t.n-6;i+=Math.ceil(spacing/t.step)){
    if(inFeature(t,i,'tunnel')||inFeature(t,i,'bridge')||Math.abs(t.curv[i])>.045) continue;
    for(const s of [-1,1]){
      const d=(half+3.4)*s;
      const x=t.x[i]-t.tz[i]*d,z=t.z[i]+t.tx[i]*d;
      let safe=true;
      for(let j=0;j<t.n;j++){
        if((x-t.x[j])**2+(z-t.z[j])**2<(half+2)**2){safe=false;break;}
      }
      if(!safe) continue;
      const y=t.y[i]+t.bank[i]*d;
      const yaw=Math.atan2(-t.tx[i],-t.tz[i]);
      for(const lit of [false,true]){
        const w=lit ? .075:.64;
        const g=fairing([-5,0,0,w,1.1],[3,0,0,w,1.3],[6,-s*1.7,0,w,.87],
          [7,-s*4,0,w*.7,.68],[7.2,-s*(half+2.3),0,w*.34,.3]);
        const m=mount(g,x,y,z,lit);
        m.rotation.set(-Math.PI/2,yaw,0,'YXZ');
        if(lit) m.translateY(.07);
      }
    }
  }
  return mergeStatic(group);
}
