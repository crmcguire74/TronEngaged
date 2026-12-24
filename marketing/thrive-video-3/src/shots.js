// 🎬 Which scene is on screen. Every cut is a focus pull: one scene melts into blur, the next one sharpens out of it.
import {SHOT, clamp, mix, smooth} from './clock.js';
import {buildTitle} from './scenes/title.js';
import {buildPlace} from './scenes/place.js';
import {buildMissing} from './scenes/missing.js';
import {buildSource} from './scenes/source.js';
import {buildBalance} from './scenes/balance.js';
import {buildClose} from './scenes/close.js';
const BUILD = {title: buildTitle, place: buildPlace, missing: buildMissing, source: buildSource, balance: buildBalance, close: buildClose};
const OUT = .22, IN = .5;
const pulled = (key, end) => async (gl, url) => {
  const shot = await BUILD[key](gl, url), a = SHOT[key], b = SHOT[end];
  const blur = (t) => Math.max(a > 0 && key !== 'close' ? 1 - smooth(clamp((t - a + .02) / IN)) : 0, b < SHOT.end && end !== 'close' ? clamp((t - b + OUT) / OUT) ** 2 : 0);
  const at = (t) => { const v = shot.at(t), k = blur(t), F = v.focus; return k < .002 ? v : {...v, focus: mix(F, F * .5, k), aperture: mix(v.aperture, Math.max(v.aperture, .034 * F), k), lightAperture: mix(v.lightAperture ?? v.aperture, .05 * F, k), spp: Math.round(mix(v.spp, 46, Math.min(1, k * 3)))}; };
  return {...shot, at};
};
const ORDER = Object.keys(SHOT).filter((k) => BUILD[k]);
const NEXT = Object.fromEntries(Object.keys(SHOT).map((k, i, a) => [k, a[i + 1]]));
export const SHOTS = Object.freeze(Object.fromEntries(ORDER.map((k) => [k, pulled(k, NEXT[k])])));
export const shotAt = (t) => ORDER.findLast((k) => t >= SHOT[k]) ?? ORDER[0];
