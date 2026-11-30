// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { readVsdx, shapeOf } from '../src/draw/visio';

// core-design.vsdx: topogram's synthetic Visio page (a master, shapes, a group, a glued connector, a free line, a picture)
describe('Visio import (TopoDraw port)', () => {
  const [pg] = readVsdx(new Uint8Array(readFileSync('tests/fixtures/drawings/core-design.vsdx')));
  it('reads the page, its shapes and their kinds', () => {
    expect(pg.name).toBe('Core');
    const t = (s: string) => pg.page.boxes.find(b => b.text === s)!;
    expect(t('PE2-TOR').shape).toBe('router');                       /* its master is a Router */
    expect(t('SAR2-OTT').fill).toBe('#9BBB59');
    expect(t('Switch A').icon).toBe('switch');                       /* inside a group, a device icon */
    expect(pg.page.texts.some(x => x.text === 'Label only')).toBe(true);
  });
  it('joins a glued connector to its two shapes, keeps a free line, and the picture', () => {
    const l = pg.page.links[0], a = pg.page.boxes.find(b => b.id === l.a)!, b = pg.page.boxes.find(b => b.id === l.b)!;
    expect([a.text, b.text, l.label, l.arrow, l.dash]).toEqual(['PE2-TOR', 'SAR2-OTT', '10G', 'to', 'dash']);
    expect(pg.page.ink.length).toBe(1);
    expect(pg.page.pics.length).toBe(1);
  });
  it('turns Visio inches from the bottom into points from the top', () => {
    const pe = pg.page.boxes.find(b => b.text === 'PE2-TOR')!;
    expect(pe.x).toBeCloseTo(2 * 72, 0);
    expect(pe.y).toBeCloseTo(pg.h - 6 * 72, 0);
  });
  it('names devices by their master', () => {
    expect(shapeOf('Router 7750', false)).toEqual({ shape: 'router' });
    expect(shapeOf('Firewall', false)).toEqual({ shape: 'box', icon: 'firewall' });
    expect(shapeOf('Ellipse', true)).toEqual({ shape: 'circle' });
  });
});
