import { clamp, smooth } from '../../engine/math';
import type { Walk } from './onFoot';

export interface RecoveryInput {
  runX?: number;
  runY?: number;
  flip?: boolean;
}
export interface FallenRider {
  /** Present when the player is free to run about: see onFoot.ts. */ walk?: Walk;
  age:number; side:number; x:number; y:number; z:number;
  limit?:number; away?:boolean; offset:number; mount:number; flip:number; queued:boolean; running:boolean;
}
export const REMOUNT_TIME=2.85;
export const eject=(side:number,x:number,y:number,z:number):FallenRider=>({
  age:0,side,x,y,z,offset:0,mount:0,flip:0,queued:false,running:false
});

// Offset follows the road cross-section. Positive is screen right. Keep the
// rider on the bike's side of the lane so a return can't skip past the saddle.
export function recover(f:FallenRider, dt:number, input:RecoveryInput={}, limit=4.5) {
  f.age+=dt;
  if (input.flip && f.flip===0 && f.mount===0) f.queued=true;
  const reach=Math.min(limit,2.95);
  if (f.age<1.26) {
    f.offset=f.side*reach*(1-Math.pow(1-clamp(f.age/.62,0,1),2));
    return false;
  }
  if (f.mount>0) {
    f.mount=Math.min(1,f.mount+dt/.34);
  } else {
    const x=input.runX??0, y=input.runY??0;
    const toward=f.age>=4 ? 1 : Math.abs(x)>.18 ? -f.side*x : Math.abs(y)>.18 ? y : 0;
    f.away=toward<0 && !f.queued && !f.flip;
    const distance=Math.abs(f.offset);
    if (f.queued) {
      f.queued=false;
      f.flip=.001;
    }
    if (f.flip>0) {
      const prev=f.flip;
      f.flip=Math.min(1,prev+dt/.72);
      f.offset*= (1-smooth(f.flip))/(1-smooth(prev));
      if (f.flip===1) f.mount=.001;
    } else if (toward) {
      f.running=true;
      f.offset=f.side*clamp(distance-toward*dt*5.8,0,limit);
      if (Math.abs(f.offset)<=.6) f.mount=.001;
    } else if (f.running) {
      f.offset=f.side*Math.max(0,distance-2.4*dt);
      if (Math.abs(f.offset)<=.6) f.mount=.001;
    } else {
      f.offset=f.side*reach*(1-.8*clamp((f.age-1.26)/1.25,0,1));
      f.mount=smooth((f.age-2.51)/.34);
    }
  }
  if (f.mount>0) f.offset=f.side*Math.min(.6,Math.abs(f.offset),.6*(1-f.mount));
  return f.mount>=1 || (!f.running && !f.flip && f.age>=REMOUNT_TIME);
}

export function clearsBike(f:FallenRider) {
  return f.flip>.2 && f.flip<.8;
}

export function riderHit(f:FallenRider, bike:{x:number;z:number;px:number;pz:number}, y:number, py=y) {
  if (clearsBike(f)) return false;
  const dx=bike.x-bike.px,dz=bike.z-bike.pz;
  const u=clamp(((f.x-bike.px)*dx+(f.z-bike.pz)*dz)/(dx*dx+dz*dz || 1),0,1);
  return Math.abs(py+(y-py)*u-f.y)<=1.25 && Math.hypot(bike.px+dx*u-f.x,bike.pz+dz*u-f.z)<=.95;
}
