// 🎬 Which scene is on screen
import {SHOT} from './clock.js';
import {buildRing} from './scenes/ring.js';
import {buildPapers} from './scenes/papers.js';
import {buildStacks} from './scenes/stacks.js';
import {buildTrace} from './scenes/trace.js';
import {buildScale} from './scenes/scale.js';
import {buildDawn} from './scenes/dawn.js';
export const SHOTS = Object.freeze({ring: buildRing, papers: buildPapers, stacks: buildStacks, trace: buildTrace, scale: buildScale, dawn: buildDawn});
export const shotAt = (t) => ['dawn', 'scale', 'trace', 'stacks', 'papers'].find((k) => t >= SHOT[k]) ?? 'ring';
