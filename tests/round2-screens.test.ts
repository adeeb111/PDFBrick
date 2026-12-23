// Second look at the screens: contents headings drawn letter by letter, Ask beside the full-window views, the start
// screen's greeting in the app's language, buttons that grow with their words, and the New menu's Escape.
// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { PDFDocument, PDFName, StandardFonts } from 'pdf-lib';
import { headingLines } from '../src/tools/edit/toc';
import type { Renderer } from '../src/engine/pdfium';
import { nodeRenderer } from './helpers/node-pdfium';

vi.mock('@embedpdf/pdfium/pdfium.wasm?url', () => ({ default: '/pdfium.wasm' }));

/** A page whose heading is drawn as the pieces given, each at its own place, over a line of body text. */
async function page(draw: (at: (text: string, x: number, y?: number, size?: number) => void, width: (s: string, size?: number) => number) => void) {
  const d = await PDFDocument.create(), p = d.addPage([595, 842]), font = await d.embedFont(StandardFonts.Helvetica);
  p.node.setFontDictionary(PDFName.of('F1'), font.ref);
  draw((text, x, y = 760, size = 24) => p.drawText(text, { x, y, size, font }), (s, size = 24) => font.widthOfTextAtSize(s, size));
  p.drawText('Body text that is much longer than the heading above it, in the usual size.', { x: 50, y: 700, size: 11, font });
  const bytes = await d.save();
  return (nodeRenderer() as unknown as Pick<Renderer, 'withDoc'>).withDoc(bytes, async (e, doc) => headingLines((await e.getPageTextRuns(doc, doc.pages[0]).toPromise()).runs).filter(l => l.size > 14).map(l => l.text.trim()));
}

describe('contents: the headings', () => {
  it('a heading drawn letter by letter reads as its words', async () => {
    expect(await page((at, w) => { let x = 50; for (const c of 'Annual report for Lily') { if (c !== ' ') at(c, x); x += w(c); } })).toEqual(['Annual report for Lily']);
  });
  it('a word drawn letter by letter is still a heading', async () => {
    expect(await page((at, w) => { let x = 50; for (const c of 'Introduction') { at(c, x); x += w(c); } })).toEqual(['Introduction']);
  });
  it('letters set wide apart stay one word, and the words stay apart', async () => {
    expect(await page((at, w) => { let x = 50; for (const c of 'ANNUAL REPORT') { if (c !== ' ') at(c, x); x += w(c) + 7; } })).toEqual(['ANNUAL REPORT']);
  });
  it('words drawn apart keep their space', async () => {
    expect(await page((at, w) => { let x = 50; for (const c of ['Sales', 'and', 'costs']) { at(c, x); x += w(c) + w(' '); } })).toEqual(['Sales and costs']);
  });
  it('a number far from its heading keeps the space, and letters far apart are no heading', async () => {
    expect(await page(at => { at('1', 50); at('Scope', 90); })).toEqual(['1 Scope']);
    expect(await page(at => { at('D', 50); at('R', 200); at('A', 350); })).toEqual([]);
  });
  it('a line written from the right is put together from the right', () => {
    const run = (text: string, x: number) => ({ text, fontSize: 20, rect: { origin: { x, y: 10 }, size: { width: 10, height: 20 } } });
    expect(headingLines([run('\u05D2', 100), run('\u05D1', 110), run('\u05D0', 120), run('\u05D4', 82), run('\u05D3', 72)])[0].text).toBe('\u05D0\u05D1\u05D2 \u05D4\u05D3');
  });
});

describe('the start screen greeting', () => {
  beforeEach(() => localStorage.clear());
  it('names the line as written, and tidies an empty name in any script', async () => {
    const T = await import('../src/agent/talk');
    const said = T.opener(new Date(2026, 11, 22, 23, 0));
    expect(T.SAY.late).toContain(T.openerLine());
    expect(said).toBe(T.fill(T.openerLine()!));
    expect(T.fill('\u0635\u0628\u0627\u062D \u0627\u0644\u062E\u064A\u0631\u060C {addr}.')).toBe('\u0635\u0628\u0627\u062D \u0627\u0644\u062E\u064A\u0631.');
    expect(T.fill('\u65E9\u4E0A\u597D\uFF0C{addr}\u3002')).toBe('\u65E9\u4E0A\u597D\u3002');
  });
  it('the start screen has every line Ask may open the day with', async () => {
    const T = await import('../src/agent/talk'), src = readFileSync('src/app/start.ts', 'utf8');
    for (const k of ['late', 'early', 'monday', 'friday', 'morning', 'birthday_greet', 'newyear']) for (const l of T.SAY[k]) expect(src).toContain(`{ label: '${l.replace(/'/g, "\\'")}' }`);
  });
});

describe('menus and buttons', () => {
  it('Escape in the New menu gives the focus back to its button', async () => {
    const { newMenu } = await import('../src/office/newfile');
    document.body.innerHTML = '<button id="plus">+</button>';
    const b = document.getElementById('plus')!;
    newMenu(b);
    const m = document.querySelector<HTMLElement>('.newmenu')!;
    expect(m.contains(document.activeElement)).toBe(true);
    m.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('.newmenu')).toBeNull();
    expect(document.activeElement).toBe(b);
  });
});
