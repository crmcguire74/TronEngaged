// 🌪️ Years of paperwork, flown through, scanned, and put in order
import * as THREE from 'three';
import {CUE, SHOT, clamp, inCubic, mix, outCubic, outExpo, prog, rand, seg, smooth, track} from '../clock.js';
import {makeEnv} from '../engine.js';
import {FLAGS, PAGE_KEYS, bendPaper, pageAtlas} from '../materials.js';
import {makeAir} from './air.js';

const HERO = [{at: CUE.statements, page: 0}, {at: CUE.tax + .02, page: 1}, {at: CUE.affidavits, page: 2}];
const COLS = 34, ROWS = 14, N = COLS * ROWS;
const camZ = (t) => track([[SHOT.papers - .1, 4], [6.4, -9], [8.3, -24], [9.36, -29], [9.8, -29.6]], t)[0];
const WALL = -45;

export const buildPapers = async (gl) => {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0a0418); scene.fog = new THREE.FogExp2(0x12072a, .042);
  scene.environment = makeEnv(gl, [{p: [0, 8, 0], s: [9, 4], c: 0xfff0e0, i: 3.2}, {p: [-8, 1, 3], s: [3, 7], c: 0xffd9b0, i: 2.4}, {p: [8, 0, -3], s: [4, 8], c: 0x8a4dff, i: 3}, {p: [0, -6, 0], s: [10, 10], c: 0x3a1c78, i: .8}], 0x120a22);
  const atlas = pageAtlas(), U = {uScanZ: {value: 99}, uScanY: {value: 99}, uBackL: {value: new THREE.Vector3(0, 0, -1)}, uGold: {value: new THREE.Color(5, 2.6, .7)}, uBlue: {value: new THREE.Color(1.8, .7, 5)}, uT: {value: 0}, uAt: {value: HERO.map((h) => h.at)}, uFlag: {value: FLAGS.map(([p, y]) => new THREE.Vector2(p, y / 1328))}};
  const mat = new THREE.MeshStandardMaterial({map: atlas, roughness: .78, metalness: 0, side: THREE.DoubleSide, envMapIntensity: .8}), patch = bendPaper(mat);
  mat.onBeforeCompile = (s) => {
    patch(s); Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform float uT, uAt[3]; varying float vHero, vSweep;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = (vec2(mod(aPage, 3.), 1. - floor(mod(aPage, 6.) / 3.)) + clamp(uv, .003, .997)) / vec2(3., 2.); vHero = aPage > 5.5 ? aPage - 6. : -1.; vSweep = vHero < -.5 ? 9. : 1. - smoothstep(-.24, .34, uT - uAt[int(vHero + .5)]);')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvW = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; varying vec2 vPg; varying float vHero, vSweep; uniform vec2 uFlag[${FLAGS.length}]; uniform float uScanZ, uScanY; uniform vec3 uBackL, uGold, uBlue;`)
      .replace('#include <opaque_fragment>', `
        vec3 bl = normalize((viewMatrix * vec4(uBackL, 0.)).xyz);
        outgoingLight += diffuseColor.rgb * vec3(1., .72, .5) * max(0., -dot(normal, -bl)) * .55;                       // light through the sheet
        float ink = 1. - smoothstep(.25, .8, dot(diffuseColor.rgb, vec3(.33)));
        float sz = exp(-abs(vW.z - uScanZ) * 3.2), sy = exp(-abs(vW.y - uScanY) * 2.6);
          float found = 0.; { vec2 cell = floor(vec2(vW.x / 1.08, vW.y / 1.39)); float row = floor(vPg.y * 35.1), hs = fract(sin(dot(vec3(cell, row), vec3(12.99, 78.23, 37.7))) * 43758.5); found = step(.982, hs) * step(.08, vPg.y) * step(vPg.y, .74) * step(.055, vPg.x) * step(vPg.x, .945) * smoothstep(0., .25, vW.y - uScanY) * step(uScanY, 50.); }
        if (vHero > -.5) { // 🖨️ a hero sheet is read line by line, and what matters stays lit
          sz = 0.; sy = 0.; found = 0.; float d = vPg.y - vSweep, line = exp(-abs(d) * 70.), trail = d > 0. ? exp(-d * 9.) : 0.;
          outgoingLight += uBlue * (line * .9 + trail * .10) * step(.002, vSweep) * step(vSweep, .998);
          for (int i = 0; i < ${FLAGS.length}; i++) if (abs(uFlag[i].x - vHero) < .5) found = max(found, step(abs(1. - vPg.y - uFlag[i].y), .0165) * step(.06, vPg.x) * step(vPg.x, .94) * smoothstep(0., .03, d));
          outgoingLight = mix(outgoingLight, vec3(1.5, .72, .16) * (1. - .93 * ink), found * .92); found = 0.;
        }
        outgoingLight += uBlue * sz * (.10 + .9 * ink) + uGold * sy * (.16 + 1.6 * ink); outgoingLight = mix(outgoingLight, uGold * (.62 - .5 * ink), found * .85);                                    // the reader passes over the print
        #include <opaque_fragment>`);
  };
  const geo = new THREE.PlaneGeometry(1, 1.297, 10, 14), M3 = N + HERO.length;
  const bend = new THREE.InstancedBufferAttribute(new Float32Array(M3 * 4), 4), page = new THREE.InstancedBufferAttribute(new Float32Array(M3), 1); geo.setAttribute('aBend', bend); geo.setAttribute('aPage', page);
  const im = new THREE.InstancedMesh(geo, mat, M3); im.frustumCulled = false; im.castShadow = im.receiveShadow = true;
  const dm = new THREE.MeshDepthMaterial({depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide}); dm.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aBend; vec3 bendP(vec3 p, vec4 b){ vec2 d = normalize(b.xy + 1e-5); float s = dot(p.xy, d) - b.w, k = b.z; if (abs(k) < 1e-3) return p; vec3 q = p; q.xy -= d * (s - sin(k * s) / k); q.z += (1. - cos(k * s)) / k; return q; }`).replace('#include <begin_vertex>', 'vec3 transformed = bendP(position, aBend);'); }; im.customDepthMaterial = dm;
  scene.add(im);
  for (let i = 0; i < M3; i++) page.array[i] = i < N ? Math.floor(rand(i, 77) * 6) : 6 + HERO[i - N].page;

  const sun = new THREE.SpotLight(0xffe2bd, 1500, 0, .75, .9, 2); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -.001; sun.shadow.normalBias = .03; sun.shadow.camera.near = 4; sun.shadow.camera.far = 40;
  const violet = new THREE.PointLight(0x8a4dff, 120, 0, 2); scene.add(sun, sun.target, violet);
  const air = makeAir({glow: [0, 0, 0], size: [22, 16], color: 0xff9a50, k: 1.5, motes: 500, box: [10, 7, 24], tint: 0xffd29a, scale: 1.6}); scene.add(air.group);

  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  let sway = [0, 0];
  const update = (t) => {
    const cz = camZ(t); U.uT.value = t; im.castShadow = t > 8.4;
    for (let i = 0; i < N; i++) {
      const a = rand(i, 1) * 6.283 + (t - 5) * (.42 + .3 * rand(i, 2)) , r = 1.75 + 5.4 * rand(i, 3) ** .8, z = 3 - 46 * rand(i, 4) + (t - 5) * .8 * rand(i, 6);
      const u = smooth(prog(t, 8.36 + .42 * rand(i, 11), 8.98 + .2 * rand(i, 11))), c = i % COLS, w = Math.floor(i / COLS);
      const gx = (c - (COLS - 1) / 2) * 1.08, gy = (w - (ROWS - 1) / 2) * 1.39, curve = -.012 * gx * gx;
      p.set(mix(Math.cos(a) * r * 1.25, gx, u), mix(Math.sin(a) * r * .85, gy, u), mix(z, WALL - curve, u));
      q.setFromEuler(e.set(rand(i, 7) * 6 + t * (rand(i, 8) - .5) * 2.4, rand(i, 9) * 6 + t * (rand(i, 10) - .5) * 2.4, rand(i, 12) * 6)); q2.setFromEuler(e.set(0, .024 * gx, 0)); q.slerp(q2, u);
      M.compose(p, q, one); im.setMatrixAt(i, M); const k = 1 - .96 * u; bend.setXYZW(i, rand(i, 13) - .5, rand(i, 14) - .5, k * (1.1 * (rand(i, 15) - .5) + .7 * Math.sin(t * 5 + i)), (rand(i, 16) - .5) * .5);
    }
    HERO.forEach(({at}, j) => {
      const w = t - at, s = j % 2 ? 1 : .9; const [x, y, z, rx, ry, rz, b] = track([[-1.05, 2.6, -1.4, -17, 1.2, -2.2, .9, 1.4], [-.22, .92 * s, -.05, -3.5, .08, -.30, .05, .5], [.36, .98 * s, .02, -3.02, .02, -.22, .02, .3], [.78, 2.5, .7, -.7, -.5, -1.2, -.4, 1.2]], w);
      const i = N + j; p.set(x + sway[0], y + sway[1], cz + z); q.setFromEuler(e.set(rx, ry, rz)); const vis = w > -1.05 && w < .8 ? 1.12 : 0; M.compose(p, q, new THREE.Vector3(vis, vis, vis)); im.setMatrixAt(i, M); bend.setXYZW(i, .8, .35, b + .12 * Math.sin(t * 6), .1);
    });
    im.instanceMatrix.needsUpdate = true; bend.needsUpdate = true;
    U.uScanZ.value = cz - 1.2 - 12 * ((t * 1.35) % 1); if (t > 8.5) U.uScanZ.value = 99; U.uScanY.value = t > 8.6 ? mix(6, -7.5, prog(t, 8.72, 9.2)) : 99;
    sun.position.set(5.5, 7, cz + 3); sun.target.position.set(0, 0, mix(cz - 6, WALL, seg(t, 8.7, 9.0))); violet.position.set(-4, -1.5, cz - 4); violet.intensity = 90; air.group.position.z = cz - 10; air.glow.position.z = -22; air.glow.material.uniforms.k.value = 1.5 * (1 - seg(t, 8.4, 9.1)); air.update(t);
    sun.intensity = mix(mix(700, 420, seg(t, 8.35, 8.6)), 1650, seg(t, 8.86, 9.2));
  };
  const at = (t) => { sway = [.12 * Math.sin(t * 1.7), .07 * Math.sin(t * 2.3 + 1)]; update(t); const cz = camZ(t), wall = seg(t, 8.45, 9.15);
    return {pos: [sway[0] - 1.9 * wall, sway[1] - .6 * wall, cz], look: [sway[0] * .6 + .05 + .55 * wall, sway[1] * .6 + .25 * wall, cz - 5], fov: mix(38, 34, wall), roll: .12 * Math.sin((t - 5) * 1.1) * (1 - wall), focus: mix(3.1, (cz - WALL) * 1.02, seg(t, 8.42, 8.8)), aperture: mix(.05, .17, wall), spp: t > 8.3 && t < 9.1 ? 30 : 22, exposure: 1.02, bloom: .10, streaks: .05, vig: .6, white: .9 * (1 - outExpo(prog(t, SHOT.papers, SHOT.papers + .4))) * .5, shutter: .6}; };
  return {scene, at, light: ([a, b], t) => { const cz = camZ(t); sun.position.set(5.5 + a * .9, 7 + b * .5, cz + 3 + b * .8); }};
};
