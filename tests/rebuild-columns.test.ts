import { describe, it, expect } from 'vitest';
import { toLines } from '../src/rebuild/extract';
import type { PdfTextRun } from '@embedpdf/models';

const run = (x: number, y: number, w: number, text: string) => ({ text, rect: { origin: { x, y }, size: { width: w, height: 10 } }, fontSize: 10, font: { name: 'Arial', familyName: 'Arial', weight: 400, italic: false }, color: { red: 0, green: 0, blue: 0 } }) as unknown as PdfTextRun;

describe('Rebuild reading order', () => {
  it('reads two columns down the left, then the right, under a full-width title', () => {
    const runs = [run(50, 20, 500, 'Title across both columns')];
    for (let i = 0; i < 10; i++) { runs.push(run(50, 60 + i * 14, 230, `left ${i}`)); runs.push(run(320, 60 + i * 14, 230, `right ${i}`)); }
    const text = toLines(runs).map(l => l.runs.map(r => r.text).join(' '));
    expect(text[0]).toBe('Title across both columns');
    expect(text.slice(1, 11)).toEqual(Array.from({ length: 10 }, (_, i) => `left ${i}`));
    expect(text.slice(11)).toEqual(Array.from({ length: 10 }, (_, i) => `right ${i}`));
  });
  it('keeps a table (short cells) as rows', () => {
    const runs = [];
    for (let i = 0; i < 10; i++) { runs.push(run(50, 60 + i * 14, 40, `a${i}`)); runs.push(run(400, 60 + i * 14, 40, `b${i}`)); }
    expect(toLines(runs).map(l => l.runs.length)).toEqual(Array(10).fill(2));
  });
});
