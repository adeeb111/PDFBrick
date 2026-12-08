/* The reference corpus (tests/corpus): PDFs made by Chrome, LibreOffice, XeLaTeX and others in 30-odd scripts, read
   letter by letter as Edit PDF text reads them, line by line against what they read before (tests/corpus/
   expected.json). A change in any line fails: if it is a fix, run `UPDATE_CORPUS=1 npx vitest run tests/corpus.test.ts`
   and look at the difference in expected.json before committing it. Files with their true text (truth.json) also
   say how many lines read exactly; that number must not go down. */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'fs';
import { join } from 'path';

vi.mock('../src/app/state', () => ({ renderer: {} }));
const { useWasm, readPage } = await import('../src/engine/text-read');
const { runsFrom } = await import('../src/engine/text-chars');
const { useOwnFonts } = await import('../src/text/glyph-map');
const { linesOf } = await import('../src/text/pdf-lines');

useWasm(async () => new Uint8Array(readFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm')));
useOwnFonts(async f => { try { return new Uint8Array(readFileSync(`public/fonts/${f}.ttf`)); } catch { return null; } });

const DIR = 'tests/corpus', files = readdirSync(DIR).filter(d => !d.includes('.')).flatMap(d => readdirSync(join(DIR, d)).filter(f => f.endsWith('.pdf')).map(f => `${d}/${f}`)).sort();
const expectedPath = join(DIR, 'expected.json'), truthPath = join(DIR, 'truth.json');
const expected: Record<string, string[]> = existsSync(expectedPath) ? JSON.parse(readFileSync(expectedPath, 'utf8')) : {};
const truth: Record<string, string[]> = existsSync(truthPath) ? JSON.parse(readFileSync(truthPath, 'utf8')) : {};
const norm = (s: string) => s.normalize('NFC').replace(/\s+/g, ' ').trim();

/** A file's first page as Edit PDF text lists its lines ("~" before a line left for the eye to read). */
async function linesOfFile(f: string): Promise<string[]> {
  const bytes = new Uint8Array(readFileSync(join(DIR, f)));
  const r = await readPage({ id: 1, key: f, bytes, page: 0 });
  if (!r.page) return ['(no page)'];
  const runs = await runsFrom(r.page, r.fonts, f, bytes, 0);
  return linesOf(runs).map(l => `${l.eye || (l.unmapped && /[ऀ-෿က-႟ក-៿]/.test(l.text)) ? '~' : ''}${norm(l.text)}`);
}

if (process.env.UPDATE_CORPUS && process.env.CI) throw new Error('UPDATE_CORPUS rewrites what is expected: never in an automatic build');

describe('reference corpus', () => {
  const got: Record<string, string[]> = {};
  it.each(files)('%s reads as before', async f => {
    got[f] = await linesOfFile(f);
    expect(got[f], 'a page that cannot be read is never what is expected').not.toEqual(['(no page)']);
    if (process.env.UPDATE_CORPUS) return;
    expect(expected[f], `${f} is new: run with UPDATE_CORPUS=1`).toBeDefined();
    expect(got[f]).toEqual(expected[f]);
  }, 60_000);
  it('reads as many lines exactly as before', () => {
    const right = (read: Record<string, string[]>, f: string) => truth[f].filter((w, i) => read[f]?.[i]?.replace(/^~/, '') === norm(w)).length;
    const exact = Object.keys(truth).reduce((n, f) => n + right(got, f), 0);
    if (!process.env.UPDATE_CORPUS) expect(Object.keys(truth).filter(f => right(got, f) < right(expected, f)), 'files read less well than before').toEqual([]);
    const score = { exact, of: Object.values(truth).reduce((n, w) => n + w.length, 0) };
    if (process.env.UPDATE_CORPUS) { writeFileSync(expectedPath, JSON.stringify(got, null, 1) + '\n'); writeFileSync(join(DIR, 'score.json'), JSON.stringify(score) + '\n'); return; }
    const before = JSON.parse(readFileSync(join(DIR, 'score.json'), 'utf8')) as { exact: number };
    expect(score.exact).toBeGreaterThanOrEqual(before.exact);
  });
});
