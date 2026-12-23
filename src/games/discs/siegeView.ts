import * as THREE from 'three';
import { fairing } from '../../engine/fairing';
import { mergeStatic } from '../../engine/merge';
import type { StrikeDrone } from './sim';

const BLAST = 0.5;
/**
 * A strike drone and the blast it is about to drop. The mark on the floor is the exact blast area, and a bright sweep
 * eats round it like a clock hand: full circle means fire. The strike itself is a thick column of light, so there is
 * never a question of which part hurts. Between strikes the drone climbs away.
 */
export function siegeView(world: THREE.Object3D, count: number) {
  const alloy = new THREE.MeshStandardMaterial({ color: 0x242a35, metalness: .72, roughness: .26 });
  const red = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, .042, .012) });
  const gold = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, .62, .04) });
  const body = new THREE.Group();
  body.add(new THREE.Mesh(fairing([-.83,0,.06,.06,.05],[-.2,0,.04,.47,.31],[.44,0,0,.33,.17]), alloy));
  for (const s of [-1, 1]) {
    body.add(new THREE.Mesh(fairing([-.65,s*.98,.25,.03,.05],[-.15,s*.57,.1,.28,.2],[.33,s*.32,0,.12,.11]), alloy));
    body.add(new THREE.Mesh(fairing([-.65,s*.99,.295,.03,.018],[-.14,s*.59,.3,.17,.022],[.36,s*.32,.11,.08,.018]), red));
  }
  const lens = new THREE.Mesh(new THREE.TorusGeometry(.22, .045, 6, 28), red); lens.position.z = .46;
  const slit = new THREE.Mesh(new THREE.BoxGeometry(.93, .035, .05), red); slit.position.z = .49;
  body.add(lens, slit); mergeStatic(body);
  const mark = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uK: { value: 0 }, uTime: { value: 0 }, uColor: { value: new THREE.Color(1, .12, .04) } },
    vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec2 p; uniform float uK, uTime; uniform vec3 uColor;
      void main(){ float r = length(p); if (r > 1.) discard; float a = atan(p.x, p.y) / 6.28318; a = a < 0. ? a + 1. : a;
        float edge = smoothstep(.93,.95,r), dial = step(.78,r) * step(r,.9), done = step(a, uK), hot = smoothstep(.75,1.,uK);
        float stripe = step(.5, fract((p.x + p.y) * 3.2 - uTime * .7)); float alpha = max(edge, max(dial * (done > 0. ? .95 : .16), .1 + .13 * stripe + hot * .35 * (.5 + .5 * sin(uTime * 38.))));
        gl_FragColor = vec4(mix(uColor * 1.7, vec3(1.9,1.5,1.1), max(dial * done, hot * .4)), alpha); }` });
  const slots = Array.from({ length: count }, () => {
    const ship = body.clone(), crown = new THREE.Group();
    for (let k = 0; k < 3; k++) { const arc = new THREE.Mesh(new THREE.TorusGeometry(.67, .045, 5, 20, 1.78), gold); arc.rotation.z = k * 2 * Math.PI / 3; crown.add(arc); }
    mergeStatic(crown); crown.position.z = .35; ship.add(crown); ship.scale.setScalar(1.5);
    const pad = new THREE.Mesh(new THREE.CircleGeometry(1, 56), mark()); pad.rotation.x = -Math.PI / 2;
    // one thin line ties the drone to its mark: a wide one would wash the view red for whoever stands in it
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(.03, .05, 1, 8, 1, true).translate(0, .5, 0), new THREE.MeshBasicMaterial({ color: 0xff3a1a, transparent: true, opacity: .1, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    ship.visible = pad.visible = cone.visible = false; world.add(ship, pad, cone);
    return { ship, pad, cone, crown, leave: 9 };
  });
  const blasts = Array.from({ length: count + 1 }, () => {
    const mat = (color: THREE.Color, o: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    const g = new THREE.Group(), shell = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 26, 36, 1, true).translate(0, 13, 0), mat(new THREE.Color(2.4, .5, .12), .8)), heart = new THREE.Mesh(new THREE.CylinderGeometry(.55, .55, 26, 24, 1, true).translate(0, 13, 0), mat(new THREE.Color(2.4, 2, 1.6), .9));
    g.add(shell, heart); g.visible = false; world.add(g); return { g, shell, heart, t: BLAST, r: 1, gain: 1 };
  });
  let n = 0;
  const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
  return {
    /** `inside` keeps the light off the eyes of someone standing in it. */
    fire(x: number, y: number, z: number, r: number, inside: boolean) { const b = blasts[n++ % blasts.length]; b.g.position.set(x, y, z); b.t = 0; b.r = r; b.gain = inside ? .22 : 1; b.heart.visible = !inside; },
    update(drones: readonly StrikeDrone[], time: number, dt: number) {
      for (const b of blasts) {
        b.t = Math.min(BLAST, b.t + dt); const k = b.t / BLAST; b.g.visible = k < 1; if (!b.g.visible) continue;
        b.shell.scale.set(b.r * (.9 + .15 * k), 1, b.r * (.9 + .15 * k)); b.heart.scale.set(b.r * (1 - k), 1, b.r * (1 - k)); (b.shell.material as THREE.MeshBasicMaterial).opacity = .8 * b.gain * (1 - k) ** 2;
      }
      slots.forEach((s, i) => {
        const d = drones[i]; s.pad.visible = s.cone.visible = !!d; s.leave = d ? 0 : s.leave + dt; s.ship.visible = !!d || s.leave < 1.6;
        if (!d) { if (s.ship.visible) { s.ship.position.y += (4 + s.leave * 22) * dt; s.ship.rotateZ(dt * 2); } return; }
        const k = Math.min(1, (time - d.start) / d.duration), u = (s.pad.material as THREE.ShaderMaterial).uniforms; u.uK.value = k; u.uTime.value = time; u.uColor.value.setHex(d.warden ? 0xffa21a : 0xff2a0e);
        s.crown.visible = !!d.warden; s.crown.rotation.z = time * 2.5; s.ship.position.set(d.x, d.y + .12 * Math.sin(time * 4), d.z); s.pad.position.set(d.tx, d.ty + .1, d.tz); s.pad.scale.setScalar(d.radius); s.ship.lookAt(s.pad.position);
        dir.subVectors(s.ship.position, s.pad.position); s.cone.position.copy(s.pad.position); s.cone.scale.set(1 + k, dir.length(), 1 + k); s.cone.quaternion.setFromUnitVectors(up, dir.normalize()); (s.cone.material as THREE.MeshBasicMaterial).opacity = .35 + .6 * k;
      });
    },
  };
}
