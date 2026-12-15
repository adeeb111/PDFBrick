/* Copy, read aloud and search on pages in the Indic scripts, Burmese and Khmer use the lines read letter by letter
   (src/text/page-text.ts): the page engine's own text repeats parts of words there ("पुनपुर् र्अपि"). */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';

vi.mock('../src/app/state', () => ({ renderer: {} }));
const { useWasm, readPage } = await import('../src/engine/text-read');
const { runsFrom } = await import('../src/engine/text-chars');
const { linesOf } = await import('../src/text/pdf-lines');
const { linesText, CAREFUL } = await import('../src/text/page-text');
const { useOwnFonts } = await import('../src/text/glyph-map');
useWasm(async () => new Uint8Array(readFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm')));
useOwnFonts(async f => { try { return new Uint8Array(readFileSync(`public/fonts/${f}.ttf`)); } catch { return null; } });
const truth = JSON.parse(readFileSync('tests/corpus/truth.json', 'utf8')) as Record<string, string[]>;

describe('page text in scripts the engine misreads', () => {
  for (const f of ['chrome/guj.pdf', 'chrome/khm.pdf', 'chrome/mya.pdf', 'chrome/t4-sa.pdf', 'libreoffice/khm.pdf']) {
    it(f, async () => {
      const bytes = new Uint8Array(readFileSync(`tests/corpus/${f}`)), r = await readPage({ id: 1, key: f, bytes, page: 0 });
      const raw = r.page!.chars.map(c => String.fromCodePoint(c.u)).join('');
      expect(CAREFUL.test(raw)).toBe(true);
      const text = linesText(linesOf(await runsFrom(r.page!, r.fonts, f, bytes, 0)));
      expect(text.split('\n').slice(0, truth[f].length)).toEqual(truth[f]);
    });
  }
});
