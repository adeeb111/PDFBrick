// Fixes from the 0.7.0 Draw audit: values from a file checked, covers kept where they belong, states within a budget,
// Mermaid comments, OCR rows.
import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { sanitizePage, emptyPage, LINK_MAX_SHIFT, type DPage } from '../src/draw/model';
import { copyItems, pasteClip, scaleItems } from '../src/draw/features';
import { saveDrawingsOp, statesToKeep, STATES_MAX_CHARS } from '../src/draw/pdf';
import { parseMermaid } from '../src/draw/mermaid';
import { cpPlan } from '../src/draw/compute-plan.js';

const box = (id: string, go?: number) => ({ id, text: id, shape: 'box', x: 100, y: 100, w: 80, h: 40, ...(go !== undefined ? { go } : {}) });

describe('a drawing read from a file', () => {
  it('a page jump that is not a whole page number is dropped', () => {
    const p = sanitizePage({ boxes: [box('A', 1.5), box('B', 2), box('C', -1)] });
    expect(p.boxes.map(b => b.go)).toEqual([undefined, 2, undefined]);
  });
  it('a fractional jump left in a drawing does not stop it being put into the PDF', async () => {
    const d = await PDFDocument.create(); d.addPage([300, 300]); d.addPage([300, 300]);
    const page: DPage = { ...emptyPage(), boxes: [{ ...box('A', 1.5), shape: 'box' }, { ...box('B', 2), shape: 'box', x: 200 }] };
    const out = await saveDrawingsOp(new Map([[0, page]]), 'editable').run(await d.save());
    expect(out.length).toBeGreaterThan(0);
  });
  it('a right-angle link cannot be moved far off the page', () => {
    const p = sanitizePage({ boxes: [box('A'), box('B')], links: [{ id: 'L', a: 'A', b: 'B', curve: 'elbow', em: 1e6 }] });
    expect(p.links[0].em).toBe(LINK_MAX_SHIFT);
  });
  it('a Word-style body keeps sane settings only', () => {
    const p = sanitizePage({ frames: [{ id: 'F', x: 0, y: 0, w: 100, h: 20, html: '<p>x</p>', flow: { margin: -50, paper: 'tabloid', bg: 'red; x', numbers: true } }] });
    expect(p.frames[0].flow).toEqual({ margin: 0, numbers: true });
  });
});

describe('covers', () => {
  const withCover = (): DPage => ({ ...emptyPage(), boxes: [{ ...box('A'), shape: 'box' }], covers: [{ id: 'CV', x: 10, y: 10, w: 50, h: 20, fill: '#FFFFFF' }] });
  it('are pasted only back on the page they came from', () => {
    const p = withCover(), clip = { ...copyItems(p, new Set(['A', 'CV'])), from: 'doc#0' };
    const other = emptyPage(); pasteClip(other, clip, 0, 0, 'doc#1');
    expect(other.covers).toEqual([]);
    expect(other.boxes).toHaveLength(1);
    pasteClip(p, clip, 10, 10, 'doc#0');
    expect(p.covers).toHaveLength(2);
  });
  it('scale with the rest of a lasso selection', () => {
    const p = withCover();
    scaleItems(p, new Set(['CV']), { x: 0, y: 0 }, 2);
    expect(p.covers[0]).toMatchObject({ x: 20, y: 20, w: 100, h: 40 });
  });
});

describe('captured states in a saved file', () => {
  it('keep the newest that fit the budget', () => {
    const big = (id: string) => ({ id, at: 0, label: id, pages: [[0, { ...emptyPage(), texts: [{ id: 'T', text: 'x'.repeat(STATES_MAX_CHARS / 3.2), x: 0, y: 0 }] }]] as [number, DPage][] });
    expect(statesToKeep([big('1'), big('2'), big('3'), big('4')]).map(s => s.id)).toEqual(['2', '3', '4']);
  });
});

describe('Mermaid', () => {
  it('%% inside a quoted label is part of the label', () => {
    const g = parseMermaid('graph TD\n  A["100%% sure"] --> B %% a comment');
    expect(g.nodes.find(n => n.id === 'A')?.label).toBe('100%% sure');
    expect(g.nodes.map(n => n.id)).toEqual(['A', 'B']);
  });
});

describe('Build from picture: text rows', () => {
  it('words drifting down a tall row stay one row', () => {
    const W = 400, H = 200, px = new Uint8ClampedArray(W * H * 4).fill(255);
    const words = [{ x: 10, y: 50, w: 40, h: 10, text: 'one' }, { x: 55, y: 50, w: 40, h: 24, text: 'two' }, { x: 100, y: 62, w: 40, h: 12, text: 'three' }];
    const plan = cpPlan(px, W, H, words);
    expect(plan.texts.map((t: { text: string }) => t.text)).toEqual(['one two three']);
  });
});
