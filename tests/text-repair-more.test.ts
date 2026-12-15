/* Mending must leave correct text alone (nukta letters, Sanskrit's final र्, signs beside symbols) and mend XeLaTeX's
   drawing order further (rephs inside words, ई, Hindi's ो drawn in two parts). */
import { describe, it, expect } from 'vitest';
import { mendLines, needsEye, readingOrderOf, plainLetters } from '../src/text/repair';

describe('mending, carefully', () => {
  it('leaves correct text with nukta letters and final र् alone', () => {
    const good = ['आज के दिन हम फ़िल्म देखने गए', 'वह ख़िलाफ़ था, किस बात पर', 'সে বাড়িতে আছে, দাঁড়িয়ে দেখল', 'এক দিন সব হবে', 'तारा रोज़ पढ़ती है', 'ਜ਼ਿਲ੍ਹੇ ਦੀ ਫ਼ਿਲਮ', 'पुनर् अपि जननं', 'अन्तर् गच्छति अहर् अहर्', 'তিনি বই পড়েন।', 'তারা রোজ পড়েন।'];
    expect(mendLines(good)).toEqual(good);
  });
  it('mends rephs inside words, ई anywhere and Hindi ो in two parts on a page in drawing order', () => {
    expect(readingOrderOf('िनमार्ण')).toBe('निर्माण');
    expect(readingOrderOf('कत्तर्व्य')).toBe('कर्त्तव्य');
    expect(readingOrderOf('इर्श्वर')).toBe('ईश्वर');
    expect(readingOrderOf('लोगाें')).toBe('लोगों');
  });
  it('keeps word spaces on a page it does not mend', () => {
    const word = ['স্ক্োরমর িয় থারক', 'বাসা িাড়া', 'সহজ েভে িাগ্ে', 'ভিসা পাওয়ার পরর', 'যেরে বরস যখাুঁজ'];
    expect(mendLines(word)).toEqual(word);
  });
  it('a sign or quote beside a word does not send the line to the eye', () => {
    for (const t of ['तापमान ३०° है', 'मूल्य ×२', 'हिंदी©२०२४', 'தமிழ்®', '«الكتاب» جميل', 'العربية»', 'তাপমাত্রা ৩০°']) expect(needsEye(t), t).toBe(false);
    expect(needsEye('சென்னைய¥ல்')).toBe(true);
    expect(needsEye('স্īŚপ্ন')).toBe(true);
  });
  it('word ligatures stay whole', () => {
    expect(plainLetters('ﷺ')).toBe('ﷺ');
    expect(plainLetters('ﷲ')).toBe('الله');
  });
});
