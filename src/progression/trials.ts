import { CYCLE_TIERS } from './tiers/cycles';
import { DISC_TIERS } from './tiers/discs';
import type { TierDefinition } from './types';

export const CAMPAIGN_SIZE = CYCLE_TIERS.length + DISC_TIERS.length;

// Borrow elite layouts and enemy logic, with loaned abilities and a separate score for the run.
const sprint = CYCLE_TIERS[47], survival = CYCLE_TIERS[80], finale = DISC_TIERS[83];
export const TRIALS: readonly TierDefinition[] = [
  {
    ...sprint, trialNumber: 1, name: 'Solar Break', unlocks: [],
    brief: 'Finish in the top three. Boost through gold gates to vault over sweepers. Coast to recharge your capacitor.',
    modifiers: [...sprint.modifiers, 'capacitor', 'discs'],
    params: { ...sprint.params, passPlace: 3, pads: 8 },
  },
  {
    ...survival, trialNumber: 2, name: 'Shadow Circuit', unlocks: [],
    brief: 'Survive 30 seconds or clear the pack. Change levels on the ramps and use your disc to cut off a pursuit.',
    params: { ...survival.params, seconds: 30, speed: 26 },
    enemies: [{ type: 'champion', count: 1, difficulty: 0.86 }, { type: 'aggressor', count: 3, difficulty: 0.74 }],
    modifiers: [...survival.modifiers, 'ion-lanes', 'capacitor'],
  },
  {
    ...finale, trialNumber: 3, name: 'Totality', unlocks: [],
    brief: 'Face Eclipse in Meridian Vault. Intercept drones for rail shots and gold Wardens to stun Eclipse. Parry for extra damage or dodge to recharge shield.',
    params: { ...finale.params, shieldMul: 1.35 },
    modifiers: [...finale.modifiers, 'counterflow', 'rebound', 'pickups'],
  },
];
