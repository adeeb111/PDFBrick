// @vitest-environment happy-dom
// Editing a PDF's own text in Edit (tester 2026-12-14): a click on a line finds that line (not one already covered by
// its editable copy), so clicking text changes it as Learn says; and a changed line grows to the right as it is typed
// into, up to the page's margin, instead of wrapping onto a second line that was then saved.
import { describe, expect, it, vi } from 'vitest';
vi.mock('../src/app/state', () => ({ renderer: {}, state: {}, controller: {} }));
import { lineAt, growLine, type Line } from '../src/text/pdf-lines';

const line = (text: string, x: number, y: number, w: number, h = 14): Line => ({ text, x, y, w, h, size: 12, family: 'Arial', bold: false, italic: false, color: '#000000' });

describe('a click on PDF text in Edit', () => {
  const lines = [line('Alpha', 72, 100, 40), line('Beta3', 72, 130, 42)];
  it('finds the line clicked, and none on empty paper', () => {
    expect(lineAt(lines, 90, 137)?.text).toBe('Beta3');
    expect(lineAt(lines, 300, 137)).toBeUndefined();
    expect(lineAt(lines, 90, 200)).toBeUndefined();
  });
  it('leaves a line that already has an editable copy over it', () => {
    expect(lineAt(lines, 90, 137, [{ x: 70, y: 128, w: 46, h: 18 }])).toBeUndefined();
    expect(lineAt(lines, 90, 107, [{ x: 70, y: 128, w: 46, h: 18 }])?.text).toBe('Alpha');
  });
});

describe('a changed line of PDF text', () => {
  /** An editable copy as Edit shows it: its box at x, `w` wide, holding one line `natural` wide when unwrapped. */
  function copy(x: number, w: number, natural: number, html = '<p data-style="pdf" style="white-space:pre-wrap">Beta3 edited</p>') {
    const box = document.createElement('div');
    box.className = 'ork-box';
    Object.assign(box.style, { left: `${x}px`, width: `${w}px` });
    box.innerHTML = `<div class="ork-frame" contenteditable="true">${html}</div>`;
    const ed = box.querySelector<HTMLElement>('.ork-frame')!;
    for (const p of ed.querySelectorAll<HTMLElement>('p')) {
      Object.defineProperty(p, 'scrollWidth', { get: () => (p.style.whiteSpace === 'pre' ? natural : w) });
      Object.defineProperty(p, 'clientWidth', { get: () => w });
    }
    return { box, ed };
  }
  it('grows to the right to stay on one line, and keeps its own white-space', () => {
    const { box, ed } = copy(72, 100, 150);
    expect(growLine(ed, 612)).toBe(152);
    expect(box.style.width).toBe('152px');
    expect(ed.querySelector('p')!.style.whiteSpace).toBe('pre-wrap');
  });
  it('grows no further than the page margin', () => {
    const { box, ed } = copy(500, 60, 400);
    expect(growLine(ed, 612)).toBe(612 - 500 - 36);
    expect(box.style.width).toBe('76px');
  });
  it('does not shrink, and leaves other boxes as they are', () => {
    expect(growLine(copy(72, 200, 80).ed, 612)).toBe(200);
    /* (a text box of the person's own, and a line made into two with Enter) */
    expect(growLine(copy(72, 100, 300, '<p data-style="normal">typed</p>').ed, 612)).toBe(0);
    expect(growLine(copy(72, 100, 300, '<p data-style="pdf">Beta3</p><p data-style="pdf">edited</p>').ed, 612)).toBe(0);
  });
});
