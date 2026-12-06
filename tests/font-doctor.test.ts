/* Font Doctor (src/inspect/font-doctor.ts) on files of the reference corpus: fonts that copy right, fonts whose
   letters PDFBrick names from the font itself, fonts not in the file. */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';

vi.mock('../src/app/state', () => ({ renderer: {} }));
const { useWasm, readPage } = await import('../src/engine/text-read');
const { badness, byFonts } = await import('../src/engine/text-chars');
const { useOwnFonts } = await import('../src/text/glyph-map');
const { fontsOf, tally, health, shares } = await import('../src/inspect/font-doctor');
useWasm(async () => new Uint8Array(readFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm')));
useOwnFonts(async f => { try { return new Uint8Array(readFileSync(`public/fonts/${f}.ttf`)); } catch { return null; } });

async function doctor(f: string) {
  const bytes = new Uint8Array(readFileSync(f.startsWith('fixtures/') ? `tests/${f}` : `tests/corpus/${f}`)), r = await readPage({ id: 1, key: f, bytes, page: 0 });
  const fixed = badness(r.page!) ? await byFonts(f, bytes, 0, r.page!) : null;
  const t = new Map(); tally(t, r.page!, r.fonts, fixed);
  return { fonts: await fontsOf(bytes), t, health: (n: string) => health(t.get(n)) };
}

describe('Font Doctor', () => {
  it('a Chrome page copies as written', async () => {
    const d = await doctor('chrome/guj.pdf');
    expect([...d.t.keys()].some(n => d.health(n) === 'ok')).toBe(true);
    expect([...d.fonts.values()].every(f => f.embedded)).toBe(true);
  });
  it('XeLaTeX Gujarati: letters the file names wrongly are named from the font', async () => {
    const d = await doctor('xelatex/guj.pdf');
    const n = [...d.t.keys()].find(k => /Gujarati/.test(k))!;
    expect(d.t.get(n).fixed).toBeGreaterThan(0);
    expect(['fixed', 'eye', 'order']).toContain(d.health(n));
  });
  it('XeLaTeX Khmer: letters stored in drawing order are not said to copy right', async () => {
    const d = await doctor('xelatex/khm.pdf');
    const n = [...d.t.keys()].find(k => /Khmer/.test(k))!;
    expect(d.t.get(n).order).toBeGreaterThan(0);
    expect(['order', 'eye']).toContain(d.health(n));
  });
  it('a font with a wrong letter table is not said to copy right', async () => {
    const d = await doctor('fixtures/inspect/wrongtu.pdf');
    expect([...d.t.keys()].map(d.health)).not.toContain('ok');
  });
  it('symbols beside Indic letters (₹ + = ©) are not odd shapes', async () => {
    const d = await doctor('fixtures/inspect/sym.pdf');
    expect([...d.t.keys()].map(d.health)).not.toContain('eye');
  });
  it('Thai beside a jumbled script keeps its own verdict', async () => {
    const d = await doctor('mixed/t-kh.pdf');
    const thai = [...d.t.keys()].find(k => /Thai/.test(k));
    if (thai) expect(d.health(thai)).not.toBe('order');
  });
  it('a Type 0 font is one row, not two (-Identity-H)', async () => {
    const d = await doctor('mixed/x-rep.pdf');
    expect([...d.fonts.keys()].some(k => /Identity/.test(k))).toBe(false);
  });
  it('fonts written inline and names with #20 keep their facts', async () => {
    const d = await doctor('fixtures/inspect/inline.pdf');
    for (const k of d.t.keys()) expect(d.fonts.has(k)).toBe(true);
  });
  it('a Type 3 font with no name is still counted', async () => {
    const d = await doctor('fixtures/inspect/t3-nobase.pdf');
    expect([...d.t.values()].reduce((a, c) => a + c.letters, 0)).toBeGreaterThan(0);
  });
  it('the report and the bar count each letter once', async () => {
    for (const f of ['xelatex/guj.pdf', 'xelatex/kan.pdf']) {
      const d = await doctor(f);
      for (const c of d.t.values()) { const s = shares(c); expect(s.good + s.fix + s.bad).toBe(s.all); expect(c.unsure + c.fixed).toBeLessThanOrEqual(c.letters); }
    }
  });
  it('a reportlab page\'s standard fonts are not in the file', async () => {
    const d = await doctor('word-like/rl-base14.pdf');
    expect([...d.fonts.values()].some(f => !f.embedded)).toBe(true);
  });
});
