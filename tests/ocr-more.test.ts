/* OCR for more scripts, Chinese and Japanese read without spaces, and the language a line is read in. */
import { describe, it, expect } from 'vitest';
import { ocrLangOf } from '../src/text/indic-ocr';
import { joinCjk } from '../src/tools/optimize/ocr';
import { OCR_LANGS } from '../src/tools/optimize/ocr-langs';
import { existsSync } from 'node:fs';

const w = (text: string, x0: number) => ({ text, confidence: 90, bbox: { x0, y0: 0, x1: x0 + 10, y1: 12 } });

describe('OCR languages', () => {
  it('ships a model for every language offered', () => {
    for (const [code] of OCR_LANGS) expect(existsSync(`public/ocr/${code}.traineddata.gz`), code).toBe(true);
    for (const code of ['pan', 'fas', 'tha', 'heb', 'ell']) expect(OCR_LANGS.some(l => l[0] === code)).toBe(true);
  });
  it('reads a line in its own script\'s language', () => {
    expect(ocrLangOf('ਅਸੀਂ ਅੱਜ')).toBe('pan+eng');
    expect(ocrLangOf('امروز در تهران جلسه‌ای برگزار کردیم')).toBe('fas+eng');
    expect(ocrLangOf('ہم نے آج لاہور میں')).toBe('urd+eng');
    expect(ocrLangOf('عقدنا اليوم اجتماعا')).toBe('ara+eng');
    expect(ocrLangOf('שלום עולם')).toBe('heb+eng');
    expect(ocrLangOf('วันนี้')).toBe('tha+eng');
  });
  it('joins a line\'s Chinese or Japanese characters into one word, not across a gap or other words', () => {
    expect(joinCjk([w('我', 0), w('们', 11), w('今', 22), w('PDF', 40), w('天', 60)]).map(x => x.text)).toEqual(['我们今', 'PDF', '天']);
    expect(joinCjk([w('我', 0), w('们', 40)]).map(x => x.text)).toEqual(['我', '们']);
  });
});
