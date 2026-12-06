/* The eleven scripts added in 1.1 (Gujarati to Armenian): which OCR model reads each, the reader's text tidied,
   lines put back in reading order, and glyphs named from PDFBrick's own fonts. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { ocrLangOf, tidyOcr } from '../src/text/indic-ocr';
import { readingOrderOf, drawnOrder, plainLetters } from '../src/text/repair';
import { lettersOfFont } from '../src/text/glyph-map';
import { bidiRuns } from '../src/text/embed';

describe('OCR language by script', () => {
  it('picks each new script\'s model', () => {
    expect(ocrLangOf('ગુજરાતી')).toBe('guj'); expect(ocrLangOf('ଓଡ଼ିଆ ଭାଷା।')).toBe('ori'); expect(ocrLangOf('മലയാളം')).toBe('mal');
    expect(ocrLangOf('ಕನ್ನಡ')).toBe('kan'); expect(ocrLangOf('සිංහල')).toBe('sin'); expect(ocrLangOf('ខ្មែរ')).toBe('khm');
    expect(ocrLangOf('ລາວ')).toBe('lao'); expect(ocrLangOf('မြန်မာ')).toBe('mya'); expect(ocrLangOf('አማርኛ')).toBe('amh');
    expect(ocrLangOf('ქართული')).toBe('kat'); expect(ocrLangOf('Հայերեն')).toBe('hye');
  });
  it('a danda alone does not make a line Hindi', () => {
    expect(ocrLangOf('ਪੰਜਾਬੀ ਭਾਸ਼ਾ।')).toBe('pan');
  });
});

describe('OCR text tidied', () => {
  it('Malayalam chillus as one letter, joiners gone', () => {
    expect(tidyOcr('കുട്ടികള്‍ ഇന്ന്‌', 'mal')).toBe('കുട്ടികൾ ഇന്ന്');
  });
  it('Sinhala keeps its joiner but not the non-joiner', () => {
    expect(tidyOcr('ක්‍ය ක්‌', 'sin')).toBe('ක්‍ය ක්');
  });
  it('Burmese and Armenian full stops', () => {
    expect(tidyOcr('ကျင်းပခဲ့သည်]', 'mya')).toBe('ကျင်းပခဲ့သည်။');
    expect(tidyOcr('ունեցանք:', 'hye')).toBe('ունեցանք։');
  });
  it('Greek mu, Thai am, Tamil joiners, Urdu heh: in the OCR tool too', () => {
    expect(tidyOcr('µ', 'ell')).toBe('μ'); expect(tidyOcr('คํา', 'tha')).toBe('คำ'); expect(tidyOcr('தமிழ்‌', 'tam+eng')).toBe('தமிழ்');
    expect(tidyOcr('ھم بھائی', 'urd')).toBe('ہم بھائی'); expect(tidyOcr('ھم', 'fas')).toBe('ھم');
  });
});

describe('drawing order mended', () => {
  it('Sinhala and Khmer e signs drawn first', () => {
    expect(readingOrderOf('\u0DD9\u0D9A\u0DCF\u0DC5\u0D9B')).toBe('\u0D9A\u0DDC\u0DC5\u0D9B');
    expect(readingOrderOf('\u17C1\u1799\u17B8\u1784')).toBe('\u1799\u17BE\u1784');
  });
  it('Burmese ra medial and e sign drawn before their letter', () => {
    expect(readingOrderOf('\u1031\u103C\u1000\u102C\u1004\u103A\u1038')).toBe('\u1000\u103C\u1031\u102C\u1004\u103A\u1038');
  });
  it('one sign at a word\'s start is enough to know a page is in drawing order', () => {
    expect(drawnOrder(['અમે આજે', 'િવદ્યાથીર્ઓ પુસ્તકો'])).toBe(true);
  });
  it('a joiner before Sinhala\'s virama is dropped', () => {
    expect(plainLetters('ස‍්')).toBe('ස්');
  });
});

describe('glyphs named from PDFBrick\'s fonts', () => {
  const font = (f: string) => lettersOfFont(new Uint8Array(readFileSync(`public/fonts/${f}.ttf`)));
  it('Kannada letters joined below by their names; Gujarati ga before u despite its nukta form', () => {
    const kn = font('NotoSansKannada_400Regular');
    expect(kn.get(98)).toBe('್ಕ'); expect(kn.get(117)).toBe('್ನ');
    expect(font('NotoSansGujarati_400Regular').get(463)).toBe('ગ');
  });
  it('Sinhala letters with virama, without a joiner', () => {
    expect(font('NotoSansSinhala_400Regular').get(186)).toBe('ක්');
  });
});

describe('writing a right-to-left word with digits', () => {
  it('its digits run left to right, its percent sign after them on the left', () => {
    expect(bidiRuns('۱۲', true).map(r => [r.s, r.rtl])).toEqual([['۱۲', false]]);
    expect(bidiRuns('۲۵٪', true).map(r => [r.s, r.rtl])).toEqual([['٪', true], ['۲۵', false]]);
  });
});
