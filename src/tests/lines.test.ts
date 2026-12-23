import dropins from '../../public/game-assets/dropins.json';
import { describe, expect, it } from 'vitest';
import { LINES, lineKey, lostSet } from '../app/lines';

describe('announcer lines', () => {
  const clips = new Set((dropins.audio as string[]).filter((f) => f.startsWith('vo_')).map((f) => f.slice(3).replace(/\.[^.]+$/, '')));
  it('every line has a recording', () => { for (const l of new Set(Object.values(LINES).flat())) expect(clips.has(lineKey(l)), l).toBe(true); });
  it('the lines heard most have plenty of company', () => { for (const k of ['takedown', 'wallKill', 'derezWall', 'lostWall', 'lostTrail', 'reform'] as const) expect(new Set(LINES[k]).size, k).toBeGreaterThan(3); });
  it('a loss is blamed on what caused it', () => { expect(lostSet('trail', true)).toBe('lostOwn'); expect(lostSet('trail')).toBe('lostTrail'); expect(lostSet('wall')).toBe('lostWall'); expect(lostSet('disc')).toBe('lost'); });
});
