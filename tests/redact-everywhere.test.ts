/* Redact, the window's Mark all and hand marks: the word was left where the check did not look (an app's own data, a name,
   a comment in the page content, the next line or page), and the check said "Redacted and checked" (21 December 2026). */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { PDFDocument, PDFName, PDFString, PDFRawStream, StandardFonts, decodePDFRawStream, type PDFFont, type PDFPage } from 'pdf-lib';
import { nodeRenderer } from './helpers/node-pdfium';
import { redact, type Marks } from '../src/secure/redact';
import { overPages, placesOf, splitOver, stillOn } from '../src/secure/mark-words';
import { maybeUnread } from '../src/secure/unread-pages';
import { hiddenCopies, inFileData, looseCount } from '../src/secure/find-elsewhere';
import type { Renderer } from '../src/engine/pdfium';

type Any = { [k: string]: (...a: unknown[]) => { toPromise(): Promise<never> } };
/** The app's renderer as far as Redact uses it, on a real engine. */
function renderer(): Renderer {
  const open = new Map<string, Uint8Array>(), r = nodeRenderer() as unknown as Renderer;
  const on = <T>(k: string, f: (e: Any, d: { pages: unknown[] }) => Promise<T>) => r.withDoc(open.get(k)!, f as never) as Promise<T>;
  return Object.assign(r, {
    sync: async (k: string, _n: number, b: Uint8Array) => { open.set(k, b); }, close: async (k: string) => { open.delete(k); },
    pageText: (k: string, i: number) => on<string>(k, (e, d) => e.extractText(d, [i]).toPromise()),
    search: (k: string, s: string) => on(k, async (e, d) => ((await e.searchAllPages(d, s, { flags: [] }).toPromise()) as { results: never[] }).results),
  }) as Renderer;
}
type Draw = (p: PDFPage, f: PDFFont, d: PDFDocument) => void;
async function pdf(...pages: Draw[]) { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); for (const draw of pages) draw(d.addPage([612, 792]), f, d); return d.save(); }
const say = (s: string, y = 700, x = 50): Draw => (p, f) => p.drawText(s, { x, y, size: 12, font: f });
const both = (...l: Draw[]): Draw => (p, f, d) => l.forEach(x => x(p, f, d));
const data = (s: string): Draw => (_p, _f, d) => d.catalog.set(PDFName.of('Odd'), d.context.register(d.context.flateStream(s)));
const HAND: Marks = new Map([[0, [{ x: 45, y: 78, w: 70, h: 20 }]]]);
/** What Mark all and Redact do in the window. */
async function markAll(bytes: Uint8Array, word: string, pat = '') {
  const r = renderer(), pageCount = (await PDFDocument.load(bytes)).getPageCount(); await r.sync('k', 1, bytes);
  const f = await placesOf(r, 'k', { bytes, pageCount }, { pat, words: word ? [word] : [] }), marks: Marks = new Map();
  for (const m of f.boxes) marks.set(m.page, [...(marks.get(m.page) ?? []), m.box]);
  const res = await redact(r, bytes, marks, false, f.wanted);
  return { f, res, still: await stillOn(r, 'after', res.out, pageCount, [{ words: word ? [word] : [], pat }]) };
}
async function all(bytes: Uint8Array) {
  const d = await PDFDocument.load(bytes), latin = new TextDecoder('latin1'), out = [latin.decode(bytes)];
  for (const [, o] of d.context.enumerateIndirectObjects()) { out.push(String(o)); if (o instanceof PDFRawStream) try { out.push(latin.decode(decodePDFRawStream(o).decode())); } catch { /* a picture */ } }
  return out.join('\n').replace(/<([0-9A-Fa-f]{4,})>/g, (m, h: string) => m + latin.decode(Uint8Array.from(h.match(/../g)!, x => parseInt(x, 16))));
}

describe('Mark all', { timeout: 60_000 }, () => {
  it.each<[string, Draw]>([
    ['data an app packed', data('<x>Zorblat</x>')],
    ['a name', (_p, _f, d) => d.catalog.set(PDFName.of('ZorblatValue'), PDFName.of('Yes'))],
  ])('the check fails when the word is also in %s', async (_n, more) => {
    const { res } = await markAll(await pdf(both(say('Dear Zorblat'), more)), 'Zorblat');
    expect(res.passed).toBe(false); expect(res.checks.flat().join(' ')).toContain('cannot be seen');
  });
  it('a drawing program\'s own copy of the document goes', async () => {
    const { res } = await markAll(await pdf(both(say('Dear Zorblat'), (p, _f, d) => p.node.set(PDFName.of('PieceInfo'), d.context.obj({ App: { Private: d.context.register(d.context.flateStream('Zorblat')) } })))), 'Zorblat');
    expect(res.passed).toBe(true); expect(await all(res.out)).not.toMatch(/Zorblat|PieceInfo/);
  });
  it('words over a line or a page end are said before, and named after', async () => {
    const a = await markAll(await pdf(both(say('Zorblat, then Zor-'), say('blat here', 685))), 'Zorblat');
    expect(a.f.missed).toEqual([1]); expect(a.still).toEqual([1]);
    const b = await markAll(await pdf(say('Zorblat and Zor-'), say('blat ends')), 'Zorblat');
    expect(b.f.missed).toEqual([1, 2]); expect(b.still).toEqual([1, 2]);
    const c = await markAll(await pdf(say('Dear Zorblat')), 'Zorblat');
    expect(c.f.missed).toEqual([]); expect(c.still).toEqual([]); expect(await all(c.res.out)).not.toContain('Zorblat');
  });
  it('words only in the properties go with no mark on a page', async () => {
    const { f, res } = await markAll(await pdf((p, x, d) => { say('Dear nobody')(p, x, d); d.setTitle('About Zorblat'); }), 'Zorblat');
    expect(f.boxes).toEqual([]); expect(f.cleaned).toEqual(['document properties']); expect(res.passed).toBe(true); expect(await all(res.out)).not.toContain('Zorblat');
  });
  it('a page with nothing to read is named', async () => {
    const bytes = await pdf(() => {}, say('Zorblat here'));
    expect(await maybeUnread(['', 'Zorblat here'], bytes)).toEqual([1]);
  });
  it('the window says all of it', () => {
    const src = readFileSync('src/workspaces/redact.ts', 'utf8');
    for (const x of ['f.missed.length', 'f.unmarked.length', 'unreadSaid(unread)', 'await stillOn(', 'still.length > 0', '!n && !outside']) expect(src, x).toContain(x);
  });
});

describe('a mark drawn by hand, nothing typed', { timeout: 60_000 }, () => {
  /* the word drawn in two pieces */
  const pieces: Draw = (p, f, d) => { say('Zor', 700, 50)(p, f, d); say('blat', 700, 50 + f.widthOfTextAtSize('Zor', 12))(p, f, d); };
  it('its copies in the title and a comment go, though the page draws it in pieces', async () => {
    const res = await redact(renderer(), await pdf(both(pieces, (p, _f, d) => { d.setTitle('About Zorblat'); p.node.set(PDFName.of('Annots'), d.context.obj([d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'Text', Rect: [300, 300, 320, 320], Contents: PDFString.of('note Zorblat') }))])); })), HAND, false);
    expect(res.passed).toBe(true); expect(await all(res.out)).not.toContain('Zorblat');
  });
  it('a copy in packed data fails the check; when the word is also shown elsewhere it is said', async () => {
    expect((await redact(renderer(), await pdf(both(pieces, data('Zorblat'))), HAND, false)).passed).toBe(false);
    const res = await redact(renderer(), await pdf(both(say('Zorblat'), say('and Zorblat stays', 300), data('Zorblat'))), HAND, false), rows = res.checks.flat().join(' ');
    expect(res.passed).toBe(true); expect(rows).toContain('Also in the file where it cannot be seen'); expect(rows).toContain('not marked');
  });
});

describe('what is looked for', () => {
  it('letters with no width, curly quotes, Arabic read from the left', () => {
    expect(looseCount('Zor\u200bblat', 'Zorblat')).toBe(1); expect(looseCount('O\u2019Brien', 'O\'Brien')).toBe(1);
    expect(looseCount([...'\u0645\u0631\u062d\u0628\u0627'].reverse().join(''), '\u0645\u0631\u062d\u0628\u0627')).toBe(1);
  });
  it('a pattern over two lines, but not a column of numbers', () => {
    expect(splitOver('carl@\r\nmail.example.org', 'email')).toBe(true); expect(splitOver('ann@example.com\r\nBob', 'email')).toBe(false); expect(splitOver('bob@exam\ufffeple.com', 'email')).toBe(true);
    expect(splitOver('613 555\r\n0177', 'phone')).toBe(true); expect(splitOver('123\r\n456\r\n7890', 'phone')).toBe(false);
    expect(overPages(['Zorblat', 'Zorblat'], ['Zorblat'], '')).toEqual([]);
  });
  it('a comment in the page content counts; the PDF\'s own names and a typeface do not; three letters only as a word', async () => {
    const d = await PDFDocument.create(), p = d.addPage();
    p.node.set(PDFName.of('Contents'), d.context.register(d.context.flateStream('% by Zorblat Ann\nBT (a % b) Tj ET')));
    p.node.set(PDFName.of('Resources'), d.context.obj({ Font: { F1: { Type: 'Font', Subtype: 'Type1', BaseFont: 'Georgia' } } }));
    const b = await d.save();
    expect(await inFileData(b, ['Zorblat', 'Georgia', 'Contents', 'Font', 'Ann', 'rbl'])).toEqual(['Zorblat', 'Ann']);
    expect([...hiddenCopies(await PDFDocument.load(b), ['Zorblat']).data]).toEqual(['Zorblat']);
  });
});
