/* Words of scripts that join, found again from the shapes drawn for them (src/text/prove.ts). */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import * as hb from 'harfbuzzjs';
import { proverOf } from '../src/text/prove';

const font = (f: string) => new Uint8Array(readFileSync(`public/fonts/${f}.ttf`));
function shapes(bytes: Uint8Array, t: string): number[] {
  const b = new hb.Buffer(); b.addText(t); b.guessSegmentProperties(); hb.shape(new hb.Font(new hb.Face(new hb.Blob(bytes), 0)), b);
  return b.getGlyphInfosAndPositions().map(g => g.codepoint);
}
describe('words proved by their shapes', () => {
  it.each([
    ['NotoSansBengali_400Regular', ['কর্মকর্তারা', 'বাড়িতে', 'শিক্ষক', 'বিদ্যালয়ের', 'স্বপ্ন', 'কোন', 'কৌশল']],
    ['NotoSansMyanmar_400Regular', ['ကလေးများ', 'ကျောင်းသို့', 'သွားကြသည်']],
  ])('%s', async (f, words) => {
    const bytes = font(f), p = (await proverOf(bytes))!;
    for (const w of words) expect(p.word(shapes(bytes, w))?.normalize('NFC')).toBe(w.normalize('NFC'));
  }, 60_000);
  it('says nothing of shapes it cannot place', async () => {
    const p = (await proverOf(font('NotoSansBengali_400Regular')))!;
    /* a vowel sign with no letter */
    expect(p.word(shapes(font('NotoSansBengali_400Regular'), 'কি').slice(0, 1))).toBeNull();
  }, 60_000);
});
