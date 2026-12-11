// @vitest-environment happy-dom
// Notebook pictures and outputs, Excalidraw element cap and arrowheads (backlog round 3).
import { describe, it, expect } from 'vitest';
import { notebookToHtml } from '../src/formats/notebook';
import { readExcalidraw } from '../src/formats/diagrams';
import type { DInk } from '../src/draw/model';

const PIC = 'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC';
const nb = (cells: unknown[]) => notebookToHtml(JSON.stringify({ cells }), 'n');

describe('notebook', () => {
  it('a picture in a table cell stays in its cell (T104-6)', async () => {
    const d = await nb([{ cell_type: 'markdown', source: `| a | b |\n|---|---|\n| ![p](data:image/png;base64,${PIC}) | x |\n` }]);
    expect(d.html).toMatch(/<td[^>]*>\s*<img src="data:image\/png/);
    expect(d.html).not.toMatch(/<p>\|/);
    expect(d.pictures).toBe(1);
  });
  it('a pasted picture whose base64 is wrapped over lines is still a picture (T42-8)', async () => {
    const wrapped = PIC.slice(0, 40) + '\n' + PIC.slice(40);
    const d = await nb([{ cell_type: 'markdown', source: '![p](attachment:a.png)', attachments: { 'a.png': { 'image/png': wrapped } } }]);
    expect(d.pictures).toBe(1);
    expect(d.html).toContain(`data:image/png;base64,${PIC}`);
  });
  it('an output in a kind not shown is counted (T44-9)', async () => {
    const d = await nb([{ cell_type: 'code', source: 'w', outputs: [{ output_type: 'display_data', data: { 'application/vnd.jupyter.widget-view+json': { model_id: 'x' } } }] }]);
    expect(d.otherLeft).toBe(1);
  });
  it('an unusable picture falls back to the output text (T45-4)', async () => {
    const d = await nb([{ cell_type: 'code', source: 'p', outputs: [{ output_type: 'display_data', data: { 'image/png': 'not base64!', 'text/plain': '<Figure size 640x480>' } }] }]);
    expect(d.html).toContain('Figure size 640x480');
  });
});

describe('Excalidraw', () => {
  it('elements past 20,000 are counted as left out (H3-21)', () => {
    const elements = Array.from({ length: 20005 }, (_, i) => ({ id: `r${i}`, type: 'rectangle', x: i, y: 0, width: 1, height: 1 }));
    expect(readExcalidraw(JSON.stringify({ elements }))[0].skipped).toBe(5);
  });
  it('a line with an end arrowhead keeps it; a head at the start alone is drawn reversed (T42-9)', () => {
    const [d] = readExcalidraw(JSON.stringify({ elements: [
      { id: 'l', type: 'line', x: 0, y: 0, width: 10, height: 0, points: [[0, 0], [10, 0]], endArrowhead: 'arrow' },
      { id: 'a', type: 'arrow', x: 0, y: 0, width: 10, height: 0, points: [[0, 0], [10, 0]], startArrowhead: 'arrow', endArrowhead: null }] }));
    const ink = d.page.ink as DInk[];
    expect(ink.map(k => k.kind)).toEqual(['arrow', 'arrow']);
    expect(ink[1].pts[0][0]).toBeGreaterThan(ink[1].pts[1][0]);
  });
});
