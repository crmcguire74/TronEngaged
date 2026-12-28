import * as THREE from 'three';
import type { Ctx } from '../app/context';
import { disposeTree } from '../engine/engine';
import { equipArmor, suitLight } from '../engine/regalia';
import { CycleView, playerTrail, WallTrail } from '../games/cycles/view';
import { dressDisc, fitDisc } from '../games/discs/discModel';

/** A single preview in the menu world. Load only the inspected equipment and
 * never attach an asynchronously loaded model after the selection changed. */
export class Showroom {
  readonly root = new THREE.Group();
  private turntable = new THREE.Group();
  private selection = '';
  private ready = false;
  private mixer?: THREE.AnimationMixer | null;
  private wall?: WallTrail;
  private origin = [0,-4.5];
  private time = 0;
  private reduced = matchMedia('(prefers-reduced-motion: reduce)');
  private size = new THREE.Vector3();
  private anchor = new THREE.Vector3();

  constructor(private ctx: Ctx) {
    this.root.add(this.turntable);
    this.root.visible=false;
  }

  private clear() {
    disposeTree(this.turntable);
    this.turntable.clear();
    this.wall=undefined;
    this.mixer=undefined;
    this.ready=false;
    this.time=0;
    this.root.visible=false;
  }

  update(dt:number, focus:number, slot:HTMLElement|null, panel:THREE.Object3D) {
    const {settings:s,assets,engine,xr}=this.ctx;
    if (focus<0 && !this.selection) return;
    const key=focus===0 ? 'char:'+s.skin : focus===2 ? 'disc:'+s.disc : 'cycle:'+s.cycle;
    const keys=key.startsWith('cycle:') ? [key,'char:'+s.skin] : [key];
    const selection=focus<0 ? '' : [focus,...keys,s.trail].join('/');
    if (this.selection!==selection) {
      this.clear();
      this.selection=selection;
      if (selection) void assets.load(keys);
    }
    if (!selection || (!slot && !xr.presenting)) return;
    if (!this.ready) {
      if (!keys.every(k=>assets.has(k))) return;
      const model=new THREE.Group();
      if (focus===0) {
        const runner=assets.instance(key,{cloneMaterials:true});
        equipArmor(runner.root,suitLight(s.skin),'pilot',s.skin==='ivory');
        for (const n of ['PropShieldMesh','PropDiscMesh']) {
          const part=runner.root.getObjectByName(n);
          if (part) part.visible=false;
        }
        runner.play('Idle',0);
        this.mixer=runner.mixer;
        this.mixer?.update(.3);
        model.add(runner.root);
      } else if (focus===2) {
        const disc=fitDisc(dressDisc(assets.instance(key,{cloneMaterials:true}).root,key.slice(5)),1);
        disc.rotation.x=1.13;
        model.add(disc);
      } else {
        const cycle=new CycleView(this.ctx,s.cycle,playerTrail(this.ctx),'char:'+s.skin);
        cycle.pose(0,0,0,0,.016,0,true);
        model.add(cycle.root);
        if (focus===3) {
          this.wall=new WallTrail(playerTrail(this.ctx));
          this.wall.update(this.origin,0,-1.25,0);
          model.add(this.wall.mesh);
        }
      }
      const bounds=new THREE.Box3().setFromObject(model,true);
      bounds.getCenter(model.position).negate();
      bounds.getSize(this.size);
      this.turntable.add(model);
      this.ready=true;
      this.root.visible=true;
    }
    const motion=!engine.reducedMotion && !this.reduced.matches;
    if (motion) this.time+=dt;
    this.mixer?.update(motion ? dt : 0);
    this.wall?.update(this.origin,0,-1.25,this.time);
    const yaw=focus===0 ? -.32 : focus===2 ? -.18 : 1.18;
    this.turntable.rotation.set(focus===0 ? .03 : .18,yaw+Math.sin(this.time*.65)*.38,0);
    const span=Math.max(this.size.x,this.size.z);
    if (xr.presenting) {
      panel.getWorldQuaternion(this.root.quaternion);
      this.root.position.copy(panel.localToWorld(this.anchor.set(1.36,0,-.16)));
      this.root.rotateY(-.63);
      this.root.scale.setScalar(.86/Math.max(span,this.size.y));
    } else if (slot) {
      const box=slot.getBoundingClientRect(), cam=engine.camera;
      const units=2*4*Math.tan(THREE.MathUtils.degToRad(cam.fov/2))/innerHeight;
      this.anchor.set((box.left+box.width/2-innerWidth/2)*units,(innerHeight/2-box.top-box.height/2)*units,-4);
      this.root.position.copy(cam.localToWorld(this.anchor));
      this.root.lookAt(cam.position);
      this.root.scale.setScalar(.76*units*Math.min(box.width/span,box.height/Math.max(this.size.y,span*.52)));
    }
  }
}
