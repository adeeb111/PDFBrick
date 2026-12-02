// @vitest-environment happy-dom
// Draw, 0.7.1 test findings: draw.io export, lasso resize, format painter, Mermaid forms, undo steps.
import { describe, it, expect } from 'vitest';
import { exportDrawio, scaleItems, formatOf, applyFormat } from '../src/draw/features';
import { toPrims } from '../src/draw/display';
import { emptyPage, type DPage } from '../src/draw/model';
import { parseMermaid, mermaidClip } from '../src/draw/mermaid';
import { DrawStore } from '../src/draw/store';

const cells = (xml: string) => [...new DOMParser().parseFromString(xml, 'application/xml').getElementsByTagName('mxCell')].map(c => ({ id: c.getAttribute('id'), style: c.getAttribute('style') ?? '', target: c.getAttribute('target'), value: c.getAttribute('value') }));

describe('Save as draw.io', () => {
  const p: DPage = { ...emptyPage(),
    boxes: [
      { id: 'A', text: 'Big words', shape: 'box', x: 100, y: 100, w: 120, h: 60, fs: 20, color: '#FF0000', fill: '#FFFF00', b: false },
      { id: 'B', text: 'Switch B', shape: 'box', icon: 'switch', x: 400, y: 100, w: 36, h: 36, color: '#1F5FD6' },
      { id: 'N', text: 'Notes-layer box', shape: 'box', x: 250, y: 300, w: 100, h: 40, layer: 'notes' },
    ],
    links: [
      { id: 'L1', a: 'A', b: 'B', width: 4, color: '#00AA00' },
      { id: 'L2', a: 'A', b: 'B', lt: 'lsp' },
      { id: 'L3', a: 'A', b: 'B', radio: true, color: '#1F5FD6' },
      { id: 'L4', a: 'A', b: 'N' },
      { id: 'L5', a: 'A', b: 'B', ja: { u: 0, v: 1 }, jb: { u: 0, v: 1 }, curve: 'elbow' },
    ],
    texts: [{ id: 'T', text: 'Red heading', x: 50, y: 400, size: 18, color: '#C00000', b: true }],
    frames: [{ id: 'F', x: 10, y: 500, w: 200, h: 40, html: '<p>First line</p>' }],
    ink: [{ id: 'K', col: '#FF0000', kind: 'pen', pts: [[10, 10, 2], [50, 60, 2], [90, 20, 2]] }],
    covers: [{ id: 'C', x: 0, y: 0, w: 30, h: 10, fill: '#FFFFFF' }],
  };
  const c = cells(exportDrawio(p, { notes: false, drawing: true })), by = (id: string) => c.find(x => x.id === id);
  it('keeps a typed line\'s look and a wireless line is marked (PT-120)', () => {
    expect(by('L2')!.style).toMatch(/curved=1;.*dashed=1;strokeColor=#D4537E;strokeWidth=2.5;/);
    expect(by('L3')!.style).toMatch(/dashed=1/);
  });
  it('keeps text sizes and colours, line weights and ports (PT-121)', () => {
    expect(by('A')!.style).toContain('fontSize=20;');
    expect(by('T')!.style).toContain('fontColor=#C00000;');
    expect(by('L1')!.style).toContain('strokeWidth=4;');
    expect(by('L5')!.style).toMatch(/exitX=0.5;exitY=1;.*entryX=0.5;entryY=1;/);
  });
  it('leaves out a line whose box is left out (PT-122)', () => {
    expect(by('N')).toBeUndefined();
    expect(by('L4')).toBeUndefined();
  });
  it('writes a device as its icon with the name under it (PT-123)', () => {
    expect(by('B')!.style).toMatch(/shape=image;image=data:image\/svg\+xml,[A-Za-z0-9+/=]+;.*verticalLabelPosition=bottom;/);
  });
  it('writes text boxes, pen strokes and covers too (PT-459)', () => {
    expect(by('F')!.value).toBe('<p>First line</p>');
    expect(by('K')!.style).toContain('strokeColor=#FF0000;');
    expect(by('C')!.style).toContain('fillColor=#FFFFFF;');
  });
});

it('lasso resize scales text at the default size too (PT-128)', () => {
  const p: DPage = { ...emptyPage(), boxes: [
    { id: 'A', text: 'Default size', shape: 'box', x: 100, y: 100, w: 120, h: 50 },
    { id: 'B', text: 'Set 11', shape: 'box', x: 300, y: 100, w: 120, h: 50, fs: 11 },
    { id: 'I', text: 'Icon name', shape: 'box', icon: 'switch', x: 200, y: 200, w: 44, h: 44 },
  ] };
  scaleItems(p, new Set(['A', 'B', 'I']), { x: 200, y: 150 }, 0.5);
  expect(p.boxes.map(b => b.fs)).toEqual([5.5, 5.5, 5]);
});

it('the format painter copies a line\'s type and look (PT-129)', () => {
  const p: DPage = { ...emptyPage(), boxes: [{ id: 'A', text: 'A', shape: 'box', x: 0, y: 0, w: 50, h: 30 }, { id: 'B', text: 'B', shape: 'box', x: 200, y: 0, w: 50, h: 30 }],
    links: [{ id: 'L1', a: 'A', b: 'B', lt: 'lsp' }, { id: 'L2', a: 'A', b: 'B', color: '#16181D', width: 1.5 }] };
  applyFormat(p, 'L2', formatOf(p, 'L1')!);
  const look = (id: string) => { const pr = toPrims(p).find(x => x.t === 'poly' && x.id === id) as { stroke: string; sw: number; dash?: string }; return [pr.stroke, pr.sw, pr.dash]; };
  expect(look('L2')).toEqual(look('L1'));
});

describe('Mermaid', () => {
  it('reads longer links, the unseen link and words inside an open link (PT-130)', () => {
    for (const s of ['A ---> B', 'A ----> B', 'A ===> B', 'A -..-> B', 'A -- some text --- B']) expect(parseMermaid(`graph TD\n${s}`).edges, s).toHaveLength(1);
    expect(parseMermaid('graph TD\nA -- some text --- B').edges[0]).toMatchObject({ label: 'some text', arrow: '' });
    expect(parseMermaid('graph TD\nA ---> B').edges[0].arrow).toBe('to');
    const g = parseMermaid('graph TD\nA ~~~ B');
    expect(g.nodes.map(n => n.id)).toEqual(['A', 'B']);
    expect(mermaidClip(g, 300, 300).page.links).toHaveLength(0);
  });
  it('reads :::class and A@{ shape, label } (PT-131)', () => {
    expect(parseMermaid('graph TD\nA:::hot --> B').edges).toHaveLength(1);
    expect(parseMermaid('graph TD\nA --> B:::cold').nodes.map(n => n.id)).toEqual(['A', 'B']);
    const g = parseMermaid('graph TD\nA@{ shape: diamond, label: "Check" } --> B');
    expect(g.nodes[0]).toMatchObject({ id: 'A', label: 'Check', shape: 'diamond' });
  });
});

describe('Draw undo', () => {
  const box = (id: string, text: string) => ({ id, text, shape: 'box' as const, x: 100, y: 100, w: 80, h: 40 });
  it('steps follow their pages when a page is added in front (PT-146)', () => {
    const s = new DrawStore();
    s.load('d', new Map([[0, { ...emptyPage(), boxes: [box('A', 'slide 1')] }], [1, { ...emptyPage(), boxes: [box('B', 'slide 2')] }]]));
    s.change('d', 1, p => { p.boxes[0].text = 'slide 2 EDITED'; });
    s.remap('d', [0, 2]);
    s.undo('d');
    const txt = () => [0, 1, 2].map(i => s.page('d', i).boxes.map(b => b.text).join('|'));
    expect(txt()).toEqual(['slide 1', '', 'slide 2']);
    s.redo('d');
    expect(txt()).toEqual(['slide 1', '', 'slide 2 EDITED']);
  });
  it('a new text left empty leaves no step and no change (PT-358)', () => {
    const s = new DrawStore(); s.load('d', new Map([[0, emptyPage()]]));
    s.change('d', 0, q => q.texts.push({ id: 'T1', text: '', x: 10, y: 10 }));
    s.discard('d');
    expect([s.page('d', 0).texts.length, s.canUndo('d'), s.canRedo('d'), s.isDirty('d')]).toEqual([0, false, false, false]);
  });
});
