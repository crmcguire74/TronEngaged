import { describe, expect, it } from 'vitest';
import { Menu, type Item } from '../ui/menu';

describe('📜 long menus', () => {
  it('pages to the last row and back without wrapping, skipping headings', () => {
    const m = new Menu(), items: Item[] = Array.from({ length: 33 }, (_, i): Item => i % 8 === 7 ? { kind: 'title', label: 't' + i } : { kind: 'button', label: 'b' + i, action: () => {} });
    m.open(() => ({ id: 'x', kicker: '', title: '', items }));
    const seen: number[] = []; for (let k = 0; k < 9; k++) { m.skip(5); seen.push(m.focus); }
    expect(seen).toEqual([...seen].sort((a, b) => a - b)); expect(m.focus).toBe(32); expect(seen.every((i) => items[i].kind === 'button')).toBe(true);
    for (let k = 0; k < 9; k++) m.skip(-5); expect(m.focus).toBe(0);
  });
});
