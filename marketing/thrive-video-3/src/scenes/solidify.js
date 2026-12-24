// 💎 Cut-stone surface that grows from the ground up along a glowing edge
export const solidify = (mat, U, k = 1) => { mat.onBeforeCompile = (s) => { Object.assign(s.uniforms, U);
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO, vN0;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position; vN0 = normal;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vO, vN0; uniform float uCut; uniform mat3 normalMatrixF; float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float ns(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
    .replace('#include <color_fragment>', `#include <color_fragment>\nfloat cutD = uCut - (vO.y + vO.x * .35) - (ns(vO * ${(9 * k).toFixed(1)}) - .5) * .75 - (ns(vO * ${(34 * k).toFixed(1)}) - .5) * .25; if (cutD < 0.) discard;`)
    .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
      if (vN0.z > .5) { // 💎 the face is cut like stone, so the light breaks across it
        vec2 g = (vO.xy + vec2(.35 * vO.y, 0.)) * vec2(${(3.4 * k).toFixed(2)}, ${(2.3 * k).toFixed(2)}), ip = floor(g), best = vec2(0.); float bd = 9.;
        for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { vec2 cc = ip + vec2(i, j), o = vec2(h3(vec3(cc, 1.)), h3(vec3(cc, 7.))); float dd = length(cc + o - g); if (dd < bd) { bd = dd; best = cc; } }
        vec2 tilt = vec2(h3(vec3(best, 3.)), h3(vec3(best, 5.))) - .5; tilt.x += tilt.x > 0. ? .22 : -.22;
        normal = normalize(normal + normalMatrixF * vec3(tilt * 1.05, 0.));
      }`).replace('#include <opaque_fragment>', 'outgoingLight += vec3(9., 4.6, 1.3) * exp(-cutD * 15.);\n#include <opaque_fragment>'); }; return mat; };
