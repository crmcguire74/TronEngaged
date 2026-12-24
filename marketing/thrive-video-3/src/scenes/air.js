// 🌫️ Atmosphere: a soft backlight and drifting dust, so the dark has depth
import * as THREE from 'three';
import {rand} from '../clock.js';

export const glowPlane = ([x, y, z], [w, h], color, k) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w * 2, h * 2), new THREE.ShaderMaterial({transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, uniforms: {c: {value: new THREE.Color(color)}, k: {value: k}},
    vertexShader: 'varying vec2 v; void main(){ v = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec2 v; uniform vec3 c; uniform float k; void main(){ float l = length(v), d = exp(-l * l * 5.5) * smoothstep(1., .75, l); gl_FragColor = vec4(c * k * d, 1.); }'}));
  m.position.set(x, y, z); return m;
};
export const makeAir = ({glow, size, color, k = .3, motes = 200, box = [10, 5, 10], at = [0, 2, 0], tint = 0xffd9a0, scale = 1, seed = 0}) => {
  const group = new THREE.Group(); const g = glow ? glowPlane(glow, size, color, k) : null; if (g) group.add(g);
  const im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({color: new THREE.Color(tint).multiplyScalar(1.1), fog: true}), motes); im.frustumCulled = false; group.add(im);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion();
  const update = (t) => {
    for (let i = 0; i < motes; i++) {
      const f = (j, sp) => (((rand(i, seed + j) + t * sp * (rand(i, seed + j + 9) - .4)) % 1) + 1) % 1 - .5, s = scale * (.0022 + .006 * rand(i, seed + 7) ** 4) * (.55 + .45 * Math.sin(t * 2 + i));
      M.compose(new THREE.Vector3(at[0] + f(1, .012) * box[0], Math.max(.02, at[1] + f(2, .02) * box[1]), at[2] + f(3, .012) * box[2]), q, new THREE.Vector3(s, s, s)); im.setMatrixAt(i, M);
    }
    im.instanceMatrix.needsUpdate = true;
  };
  return {group, update, glow: g};
};
