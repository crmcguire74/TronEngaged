import * as THREE from 'three';

/** Loft a closed shell through chamfered cross sections ordered from tail to nose.
 * Repeat vertices between facets to keep the bevels crisp under travelling lights. */
type Section = [z:number, x:number, y:number, halfWidth:number, halfHeight:number];
export function fairing(...sections: Section[]) {
  const corners = [[1,.5],[.68,1],[-.68,1],[-1,.5],[-1,-.5],[-.68,-1],[.68,-1],[1,-.5]];
  const rings = sections.map(([z,x,y,w,h])=>corners.map(([u,v])=>[x+w*u,y+h*v,z]));
  const vertices:number[] = [], uv:number[] = [];
  const tri = (a:number[],b:number[],c:number[]) => {
    vertices.push(...a,...b,...c);
    uv.push(0,0,1,0,0,1);
  };
  for (let i=0;i<8;i++) {
    const j=(i+1)%8;
    for (let k=1;k<rings.length;k++) {
      const a=rings[k-1],b=rings[k];
      tri(a[i],a[j],b[i]);
      tri(b[i],a[j],b[j]);
    }
    for (const k of [0,rings.length-1]) {
      const [z,x,y]=sections[k];
      tri([x,y,z],rings[k][k?i:j],rings[k][k?j:i]);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(Array.from({length:vertices.length/3},(_,i)=>i));
  geo.computeVertexNormals();
  return geo;
}
