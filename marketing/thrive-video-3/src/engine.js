// 🎞️ A small film renderer on top of three.js.
// Every frame is the average of many passes. Each pass moves the camera to another point on the lens,
// the clock to another moment of the open shutter, and the light to another point on its softbox.
// Depth of field, motion blur, soft shadows and antialiasing all come out of that one average.
import * as THREE from 'three';
import {FPS} from './clock.js';

export const W = 1920, H = 1080;

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
quad.frustumCulled = false;
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const pass = (frag, uniforms, extra = {}) =>
  new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: `varying vec2 vUv;\n${frag}`, depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, {value}])), ...extra,
  });

const halton = (i, b) => { let f = 1, r = 0; for (; i > 0; i = Math.floor(i / b)) { f /= b; r += f * (i % b); } return r; };
const vogel = (i, n, turn = 0) => { const r = Math.sqrt((i + .5) / n), a = i * 2.39996323 + turn; return [r * Math.cos(a), r * Math.sin(a)]; };

const target = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, {type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...o});

// 🪞 Glossy floor: planar reflection, blurred per pixel and per pass
export const makeFloor = ({color = 0x07040f, rough = .012, strength = 1, y = 0, size = 400, material = {}} = {}) => {
  const uniforms = {tRefl: {value: null}, mRefl: {value: new THREE.Matrix4()}, uRough: {value: rough}, uStrength: {value: strength}, uSeed: {value: 0}};
  const mat = new THREE.MeshPhysicalMaterial({color, roughness: .6, metalness: 0, envMapIntensity: .25, specularIntensity: .16, ...material});
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 mRefl; varying vec4 vRefl; varying vec3 vWP;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvec4 wpF = modelMatrix * vec4(position, 1.); vWP = wpF.xyz; vRefl = mRefl * wpF;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D tRefl; uniform float uRough, uStrength, uSeed; varying vec4 vRefl; varying vec3 vWP;
      float h12(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`)
      .replace('#include <opaque_fragment>', `
      vec2 ruv = vRefl.xy / vRefl.w; vec3 rc = vec3(0.);
      for (int i = 0; i < 3; i++) {
        float a = 6.2831 * h12(gl_FragCoord.xy + uSeed * 17.3 + float(i) * 71.7), r = sqrt(h12(gl_FragCoord.yx + uSeed * 9.1 + float(i) * 31.3));
        rc += min(texture2D(tRefl, ruv + vec2(cos(a) * .6, sin(a) * 1.7) * r * uRough).rgb, vec3(14.));
      }
      float ndv = clamp(dot(normalize(cameraPosition - vWP), vec3(0., 1., 0.)), 0., 1.);
      outgoingLight += rc / 3. * uStrength * (.10 + .90 * pow(1. - ndv, 3.5));
      #include <opaque_fragment>`);
  };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
  mesh.rotation.x = -Math.PI / 2; mesh.position.y = y; mesh.receiveShadow = true;
  return {mesh, uniforms, y};
};

// 💡 A studio made of light panels, baked into an environment map for every material to reflect
export const makeEnv = (gl, panels, ambient = 0x05030b) => {
  const s = new THREE.Scene(); s.background = new THREE.Color(ambient);
  panels.forEach(({p, s: [w, h], c, i = 1, look = [0, 0, 0]}) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide}));
    m.position.set(...p); m.lookAt(...look); s.add(m);
  });
  const g = new THREE.PMREMGenerator(gl), t = g.fromScene(s, .006, .1, 200).texture; g.dispose();
  return t;
};

export const createEngine = (canvas) => {
  const gl = new THREE.WebGLRenderer({canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance'});
  gl.setPixelRatio(1); gl.setSize(W, H, false);
  gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap; gl.shadowMap.autoUpdate = false;
  gl.toneMapping = THREE.NoToneMapping; gl.outputColorSpace = THREE.LinearSRGBColorSpace; gl.info.autoReset = false;

  const main = target(W, H, {depthBuffer: true, depthTexture: new THREE.DepthTexture(W, H, THREE.UnsignedIntType), minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter});
  const refl = target(W / 2, H / 2, {depthBuffer: true});
  const accum = target(W, H), sharp = target(W, H);
  const chain = Array.from({length: 7}, (_, i) => target(W >> (i + 1), H >> (i + 1)));
  const up = chain.slice(0, -1).map((r) => target(r.width, r.height));
  const streakA = target(W >> 3, H >> 3), streakB = target(W >> 3, H >> 3);

  const add = pass(`uniform sampler2D t, d; uniform float w, near, far, focus, coc;
    void main(){ vec3 c = min(texture2D(t, vUv).rgb, vec3(24.)); c = max(c, 0.);
      float z = texture2D(d, vUv).r * 2. - 1.; z = 2. * near * far / (far + near - z * (far - near));
      gl_FragColor = vec4(c, min(coc * abs(1. / z - 1. / focus), 60.)) * w; }`,
    {t: main.texture, d: main.depthTexture, w: 1, near: .1, far: 100, focus: 5, coc: 0}, {blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, transparent: true});
  // 🫧 Fills the space between lens samples, so wide blur stays smooth
  const gather = pass(`uniform sampler2D t; uniform vec2 px; uniform float k;
    void main(){ vec4 c = texture2D(t, vUv); float R = c.a * k; vec3 s = c.rgb; float n = 1.;
      float a0 = 6.2831 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
      if (R > .35) for (int i = 0; i < 18; i++) { float r = sqrt((float(i) + .5) / 18.) * R, a = float(i) * 2.39996 + a0;
        vec4 q = texture2D(t, vUv + vec2(cos(a), sin(a)) * r * px); float w = clamp(q.a * k - r + 1.2, 0., 1.); s += q.rgb * w; n += w; }
      gl_FragColor = vec4(s / n, 1.); }`, {t: accum.texture, px: new THREE.Vector2(1 / W, 1 / H), k: .3});
  const down = pass(`uniform sampler2D t; uniform vec2 px; uniform float first;
    vec3 f(vec2 o){ vec3 c = texture2D(t, vUv + o * px).rgb; if (first > .5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(.55, 2.2, l) ; c = min(c, vec3(9.)); } return c; }
    void main(){ vec3 s = f(vec2(0.)) * 4.; s += f(vec2(1.,1.)) + f(vec2(-1.,1.)) + f(vec2(1.,-1.)) + f(vec2(-1.,-1.)); gl_FragColor = vec4(s / 8., 1.); }`, {t: null, px: new THREE.Vector2(), first: 0});
  const upm = pass(`uniform sampler2D t, b; uniform vec2 px; uniform float m;
    void main(){ vec3 s = vec3(0.); for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) { float w = (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.); s += w * texture2D(t, vUv + vec2(x, y) * px).rgb; }
      gl_FragColor = vec4(texture2D(b, vUv).rgb + s / 16. * m, 1.); }`, {t: null, b: null, px: new THREE.Vector2(), m: 1});
  const streak = pass(`uniform sampler2D t; uniform float dx; void main(){ vec3 s = vec3(0.); float n = 0.; for (int i = -14; i <= 14; i++) { float w = exp(-abs(float(i)) * .16); s += w * texture2D(t, vUv + vec2(float(i) * dx, 0.)).rgb; n += w; } gl_FragColor = vec4(s / n, 1.); }`, {t: null, dx: 0});
  const grade = pass(`uniform sampler2D t, b, k; uniform float exposure, bloom, streaks, grain, seed, vig, white, fade; uniform vec3 whiteCol;
    float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    vec3 aces(vec3 v){ mat3 A = mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777), B = mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
      v = A * v; v = (v * (v + .0245786) - .000090537) / (v * (.983729 * v + .4329510) + .238081); return clamp(B * v, 0., 1.); }
    void main(){ vec2 q = vUv - .5; float r2 = dot(q, q);
      vec2 ca = q * r2 * .0045;
      vec3 c = vec3(texture2D(t, vUv + ca).r, texture2D(t, vUv).g, texture2D(t, vUv - ca).b);
      c += texture2D(b, vUv).rgb * bloom + texture2D(k, vUv).rgb * vec3(.62,.5,1.) * streaks;
      c *= exposure * (1. - vig * smoothstep(.12, .62, r2 * 1.25));
      c = c * (1. + 7. * white * white) + whiteCol * pow(white, 14.) * 1.3; // a lens flash, not a veil
      c = aces(c * 1.55); c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c));
      float l = dot(c, vec3(.3,.6,.1)); float g = h(gl_FragCoord.xy + seed) + h(gl_FragCoord.xy * 1.37 + seed * 2.3) - 1.;
      c += g * grain * (1.1 - .75 * l);
      gl_FragColor = vec4(c * fade, 1.); }`,
    {t: sharp.texture, b: null, k: null, exposure: 1, bloom: .1, streaks: .05, grain: .026, seed: 0, vig: .5, white: 0, whiteCol: new THREE.Color(3, 2.4, 1.9), fade: 1});

  const blit = (mat, rt, clear = true) => { quad.material = mat; gl.setRenderTarget(rt); gl.autoClear = clear; gl.render(quad, quadCam); gl.autoClear = true; };
  const cam = new THREE.PerspectiveCamera(35, W / H, .05, 300), mir = new THREE.PerspectiveCamera();
  cam.matrixAutoUpdate = true; mir.matrixAutoUpdate = false;
  const v = (a) => new THREE.Vector3(...a), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
  const BIAS = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);

  // 📷 Aim, then slide across the lens while the focal plane stays put
  const aim = ({pos, look, fov = 35, focus, aperture = 0, roll = 0, near = .05, far = 300}, lens, sub) => {
    cam.position.copy(v(pos)); cam.up.set(0, 1, 0); cam.lookAt(v(look)); if (roll) cam.rotateZ(roll); cam.updateMatrixWorld();
    cam.matrixWorld.extractBasis(X, Y, Z);
    const F = focus ?? v(pos).distanceTo(v(look)), dx = lens[0] * aperture, dy = lens[1] * aperture;
    cam.position.addScaledVector(X, dx).addScaledVector(Y, dy); cam.updateMatrixWorld();
    const h = near * Math.tan(fov * Math.PI / 360), w = h * W / H, sx = -dx * near / F + sub[0] * 2 * w / W, sy = -dy * near / F + sub[1] * 2 * h / H;
    cam.near = near; cam.far = far; cam.fov = fov;
    cam.projectionMatrix.makePerspective(-w + sx, w + sx, h + sy, -h + sy, near, far, THREE.WebGLCoordinateSystem);
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    return {F, coc: aperture * (H / 2) / Math.tan(fov * Math.PI / 360)};
  };
  const reflect = (scene, floor) => {
    cam.matrixWorld.extractBasis(X, Y, Z); const P = cam.position;
    X.set(-X.x, X.y, -X.z); Y.set(Y.x, -Y.y, Y.z); Z.set(Z.x, -Z.y, Z.z);
    mir.matrixWorld.makeBasis(X, Y, Z).setPosition(P.x, 2 * floor.y - P.y, P.z);
    mir.matrixWorldInverse.copy(mir.matrixWorld).invert(); mir.near = cam.near; mir.far = cam.far;
    mir.projectionMatrix.copy(cam.projectionMatrix); mir.projectionMatrix.elements[8] *= -1; mir.projectionMatrixInverse.copy(mir.projectionMatrix).invert();
    mir.matrixWorldAutoUpdate = false;
    floor.uniforms.mRefl.value.copy(BIAS).multiply(mir.projectionMatrix).multiply(mir.matrixWorldInverse);
    floor.mesh.visible = false; floor.uniforms.tRefl.value = null; gl.setRenderTarget(refl); gl.render(scene, mir);
    floor.mesh.visible = true; floor.uniforms.tRefl.value = refl.texture;
  };

  const render = (shot, t, quality = 1) => {
    const base = shot.at(t), n = Math.max(1, Math.round((base.spp ?? 20) * quality)), shutter = (base.shutter ?? .5) / FPS;
    gl.setRenderTarget(accum); gl.setClearColor(0, 0); gl.clear(); gl.setClearColor(0, 1);
    let k = {F: 1, coc: 0};
    for (let i = 0; i < n; i++) {
      const tm = (i + halton(i + 1, 7)) / n, ts = t + (tm - .5) * shutter;
      const view = n === 1 ? base : shot.at(ts);
      const lens = n === 1 ? [0, 0] : vogel((i * 7 + 3) % n, n, .6);
      const softbox = n === 1 ? [0, 0] : vogel((i * 11 + 5) % n, n, 2.1);
      shot.light?.(softbox, ts);
      k = aim(view, lens, n === 1 ? [0, 0] : [halton(i + 1, 2) - .5, halton(i + 1, 3) - .5]);
      shot.scene.updateMatrixWorld(); gl.shadowMap.needsUpdate = true;
      if (shot.floor) { shot.floor.uniforms.uSeed.value = i + 1 + (Math.round(t * FPS) % 7) * 31; reflect(shot.scene, shot.floor); }
      gl.setRenderTarget(main); gl.render(shot.scene, cam);
      Object.assign(add.uniforms.w, {value: 1 / n}); add.uniforms.near.value = cam.near; add.uniforms.far.value = cam.far; add.uniforms.focus.value = k.F; add.uniforms.coc.value = k.coc;
      blit(add, accum, false);
    }
    gather.uniforms.k.value = n === 1 ? 0 : 1.35 / Math.sqrt(n); blit(gather, sharp);
    if (shot.lights) { // ✨ point lights, drawn once with an analytic circle of confusion, so big soft discs stay free of noise
      const view = shot.at(t), c = aim(view, [0, 0], [0, 0]), far = Math.tan((view.fov ?? 35) * Math.PI / 360);
      shot.lights.set({focus: c.F, coc: (view.lightAperture ?? view.aperture ?? 0) * (H / 2) / far, px: (H / 2) / far, lens: c.coc, depth: main.depthTexture, near: cam.near, far: cam.far, eye: cam.position, row: [cam.matrixWorld.elements[1] * far * W / H, cam.matrixWorld.elements[5] * far, -cam.matrixWorld.elements[9]]});
      gl.setRenderTarget(sharp); gl.autoClear = false; gl.render(shot.lights.scene, cam); gl.autoClear = true;
    }
    chain.forEach((rt, i) => { const src = i ? chain[i - 1] : sharp; down.uniforms.t.value = src.texture; down.uniforms.px.value.set(1 / src.width, 1 / src.height); down.uniforms.first.value = i ? 0 : 1; blit(down, rt); });
    for (let i = up.length - 1; i >= 0; i--) { const src = i === up.length - 1 ? chain[i + 1] : up[i + 1]; upm.uniforms.t.value = src.texture; upm.uniforms.b.value = chain[i].texture; upm.uniforms.px.value.set(1 / src.width, 1 / src.height); upm.uniforms.m.value = .95; blit(upm, up[i]); }
    streak.uniforms.t.value = chain[2].texture; streak.uniforms.dx.value = 1.5 / streakA.width; blit(streak, streakA);
    streak.uniforms.t.value = streakA.texture; streak.uniforms.dx.value = 5 / streakA.width; blit(streak, streakB);
    const g = grade.uniforms; g.b.value = up[0].texture; g.k.value = streakB.texture;
    g.exposure.value = base.exposure ?? 1; g.bloom.value = base.bloom ?? .09; g.streaks.value = base.streaks ?? .06; g.vig.value = base.vig ?? .55;
    g.white.value = base.white ?? 0; g.fade.value = base.fade ?? 1; g.seed.value = (Math.round(t * FPS) * 13.37) % 997;
    blit(grade, null);
  };
  // 📍 World point -> screen pixels, for labels that stick to objects
  const project = (view, p) => { aim(view, [0, 0], [0, 0]); const q = v(p).project(cam); return [(q.x * .5 + .5) * W, (.5 - q.y * .5) * H, q.z]; };
  return {gl, render, project};
};
