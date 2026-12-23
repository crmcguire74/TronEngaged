import * as THREE from 'three';
import { mergeStatic } from '../../engine/merge';
import { kitFinish } from './streetKit';
import { MONOLITH, type Monoliths } from './monoliths';

const STUMP = 9;
/** 🗿 One draw set per tower: a rooted stump and the shaft that snaps off it, plus the lit strip where it will land. */
export function monolithView(ms: Monoliths, world: THREE.Object3D, accent: number, rival: number) {
  const H = MONOLITH.height, W = MONOLITH.width;
  const views = ms.list.map((m) => {
    const F = kitFinish(m.side ? rival : accent, 0xff7a2a, 1.5), root = new THREE.Group(), pivot = new THREE.Group(), shaft = new THREE.Group(), stump = new THREE.Group();
    const box = (to: THREE.Group, mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); b.position.set(x, y, z); to.add(b); };
    // a tapering slab with a lit seam up each face and a crown of light
    for (let k = 0; k < 5; k++) { const w = W * (1 - k * 0.09), y = (k + 0.5) * H / 5; box(shaft, k % 2 ? F.Dark : F.Body, 0, y, 0, w, H / 5 - 0.1, w * 0.72); box(shaft, F.Light, 0, y, w * 0.36 + 0.02, 0.13, H / 5 - 0.5, 0.05); box(shaft, F.Light, 0, y, -w * 0.36 - 0.02, 0.13, H / 5 - 0.5, 0.05); box(shaft, F.Light, 0, (k + 1) * H / 5 - 0.05, 0, w * 0.94, 0.07, w * 0.68); }
    box(shaft, F.Hot, 0, H + 0.1, 0, W * 0.6, 0.18, W * 0.44); mergeStatic(shaft); pivot.add(shaft);
    box(stump, F.Body, 0, -STUMP / 2 - 0.1, 0, W * 1.25, STUMP, W * 0.95); box(stump, F.Hot, 0, -0.02, 0, W * 1.05, 0.1, W * 0.8); for (const s of [-1, 1]) box(stump, F.Light, s * W * 0.64, -STUMP / 2, 0, 0.06, STUMP - 1, 0.12); mergeStatic(stump);
    root.add(stump, pivot); root.position.set(m.x, m.y, m.z); world.add(root);
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uT: { value: 0 }, uK: { value: 0 }, uC: { value: new THREE.Color(m.side ? rival : 0xff3a1e) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 vUv; uniform float uT, uK; uniform vec3 uC; void main(){ float e = smoothstep(.42, .5, abs(vUv.x - .5)), c = step(.5, fract((vUv.y + abs(vUv.x - .5) * .22) * 7. - uT * 1.6)), f = step(vUv.y, uK); gl_FragColor = vec4(uC * (e * 1.6 + c * .35 + f * .5), 1.); }' });
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(MONOLITH.crush * 2, H).rotateX(-Math.PI / 2).translate(0, 0.09, -H / 2), mat); strip.renderOrder = 5; strip.visible = false; root.add(strip);
    return { root, pivot, strip, mat, F };
  });
  const axis = new THREE.Vector3();
  return (time: number) => ms.list.forEach((m, i) => {
    const { pivot, strip, mat } = views[i], yaw = Math.atan2(-m.dx, -m.dz); strip.rotation.y = yaw;
    strip.visible = m.state === 'lean' || m.state === 'fall'; mat.uniforms.uT.value = time; mat.uniforms.uK.value = m.state === 'lean' ? m.t / MONOLITH.warn : 1;
    const u = m.state === 'fall' ? (m.t / MONOLITH.fall) ** 2.4 : m.state === 'down' ? 1 : 0, sway = m.state === 'lean' ? Math.sin(m.t * 31) * 0.012 + 0.09 * (m.t / MONOLITH.warn) : 0;
    pivot.setRotationFromAxisAngle(axis.set(m.dz, 0, -m.dx), u * Math.PI * 0.497 + sway);
    pivot.visible = m.state !== 'gone' && !(m.state === 'down' && m.t > MONOLITH.lie * 0.6 && Math.sin(m.t * 60) > 0); pivot.scale.y = m.state === 'rise' ? Math.max(0.01, m.t / MONOLITH.rise) : 1;
  });
}
