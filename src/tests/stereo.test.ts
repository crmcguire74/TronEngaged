import { CycleView } from "../games/cycles/view";
import * as THREE from 'three';
import type { Engine } from '../engine/engine';
import { XRManager } from '../engine/xr';
import { describe, expect, it } from 'vitest';
import { deckFace } from '../games/discs/deck';
import { defaultSettings, migrate } from '../persistence/store';
import { StereoBudget, stereoProfile } from '../engine/stereo';

describe('VR frame stability', () => {
  it('upgrades existing headset settings while keeping the preferred hand', () => {
    const {settings} = migrate({settings:{vr:{leftHanded:true}}});
    expect(settings.vr).toMatchObject({leftHanded:true, extraMap:false, stableStereo:true});
    expect(stereoProfile(settings)).toEqual({scale:.92, foveation:.34, rate:72});
  });

  it('keeps both eyes uniform on every preset and respects device limits', () => {
    const s=defaultSettings();
    for (const quality of ['low','medium','high'] as const) {
      s.quality=quality;
      expect(stereoProfile(s,.65)).toEqual({scale:.65, foveation:.34, rate:72});
    }
    s.vr.stableStereo=false;
    expect(stereoProfile(s,1.2).rate).toBe(90);
  });

  it('centres a cycle seat from the first tracked pose even if the render camera is stale', () => {
    let pose: { transform: { position: THREE.Vector3; orientation: THREE.Quaternion } } | null = null;
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(8, 4, 2);
    const engine = {
      camera,
      rig: new THREE.Group(),
      renderer: { xr: {
        getController: () => new THREE.Group(),
        getControllerGrip: () => new THREE.Group(),
        isPresenting: true,
        getFrame: () => ({ getViewerPose: () => pose }),
        getReferenceSpace: () => ({}),
      } },
    };
    const xr = new XRManager(engine as unknown as Engine);
    expect(xr.headPose()).toBeNull();
    pose = { transform: { position: new THREE.Vector3(.18, 1.12, -.32), orientation: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), .5) } };
    expect(xr.headPose()).toMatchObject({ x: .18, y: 1.12, z: -.32 }); expect(xr.headPose()!.yaw).toBeCloseTo(.5);
    // tracking lost: a stale pose must never seat a rider
    pose = null; expect(xr.headPose()).toBeNull();
  });

  it('responds to alternating frame loss, with slow recovery and full session reset', () => {
    const b=new StereoBudget();
    for(let i=0;i<90;i++) b.sample((1+i%2)/72,72);
    expect(b.level).toBe(2);
    for(let i=0;i<90*9;i++) b.sample(1/90,90);
    expect(b.level).toBe(2);
    for(let i=0;i<90*3;i++) b.sample(1/90,90);
    expect(b.level).toBe(1);
    b.reset();
    expect(b.level).toBe(0);
  });
});

describe('platform geometry under the headset', () => {
  it.each([6,48,56])('tiles the entire %i-sided deck with upward-facing strips and no shared centre', sides=>{
    const radius=4.6;
    const geo=deckFace(radius,sides);
    const p=geo.getAttribute('position'), idx=geo.getIndex()!;
    let area=0;
    for(let i=0;i<idx.count;i+=3) {
      const a=idx.getX(i), b=idx.getX(i+1), c=idx.getX(i+2);
      const cross=(p.getZ(b)-p.getZ(a))*(p.getX(c)-p.getX(a))-(p.getX(b)-p.getX(a))*(p.getZ(c)-p.getZ(a));
      expect(cross).toBeGreaterThan(0);
      for (const j of [a,b,c]) expect(Math.hypot(p.getX(j),p.getZ(j))).toBeCloseTo(radius);
      area+=cross*.5;
    }
    expect(area).toBeCloseTo(.5*sides*radius*radius*Math.sin(2*Math.PI/sides));
    geo.dispose();
  });
});

describe('cycle instruments under acceleration',()=>{
  it('keeps the same dashboard projection over turns, climbing and boost',()=>{
    const root=new THREE.Group(), cockpit=new THREE.Group(), yoke=new THREE.Group();
    root.add(cockpit);
    cockpit.add(yoke);
    const engine={elapsed:0,reducedMotion:false};
    const view:CycleView=Object.assign(Object.create(CycleView.prototype),{
      root,cockpit,yoke,fp:true,yokeY:0,steerV:0,brakeV:0,throttleV:0,
      gloves:[],rings:[],gauges:[],ctx:{engine,xr:{presenting:false}},
    });
    const camera=new THREE.PerspectiveCamera(62,1.6,.02,1800);
    let baseline:THREE.Matrix4 | undefined;
    for(let i=0;i<120;i++){
      engine.elapsed=i/60;
      root.position.set(i*.7,Math.sin(i*.1),i*1.2);
      cockpit.rotation.x=.1*Math.sin(i*.2);
      view.drive(0,1,0,i/120,i>60,1/60,i*2);
      view.seatDesktop(camera,i*.035,root.position.y+.12);
      camera.updateMatrixWorld();
      root.updateMatrixWorld();
      const clip=camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse).multiply(yoke.matrixWorld);
      baseline ??= clip;
      expect(Math.max(...clip.elements.map((x,j)=>Math.abs(x-baseline!.elements[j])))).toBeLessThan(1e-9);
    }
    view.drive(1,1,0,1,true,1/60,240);
    expect(yoke.rotation.z).toBeGreaterThan(0);
  });
});
