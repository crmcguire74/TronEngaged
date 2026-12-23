import * as THREE from 'three';
import { TONE } from '../../engine/env';
import { mergeStatic } from '../../engine/merge';
import { SEEKER_ARM, WIPE_WARN, GATE_R, type GridHazards } from './gridHazards';

const VERT = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }';
const additive = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending } as const;
/** Each pair of gates shares a colour, so a rider can see where one leads. */
const PAIR = [0xff58d8, 0xffc23a];

/** Gates, hunting mines and the clearing pulse. Returns the per-frame update. */
export function gridHazardView(h: GridHazards, world: THREE.Group, half: number) {
  const gates = h.gates.map((g, i) => {
    const col = PAIR[i >> 1], root = new THREE.Group(), frame = new THREE.Group();
    const dark = new THREE.MeshStandardMaterial({ color: 0x080b12, metalness: 0.88, roughness: 0.24, envMapIntensity: 1.4 }), lit = new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(1.8) });
    // four swept horns around a floor ring: open from every side, because riders arrive on either axis
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + Math.PI / 4, R = GATE_R * 1.75;
      const arc = new THREE.CatmullRomCurve3([[R, 0], [R * 1.1, 2.2], [R * 0.86, 4.4], [R * 0.42, 5.7]].map(([r, y]) => new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)));
      frame.add(new THREE.Mesh(new THREE.TubeGeometry(arc, 14, 0.24, 6), dark));
      const inner = new THREE.CatmullRomCurve3(arc.points.map((p) => new THREE.Vector3(p.x * 0.94, p.y, p.z * 0.94))); frame.add(new THREE.Mesh(new THREE.TubeGeometry(inner, 14, 0.055, 5), lit));
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(GATE_R * 1.4, 0.09, 6, 48), lit); ring.rotation.x = Math.PI / 2; ring.position.y = 0.08; frame.add(ring);
    const crown = new THREE.Mesh(new THREE.TorusGeometry(GATE_R * 0.7, 0.07, 6, 36), lit); crown.rotation.x = Math.PI / 2; crown.position.y = 5.75; frame.add(crown);
    root.add(mergeStatic(frame));
    const mat = new THREE.ShaderMaterial({ ...additive, uniforms: { uTime: { value: 0 }, uFlash: { value: 0 }, uOn: { value: 1 }, uCol: { value: new THREE.Color(col) } }, vertexShader: VERT,
      fragmentShader: `varying vec2 vUv; uniform float uTime,uFlash,uOn; uniform vec3 uCol; void main(){
        float tw=vUv.x*6.2832*3.+vUv.y*7.-uTime*3.2; float s=pow(.5+.5*sin(tw),5.)+.6*pow(.5+.5*sin(tw*1.7+uTime*1.3),7.);
        float a=(.07+s*.42)*pow(1.-vUv.y,.8)+uFlash*.8; gl_FragColor=vec4(uCol*(1.+uFlash*2.),a*uOn); ${TONE} }` });
    const core = new THREE.Mesh(new THREE.CylinderGeometry(GATE_R * 0.7, GATE_R * 1.3, 5.6, 28, 1, true), mat); core.position.y = 2.85; root.add(core);
    root.position.set(g.x, 0, g.z); world.add(root); return { root, mat };
  });

  const dark = new THREE.MeshStandardMaterial({ color: 0x0b0708, metalness: 0.9, roughness: 0.2, envMapIntensity: 1.5 }), hot = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff3a1e).multiplyScalar(2) });
  const mine = new THREE.Group(); mine.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.62), dark));
  for (let k = 0; k < 3; k++) { const a = k * Math.PI * 2 / 3, fin = new THREE.Mesh(new THREE.ConeGeometry(0.2, 1.5, 4), dark); fin.position.set(Math.cos(a) * 0.8, 0, Math.sin(a) * 0.8); fin.rotation.set(0, -a, -Math.PI / 2, 'YXZ'); mine.add(fin); }
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.06, 6, 30), hot); band.rotation.x = Math.PI / 2; mine.add(band, new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), hot));
  const proto = mergeStatic(mine), pool = !h.hunts ? [] : [0, 1, 2, 3].map((k) => { const g = new THREE.Group(); g.add(k ? proto.clone() : proto); g.visible = false; world.add(g); return g; });
  const markMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff3a1e).multiplyScalar(1.4), ...additive, opacity: 0.8 }), marks = pool.map(() => { const m = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.72, 36), markMat); m.rotation.x = -Math.PI / 2; m.position.y = 0.07; m.visible = false; world.add(m); return m; });

  // the pulse: a counting grid of light on the floor, then a wave from the centre outward
  const wipeMat = new THREE.ShaderMaterial({ ...additive, uniforms: { uWarn: { value: 0 }, uWave: { value: 2 }, uTime: { value: 0 }, uHalf: { value: half } }, vertexShader: VERT,
    fragmentShader: `varying vec2 vUv; uniform float uWarn,uWave,uTime,uHalf; void main(){ vec2 p=(vUv-.5)*2.; float d=max(abs(p.x),abs(p.y));
      vec2 g=abs(fract(p*uHalf/8.)-.5); float cell=smoothstep(.42,.5,max(g.x,g.y));
      float front=smoothstep(.0,.05,uWarn-(1.-d))*uWarn; float w=exp(-pow((d-uWave)*13.,2.));
      vec3 c=vec3(1.,.55,.12)*front*(.10+cell*.55)*(.7+.3*sin(uTime*16.))+vec3(.8,.95,1.)*w*(1.4+cell); gl_FragColor=vec4(c,max(front*.7,w)); ${TONE} }` });
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, half * 2), wipeMat); sheet.rotation.x = -Math.PI / 2; sheet.position.y = 0.05; sheet.renderOrder = 2; sheet.visible = false; if (h.wipes) world.add(sheet);

  return {
    wave() { wipeMat.uniforms.uWave.value = 0; },
    update(t: number, dt: number, alpha: number) {
      gates.forEach((v, i) => { const u = v.mat.uniforms; u.uTime.value = t; u.uFlash.value = h.gates[i].flash; u.uOn.value = h.usable(i) ? 1 : 0.06; });
      pool.forEach((g, k) => {
        const m = h.seekers[k]; g.visible = !!m && (m.arm <= 0 || Math.sin(t * 24) > 0); marks[k].visible = !!m && m.arm > 0; if (!m) return;
        const x = m.px + (m.x - m.px) * alpha, z = m.pz + (m.z - m.pz) * alpha, rise = 1 - Math.max(0, m.arm) / SEEKER_ARM;
        g.position.set(x, 0.3 + 0.8 * rise + 0.12 * Math.sin(t * 5 + k), z); g.rotation.set(0.25, t * 7 + k, 0); marks[k].position.set(x, 0.07, z); marks[k].scale.setScalar(1 + 2.4 * (1 - rise));
      });
      if (!h.wipes) return; const left = h.untilWipe(), u = wipeMat.uniforms; u.uTime.value = t; u.uWave.value += dt * 1.9;
      u.uWarn.value = left < WIPE_WARN ? 1 - left / WIPE_WARN : 0; sheet.visible = u.uWarn.value > 0 || u.uWave.value < 1.4;
    },
  };
}
