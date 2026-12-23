// A picked item on a slide: Delete takes it away, Ctrl+D copies it.
import { describe, it, expect } from 'vitest';
import { duplicateItems, removeItems } from '../src/office/slide-items';
import { emptyPage, type DPage } from '../src/draw/model';

const page = (): DPage => Object.assign(emptyPage(), {
  pics: [{ id: 'P:1', x: 10, y: 10, w: 50, h: 50, src: '' }, { id: 'P:2', x: 80, y: 10, w: 50, h: 50, src: '', lock: true }],
  frames: [{ id: 'F:1', x: 0, y: 100, w: 200, h: 40, html: '<p>Words</p>' }, { id: 'LY:1', x: 0, y: 0, w: 10, h: 10, html: '' }],
  groups: [{ items: ['P:1', 'F:1'] }], builds: [{ ids: ['P:1'], effect: 'fade' }],
}) as unknown as DPage;

describe('a picked item on a slide', () => {
  it('is taken away with its group and its click, a locked or master one stays', () => {
    const p = page();
    expect(removeItems(p, new Set(['P:1', 'P:2', 'LY:1']))).toBe(true);
    expect([p.pics.map(x => x.id), p.frames.map(x => x.id), p.groups, p.builds]).toEqual([['P:2'], ['F:1', 'LY:1'], [], undefined]);
    expect(removeItems(p, new Set(['P:2']))).toBe(false);
  });
  it('is copied beside itself, unlocked, under a new id', () => {
    const p = page(), [id] = duplicateItems(p, new Set(['P:2'])), c = p.pics.find(x => x.id === id)!;
    expect([c.x, c.y, c.lock]).toEqual([92, 22, undefined]);
    expect(duplicateItems(p, new Set(['LY:1']))).toEqual([]);
  });
});
