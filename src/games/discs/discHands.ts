import * as THREE from 'three';
import type { Assets } from '../../engine/assets';
import { GloveHand } from '../../engine/hands';
import { mergeStatic } from '../../engine/merge';
import { clamp, damp } from '../../engine/math';

/** Desktop arms share the tracked glove rig. All distances are in the camera's local metres. */
export class DiscHands {
  readonly root = new THREE.Group();
  private left: GloveHand;
  private right: GloveHand;
  private disc = new THREE.Group();
  private wind = 0;
  private block = 0;
  private edge = new THREE.MeshBasicMaterial({ color: 0x75faff });
  constructor(assets: Assets, private style: string) {
    this.left = new GloveHand(assets, 'left');
    this.right = new GloveHand(assets, 'right');
    const shell = new THREE.MeshStandardMaterial({ color: 0x112035, roughness: .24, metalness: .78 });
    const ion = new THREE.MeshBasicMaterial({ color: new THREE.Color(.25, 1.65, 2.6) });
    for (const hand of [this.left, this.right]) {
      this.root.add(hand.root);
      const cuff = new THREE.Group();
      for (const [z, radius, len, mat] of [[.20,.048,.24,shell],[.091,.051,.014,ion],[.113,.054,.024,shell],[.135,.054,.004,ion]] as const) {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.08, radius, len, 12), mat);
        m.rotation.x = Math.PI / 2; m.position.z = z; cuff.add(m);
      }
      for (let i=0;i<8;i++) {
        const a=i*Math.PI/4;
        const plate=new THREE.Mesh(new THREE.SphereGeometry(1,8,6),shell);
        plate.position.set(.05*Math.sin(a),.05*Math.cos(a),.223);
        plate.rotation.z=-a; plate.scale.set(.019,.012,.084); cuff.add(plate);
        const strip=new THREE.Mesh(new THREE.BoxGeometry(.003,.003,.116),ion);
        strip.position.set(.061*Math.sin(a),.061*Math.cos(a),.223); cuff.add(strip);
      }
      hand.root.add(mergeStatic(cuff));
    }
    // A beveled hollow disc with separate light rails inside and outside its grip.
    for (const [r,w,y,m] of [[.118,.021,0,shell],[.138,.005,0,this.edge],[.1,.005,.008,ion],[.126,.002,.019,this.edge]] as const) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r,w,8,64),m);
      ring.rotation.x = Math.PI / 2; ring.position.y = y; this.disc.add(ring);
    }
    for (let i=0;i<24;i++){
      const a=i*Math.PI/12;
      const notch = new THREE.Mesh(new THREE.BoxGeometry(i%3 ? .003 : .009,.003,.014), i%3 ? this.edge : shell);
      notch.position.set(.115*Math.sin(a),.021,.115*Math.cos(a));
      notch.rotation.y=a; this.disc.add(notch);
    }
    this.root.add(mergeStatic(this.disc));
  }

  update(cam: THREE.Camera, dt: number, age: number, loaded: boolean, winding: boolean, guard: boolean, amplified: boolean, /** where a found weapon's handle is, relative to the eye */ grip: THREE.Vector3 | null = null) {
    this.root.position.copy(cam.position);
    this.root.quaternion.copy(cam.quaternion);
    this.wind = damp(this.wind, winding ? 1 : 0, 12, dt);
    this.block = damp(this.block, guard ? 1 : 0, 15, dt);
    const follow = Math.sin(Math.PI * clamp(age / .42, 0, 1)), k = this.wind;
    const right = this.right.root, left = this.left.root;
    left.position.set(-.255 + this.block * .15, -.195 + this.block * .10, -.415 - .09 * this.block);
    left.rotation.set(.36, -.48, -.3 - this.block * .6); this.left.pose(.14 + this.block * .55);
    right.position.set(.282 + k * .035 - follow * .19, -.172 + k * .062 + follow * .1, -.38 + k * .045 - follow * .2);
    right.rotation.set(.45 + follow * .2, .42, -.32 - k * .45); this.right.pose(loaded ? .74 : .18);
    if (grip) { right.position.copy(grip).sub(forward); right.rotation.set(.62, .3, -.3); this.right.pose(.96); }
    this.disc.visible = loaded && age > .4;
    this.disc.scale.setScalar(clamp((age - .4) * 6, 0, 1));
    this.disc.position.copy(right.position).addScaledVector(forward, 1);
    this.disc.rotation.set(.24 + k * .22, 0, -.36 - k * .5);
    const edgeColor = this.style === 'crimson' ? 0xff5832 : this.style === 'ivory' ? 0xeafaff : 0x25ddff;
    this.edge.color.setHex(amplified ? 0xffb532 : edgeColor).multiplyScalar(1.8 + k * 1.2);
  }
}
const forward = new THREE.Vector3(-.054, .021, -.115);
