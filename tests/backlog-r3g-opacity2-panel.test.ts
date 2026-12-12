// Round-3 follow-up, opacity2 group (T106-3b): the Draw panel's Opacity field shows for a picked line, picked words and
// picked pen strokes too, not only for a box, and sets the opacity of everything picked.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { emptyPage, setOpacity, opFromPercent, type DPage } from '../src/draw/model';

const pg = (): DPage => ({
  ...emptyPage(),
  boxes: [{ id: 'DB:1', text: 'A', shape: 'box', x: 0, y: 0, w: 10, h: 10 }, { id: 'DB:2', text: 'B', shape: 'box', x: 50, y: 0, w: 10, h: 10, op: 0.2 }],
  links: [{ id: 'DL:1', a: 'DB:1', b: 'DB:2' }],
  texts: [{ id: 'DT:1', text: 'x', x: 0, y: 0 }],
  ink: [{ id: 'K:1', col: '#000000', kind: 'pen', pts: [[0, 0, 2], [5, 5, 2]] }, { id: 'K:2', col: '#000000', kind: 'hl', pts: [[0, 0, 12], [5, 5, 12]] }],
});

describe('the Opacity field sets every picked item (T106-3b)', () => {
  it('a line, words and strokes picked together all take it; what is not picked keeps its own', () => {
    const p = pg();
    setOpacity(p, new Set(['DL:1', 'DT:1', 'K:1', 'K:2']), opFromPercent('40'));
    expect([p.links[0].op, p.texts[0].op, p.ink[0].op, p.ink[1].op]).toEqual([0.4, 0.4, 0.4, 0.4]);
    expect([p.boxes[0].op, p.boxes[1].op]).toEqual([undefined, 0.2]);
  });
  it('100 % (or an empty field) makes them solid again, leaving no op behind', () => {
    const p = pg();
    setOpacity(p, new Set(['DB:2', 'DL:1']), 0.5);
    setOpacity(p, new Set(['DB:2', 'DL:1']), opFromPercent('100'));
    expect('op' in p.boxes[1] || 'op' in p.links[0]).toBe(false);
  });
});

describe('the panel shows the field for them (T106-3b)', () => {
  const src = readFileSync('src/workspaces/draw.ts', 'utf8');
  const panel = src.slice(src.indexOf('function panel()'), src.indexOf('function wirePanel()'));
  it('in the box, both line sections and the section picked words and strokes show', () => {
    expect(panel.match(/opRow\(box\.op\)/g)?.length).toBe(1);
    expect(panel.match(/opRow\(link\.op\)/g)?.length).toBe(2);
    expect(panel).toMatch(/opItem = \[\.\.\.p\.texts, \.\.\.p\.ink\]\.find\(x => ui\.sel\.has\(x\.id\)\)/);
    expect(panel).toMatch(/\$\{opItem \? opRow\(opItem\.op\) : ''\}/);
  });
  it('the field sets what is picked, not only one box', () => {
    expect(src).toMatch(/t\.dataset\.f === 'op' && ui\.sel\.size\) \{ const op = opFromPercent\(t\.value\), ids = new Set\(ui\.sel\); change\(q => setOpacity\(q, ids, op\)\); \}/);
  });
});
