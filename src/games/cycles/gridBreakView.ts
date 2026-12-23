import * as THREE from 'three';
import { TONE, type Theme } from '../../engine/env';
import type { CombatSim, Obstacle } from './combat';

/** Side of one floor tile, in metres. Pits and the closing edge both land on this lattice. */
export const TILE = 4;
const PITS = 8;

/** 🕳️ What the floor shader needs to leave out: everything past `edge`, and the open pits. Shared by reference. */
export interface FloorBreak { edge: { value: number }; pits: { value: THREE.Vector4[] } }
export const floorBreak = (half: number): FloorBreak => ({ edge: { value: Math.ceil(half / TILE) * TILE }, pits: { value: Array.from({ length: PITS }, () => new THREE.Vector4(0, 0, -1, -1)) } });

/**
 * The grid coming apart: loose tiles shake, tip and drop into the dark, along the closing edge and over every pit.
 * Tiles only exist while they are moving; the shader folds the rest away, so it is one draw with almost no fill.
 */
export class GridBreak {
  readonly mesh: THREE.InstancedMesh; readonly well: THREE.Mesh; readonly timed: THREE.ShaderMaterial[];
  private readonly mat: THREE.ShaderMaterial; private readonly slots: (Obstacle | null)[] = Array.from({ length: PITS }, () => null);
  private readonly tones: { value: THREE.Vector4[] }; private lastEdge: number; private readonly rate: number; private readonly start: number;
  constructor(private readonly sim: CombatSim, th: Theme, readonly cut: FloorBreak) {
    const H = sim.half0, n = Math.ceil(H / TILE) * 2, centre: number[] = [], shrink = sim.cfg.modifiers.includes('shrink'), pits = sim.cfg.modifiers.includes('collapse');
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
      const x = (a - n / 2 + 0.5) * TILE, z = (b - n / 2 + 0.5) * TILE;
      if (pits || (shrink && Math.max(Math.abs(x), Math.abs(z)) + TILE / 2 > H * 0.45)) centre.push(x, z);
    }
    this.rate = 1.1 * sim.cfg.hazardMul; this.start = 14 / sim.cfg.hazardMul; this.lastEdge = cut.edge.value;
    const box = new THREE.BoxGeometry(TILE - 0.06, 0.7, TILE - 0.06).translate(0, -0.36, 0), geo = new THREE.InstancedBufferGeometry();
    geo.index = box.index; geo.attributes = box.attributes as typeof geo.attributes; geo.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(centre), 2));
    this.tones = { value: Array.from({ length: PITS }, () => new THREE.Vector4(0, 0, 0, 0)) }; // state clock, open flag
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uHalf: { value: 1e6 }, uFloor: { value: H * 0.45 }, uRate: { value: this.rate }, uPit: cut.pits, uTone: this.tones, uLine: { value: new THREE.Color(th.line) }, uBase: { value: new THREE.Color(th.floor) } },
      vertexShader: `attribute vec2 aAt; uniform float uTime,uHalf,uFloor,uRate; uniform vec4 uPit[${PITS}], uTone[${PITS}]; varying vec3 vP; varying float vHot; varying vec3 vN;
        vec3 spin(vec3 p, vec3 k, float a){ return p*cos(a)+cross(k,p)*sin(a)+k*dot(k,p)*(1.-cos(a)); }
        void main(){ float r=fract(sin(dot(aAt,vec2(12.9898,78.233)))*43758.5453), q=fract(r*57.31);
          float t=-1e3, warn=0., toss=0.; // seconds since this tile let go
          float inner=max(abs(aAt.x),abs(aAt.y))-${(TILE / 2).toFixed(1)};
          if (inner>uHalf && inner>=uFloor-${(TILE / 2).toFixed(1)}) { t=(inner-uHalf)/uRate-.45; toss=5.+7.*q; } // thrown up first, so it shows over the barrier
          for (int i=0;i<${PITS};i++){ vec2 e=abs(aAt-uPit[i].xy); if (e.x<uPit[i].z && e.y<uPit[i].w){ if (uTone[i].y>.5) t=max(t,uTone[i].x); else warn=max(warn,uTone[i].x); } }
          bool gone = t<-900. && warn<=0. || t>4.2+r*.5;
          vP=position; vN=normal; vec3 p=position; vHot=max(warn, t>-1. ? exp(-max(0.,t)*1.1) : 0.);
          if (warn>0. || t<=0.) p.y+=(.04+.13*max(warn,.6))*sin(uTime*(33.+11.*r)+r*50.)-.08;
          if (t>0.){ float d=max(0.,t-r*.5); vec3 axis=normalize(vec3(q-.5,.15,r-.5)+1e-3); vN=spin(normal,axis,d*(.7+1.6*q)); p=spin(p,axis,d*(.7+1.6*q)); p.y+=toss*d-6.5*d*d-.12; }
          p.xz+=aAt; gl_Position = gone ? vec4(2.,2.,2.,1.) : projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
      fragmentShader: `varying vec3 vP; varying float vHot; varying vec3 vN; uniform vec3 uLine,uBase;
        void main(){ vec2 e=${(TILE / 2 - 0.03).toFixed(2)}-abs(vP.xz); float top=step(.5,abs(vN.y)); float rim=1.-smoothstep(.05,.16,min(e.x,e.y)); float side=(1.-top)*smoothstep(-.5,-.05,vP.y);
          vec3 c=uBase*1.4+vec3(.02,.025,.035)*max(vN.y,0.)+uLine*(rim*top*.9+side*.35); c+=vec3(1.9,.40,.05)*vHot*(rim*1.1+side*.8+.16);
          gl_FragColor=vec4(c,1.); ${TONE} }` });
    this.mesh = new THREE.Mesh(geo, this.mat) as unknown as THREE.InstancedMesh; geo.instanceCount = centre.length / 2; this.mesh.frustumCulled = false;
    // 🌑 the well under the arena: ribs of light running down into nothing
    const wellMat = new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { uTime: { value: 0 }, uLine: { value: new THREE.Color(th.accent) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec2 vUv; uniform float uTime; uniform vec3 uLine; void main(){ float d=1.-vUv.y, x=abs(fract(vUv.x*48.)-.5);
        float rib=1.-smoothstep(.02,.05,x), y=fract(d*9.), ring=1.-smoothstep(.02,.07,abs(y-.5)); float run=smoothstep(.8,1.,fract(d*1.5-uTime*.22+floor(vUv.x*48.)*.37));
        gl_FragColor=vec4(vec3(.003,.004,.008)+uLine*(rib*(.22+run*1.3)+ring*.30)*exp(-d*2.6),1.); ${TONE} }` });
    this.well = new THREE.Mesh(new THREE.CylinderGeometry(H * 1.45, H * 1.3, 90, 48, 1, true).translate(0, -50, 0), wellMat); this.timed = [this.mat, wellMat];
    const base = new THREE.Mesh(new THREE.CircleGeometry(H * 1.32, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x010204, fog: false })); base.position.y = -94; this.well.add(base);
  }
  /** Returns the edge when a fresh course of tiles has just let go, so the session can make a noise of it. */
  update(): number | null {
    const { sim, cut } = this, live = sim.obstacles.filter((o) => o.kind === 'pit' && o.state !== 'off');
    this.slots.forEach((o, i) => { if (o && o.state === 'off') { this.slots[i] = null; cut.pits.value[i].set(0, 0, -1, -1); this.tones.value[i].set(0, 0, 0, 0); } });
    for (const o of live) if (!this.slots.includes(o)) { const i = this.slots.indexOf(null); if (i >= 0) { this.slots[i] = o; cut.pits.value[i].set(o.x, o.z, o.hx, o.hz); } }
    this.slots.forEach((o, i) => { if (o) this.tones.value[i].set(o.state === 'warn' ? Math.min(1, Math.max(0.15, 1 - o.t / 2.4)) : sim.time - (o.since ?? sim.time), o.state === 'solid' ? 1 : 0, 0, 0); });
    if (sim.time > this.start && sim.half < sim.half0) {
      // runs on past the point where the edge stops, so the last tiles finish their fall
      this.mat.uniforms.uHalf.value = sim.half0 - this.rate * (sim.time - this.start); cut.edge.value = Math.ceil(sim.half / TILE) * TILE;
      if (cut.edge.value < this.lastEdge) return (this.lastEdge = cut.edge.value);
    }
    return null;
  }
}
