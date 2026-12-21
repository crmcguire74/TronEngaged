import type { Track } from './track';

export interface Apex {
  idx: number;
  offset: number;
  half: number;
}

/** Spread alternating gates around the lap. Prefer clear stretches and keep a
 * full steering interval between targets even on a short street circuit. */
export function slalom(t:Track, pressure:number, busy:number[]): Apex[] {
  const gates:Apex[] = [];
  const count = 3 + Math.floor(pressure*3);
  for (let i=0;i<count;i++) {
    const ideal = Math.round(t.n*(i+.55)/count);
    let idx = ideal, best = -Infinity;
    const span = Math.floor(.24*t.n/count);
    for (let k=ideal-span;k<=ideal+span;k++) {
      let clearance = Math.min(54,k*t.step,(t.n-k)*t.step);
      for (const obstacle of busy) clearance = Math.min(clearance,Math.abs(k-obstacle)*t.step);
      const score = clearance - Math.abs(k-ideal)*t.step*.09 - Math.abs(t.curv[k])*90;
      if (score>best) { best=score; idx=k; }
    }
    gates.push({idx,offset:(i%2 ? -1 : 1)*t.width*.21,half:2.65-pressure*.94});
  }
  return gates;
}

/** Each rider gets one attempt per gate per lap, including a missed gate.
 * A reverse crossing cannot refill a charge or rebuild a broken streak. */
export class SlalomRun {
  private last = -1;
  streak = 0;

  cross(gates:Apex[], lap:number, from:number, to:number, offset:number, grounded:boolean) {
    if (lap<0 || to<=from) return;
    for (let i=0;i<gates.length;i++) {
      const g = gates[i], order = lap*gates.length+i;
      if (from>=g.idx || to<g.idx || order<=this.last) continue;
      if (order!==this.last+1) this.streak=0;
      this.last=order;
      const hit = grounded && Math.abs(offset-g.offset)<=g.half;
      this.streak=hit ? this.streak%3+1 : 0;
      return this.streak;
    }
  }
}
