import * as THREE from 'three';

/**
 * 🔥 Shows every hidden mesh so the shader compiler reaches it, and returns the function that puts things back.
 * Hidden lights stay out: the number of lights is part of every shader, so counting one that is off (the effects flash
 * light in a headset) builds a full set of shaders nobody uses, and the real set then compiles mid-race.
 */
export function revealForCompile(scene: THREE.Object3D): () => void {
  const hidden: THREE.Object3D[] = [], dark: THREE.Object3D[] = [];
  const visit = (o: THREE.Object3D, lit: boolean) => {
    const on = lit && o.visible;
    if ((o as THREE.Light).isLight) { if (!on && o.visible) { dark.push(o); o.visible = false; } }
    else if (!o.visible) { hidden.push(o); o.visible = true; }
    for (const c of o.children) visit(c, on);
  };
  visit(scene, true);
  return () => { for (const o of hidden) o.visible = false; for (const o of dark) o.visible = true; };
}
