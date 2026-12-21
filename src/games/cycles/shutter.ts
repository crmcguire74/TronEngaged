interface Rider {
  id: number;
  x: number; z: number;
  px: number; pz: number;
  boost: number; discCd: number;
}

/** A moving gap in a vertical plane, aligned to the banking of the road. */
export class Shutter {
  private ready = new Map<number,number>();
  readonly gap: number;

  constructor(readonly x: number, readonly y: number, readonly z: number,
    readonly ax: number, readonly az: number, readonly bank: number,
    readonly half: number, readonly pressure: number, readonly idx = -1) {
    this.gap = Math.min(half * .48, (idx < 0 ? 5.6 : 3.8) * (1 - .37 * pressure));
  }

  // The amber strip narrows with the opening. Measure at the crossing,
  // independently of the render frame and the rider's final position.
  get core() { return this.gap * .38; }

  opening(time: number) {
    const travel = Math.min(this.half - this.gap - .5, this.idx < 0 ? 9 : 5);
    return Math.sin(time * (.53 + .72 * this.pressure) + this.idx * .37) * travel;
  }

  cross(r: Rider, time: number, precision = false) {
    const from = (r.pz-this.z)*this.ax - (r.px-this.x)*this.az;
    const to = (r.z-this.z)*this.ax - (r.x-this.x)*this.az;
    if ((from < 0) === (to < 0) || time < (this.ready.get(r.id) ?? 0)) return;
    const k = from / (from - to);
    const offset = (r.px-this.x + k*(r.x-r.px))*this.ax + (r.pz-this.z + k*(r.z-r.pz))*this.az;
    if (Math.abs(offset) > this.half) return;
    this.ready.set(r.id, time + 3);
    const error = Math.abs(offset-this.opening(time));
    if (error > this.gap) return 'drag';
    r.boost = Math.min(1, r.boost+.4);
    r.discCd = Math.max(0, r.discCd-2);
    return precision && error <= this.core ? 'perfect' : 'clear';
  }
}
