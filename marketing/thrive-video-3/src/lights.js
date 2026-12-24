// ✨ Points of light with real lens blur.
// Each light is one quad. Its radius on screen is the circle of confusion for its depth, so racking focus
// turns a sharp spark into a soft disc and back. Optional mirror copy for the polished floor.
import * as THREE from 'three';

const VERT = `attribute vec3 aPos, aCol; attribute vec2 aSP; uniform float uF, uK, uPx, uFlip; uniform vec3 uEye; varying float vZ; varying vec2 vQ; varying vec3 vC; varying float vR; varying vec2 vCat;
  void main(){ vec3 p = aPos; p.y *= uFlip; vec4 v = viewMatrix * vec4(p, 1.); float z = -v.z; vec4 c = projectionMatrix * v;
    float r0 = max(aSP.x * uPx / z, .9), r = sqrt(r0 * r0 + pow(uK * abs(1. / z - 1. / uF), 2.)) + 1.;
    if (uFlip < 0.) r *= 1.25;
    vec2 ndc = c.xy / c.w; vZ = z;
    vR = r; vQ = position.xy; vCat = ndc * .42 * smoothstep(6., 40., r);
    vC = aCol * aSP.y * pow((r0 + .6) / r, 1.25) ; if (uFlip < 0.) vC *= .26 * pow(1. - uEye.y / length(uEye - p), 1.5);
    gl_Position = z < .15 || dot(vC, vec3(1.)) < .0004 ? vec4(2., 2., 2., 1.) : vec4(c.xy + position.xy * r / vec2(960., 540.) * c.w, 0., c.w); }`;
const FRAG = `uniform sampler2D tD; uniform float uNear, uFar, uFlip, uF, uCoc; uniform vec3 uEye, uRow; varying float vZ; varying vec2 vQ;
  float depth(vec2 px){ float d = texture2D(tD, px / vec2(1920., 1080.)).r * 2. - 1.; return 2. * uNear * uFar / (uFar + uNear - d * (uFar - uNear)); } varying vec3 vC; varying float vR; varying vec2 vCat;
  void main(){ vec2 q = gl_FragCoord.xy; float at = vZ; // 🚪 solid things in front hide a light; for the mirror copy, anything nearer than the floor does
    float dy = dot(uRow, vec3(q / vec2(960., 540.) - 1., 1.)), ground = dy < -1e-4 ? -uEye.y / dy : 1e4; if (uFlip < 0.) at = min(vZ, ground);
    float seen = 0.; for (int i = 0; i < 5; i++) { vec2 o = i == 0 ? vec2(0.) : i == 1 ? vec2(1.2, .5) : i == 2 ? vec2(-1.2, -.5) : i == 3 ? vec2(-.5, 1.2) : vec2(.5, -1.2); float d = depth(q + o), solid = step(d, at * .97) * step(.03, abs(d - ground) / d) * (1. - smoothstep(3., 14., uCoc * abs(1. / d - 1. / uF))); seen += (1. - solid) * .2; } // a blurred edge must not cut a sharp one if (seen == 0.) discard;
    float l = length(vQ), e = min(1., 1.6 / vR + .02), a = smoothstep(1., 1. - e, l) * smoothstep(1., 1. - e * 1.5, length(vQ + vCat) - .08);
    float rim = mix(1., .72 + .62 * smoothstep(.55, .98, l), smoothstep(5., 18., vR)); gl_FragColor = vec4(vC * a * rim * seen, 1.); }`;

export const makeLights = (n, {mirror = false} = {}) => {
  const scene = new THREE.Scene(), geo = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(2, 2); geo.index = quad.index; geo.setAttribute('position', quad.attributes.position); geo.instanceCount = n;
  const buf = (k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * k), k); a.setUsage(THREE.DynamicDrawUsage); return a; };
  const pos = buf(3), col = buf(3), sp = buf(2); geo.setAttribute('aPos', pos); geo.setAttribute('aCol', col); geo.setAttribute('aSP', sp);
  const mats = [1, ...(mirror ? [-1] : [])].map((flip) => { const m = new THREE.ShaderMaterial({vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, toneMapped: false,
    uniforms: {uF: {value: 5}, uK: {value: 0}, uPx: {value: 1000}, uNear: {value: .05}, uFar: {value: 300}, uFlip: {value: flip}, uEye: {value: new THREE.Vector3()}, uRow: {value: new THREE.Vector3()}, uCoc: {value: 0}, tD: {value: null}}});
    const mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; scene.add(mesh); return m; });
  return {scene, n,
    put: (i, x, y, z, size, power) => { pos.setXYZ(i, x, y, z); sp.setXY(i, size, power); },
    tint: (i, r, g, b) => col.setXYZ(i, r, g, b),
    flush: () => { pos.needsUpdate = sp.needsUpdate = col.needsUpdate = true; },
    set: ({focus, coc, px, depth, near, far, eye, row, lens}) => mats.forEach(({uniforms: u}) => { u.uF.value = focus; u.uK.value = coc; u.uPx.value = px; u.tD.value = depth; u.uNear.value = near; u.uFar.value = far; u.uEye.value.copy(eye); u.uRow.value.set(...row); u.uCoc.value = lens; })};
};
// 🎨 warm gold most of the time, violet and white for the rest
export const HUES = Object.freeze([[1, .62, .24], [1, .74, .40], [1, .50, .16], [.62, .34, 1], [.45, .20, 1], [1, .92, .82]]);
export const hue = (u) => HUES[u < .3 ? 0 : u < .52 ? 1 : u < .66 ? 2 : u < .8 ? 3 : u < .9 ? 4 : 5];
