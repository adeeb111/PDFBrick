/* Reading a PDF's text letter by letter: the runs built from PDFium's letters, and the lines Edit PDF text and Rebuild
   make of them, for the ways Chrome, LibreOffice and XeLaTeX write Arabic, Urdu, Thai, Tamil, Hindi and Korean. */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../src/app/state', () => ({ renderer: {} }));
const { buildRuns, readingOrder, isBold, marginWays } = await import('../src/engine/text-chars');
const { linesOf, lineCopy } = await import('../src/text/pdf-lines');
import type { Char } from '../src/engine/text.worker';

const H = 800;
/* a letter: its text, left edge, width, baseline (from the bottom), text object; size 13 */
type G = { u: string; l: number; w: number; y?: number; obj?: number; gen?: 1; h?: number; size?: number; font?: number };
const chars = (gs: G[]): Char[] => gs.map(g => {
  const y = g.y ?? 100, size = g.size ?? 13;
  return { u: g.u.codePointAt(0)!, gen: g.gen ?? 0, err: 0, obj: g.obj ?? 1, l: g.l, r: g.l + g.w, b: y, t: y + (g.h ?? 9), ox: g.l, oy: y, size, angle: 0, font: g.font ?? 0 };
});
const page = (gs: G[]) => ({ w: 600, h: H, rot: 0, chars: chars(gs) });
const fonts = [0, 1].map(() => ({ name: 'Test', weight: 400, italic: false, mono: false, color: [0, 0, 0] as [number, number, number] }));
const text = (gs: G[]) => linesOf(buildRuns(page(gs), fonts)).map(l => l.text);
/* a word drawn right to left, a letter at a time, each in a text object of its own (as Chrome draws Arabic) */
let obj = 100;
const rtlWord = (w: string, right: number, y = 100): G[] => [...w].map((u, i) => ({ u, l: right - (i + 1) * 6, w: 6, y, obj: obj++ }));

describe('letter-by-letter runs and lines', () => {
  it('reads an Arabic line whose words Chrome draws in its own order', () => {
    /* "عقدنا اليوم" then "في القاهرة", but drawn from the second stretch first */
    const first = [...rtlWord('عقدنا', 500), { u: ' ', l: 464, w: 4, obj: obj++ }, ...rtlWord('اليوم', 464)];
    const second = [...rtlWord('في', 430), { u: ' ', l: 414, w: 4, obj: obj++ }, ...rtlWord('القاهرة', 414)];
    expect(text([...second, ...first])).toEqual(['عقدنا اليوم في القاهرة']);
  });
  it('a space with no text object inside an Arabic word is made up, not the word\'s', () => {
    const w = [...rtlWord('وناقش', 400), { u: ' ', l: 369, w: 0, obj: 0, size: 1 }, ...rtlWord('نا', 370)];
    /* (the page has spaces of its own elsewhere) */
    expect(text([...w, { u: ' ', l: 354, w: 4, obj: obj++ }, ...rtlWord('في', 354)])).toEqual(['وناقشنا في']);
  });
  it('keeps LibreOffice\'s closing stop at the end of an Arabic line', () => {
    const a = rtlWord('اج', 340), stop = { u: '.', l: 254, w: 1.5, obj: obj++ }, b = rtlWord('تماعًاتماعًا', 328);
    expect(text([...a, stop, ...b])[0]).toBe('اجتماعًاتماعًا.');
  });
  it('drops Thai marks Chrome draws again as a small glyph', () => {
    const g: G[] = [{ u: 'ว', l: 30, w: 2.5, obj: 1 }, { u: 'ั', l: 32.5, w: 2.5, obj: 1 }, { u: 'น', l: 37, w: 6, obj: 2 },
      { u: 'ว', l: 32, w: 2.5, obj: 3, y: 108, h: 2 }, { u: 'ั', l: 34.5, w: 2.5, obj: 3, y: 108, h: 2 }, { u: 'น', l: 45, w: 2, obj: 4 }, { u: 'ี', l: 47, w: 2, obj: 4 }];
    expect(text(g)).toEqual(['วันนี']);
  });
  it('keeps a Tamil word whole when its vowel sign is given too little width', () => {
    const g: G[] = [{ u: 'ன', l: 333, w: 4, obj: 1 }, { u: 'ோ', l: 337, w: 4, obj: 1 }, { u: 'ம', l: 367, w: 9, obj: 2 }, { u: '்', l: 367, w: 9, obj: 2 }, { u: '.', l: 378, w: 2, obj: 3 }];
    expect(text(g)).toEqual(['னோம்.']);
  });
  it('keeps word gaps in Hindi and Korean though Hebrew on the page writes its own spaces', () => {
    const g: G[] = [
      { u: 'ह', l: 10, w: 5, obj: 1 }, { u: 'म', l: 15, w: 6, obj: 1 }, { u: ' ', l: 24, w: 0, obj: 1, gen: 1 }, { u: 'आ', l: 24, w: 9, obj: 1 },
      { u: '우', l: 10, w: 8, obj: 2, y: 80 }, { u: '리', l: 19, w: 7, obj: 2, y: 80 }, { u: ' ', l: 29, w: 0, obj: 2, gen: 1, y: 80 }, { u: '오', l: 30, w: 8, obj: 2, y: 80 },
      { u: 'ש', l: 100, w: 6, obj: 3, y: 60, font: 1 }, { u: ' ', l: 94, w: 4, obj: 3, y: 60, font: 1 }, { u: 'ל', l: 88, w: 6, obj: 3, y: 60, font: 1 },
    ];
    expect(text(g)).toEqual(['हम आ', '우리 오', 'ש ל']);
  });
  it('drops spaces PDFium makes up inside a Bangla word when the file writes its own', () => {
    const g: G[] = [{ u: 'আ', l: 10, w: 10, obj: 1 }, { u: ' ', l: 20, w: 0, obj: 1, gen: 1 }, { u: 'ম', l: 24, w: 6, obj: 1 }, { u: ' ', l: 30, w: 4, obj: 1 }, { u: 'ক', l: 34, w: 6, obj: 1 }];
    expect(text(g)).toEqual(['আম ক']);
  });
  it('reads an Urdu line on a slanting band', () => {
    /* "ہم نے": ہ drawn last, higher; the stretches each in reading order */
    const g: G[] = [{ u: 'م', l: 552, w: 8, obj: 1, y: 98 }, { u: ' ', l: 548, w: 4, obj: 1, y: 98 }, { u: 'ن', l: 537, w: 2, obj: 2, y: 103 }, { u: 'ے', l: 533, w: 17, obj: 3, y: 98 }, { u: 'ہ', l: 557, w: 8, obj: 4, y: 105 }];
    expect(text(g)).toEqual(['ہم نے']);
  });
  it('orders left-to-right pieces by place when drawn out of order', () => {
    const r = (t: string, x: number, w: number) => ({ text: t, rect: { origin: { x, y: 0 }, size: { width: w, height: 10 } }, fontSize: 10 });
    const { order: o, rtl } = readingOrder([r('world', 60, 25), r('hello', 10, 25)]);
    expect(o.map(p => p.r.text)).toEqual(['hello', 'world']); expect(rtl).toBe(false);
    expect(o[1].start).toBe(true); expect(o[1].gap).toBe(25);
  });
  it('keeps a value repeated down a table\'s rows', () => {
    const g: G[] = [{ u: 'Y', l: 100, w: 6, obj: 1, y: 300 }, { u: 'e', l: 106, w: 5, obj: 1, y: 300 }, { u: 's', l: 111, w: 4, obj: 1, y: 300 },
      { u: 'Y', l: 100, w: 6, obj: 2, y: 285 }, { u: 'e', l: 106, w: 5, obj: 2, y: 285 }, { u: 's', l: 111, w: 4, obj: 2, y: 285 }];
    expect(text(g)).toEqual(['Yes', 'Yes']);
  });
  it('reads numbers and Latin inside a right-to-left line, and Arabic inside a left-to-right one', () => {
    /* Chrome draws a letter at a time in reading order: "سعر 3.75 ريال" */
    const g: G[] = [...rtlWord('سعر', 300), { u: ' ', l: 278, w: 4, obj: obj++ }, ...[...'3.75'].map((u, i) => ({ u, l: 250 + i * 6, w: 5, obj: obj++ })), { u: ' ', l: 245, w: 4, obj: obj++ }, ...rtlWord('ريال', 244)];
    expect(text(g)).toEqual(['سعر 3.75 ريال']);
    const h: G[] = [...[...'Word '].map((u, i) => ({ u, l: 10 + i * 6, w: 5, obj: obj++, y: 60 })), ...rtlWord('في', 60 + 12 + 4, 60), { u: '.', l: 77, w: 2, obj: obj++, y: 60 }];
    expect(text(h)).toEqual(['Word في.']);
  });
  it('reads a right-to-left paragraph\'s line that opens with Latin, its stop at the left', () => {
    /* LibreOffice draws it from the right: "Word ", "Microsoft", then the Arabic, then the stop at the far left */
    const g: G[] = [{ u: 'W', l: 163, w: 25, obj: 1 }, { u: ' ', l: 188, w: 4, obj: 1 }, { u: 'M', l: 109, w: 50, obj: 2 }, ...rtlWord('في', 105), { u: '.', l: 90, w: 1.5, obj: 3 }];
    expect(text(g)).toEqual(['M W في.']);
  });
  it('keeps a footnote mark or an exponent in its line', () => {
    const g: G[] = [{ u: 'm', l: 10, w: 8, obj: 1 }, { u: 'c', l: 18, w: 6, obj: 1 }, { u: '2', l: 24.5, w: 4, obj: 2, y: 104, size: 8, h: 6 }, { u: ' ', l: 29, w: 3, obj: 3 }, { u: 'a', l: 33, w: 6, obj: 3 }];
    expect(text(g)).toEqual(['mc2 a']);
  });
  it('cuts lines at a column\'s gap that the lines around have too, not at a wide word gap', () => {
    const line = (y: number, words: [string, number][]) => words.flatMap(([w, l]) => [...w].map((u, i) => ({ u, l: l + i * 6, w: 5, obj: obj++, y } as G)));
    const g = [0, 1, 2, 3].flatMap(k => line(400 - k * 15, [['aaaa', 10], ['bbbb', 40], ['cccc', 100], ['dddd', 130]]));
    /* (a lone wide gap in one line of a single column joins) */
    const one = line(200, [['wide', 10], ['gap', 50]]);
    expect(text([...g, ...one])).toEqual([...Array(4)].flatMap(() => ['aaaa bbbb', 'cccc dddd']).concat(['wide gap']));
  });
  it('bold by the font\'s name before its weight', () => {
    expect(isBold('DejaVuSans-Oblique', 610)).toBe(false);
    expect(isBold('DejaVuSans-Bold', 455)).toBe(true);
    expect(isBold('NotoSansDevanagari-Regular', 625)).toBe(false);
    expect(isBold('SomeFont', 700)).toBe(true);
  });
  it('a right-to-left line\'s copy for editing grows to the left, on the line\'s baseline', () => {
    const c = lineCopy({ text: 'سلام', x: 100, y: 0, w: 40, h: 10, size: 10, family: 'Arial', bold: false, italic: false, color: '#000000', base: 20, rtl: true });
    expect(c.frame.x + c.frame.w).toBeCloseTo(140); expect(c.frame.y).toBeCloseTo(20 - 8.2); expect(c.frame.html).toContain('dir="rtl"');
  });
});

describe('XeLaTeX spacing, words drawn backwards and margins', () => {
  it('no space inside a word where a sign above ends short of its letter ("केली", "বাড়িতে")', () => {
    expect(text([{ u: 'क', l: 100, w: 7.8 }, { u: 'े', l: 101.3, w: 3.2 }, { u: ' ', l: 107.6, w: 0, gen: 1 }, { u: 'ल', l: 107.6, w: 6.9 }, { u: 'ी', l: 112.2, w: 4.9 }])).toEqual(['केली']);
    expect(text([{ u: 'ড', l: 100, w: 7.3 }, { u: '়', l: 103.6, w: 1.2 }, { u: ' ', l: 107.2, w: 0, gen: 1 }, { u: 'ে', l: 107.1, w: 3.8 }, { u: 'ত', l: 110.7, w: 7.2 }])).toEqual(['ড়েত']);
  });
  it('keeps the space after a word ending in a virama that stands out past its letter ("पुनर् अन्तर्")', () => {
    expect(text([{ u: 'र', l: 100, w: 4.2 }, { u: '्', l: 102.3, w: 3.1 }, { u: ' ', l: 106.6, w: 0, gen: 1 }, { u: 'अ', l: 106.9, w: 7.5 }])).toEqual(['र् अ']);
  });
  it('reads "X1" typed into an Arabic line, though drawn from the right', () => {
    const ar = rtlWord('سلام', 200);
    expect(text([...ar, { u: ' ', l: 171, w: 3, obj: obj++ }, { u: '1', l: 165, w: 5, obj: obj++ }, { u: 'X', l: 158, w: 6, obj: obj - 1 }])).toEqual(['سلام X1']);
  });
  it('a page that sets its Arabic lines on the left says nothing of a line\'s way by its margin', () => {
    const ls = [{ x: 50, x2: 300, size: 10, text: 'سلام عليكم' }, { x: 50, x2: 400, size: 10, text: 'A wider line' }, { x: 50, x2: 200, size: 10, text: 'X1 سلام' }];
    expect(marginWays(ls)(ls[2])).toBeUndefined();
    const en = [{ x: 50, x2: 400, size: 10, text: 'Hello there' }, { x: 50, x2: 200, size: 10, text: 'Hello سلام' }];
    expect(marginWays(en)(en[1])).toBe(false);
  });
});

