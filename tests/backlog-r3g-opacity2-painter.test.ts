// Round-3 follow-up, opacity2 group (T106-3b): the format painter (pick up a format, paint it on) carries the opacity
// of boxes, lines, words and strokes too. It goes on whole: painting from a solid item makes the target solid.
import { describe, it, expect } from 'vitest';
import { emptyPage, type DPage } from '../src/draw/model';
import { formatOf, applyFormat } from '../src/draw/features';

const pg = (): DPage => ({
  ...emptyPage(),
  boxes: [{ id: 'DB:1', text: 'A', shape: 'box', x: 0, y: 0, w: 10, h: 10, op: 0.3 }, { id: 'DB:2', text: 'B', shape: 'box', x: 50, y: 0, w: 10, h: 10 }],
  links: [{ id: 'DL:1', a: 'DB:1', b: 'DB:2', op: 0.6 }],
  texts: [{ id: 'DT:1', text: 'x', x: 0, y: 0 }],
  ink: [{ id: 'K:1', col: '#000000', kind: 'pen', pts: [[0, 0, 2], [5, 5, 2]], op: 0.5 }],
  tables: [{ id: 'DTB:1', x: 0, y: 100, cols: [40], rows: [['a']], header: false, fs: 9 }],
});

describe('the format painter copies opacity (T106-3b)', () => {
  it('picks it up from a box, a line, words and a stroke', () => {
    const p = pg();
    expect(['DB:1', 'DL:1', 'DT:1', 'K:1'].map(id => formatOf(p, id)?.op)).toEqual([0.3, 0.6, undefined, 0.5]);
  });
  it('paints it on a box, a line, words and a stroke', () => {
    const p = pg(), f = formatOf(p, 'DB:1')!;
    for (const id of ['DB:2', 'DL:1', 'DT:1', 'K:1']) expect(applyFormat(p, id, f)).toBe(true);
    expect([p.boxes[1].op, p.links[0].op, p.texts[0].op, p.ink[0].op]).toEqual([0.3, 0.3, 0.3, 0.3]);
  });
  it('a solid item\'s format makes the target solid', () => {
    const p = pg();
    applyFormat(p, 'DB:1', formatOf(p, 'DB:2')!);
    applyFormat(p, 'K:1', formatOf(p, 'DT:1')!);
    expect('op' in p.boxes[0] || 'op' in p.ink[0]).toBe(false);
  });
  it('a table\'s format (no opacity of its own) leaves the target\'s opacity alone', () => {
    const p = pg();
    applyFormat(p, 'DB:1', formatOf(p, 'DTB:1')!);
    expect(p.boxes[0].op).toBe(0.3);
  });
  it('a locked item is left alone', () => {
    const p = pg(); p.boxes[1].lock = true;
    expect(applyFormat(p, 'DB:2', formatOf(p, 'DB:1')!)).toBe(false);
    expect(p.boxes[1].op).toBeUndefined();
  });
});
