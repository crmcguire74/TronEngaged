import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Asset units vary, especially for the imported Identity model. Keep animation and
 * hand transforms on the outer group so drawing a disc never overwrites its fit. */
export function fitDisc(model: THREE.Object3D, diameter = .28): THREE.Group {
  // Measure the disc itself; its light spill reaches further than its rim.
  const spill = model.getObjectByName('DiscHalo'), holder = spill?.parent; spill?.removeFromParent();
  const bounds = new THREE.Box3().setFromObject(model, true);
  if (spill) holder!.add(spill);
  const size = bounds.getSize(new THREE.Vector3());
  const width = Math.max(size.x, size.y, size.z);
  const pivot = new THREE.Group();
  if (width > 0 && Number.isFinite(width)) {
    model.position.sub(bounds.getCenter(new THREE.Vector3()));
    pivot.scale.setScalar(diameter / width);
  }
  pivot.add(model);
  const grip = new THREE.Group();
  grip.add(pivot);
  return grip;
}

export function poseHeldDisc(grip: THREE.Object3D, side: 'left' | 'right', draw: number, spin: number) {
  grip.position.set(side === 'left' ? .025 : -.025, .018, -.135);
  // The disc lies in XZ. Spin about its own normal after turning it edge-on.
  grip.rotation.set(0, spin, Math.PI / 2, 'ZYX');
  grip.scale.setScalar(.25 + .75 * draw);
}

/** 💿 Edge light of each disc you can equip. Kept inside display range so the hue survives without bloom. */
const EDGE: Readonly<Record<string, number>> = { azure: 0x19d8ff, ivory: 0xbfe6ff, crimson: 0xff4a1c, identity: 0x6fe4ff };
export const discEdge = (style: string) => EDGE[style] ?? EDGE.azure;

// Object space: the supplied discs lie in XZ, about .15 m in radius. Everything below reads radius and bearing from there.
const POLAR_V = 'varying vec3 vDisc;\n', POLAR_F = `varying vec3 vDisc;
  float band(float x,float at,float w){ float a=fwidth(x)+1e-5; return 1.-smoothstep(w-a,w+a,abs(x-at)); }
  float spokes(float a,float n,float gap,float r){ float f=abs(fract(a*n)-.5)/n*6.2832*r; float w=fwidth(r)+1e-5; return smoothstep(gap-w,gap+w,.5/n*6.2832*r-f); }\n`;
const place = (s: { vertexShader: string; fragmentShader: string }) => {
  s.vertexShader = POLAR_V + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvDisc = position;');
  s.fragmentShader = POLAR_F + s.fragmentShader;
};

/** ⚙️ Turned graphite: spun-metal sheen, machined grooves, twelve grip panels and a hairline of etched light. */
function machined(edge: THREE.Color): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0x1b2430, metalness: .82, roughness: .36, side: THREE.DoubleSide, envMapIntensity: 1.35 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uEdge = { value: edge };
    place(s);
    s.fragmentShader = 'uniform vec3 uEdge;\n' + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float dR=length(vDisc.xz), dA=atan(vDisc.z,vDisc.x)/6.2832+.5;
        float panel=spokes(dA,12.,.0011,dR), groove=max(band(dR,.0585,.0009),band(dR,.1005,.0009));
        float plate=mod(floor(dA*12.),3.);
        diffuseColor.rgb*=mix(1.,.72+.2*plate,step(.0585,dR)*step(dR,.1005));
        diffuseColor.rgb*=(.3+.7*panel)*(1.-.75*groove);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        // the spun finish: fine rings that fade out before they alias
        roughnessFactor+=.16*sin(dR*5200.)*(1.-smoothstep(.0003,.0009,fwidth(dR)))+.1*(plate-1.);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        // a spun disc throws its highlight as a bow-tie across the face, whatever the arena's lighting does
        vec3 dV=normalize(vViewPosition), dT=normalize(cross(normal,vec3(vDisc.x,0.,vDisc.z)+1e-4));
        float bow=pow(1.-abs(dot(dT,normalize(dV+vec3(.25,.7,.1)))),7.);
        reflectedLight.directSpecular+=(vec3(.10,.13,.17)+uEdge*.10)*bow;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance+=uEdge*(band(dR,.0955,.00045)*step(.4,fract(dA*36.))*.8+pow(1.-abs(dot(normalize(vViewPosition),normal)),3.)*.16);`);
  };
  m.customProgramCacheKey = () => 'disc-machined';
  return m;
}

/** ✨ The light rails: a white-hot filament inside a saturated tube, split into charge segments. */
function filament(edge: THREE.Color, clock: { value: number }): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uEdge = { value: edge }; s.uniforms.uTime = clock;
    place(s);
    s.fragmentShader = 'uniform vec3 uEdge; uniform float uTime;\n' + s.fragmentShader.replace('#include <color_fragment>', `
      float dR=length(vDisc.xz), dA=atan(vDisc.z,vDisc.x)/6.2832+.5;
      float seg=mix(1.,.16+.84*spokes(dA,24.,.0012,dR),step(.05,dR)*step(dR,.125));
      float run=pow(.5+.5*sin(dA*18.85-uTime*3.2),6.);
      float core=max(band(dR,.1425,.0011),band(dR,.0785,.0012));
      vec3 hot=mix(uEdge,vec3(1.),.62);
      diffuseColor.rgb=mix(uEdge*.92,hot*1.25,clamp(core*.7+run*.3,0.,1.))*seg;`);
  };
  m.customProgramCacheKey = () => 'disc-filament';
  return m;
}

/** 🌫️ Light spill around the rim. The headset path has no bloom pass, so the disc carries its own. */
const spillLight = (edge: THREE.Color) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uEdge: { value: edge } },
    vertexShader: 'varying vec2 vP; void main(){ vP=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform vec3 uEdge; varying vec2 vP; void main(){ float r=length(vP); float out_=1.-smoothstep(.146,.205,r), in_=smoothstep(.118,.146,r); gl_FragColor=vec4(uEdge*out_*out_*in_*.5,1.); }' });
let spillGeo: THREE.BufferGeometry | null = null;
function halo(m: THREE.Material): THREE.Mesh {
  if (!spillGeo) { spillGeo = new THREE.RingGeometry(.118, .205, 48, 2).rotateX(-Math.PI / 2); spillGeo.userData.shared = true; }
  const mesh = new THREE.Mesh(spillGeo, m); mesh.name = 'DiscHalo'; mesh.renderOrder = 3; return mesh;
}

export const discClock = { value: 0 };
const finishes = new Map<string, { body: THREE.Material; glow: THREE.Material; spill: THREE.Material }>();
function finish(style: string) {
  let f = finishes.get(style);
  if (!f) { const edge = new THREE.Color(discEdge(style)); f = { body: machined(edge), glow: filament(edge, discClock), spill: spillLight(edge) }; [f.body, f.glow, f.spill].forEach((m) => { m.userData.shared = true; }); finishes.set(style, f); }
  return f;
}

/** 🔨 An open ring forged from a turned profile, for hands with no supplied model to hold. Same frame as the supplied discs. */
export function forgedDisc(style = 'azure', diameter = .28): THREE.Group {
  const { body, glow, spill } = finish(style), turn = (pts: readonly (readonly [number, number])[]) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 56);
  const shell = turn([[.0855, -.006], [.0855, .006], [.09, .0105], [.112, .0125], [.131, .0095], [.137, .005], [.137, -.005], [.131, -.0095], [.112, -.0125], [.09, -.0105], [.0855, -.006]]);
  const rail = turn([[.1365, -.0046], [.1465, -.0024], [.1495, 0], [.1465, .0024], [.1365, .0046]]), inner = turn([[.0858, -.0042], [.0835, 0], [.0858, .0042]]);
  const face = [1, -1].map((s) => { const g = new THREE.RingGeometry(.1165, .1205, 56).rotateX(-Math.PI / 2 * s); return g.translate(0, .0118 * s, 0); });
  const lights = mergeGeometries([rail, inner, ...face])!; [rail, inner, ...face].forEach((g) => g.dispose());
  const g = new THREE.Group(); g.add(new THREE.Mesh(shell, body), new THREE.Mesh(lights, glow), halo(spill)); g.scale.setScalar(diameter / .3);
  const grip = new THREE.Group(); grip.add(g); return grip;
}

/** 🎨 Dress a supplied disc in the machined finish. Its shape is untouched, and every copy shares two materials. */
export function dressDisc(model: THREE.Object3D, style: string): THREE.Object3D {
  if (style === 'identity') {
    // This one arrives fully textured. Its emissive map only needs to stay below clipping.
    model.traverse((o) => { if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) { const m = o.material.clone(); m.emissiveIntensity = .85; m.envMapIntensity = 1.3; m.userData.shared = false; o.material = m; } });
    return model;
  }
  const { body, glow, spill } = finish(style);
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const pick = (m: THREE.Material) => (/Glow|Glass/.test(m.name) ? glow : body);
    o.material = Array.isArray(o.material) ? o.material.map(pick) : pick(o.material);
  });
  const wrap = new THREE.Group(); wrap.add(model, halo(spill)); return wrap;
}
