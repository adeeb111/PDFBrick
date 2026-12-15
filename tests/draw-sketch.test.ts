import { describe, it, expect } from 'vitest';
import { recognise, strokeKind, layout } from '../src/draw/sketch';
import { toWeb, toCsv, toDoc, toSlide, toArt, tidy } from '../src/draw/sketch-out';
import type { DPage, DInk } from '../src/draw/model';

const t = (s: string) => s;
let n = 0;
const ink = (pts: [number, number][], w = 2): DInk => ({ id: `k${n++}`, col: '#000', kind: 'pen', pts: pts.map(([x, y]) => [x, y, w]) });
/** a hand-drawn box: round the edges with a little wobble, ending where it began */
const rect = (x: number, y: number, w: number, h: number): DInk => {
  const pts: [number, number][] = [];
  for (let i = 0; i <= 10; i++) pts.push([x + (w * i) / 10, y + (i % 2)]);
  for (let i = 0; i <= 10; i++) pts.push([x + w - (i % 2), y + (h * i) / 10]);
  for (let i = 0; i <= 10; i++) pts.push([x + w - (w * i) / 10, y + h - (i % 2)]);
  for (let i = 0; i <= 10; i++) pts.push([x + (i % 2), y + h - (h * i) / 10]);
  return ink(pts);
};
const line = (x1: number, y1: number, x2: number, y2: number, w = 2) => ink([[x1, y1], [(x1 + x2) / 2, (y1 + y2) / 2 + 1], [x2, y2]], w);
const scribble = (x: number, y: number, w: number, h = 8, sw = 2) => ink(Array.from({ length: 14 }, (_, i) => [x + (w * i) / 13, y + (i % 2 ? h : 0)] as [number, number]), sw);
const pg = (k: DInk[], more: Partial<DPage> = {}): DPage => ({ boxes: [], texts: [], notes: [], links: [], ink: k, tables: [], pics: [], frames: [], covers: [], ...more });

describe('strokes', () => {
  it('tells boxes, lines and scribbles apart', () => {
    expect(strokeKind(rect(10, 10, 200, 100)).k).toBe('rect');
    expect(strokeKind(line(10, 10, 200, 12)).k).toBe('h');
    expect(strokeKind(line(10, 10, 12, 200)).k).toBe('v');
    expect(strokeKind(line(10, 10, 100, 100)).k).toBe('diag');
    expect(strokeKind(scribble(10, 10, 150)).k).toBe('scribble');
  });
});

describe('a sketched web page', () => {
  const page = pg([
    rect(20, 20, 560, 50), scribble(40, 38, 80), rect(420, 30, 70, 30), rect(500, 30, 70, 30),       /* header: name, two menu buttons */
    scribble(40, 110, 300, 18, 4),                                                                     /* a big heading */
    rect(20, 160, 260, 180), line(20, 160, 280, 340), line(280, 160, 20, 340),                          /* a picture */
    rect(320, 160, 260, 180), scribble(340, 180, 200), scribble(340, 200, 190), rect(340, 280, 100, 36),  /* text and a button */
    rect(20, 380, 560, 120), line(20, 420, 580, 420), line(20, 460, 580, 460), line(300, 380, 300, 500),  /* a grid: 3 rows, 2 columns */
  ]);
  const ps = recognise(page);
  it('finds the parts', () => {
    const kinds = ps.map(p => p.kind).sort();
    expect(kinds.filter(k => k === 'header')).toHaveLength(1);
    expect(kinds.filter(k => k === 'picture')).toHaveLength(1);
    expect(kinds.filter(k => k === 'heading')).toHaveLength(1);
    expect(kinds.filter(k => k === 'table')).toHaveLength(1);
    expect(kinds.filter(k => k === 'button').length).toBeGreaterThanOrEqual(3);
    const tb = ps.find(p => p.kind === 'table')!;
    expect(tb.rows!.length).toBe(3); expect(tb.rows![0].length).toBe(2);
  });
  it('lays them out in rows and columns', () => {
    const top = layout(ps);
    expect(top[0].kind).toBe('header');
    expect(top[0].kids.length).toBe(3);
  });
  it('makes a real web page', () => {
    const html = toWeb(ps, t);
    expect(html).toContain('<header class="site-wrap site-header">');
    expect(html).toContain('<nav class="site-menu"');
    expect((html.match(/<h1>/g) ?? []).length).toBe(1);
    expect(html).toContain('class="sk-pic"');
    expect(html).toContain('class="site-button"');
    expect(html).toContain('<table class="sk-table">');
    expect(html).toMatch(/--cols:6fr 6fr/);
  });
  it('takes corrections', () => {
    const btn = ps.find(p => p.kind === 'button' && p.y > 250)!;
    const fixed = recognise(page, new Map([[btn.id, { kind: 'link', text: 'Read more', href: 'about.html' }]]));
    expect(toWeb(fixed, t)).toContain('<a href="about.html">Read more</a>');
  });
  it('makes a document and a slide', () => {
    expect(toDoc(ps, t)).toContain('<h1>Your heading</h1>');
    const s = toSlide(ps, t);
    expect(s.frames.some(f => f.ph === 'title')).toBe(true);
    expect(s.tables).toHaveLength(1);
    for (const f of s.frames) { expect(f.x).toBeGreaterThanOrEqual(0); expect(f.x + f.w).toBeLessThanOrEqual(961); }
  });
  it('keeps the art with real links over it', () => {
    const html = toArt({ img: 'data:image/png;base64,AAAA', box: { x: 0, y: 0, w: 600, h: 520 }, pieces: ps }, t, { title: 'Shop' });
    expect(html).toContain('<h1 class="art-words">Shop</h1>');
    expect((html.match(/class="art-hit"/g) ?? []).length).toBeGreaterThanOrEqual(3);
  });
});

describe('a grid to a sheet', () => {
  it('puts the words written in its cells into them', () => {
    const page = pg([line(0, 0, 300, 0), line(0, 40, 300, 40), line(0, 80, 300, 80), line(0, 0, 0, 80), line(150, 0, 150, 80), line(300, 0, 300, 80)],
      { texts: [{ id: 'a', text: 'Item', x: 10, y: 25 }, { id: 'b', text: 'Price', x: 160, y: 25 }, { id: 'c', text: 'Tea', x: 10, y: 65 }, { id: 'd', text: '=4', x: 160, y: 65 }] });
    expect(toCsv(recognise(page))).toBe('Item,Price\r\nTea,"\'=4"\r\n');
  });
  it('says there is no grid', () => expect(toCsv(recognise(pg([scribble(0, 0, 100)])))).toBeNull());
});

describe('tidy', () => {
  it('makes rough boxes and lines clean, leaves scribbles', () => {
    const r = tidy(pg([rect(10, 10, 100, 60), line(0, 100, 200, 103), scribble(0, 200, 100)]));
    expect(r.changed).toBe(2);
    expect(r.page.boxes).toHaveLength(1);
    expect(r.page.ink.filter(k => k.straight)).toHaveLength(1);
    expect(r.page.ink).toHaveLength(2);
  });
});

describe('after Tidy shapes', () => {
  it('reads the clean boxes and lines the same way', () => {
    const page = pg([rect(20, 20, 260, 180), line(20, 20, 280, 200), line(280, 20, 20, 200), rect(20, 240, 400, 120), line(20, 280, 420, 280), line(220, 240, 220, 360)]);
    const before = recognise(page).map(q => q.kind).sort(), after = recognise(tidy(page).page).map(q => q.kind).sort();
    expect(after).toEqual(before);
    expect(before).toEqual(['picture', 'table']);
  });
});

describe('tracing', () => {
  it('turns traced patches into filled shapes where the picture was, biggest first', async () => {
    const { traceToInk } = await import('../src/draw/trace');
    let i = 0;
    const sq = (x: number, y: number, s: number) => ({ segments: [{ type: 'L' as const, x1: x, y1: y, x2: x + s, y2: y }, { type: 'L' as const, x1: x + s, y1: y, x2: x + s, y2: y + s }, { type: 'L' as const, x1: x + s, y1: y + s, x2: x, y2: y + s }, { type: 'Q' as const, x1: x, y1: y + s, x2: x - 2, y2: y + s / 2, x3: x, y3: y }], boundingbox: [x, y, x + s, y + s] as [number, number, number, number] });
    const ink = traceToInk({ width: 100, height: 50, palette: [{ r: 255, g: 0, b: 0, a: 255 }, { r: 0, g: 0, b: 0, a: 0 }], layers: [[sq(10, 10, 5), sq(0, 0, 40), { ...sq(1, 1, 3), isholepath: true }], [sq(50, 10, 20)]] }, { x: 100, y: 200, w: 200, h: 100 }, 10, () => `K:${i++}`);
    expect(ink).toHaveLength(2);
    expect(ink[0].fill).toBe('#FF0000');
    expect(ink[0].pts[0]).toEqual([100, 200, 0.4]);
    expect(ink[0].pts[1]).toEqual([180, 200, 0.4]);
    expect(ink[0].pts.length).toBe(1 + 3 + 4);
  });
});
