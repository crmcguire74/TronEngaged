import * as THREE from 'three';
import { TONE } from './env';

/** House lights: seats, lamps and trim. Blue at home, the venue's own colour elsewhere. */
const HOUSE=0x6fb4ff;
import { mergeStatic } from './merge';

/** Two stacked balconies per texture repeat. Seats and overhead lamps stay on
 * an opaque slope, so the entire audience costs a single draw per eye. */
export function grandstand(radius:number, rows:number, color=HOUSE) {
  const tint=new THREE.Color(color).lerp(new THREE.Color(HOUSE),.25);
  const group = new THREE.Group();
  const audience = new THREE.ShaderMaterial({
    side:THREE.BackSide,
    uniforms:{uTime:{value:0},rows:{value:rows},tint:{value:tint}},
    vertexShader:`varying vec2 v;
      void main(){v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 v; uniform float uTime,rows; uniform vec3 tint;
      float hash(vec2 n){vec3 p=fract(n.xyx*vec3(.1031,.103,.0973));p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
      void main(){
        vec2 p=vec2(v.x*32.,v.y*rows);
        vec2 seat=vec2(p.x*22.,fract(p.y)*14.);
        float k=hash(floor(seat));
        vec2 d=fract(seat)-.5;
        float blink=.55+.45*sin(uTime*2.+k*46.+p.x);
        float lights=exp(-25.*dot(d,d))*(.025+k*k*k*blink);
        float h=fract(p.y);
        float stair=step(.96,fract(p.x))*step(.74,fract(seat.y))*.12;
        // the crowd sends a wave round the bowl
        float wave=pow(.5+.5*sin(v.x*18.85-uTime*1.1),14.);
        vec3 col=tint*.045+tint*.68*(lights*(1.+2.2*wave)+stair)*step(.18,h)*step(h,.78);
        vec2 lamp=vec2((fract(p.x*3.)-.5)*.44,h-.887);
        col+=mix(tint,vec3(1.),.4)*.00022/(.00012+dot(lamp,lamp));
        col+=tint*.8*(.004/(.013+abs(h-.12))+.045*h);
        gl_FragColor=vec4(col,1.);
        ${TONE}
      }`
  });
  const trim = new THREE.MeshBasicMaterial({color:tint.clone().lerp(new THREE.Color(0xffffff),.4)});
  const fascia = new THREE.MeshStandardMaterial({color:0x112137,roughness:.28,metalness:.66});
  const step = radius*.18;
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,rows*step,96,1,true),audience);
  wall.position.y=(rows*.5-1.5)*step;
  group.add(wall);
  for(let i=0;i<=rows;i++){
    const y=(i-1.5)*step;
    const lip = new THREE.Mesh(new THREE.CylinderGeometry(radius*.995,radius*.95,step*.15,96,1,true),fascia);
    fascia.side=THREE.DoubleSide;
    lip.position.y=y; group.add(lip);
    const line=new THREE.Mesh(new THREE.TorusGeometry(radius*.951,step*.006,5,128),trim);
    line.rotation.x=Math.PI/2; line.position.y=y-step*.073; group.add(line);
  }
  return {bowl:mergeStatic(group),audience};
}
