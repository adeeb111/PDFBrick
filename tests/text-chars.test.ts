/* Reading a PDF's text letter by letter: the runs built from PDFium's letters, and the lines Edit PDF text and Rebuild
   make of them, for the ways Chrome, LibreOffice and XeLaTeX write Arabic, Urdu, Thai, Tamil, Hindi and Korean. */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../src/app/state', () => ({ renderer: {} }));
const { buildRuns, readingOrder } = await import('../src/engine/text-chars');
const { linesOf } = await import('../src/text/pdf-lines');
import type { Char } from '../src/engine/text.worker';

const H = 800;
/* a letter: its text, left edge, width, baseline (from the bottom), text object; size 13 */
type G = { u: string; l: number; w: number; y?: number; obj?: number; gen?: 1; h?: number; size?: number };
const chars = (gs: G[]): Char[] => gs.map(g => {
  const y = g.y ?? 100, size = g.size ?? 13;
  return { u: g.u.codePointAt(0)!, gen: g.gen ?? 0, err: 0, obj: g.obj ?? 1, l: g.l, r: g.l + g.w, b: y, t: y + (g.h ?? 9), ox: g.l, oy: y, size, angle: 0, font: 0 };
});
const page = (gs: G[]) => ({ w: 600, h: H, rot: 0, chars: chars(gs) });
const fonts = [{ name: 'Test', weight: 400, italic: false, mono: false, color: [0, 0, 0] as [number, number, number] }];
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
      { u: 'ש', l: 100, w: 6, obj: 3, y: 60 }, { u: ' ', l: 94, w: 4, obj: 3, y: 60 }, { u: 'ל', l: 88, w: 6, obj: 3, y: 60 },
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
});
