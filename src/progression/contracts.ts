import type { TierDefinition } from './types';
import type { CycleStats, DiscStats, RaceStats } from './scoring';

export function rank(t: TierDefinition) {
  return Math.max(0, Math.min(1, ((t.endless ? t.id - 1000 : t.id) - 1) / 83));
}

// Side objectives never block progression. Only bank the bonus on a successful run.
type Counters = Pick<DiscStats, 'parries' | 'ricochetHits' | 'maxCombo'> &
  Pick<CycleStats, 'nearMisses' | 'grindMeters' | 'trapKills'> &
  Pick<RaceStats, 'cleanSections' | 'driftMeters'> & { breaches: number; intercepts:number; pylons:number; arches:number };
export function contract(t: TierDefinition) {
  const level = rank(t), band = Math.floor(level * 2.99);
  const goal = (key: keyof Counters, label: string, target: number) =>
    ({ key, label, target, bonus: 350 + 50 * Math.floor(level * 8) });
  if (t.modifiers.includes('siege') && t.id%2===0) return goal('intercepts','Drone intercepts',t.modifiers.includes('salvo') ? 2 : 1);
  if (t.modifiers.includes('breach')) return goal('pylons','Pillars destroyed',1);
  if (t.modifiers.includes('slalom')) return goal('arches','Cyan arches',2+band);
  if (t.mode === 'discs') {
    if (t.id % 3 === 0) return goal('ricochetHits', 'Bank hits', 1 + band);
    if (t.id % 3 === 2) return goal('parries', 'Parries', 1 + band);
    return goal('maxCombo', 'Hit streak', 2 + band);
  }
  if (t.mode === 'cycle-combat') {
    if (t.modifiers.includes('relay') || (t.id > 5 && t.id % 5 === 0)) return goal('breaches', 'Boost cuts', 1 + band);
    if (t.id % 3 === 1) return goal('nearMisses', 'Close calls', 1 + band);
    if (t.id % 3 === 0) return goal('trapKills', 'Wall traps', Math.min(1 + band, t.enemies.reduce((n, e) => n + e.count, 0)));
    return goal('grindMeters', 'Wall ride · m', 10 + Math.round(40 * level));
  }
  if (t.id % 3 === 2) return goal('breaches', 'Boost cuts', 1 + band);
  if (t.id % 3 === 1) return goal('driftMeters', 'Drift · m', 30 + Math.round(150 * level));
  return goal('cleanSections', 'Clean sectors', 2 + band);
}

export class ContractRun {
  readonly goal: ReturnType<typeof contract>;
  value = 0;
  constructor(t: TierDefinition) { this.goal = contract(t); }
  get done() { return this.value >= this.goal.target; }
  update(stats: Partial<Counters>) {
    this.value = Math.min(this.goal.target, Math.floor(stats[this.goal.key] ?? 0));
    return this;
  }
  bank(result: {total:number; lines:[string,number][]}, won:boolean) {
    if (!won || !this.done) return;
    result.total += this.goal.bonus;
    result.lines.push(['Contract · ' + this.goal.label, this.goal.bonus]);
  }
}
