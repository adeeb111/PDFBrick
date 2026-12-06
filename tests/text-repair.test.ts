/* Text a PDF stores in drawing order, put back in reading order before any line is read by eye. */
import { describe, it, expect } from 'vitest';
import { mendLines, mendPage, readingOrderOf, inReadingOrder, needsEye, plainLetters, misplaced } from '../src/text/repair';

/* as XeLaTeX writes them: a vowel sign drawn before its letter first, the "r" drawn over a syllable after it */
const xelatex = [
  'हमने आज िदल्ली में बैठक की और नइर् योजना पर चचार् की।',
  'আমরা আজ ঢাকায় সভা কেরিছ, পরীক্ষা কমীর্ স্বপ্ন ভাড় া পরে।',
  'ਅਸੀਂ ਅੱਜ ਅੰਿਮ੍ਰਤਸਰ ਿਵੱਚ ਮੀਿਟੰਗ ਕੀਤੀ।',
  'நாங்கள் இன்று ெசன்ைனயில் கூட்டம்',
];

describe('mending a PDF\'s text', () => {
  it('puts a page written in drawing order in reading order, every line of it left for the eye to read when opened', () => {
    const m = mendPage(xelatex);
    expect(m.lines).toEqual([xelatex[0], xelatex[1], 'ਅਸੀਂ ਅੱਜ ਅੰਮ੍ਰਿਤਸਰ ਵਿੱਚ ਮੀਟਿੰਗ ਕੀਤੀ।', 'நாங்கள் இன்று சென்னையில் கூட்டம்']);
    expect([...m.left].sort()).toEqual([0, 1, 2, 3]);
    expect(readingOrderOf(xelatex[0])).toBe('हमने आज दिल्ली में बैठक की और नई योजना पर चर्चा की।');
  });
  it('leaves text in reading order as it is', () => {
    const good = ['हमने आज दिल्ली में बैठक की और नई योजना पर चर्चा की।', 'আমরা আজ ঢাকায় সভা করেছি, পরীক্ষা কর্মী স্বপ্ন ভাড়া পরে।', 'நாங்கள் இன்று சென்னையில் கூட்டம் நடத்தினோம்.'];
    expect(mendLines(good)).toEqual(good);
    expect(inReadingOrder(good)).toBeNull();
  });
  it('does not reorder a page whose letters are wrong too (Word with Vrinda): that page is read by eye', () => {
    const word = ['ভিসা পাওয়ার পরর আমাররে সবার মাথায় যে ভিন্তা', 'বাসা খুুঁরজ পাওয়া। যেরে বরস কানাডারত বাসা যখাুঁজ করা', 'োর যেমন বাসা প্ররয়াজন তার সবই পারবন। ভেে ভেে', 'যকউ েভে তার ভেজ করা বাসায় এক্সটা রুম িাড়ায়'];
    expect(inReadingOrder(word)).toBeNull();
    expect(mendLines(word)[0]).toBe(word[0]);
    expect(misplaced(word)).toBeGreaterThan(3);
  });
  it('plain letters for ligatures and Arabic presentation forms', () => {
    expect(plainLetters('ﬁne ﬂow')).toBe('fine flow');
    expect(plainLetters('ﻻ')).toBe('لا');
  });
  it('a line still needing the eye: letters the file could not name, or shapes named as another alphabet in a word', () => {
    expect(needsEye('পরীক্ষা কর্মী স্īŚপ্ন')).toBe(true);
    expect(needsEye('சென்னைய¥ல்')).toBe(true);
    expect(needsEye('দিল্লি', 2)).toBe(true);
    expect(needsEye('আমরা আজ ঢাকায় সভা করেছি।')).toBe(false);
    expect(needsEye('Café com leite')).toBe(false);
  });
});
