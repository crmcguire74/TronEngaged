/** One contact per rider per six seconds. Fixed-step sim owns motion and contacts. */
export class FluxField {
  private cooldown = new Map<number,number>();
  constructor(public x:number, public z:number, readonly radius:number, public y = 0) {}
  touch(time:number, rider:{ id:number; x:number; z:number; boosting:boolean }) {
    if ((this.cooldown.get(rider.id) ?? 0) > time ||
      (this.x-rider.x)**2 + (this.z-rider.z)**2 > this.radius**2) return;
    this.cooldown.set(rider.id,time+6);
    return rider.boosting ? 'cut' : 'drag';
  }
}
