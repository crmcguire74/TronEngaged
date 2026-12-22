import * as THREE from 'three';
import { Rng } from '../../engine/math';
import { hardlight } from '../../engine/env';
import { BLOCK, STREET_HALF, type ArenaDef } from './arena';

const cyan = 0x35eaff, pearl = 0xd3faff, amber = 0xff9430;
const graphite = 0x152439, steel = 0x34465f, glass = 0x071427;

function sign(text: string, index: number) {
  const sheet = document.createElement('canvas');
  sheet.width = 768; sheet.height = 128;
  const c = sheet.getContext('2d')!;
  c.fillStyle = '#041421'; c.fillRect(0, 0, 768, 128);
  c.fillStyle = '#61eeff'; c.fillRect(0, 0, 132, 128);
  c.fillStyle = '#062435'; c.font = 'bold 76px monospace';
  c.fillText(String(index + 1).padStart(2, '0'), 19, 91);
  c.fillStyle = '#f2fdff'; c.font = 'bold 54px sans-serif'; c.textAlign = 'center';
  c.fillText(text.toUpperCase(), 450, 84, 572);
  const map = new THREE.CanvasTexture(sheet);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(10.8, 1.8), new THREE.MeshBasicMaterial({ map }));
}

/** Build the city from the simulation's street plan. Static architecture takes
 * two instanced draws, including the skyline, direction strips and lit windows. */
export function cityStreet(arena: ArenaDef, seed: number, gates: THREE.Object3D[], timed: THREE.ShaderMaterial[]) {
  const group = new THREE.Group(), districts = arena.districts!, rng = new Rng(seed);
  const solid = new THREE.MeshStandardMaterial({ metalness: .66, roughness: .29 });
  const light = new THREE.MeshBasicMaterial();
  const batches = new Map<THREE.Material, { matrix: THREE.Matrix4; color: THREE.Color }[]>();
  const transform = new THREE.Object3D();
  function box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, lit = false, yaw = 0, roll = 0) {
    const mat = lit ? light : solid;
    if (!batches.has(mat)) batches.set(mat, []);
    transform.position.set(x, y, z); transform.rotation.set(0, yaw, roll);
    transform.scale.set(w, h, d); transform.updateMatrix();
    batches.get(mat)!.push({ matrix: transform.matrix.clone(), color: new THREE.Color(color).multiplyScalar(lit ? 1.65 : 1) });
  }

  for (const [index, b] of arena.barriers.entries()) {
    if (!b.street) continue;
    const { x, y, z, hx, hy, hz } = b;
    if (b.street === 'gate') {
      const field = hardlight(0xff6125, .68, 1.5, .025, { body: .18 });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * hx, 2 * hy), field);
      m.position.set(x, y, z); group.add(m); gates[index] = m; timed.push(field);
      continue;
    }
    if (b.street === 'tower' && hz === BLOCK / 2) continue;
    const accent = b.street === 'cover' ? amber : cyan;
    box(x, y, z, 2*hx, 2*hy, 2*hz, graphite);
    if (hy < .5) {
      box(x,2*hy,z,2*hx+.1,.08,2*hz+.08,cyan,true);
      for (let n=-3;n<=3;n++) box(x+n*.7,hy,z,.24,.12,2*hz+.04,cyan,true,0,.65);
      continue;
    }
    for (const s of [-1, 1]) {
      box(x+s*(hx-.14), y, z, .22, 2*hy, 2*hz+.05, steel);
      box(x+s*(hx-.14), y, z, .042, 2*hy, 2*hz+.08, accent, true);
    }
    for (const h of [.18, 2*hy-.26]) {
      box(x, h, z, 2*hx+.12, .26, 2*hz+.12, glass);
      box(x, h, z, 2*hx+.15, .055, 2*hz+.15, accent, true);
    }
    // Inset glass bays and backlit fins break up the street-level silhouettes.
    if (b.street === 'cover' || b.street === 'divider') {
      for (const s of [-1, 1]) {
        box(x, y, z+s*(hz+.03), 2*hx-.65, 2*hy-1.1, .14, glass);
        box(x+s*(hx+.025), y, z, .15, 2*hy-1.1, 2*hz-.7, steel);
        for (let n = 0; n < 4; n++) {
          box(x+s*(hx+.12), 1+n*.32, z, .055, .09, 2*hz-.8, glass);
          box(x+s*(hx-.74-n*.21), y, z+hz+.12, .06, 2*hy-1.25, .13, n === 0 ? accent : steel, n === 0);
        }
      }
    }
    if (b.street === 'divider') {
      // An illuminated interchange roundel marks the point where the street forks.
      for (let k = 0; k < 36; k++) {
        const a = k * Math.PI / 18;
        const r = k % 9 === 0 ? 2.24 : 2.1;
        box(x+Math.sin(a)*r, hy+Math.cos(a)*r, z+hz+.16, .16, .16, .08, k%9 ? pearl : amber, true);
      }
      box(x, hy, z+hz+.14, .08, hy*.8, .05, cyan, true);
      for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
        for (const dir of [-1, 1]) {
          box(x+s*(1.5+k*.75), 1.9+dir*.28, z+hz+.15, .12, .84, .06, cyan, true, 0, dir*s*.73);
        }
      }
    }
  }

  for (const [i, district] of districts.entries()) {
    const { z,zone } = district;
    const accent = zone==='hangar' ? cyan : zone==='market' ? 0xf858ad : amber;
    // The skyline opens onto a launch apron, a silk-lit bazaar or a ribbed rail tunnel.
    if (zone==='hangar') {
      for (const s of [-1,1]) {
        for(let j=-3;j<=4;j++) {
          box(7*s,.035,z+j*4,2.8,.025,.13,pearl,true);
          box(17*s,6,z+j*4,1.8,.24,.32,cyan,true);
        }
        box(6*s,.023,z+2,.12,.02,32,cyan,true);
        box(16*s,15,z+1,6,.65,32,steel,false,0,.28*s);
        box(13.1*s,14.17,z+1,.09,.11,32,cyan,true);
      }
    } else if (zone==='market') {
      for(let j=0;j<7;j++) {
        const dz=z-10+j*4.6;
        for(const s of [-1,1]) {
          const h=8.8+Math.sin(j*1.7+s);
          box(11*s,h,dz,16,.18,3.65,j%2?0x60204a:0x342563,false,0,s*.21);
          box(3.2*s,h-1.6,dz,.1,.13,3.7,accent,true);
          box(15*s,5.5,dz,1.2,3,.25,glass);
          box(15*s,5.5,dz+.14,.27,2.55,.04,j%2?amber:accent,true);
        }
      }
    } else {
      box(0,12,z+3,39,.6,36,glass);
      for(let j=-3;j<=5;j++) {
        for(const s of [-1,1]) {
          box(15*s,8.8,z+j*4,9.6,.6,.54,steel,false,0,-s*.63);
          box(15*s,8.5,z+j*4,9.6,.08,.55,accent,true,0,-s*.63);
          box(s*3,.025,z+3+j*4,.11,.015,4,amber,true);
        }
        box(0,11.45,z+j*4,23,.16,.34,pearl,true);
      }
    }
    // Transit bridge, fascia and station name above the crossing.
    box(0, 8.1, z-15, 40, 2.4, 4, graphite);
    box(0, 7.2, z-15, 40, .09, 4.1, accent, true);
    box(0, 9.5, z-15, 40, .17, 3.5, steel);
    for (let k = -8; k <= 8; k++) {
      if (Math.abs(k) < 3) continue;
      box(k*2.1, 8.28, z-12.96, 1.8, .83, .13, glass);
      box(k*2.1, 8.28, z-12.87, 1.65, .17, .05, pearl, true);
    }
    const banner = sign(district.name, i); banner.position.set(0, 8.25, z-12.94); group.add(banner);
    for (const s of [-1, 1]) {
      // Recessed shops, glass tower shafts, offset crowns and aerial lights.
      for (let k = 0; k < 6; k++) {
        const depth = BLOCK/6, bz = z + (k-2.5)*depth, height = rng.range(21, 68);
        const face = s * STREET_HALF;
        box(face+s*5, height/2, bz, 10, height, depth, k%2 ? glass : graphite);
        box(face+s*5, height+2, bz, 7, 4, depth*.75, steel);
        box(face+s*2, height*.5, bz-depth*.43, 4.4, height, .6, steel);
        box(face-s*.23, height*.5, bz-depth*.43, .06, height*.94, .08, k%3 ? accent : pearl, true);
        box(face-s*.12, 4.4, bz, .38, .55, depth, steel);
        box(face-s*.34, 4.38, bz, .07, .08, depth, accent, true);
        for (let h = 6; h < height; h+=2.3) {
          if (rng.range(0,1) < .5) box(face-s*.05, h, bz+rng.range(-1,1), .12, .12, rng.range(.6,3.8), rng.range(0,1) < .35 ? amber : pearl, true);
        }
        const inset = face-s*.05;
        box(inset, 2.05, bz, .12, 3.6, depth*.72, steel);
        box(inset-s*.09, 2.05, bz, .14, 3.1, depth*.68, glass);
        box(inset-s*.2, .22, bz, .24, .08, depth*.8, accent, true);
        for (let rib = -2; rib <= 2; rib++) {
          box(inset-s*.2, 1.95, bz+rib*1.1, .16, 3.3, .055, steel);
          box(inset-s*.1, 5.27, bz+rib*1.1, .18, .12, .74, pearl, true);
        }
        const far = rng.range(48, 105);
        box(s*rng.range(35,55), far/2, bz, 13, far, 8, steel);
      }
      // The cyan lanes split around each transit hall. Arrowheads always point down the route.
      for (let k = 0; k < 2; k++) box(s*(14.3+k*.26), .017, z, .055, .02, BLOCK, accent, true);
      for (const dz of [22, 16, 10, -9, -13]) {
        box(s*.46, .023, z+dz, .13, .02, 1.3, cyan, true, s*.82);
      }
      if (i === districts.length-1) continue;
      const lane = s*10;
      box(lane, .026, z-26, .085, .02, 14, cyan, true);
      for (const end of [-1, 1]) {
        box(lane/2, .026, z-26+end*9, .088, .02, Math.hypot(lane,4), cyan, true, -s*end*Math.atan2(10,4));
      }
      for (const dz of [-21,-28,-32]) for (const flank of [-1,1])
        box(lane+flank*.4, .035, z+dz, .13, .024, 1.12, pearl, true, flank*.84);
    }
  }
  const cube = new THREE.BoxGeometry();
  for (const [mat, pieces] of batches) {
    const mesh = new THREE.InstancedMesh(cube, mat, pieces.length);
    pieces.forEach(({ matrix, color }, i) => { mesh.setMatrixAt(i, matrix); mesh.setColorAt(i, color); });
    group.add(mesh);
  }
  return group;
}
