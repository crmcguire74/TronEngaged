import { expect, test } from 'vitest';
import { DiscSim, emptyIntent } from '../games/discs/sim';
import { ARMS, STAFF_HITS, WAVE_COST } from '../games/discs/melee';
import { buildDiscConfig } from '../progression/build';
import { DISC_TIERS } from '../progression/tiers/discs';
import { DT } from './bots';

const routes = DISC_TIERS.filter((t) => t.modifiers.includes('roam'));
const armed = () => {
  const sim = new DiscSim(buildDiscConfig(routes[0], 'standard')), r = sim.cfg.arena.racks![0]; sim.player.x = sim.player.px = r.x; sim.player.z = sim.player.pz = r.z + 0.3; sim.step(DT, emptyIntent()); return sim;
};

test('a street holds at most two staff racks', () => { // 🥢
  for (const t of routes) expect(buildDiscConfig(t, 'standard').arena.racks!.length).toBeLessThanOrEqual(2);
});

test('a staff stays in hand until it is stowed or spent, then the discs return', () => { // 🔋
  const sim = armed(), P = sim.player; expect(P.staff).toBe(STAFF_HITS); expect(P.staffOut).toBe(true);
  for (let i = 0; i < 200; i++) sim.step(DT, emptyIntent()); expect(P.staffOut).toBe(true);
  sim.melee.stow(); expect(P.staffOut).toBe(false); expect(P.staff).toBe(STAFF_HITS); sim.melee.stow();
  P.ax = 0; P.az = -1; let spent = false;
  for (let n = 0; n < STAFF_HITS / WAVE_COST; n++) { sim.step(DT, { ...emptyIntent(), wave: true }); spent ||= sim.events.some((e) => e.type === 'staffSpent'); for (let i = 0; i < 90; i++) sim.step(DT, emptyIntent()); }
  expect(spent).toBe(true); expect(P.staff).toBe(0); expect(P.staffOut).toBe(false);
});

test('swinging at nothing costs no charge', () => {
  const sim = armed(); for (let n = 0; n < 6; n++) { sim.step(DT, { ...emptyIntent(), swing: true }); for (let i = 0; i < 70; i++) sim.step(DT, emptyIntent()); } expect(sim.player.staff).toBe(STAFF_HITS);
});

test('a dropped weapon is spent after its own number of throws and never leaks to a plain disc', () => { // 🔱
  const t = DISC_TIERS.find((x) => x.modifiers.includes('armory'))!, sim = new DiscSim(buildDiscConfig(t, 'apprentice')), P = sim.player;
  P.arms = { kind: 'trident', ammo: ARMS.trident.ammo }; P.maxHp = P.hp = 1e6; let thrown = 0;
  for (let i = 0; i < 40 / DT && P.arms && sim.state === 'active'; i++) { sim.step(DT, { ...emptyIntent(), ax: 0, ay: 1, az: 0, throwHeld: i % 120 < 60 }); thrown += sim.events.filter((e) => e.type === 'throw' && e.id === P.id).length; sim.events.length = 0; }
  expect(P.arms).toBeNull(); expect(thrown).toBe(ARMS.trident.ammo);
});
