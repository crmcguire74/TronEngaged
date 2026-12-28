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

export type FinStyle = 'fins'|'arches'|'crystals'|'pipes'|'ribs'|'battlements';
/** What stands behind the walls at each venue, so no two regions share a boundary. */
export const FINS:Partial<Record<string,FinStyle>>={
  foundry:'pipes',glacier:'crystals',abyss:'ribs',helios:'arches',dominion:'battlements',horizon:'crystals',
  tempest:'fins',orbit:'arches',rift:'crystals',sundown:'ribs',spire:'pipes',vault:'battlements',umbra:'ribs',aurora:'arches',
  monsoon:'battlements',canopy:'ribs',chrono:'pipes',carnival:'arches',
};

/** Four banks of structure behind the square collision fence. */
export function arenaFins(half:number,color:number,style:FinStyle='fins') {
  const {group,mount}=foundry(color);
  for(let wall=0;wall<4;wall++){
    const angle=wall*Math.PI/2, c=Math.cos(angle), s=Math.sin(angle);
    // along the wall, height, and distance out from the fence
    const put=(g:THREE.BufferGeometry,x:number,y:number,out:number,lit=false)=>{
      const z=half+out, m=mount(g,x*c+z*s,y,z*c-x*s,lit);
      m.rotation.set(0,angle,0,'YXZ'); return m;
    };
    for(let i=-5;i<=5;i++){
      const x=i*.18*half, h=half*(.15+.31*Math.pow(i/5,2)+(i===0 ? .21:0)), width=half*.04, odd=i&1;
      if(style==='fins') for(const lit of [false,true]){
        const w=lit ? .065 : width;
        const g=fairing([ -6,0,0,w,2],[h*.64,0,1,w,1.6],[h,0,5,w*.42,.6]);
        const m=mount(g,x*c+(half+7)*s,0,(half+7)*c-x*s,lit);
        m.rotation.set(-Math.PI/2,angle,0,'YXZ');
        if(lit) m.translateX(width*.25).translateY(.15);
      }
      else if(style==='arches') {
        // overlapping hoops, tall and short by turns
        const r=half*(odd ? .13:.19);
        put(new THREE.TorusGeometry(r,half*.013,8,40,Math.PI),x,odd ? 0:h*.25,7+odd*2.5);
        put(new THREE.TorusGeometry(r*.93,half*.0035,5,40,Math.PI),x,odd ? 0:h*.25,6.1+odd*2.5,true);
        if(!odd) for(const e of [-1,1]) put(new THREE.BoxGeometry(half*.03,h*.25+6,half*.03),x+e*r,h*.125-3,7);
      }
      else if(style==='crystals') for(let k=0;k<3;k++){
        const tall=h*(k===1 ? 1.25:.62+.13*k), lean=(k-1)*.3+(odd ? .07:-.07), px=x+(k-1)*half*.045;
        put(new THREE.CylinderGeometry(half*.004,half*(k===1 ? .036:.024),tall,5),px-Math.sin(lean)*tall*.5,tall*.46,9+k*.8).rotateZ(lean);
        put(new THREE.CylinderGeometry(half*.0008,half*.0034,tall*.98,4),px-Math.sin(lean)*tall*.5,tall*.47,9+k*.8-half*.02,true).rotateZ(lean);
      }
      else if(style==='pipes') for(let k=-2;k<=2;k++){
        const tall=h*(1.1-.17*Math.abs(k)), px=x+k*half*.03, r=half*.0125;
        put(new THREE.CylinderGeometry(r,r,tall+6,12),px,tall/2-3,8.5);
        put(new THREE.CylinderGeometry(r*1.35,r*1.35,half*.012,12),px,tall*.84,8.5);
        put(new THREE.TorusGeometry(r*1.05,half*.0024,5,14),px,tall,8.5,true).rotateX(Math.PI/2);
        if(!k) put(new THREE.BoxGeometry(half*.15,half*.012,half*.02),x,tall*.42,8.5);
      }
      else if(style==='ribs') for(const lit of [false,true]){
        // a tide of tapering ribs that curl back over the stands
        const lean=lit ? half*.018:0, r=lit ? half*.0028:half*.014, tall=h*1.3;
        const path=new THREE.CatmullRomCurve3([[0,-6,3],[0,tall*.4,0],[0,tall*.78,3],[0,tall,half*.12]].map(([px,py,pz])=>new THREE.Vector3(px,py,pz-lean)));
        const g=new THREE.TubeGeometry(path,16,r,6), p=g.attributes.position;
        for(let v=0;v<p.count;v++){ const ring=Math.floor(v/7)/16, at=path.getPointAt(ring), k=1.25-ring; p.setXYZ(v,(p.getX(v)-at.x)*k+at.x,(p.getY(v)-at.y)*k+at.y,(p.getZ(v)-at.z)*k+at.z); }
        put(g,x,0,9,lit);
      }
      else {
        // stepped towers with a lit slot and a crenellated crown
        const w=half*(odd ? .05:.078);
        put(new THREE.BoxGeometry(w,h+6,half*.05),x,h/2-3,9.5);
        put(new THREE.BoxGeometry(w*1.22,half*.022,half*.064),x,h*.82,9.5);
        for(const e of [-1,0,1]) put(new THREE.BoxGeometry(w*.24,half*.03,half*.05),x+e*w*.38,h+half*.015,9.5);
        put(new THREE.BoxGeometry(w*.09,h*.55,.08),x,h*.42,9.5-half*.026,true);
        put(new THREE.BoxGeometry(w*1.1,half*.004,.08),x,h*.82,9.5-half*.034,true);
      }
    }
  }
  return mergeStatic(group);
}

export type SpanStyle = 'cantilever'|'hoops'|'portals'|'blades'|'vines';
export const SPANS:Partial<Record<string,SpanStyle>>={
  foundry:'portals',glacier:'blades',abyss:'vines',helios:'hoops',dominion:'portals',horizon:'hoops',
  orbit:'hoops',rift:'blades',sundown:'vines',vault:'portals',umbra:'blades',aurora:'vines',
  monsoon:'portals',canopy:'vines',chrono:'hoops',carnival:'hoops',
};

/** Streamlined paired cantilevers outside the road. Test against every
 * other part of the route so no post stands on a nearby hairpin. */
export function raceSpans(t:Track,color:number,style:SpanStyle='cantilever') {
  const {group,mount}=foundry(color);
  const half=t.width*.5;
  const spacing=Math.max(55,t.length/24);
  for(let i=Math.round(32/t.step);i<t.n-6;i+=Math.ceil(spacing/t.step)){
    if(inFeature(t,i,'tunnel')||inFeature(t,i,'bridge')||Math.abs(t.curv[i])>.045) continue;
    const feet:{x:number;y:number;z:number;s:number;yaw:number}[]=[];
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
      if(style==='cantilever') for(const lit of [false,true]){
        const w=lit ? .075:.64;
        const g=fairing([-5,0,0,w,1.1],[3,0,0,w,1.3],[6,-s*1.7,0,w,.87],
          [7,-s*4,0,w*.7,.68],[7.2,-s*(half+2.3),0,w*.34,.3]);
        const m=mount(g,x,y,z,lit);
        m.rotation.set(-Math.PI/2,yaw,0,'YXZ');
        if(lit) m.translateY(.07);
      }
      else if(style==='blades') for(let k=0;k<3;k++){
        // splinters leaning away from the road, taller every other time
        const tall=(9+5*(i&1))*(1-.27*k), lean=-s*(.12+.13*k), px=x-t.tz[i]*s*k*.9, pz=z+t.tx[i]*s*k*.9;
        for(const lit of [false,true]) {
          const m=mount(new THREE.CylinderGeometry(lit ? .01:.06,lit ? .1:.95,tall+5,lit ? 4:5),px,y+tall/2-2.5,pz,lit);
          m.rotation.set(0,yaw,0,'YXZ'); m.rotateZ(-lean); if(lit) m.translateX(s*.62);
        }
      }
      else feet.push({x,y,z,s,yaw});
    }
    if(feet.length<2) continue;
    // these reach right over the road, so they only go up where both sides are clear
    const [a,b]=feet, yaw=a.yaw, mx=(a.x+b.x)/2, mz=(a.z+b.z)/2, reach=half+3.4, low=Math.min(a.y,b.y), top=Math.max(a.y,b.y);
    const at=(g:THREE.BufferGeometry,px:number,py:number,lit=false,pz=0)=>{ const m=mount(g,mx+px*Math.cos(yaw)+pz*Math.sin(yaw),py,mz-px*Math.sin(yaw)+pz*Math.cos(yaw),lit); m.rotation.set(0,yaw,0,'YXZ'); return m; };
    if(style==='hoops') {
      at(new THREE.TorusGeometry(reach,.34,8,56,Math.PI),0,top); at(new THREE.TorusGeometry(reach-.42,.075,5,56,Math.PI),0,top,true);
      at(new THREE.TorusGeometry(reach+1.1,.12,6,56,Math.PI),0,top,false,1.6);
      for(const e of [-1,1]) at(new THREE.BoxGeometry(1.3,top-low+6,1.7),e*reach,(top+low)/2-3);
    } else if(style==='portals') {
      const h=9.5;
      for(const e of [-1,1]) { at(new THREE.BoxGeometry(1.1,h+top-low+5,1.8),e*reach,(top+low+h-5)/2); at(new THREE.BoxGeometry(.09,h*.8,.12),e*(reach-.58),top+h*.48,true); at(new THREE.BoxGeometry(2.6,.5,1.4),e*(reach-1.1),top+h-1.2).rotateZ(e*.75); }
      at(new THREE.BoxGeometry(reach*2+2.4,1.1,2.1),0,top+h+.4); at(new THREE.BoxGeometry(reach*1.86,.1,.14),0,top+h-.22,true); at(new THREE.BoxGeometry(reach*1.2,.28,.14),0,top+h+.45,true,-1.08);
    } else {
      // two stems that lean together and hang light over the lanes
      for(const e of [-1,1]) {
        const path=new THREE.CatmullRomCurve3([[e*reach,low-top-4,0],[e*reach*1.04,5,0],[e*reach*.72,10,0],[e*reach*.2,12.2,0]].map(([px,py,pz])=>new THREE.Vector3(px,py,pz)));
        at(new THREE.TubeGeometry(path,20,.26,7),0,top); at(new THREE.TubeGeometry(path,20,.07,4),0,top-.27,true,-.12);
        for(let k=0;k<4;k++) { const p=path.getPointAt(.52+k*.13), drop=1+(k%2)*.8; at(new THREE.CylinderGeometry(.02,.02,drop,4),p.x,top+p.y-drop/2); at(new THREE.SphereGeometry(.2,8,6),p.x,top+p.y-drop,true); }
      }
    }
  }
  return mergeStatic(group);
}
