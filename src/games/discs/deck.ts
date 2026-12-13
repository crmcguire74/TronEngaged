import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * A fan puts a vertex of every triangle directly below the headset at spawn.
 * The whole cap can streak across the near plane at once on some renderers.
 * Span the deck in parallel strips instead, matching the sides at the rim.
 */
export function deckFace(radius:number, sides:number) {
  const g = new THREE.CircleGeometry(radius, sides, Math.PI/2 + Math.PI/sides);
  const indices:number[] = [];
  for (let i=1; i<sides/2; i++) {
    const right = sides + 1 - i;
    indices.push(i,i+1,right, right,i+1,right-1);
  }
  g.setIndex(indices);
  return g.rotateX(-Math.PI/2);
}

export function deckTier(top:number, bottom:number, height:number, sides:number) {
  const wall = new THREE.CylinderGeometry(top,bottom,height,sides,1,true,Math.PI/sides);
  const lid = deckFace(top,sides).translate(0,height/2,0);
  const base = deckFace(bottom,sides).rotateX(Math.PI).translate(0,-height/2,0);
  const merged = mergeGeometries([wall,lid,base]);
  wall.dispose(); lid.dispose(); base.dispose();
  return merged;
}
