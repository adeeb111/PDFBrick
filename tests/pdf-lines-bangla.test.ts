// @vitest-environment happy-dom
/* Edit PDF text on Bangla (and other joined scripts): the engine cuts words into pieces and adds spaces of its own;
   the line copied for editing has the words as the file has them, in a style that is whole. */
import { describe, it, expect, vi } from 'vitest';

const runs: { text: string; x: number; w: number }[][] = [];
vi.mock('../src/app/state', () => ({ renderer: { fileOf: () => null, textRuns: async () => runs.shift()!.map(r => ({ text: r.text, rect: { origin: { x: r.x, y: 10 }, size: { width: r.w, height: 17 } }, fontSize: 12, font: { familyName: 'Noto Sans Bengali', name: 'NotoSansBengali', monospaced: false, weight: 400, italic: false }, color: { red: 0, green: 0, blue: 0 } })) } }));
const { pageLines, lineCopy } = await import('../src/text/pdf-lines');

describe('PDF lines in joined scripts', () => {
  it('spaces the file has in a piece are kept; pieces of one word are joined', async () => {
    /* as LibreOffice writes it: spaces in the pieces, next piece where the last one ends */
    runs.push([{ text: 'আ', x: 57, w: 10 }, { text: 'মা', x: 67, w: 8 }, { text: 'র ', x: 75, w: 8 }, { text: 'সো', x: 83, w: 12 }, { text: 'না', x: 95, w: 8 }, { text: 'র', x: 103, w: 6 }, { text: ' ', x: 109, w: 3 }, { text: 'বাং', x: 112, w: 11 }]);
    expect((await pageLines('d', 0))[0].text).toBe('আমার সোনার বাং');
    /* as Chrome writes it: the engine's spaces after pieces (a small gap), the file's own as runs of their own */
    runs.push([{ text: 'আ', x: 6, w: 11 }, { text: 'মা ', x: 17, w: 7 }, { text: 'র', x: 26, w: 6 }, { text: ' ', x: 32, w: 4 }, { text: 'বাং', x: 36, w: 11 }]);
    expect((await pageLines('d', 0))[0].text).toBe('আমার বাং');
  });
  it('the copy for editing has a style the font names do not break', () => {
    const c = lineCopy({ text: 'আমার', x: 0, y: 0, w: 40, h: 12, size: 12, family: 'Noto Sans Bengali', bold: false, italic: false, color: '#000000' });
    const d = document.createElement('div'); d.innerHTML = c.frame.html;
    const p = d.querySelector('p')!;
    expect(p.style.fontSize).toBe('12px'); expect(p.style.whiteSpace).toBe('pre-wrap'); expect(p.textContent).toBe('আমার');
  });
});
