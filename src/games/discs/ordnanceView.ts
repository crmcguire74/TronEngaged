import * as THREE from 'three';
import { TONE } from '../../engine/env';
import { fairing } from '../../engine/fairing';
import { mergeStatic } from '../../engine/merge';
import type { DiscSim } from './sim';
import { BLADE_LEN, SHELL_R } from './ordnance';

/** Mortar shells and the marks they paint, burning deck, tethers, the pendulum blade, Bastion links and blink marks. Everything is pooled up front: nothing is allocated mid-fight. */
export function ordnanceView(sim: DiscSim, world: THREE.Object3D) {
  const add = <T extends THREE.Object3D>(o: T) => { o.visible = false; world.add(o); return o; };
  const lit = (r: number, g: number, b: number, opacity = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), transparent: opacity < 1, opacity, depthWrite: opacity >= 1, blending: opacity < 1 ? THREE.AdditiveBlending : THREE.NormalBlending, side: THREE.DoubleSide });
  const steel = new THREE.MeshStandardMaterial({ color: 0x1c2029, metalness: 0.75, roughness: 0.25 }), ember = lit(3, 0.95, 0.12), ice = lit(1.1, 2.5, 3);

  const shells = Array.from({ length: 6 }, () => {
    const body = new THREE.Group(); body.add(new THREE.Mesh(fairing([-0.42, 0, 0, 0.09, 0.09], [-0.1, 0, 0, 0.27, 0.27], [0.3, 0, 0, 0.2, 0.2], [0.5, 0, 0, 0.05, 0.05]), steel));
    for (const z of [-0.16, 0.12]) { const band = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.035, 6, 22), ember); band.position.z = z; body.add(band); } mergeStatic(body);
    const mark = new THREE.Group(), flat = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.rotation.x = -Math.PI / 2; mark.add(o); return o; };
    flat(new THREE.RingGeometry(SHELL_R - 0.09, SHELL_R, 48), ember); const clock = flat(new THREE.RingGeometry(SHELL_R - 0.07, SHELL_R, 48), ember); flat(new THREE.CircleGeometry(SHELL_R, 40), lit(1, 0.25, 0.05, 0.22));
    return { body: add(body), mark: add(mark), clock };
  });
  const fireMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 } },
    vertexShader: 'varying vec2 vP; varying float vL; void main(){ vP=position.xy; vL=length((modelMatrix*vec4(1.,0.,0.,0.)).xyz); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform float uTime; varying vec2 vP; varying float vL; float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      void main(){ float r=length(vP); float a=n(vP*3.+vec2(0.,uTime*1.3))*.6+n(vP*7.-vec2(uTime*1.7,0.))*.4; float edge=smoothstep(1.,.72+.2*a,r); float rim=smoothstep(.9,.97,r)*step(r,1.); vec3 c=mix(vec3(1.5,.16,.02),vec3(3.,1.5,.3),smoothstep(.45,.85,a))*edge*(.35+a)+vec3(2.4,.6,.08)*rim; gl_FragColor=vec4(c*vL,1.); ${TONE} }` });
  const fires = Array.from({ length: 4 }, () => { const m = add(new THREE.Mesh(new THREE.CircleGeometry(1, 40), fireMat)); m.rotation.x = -Math.PI / 2; return m; });

  const bolas = Array.from({ length: 4 }, () => {
    const g = new THREE.Group(), weights = [-1, 1].map(() => { const w = new THREE.Group(); w.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), steel)); const r = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 6, 20), ice); r.rotation.x = Math.PI / 2; w.add(r); g.add(w); return w; });
    const line = new THREE.Mesh(new THREE.BoxGeometry(1, 0.05, 0.05), ice), glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.6), lit(0.12, 0.42, 0.55, 0.6)); g.add(line, glow); return { g: add(g), weights, line, glow };
  });

  let blade: THREE.Group | null = null;
  if (sim.ordnance.blade) {
    blade = new THREE.Group(); const hot = lit(3, 0.35, 0.16), core = new THREE.Mesh(new THREE.BoxGeometry(BLADE_LEN, 0.07, 0.07), hot); core.position.x = BLADE_LEN / 2;
    const skirt = new THREE.Mesh(new THREE.PlaneGeometry(BLADE_LEN, 0.55), lit(0.75, 0.08, 0.03, 0.55)); skirt.position.x = BLADE_LEN / 2; const wash = new THREE.Mesh(new THREE.PlaneGeometry(BLADE_LEN, 1.1), lit(0.5, 0.06, 0.02, 0.35)); wash.rotation.x = -Math.PI / 2; wash.position.set(BLADE_LEN / 2, -0.36, 0);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 2.2, 8), steel); hub.position.y = -0.6; const collar = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.07, 6, 28), hot); collar.rotation.x = Math.PI / 2;
    blade.add(core, skirt, wash, hub, collar); world.add(blade);
  }
  const links = Array.from({ length: 4 }, () => add(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 6, 1, true), lit(2.4, 0.18, 0.14, 0.75))));
  const halo = add(new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.045, 6, 40), lit(2.6, 0.22, 0.16))); halo.rotation.x = Math.PI / 2;
  const mark = add(new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 2.6, 28, 1, true), lit(1.2, 1, 0.45, 0.5))); let markT = 0;
  const up = new THREE.Vector3(0, 1, 0), a = new THREE.Vector3(), b = new THREE.Vector3();

  return {
    blinkMark(x: number, y: number, z: number) { mark.position.set(x, y + 1.3, z); markT = 0.75; },
    update(t: number, dt: number) {
      const o = sim.ordnance; fireMat.uniforms.uTime.value = t;
      shells.forEach((v, i) => { const h = o.shells[i]; v.body.visible = v.mark.visible = !!h; if (!h) return; a.set(h.x, h.y, h.z); b.copy(a).sub(v.body.position); v.body.position.copy(a); if (b.lengthSq() > 1e-6) v.body.lookAt(b.add(a)); v.mark.position.set(h.tx, h.ty + 0.1, h.tz); v.clock.scale.setScalar(Math.max(0.02, 1 - h.t / h.dur)); });
      fires.forEach((m, i) => { const q = o.fires[i]; m.visible = !!q; if (q) { m.position.set(q.x, q.y + 0.08, q.z); m.scale.setScalar(q.r * Math.min(1, q.life * 1.6)); } });
      bolas.forEach((v, i) => {
        const q = o.bolas[i]; v.g.visible = !!q; if (!q) return; v.g.position.set(q.x, q.y, q.z); v.g.rotation.y = Math.atan2(-q.nz, q.nx);
        v.weights.forEach((w, k) => { w.position.x = (k ? 1 : -1) * q.spread; w.rotation.y = t * 14; }); v.line.scale.x = v.glow.scale.x = q.spread * 2;
      });
      if (blade && o.blade) { blade.position.y = o.blade.y; blade.rotation.y = -o.blade.a; blade.visible = sim.time > 2; }
      const ward = sim.fighters.find((f) => f.team === 1 && f.alive && f.arch.special === 'ward' && f.spawnT <= 0); let n = 0; halo.visible = !!ward;
      if (ward) { halo.position.set(ward.x, ward.y + 0.25 + 0.12 * Math.sin(t * 3), ward.z); for (const f of sim.fighters) { if (n >= links.length || f === ward || !sim.warder(f) || !f.alive || f.spawnT > 0) continue; const l = links[n++]; a.set(ward.x, ward.y + 1.2, ward.z); b.set(f.x, f.y + 1.2, f.z); l.visible = true; l.position.copy(a).lerp(b, 0.5); b.sub(a); l.scale.set(1 + 0.4 * Math.sin(t * 12), b.length(), 1); l.quaternion.setFromUnitVectors(up, b.normalize()); } }
      for (; n < links.length; n++) links[n].visible = false;
      markT -= dt; mark.visible = markT > 0; if (markT > 0) { mark.scale.set(0.3 + markT, 1, 0.3 + markT); mark.rotation.y = t * 5; }
    },
  };
}
