// Side by side: pairing the paragraphs of a document and its translation without reading either language.
import { describe, it, expect } from 'vitest';
import { matchTwin, type TwinBlock } from '../src/inspect/twin-match';

const p = (text: string, heading = false): TwinBlock => ({ text, heading });
const EN = [
  p('Setting up your router', true),
  p('Connect the router to power and wait until the light turns green.'),
  p('Open a browser and go to 192.168.1.1. Sign in with the password printed under the router.'),
  p('Choose a name for your Wi-Fi and a new password of at least 12 characters.'),
  p('If the light stays red, restart the router once.'),
  p('Save, and connect your phone to the new network.'),
];
const BN = [
  p('আপনার রাউটার সেট আপ করা', true),
  p('রাউটারটি বিদ্যুতে লাগান এবং আলো সবুজ হওয়া পর্যন্ত অপেক্ষা করুন।'),
  p('একটি ব্রাউজার খুলে 192.168.1.1-এ যান। রাউটারের নিচে ছাপা পাসওয়ার্ড দিয়ে সাইন ইন করুন।'),
  p('আপনার Wi-Fi-এর একটি নাম এবং কমপক্ষে ১২ অক্ষরের একটি নতুন পাসওয়ার্ড বেছে নিন।'),
  p('সেভ করুন, তারপর আপনার ফোন নতুন নেটওয়ার্কে যুক্ত করুন।'),
];

describe('Side by side matching', () => {
  it('pairs a translation paragraph by paragraph, and marks the one left out', () => {
    expect(matchTwin(EN, BN)).toEqual([[0, 0], [1, 1], [2, 2], [3, 3], [4, -1], [5, 4]]);
  });

  it('reads numbers in any script (১২ is 12)', () => {
    const pairs = matchTwin([p('Wait 5 minutes.'), p('Use at least 12 characters.')], [p('১২ অক্ষর ব্যবহার করুন।')]);
    expect(pairs).toEqual([[0, -1], [1, 0]]);
  });

  it('keeps sections in step by heading', () => {
    const a = [p('1 Scope', true), p('Short.'), p('A much longer paragraph about the scope of the work here.'), p('2 Fees', true), p('Fees are 400 a month.')];
    const b = [p('1 Champ', true), p('Un paragraphe bien plus long sur la portée du travail ici.'), p('2 Frais', true), p('Les frais sont de 400 par mois.'), p('Un ajout.')];
    expect(matchTwin(a, b, 'heading')).toEqual([[0, 0], [1, -1], [2, 1], [3, 2], [4, 3], [-1, 4]]);
  });

  it('handles an empty side, and a long document quickly', () => {
    expect(matchTwin([], [p('x')])).toEqual([[-1, 0]]);
    expect(matchTwin([p('x')], [])).toEqual([[0, -1]]);
    const many = Array.from({ length: 1500 }, (_, i) => p(`Paragraph ${i} ${'word '.repeat(i % 30)}`));
    const t0 = Date.now();
    const pairs = matchTwin(many, many.slice(1));
    expect(Date.now() - t0).toBeLessThan(8000);
    expect(pairs[0]).toEqual([0, -1]);
    expect(pairs.slice(1).every(([x, y]) => x === y + 1)).toBe(true);
  });

  it('handles odd pairs: both empty, the same twice, headings on one side only, a long text against a short one', () => {
    expect(matchTwin([], [])).toEqual([]);
    expect(matchTwin(EN, EN)).toEqual(EN.map((_, i) => [i, i]));
    expect(matchTwin(EN, EN.map(b => ({ ...b, heading: false })), 'heading').filter(([x, y]) => x === y).length).toBe(EN.length);
    const long = Array.from({ length: 2600 }, (_, i) => p(`para ${i}`));
    expect(matchTwin(long, [p('para 2500'), p('para 2599')]).filter(([x, y]) => x >= 0 && y >= 0)).toEqual([[2500, 0], [2599, 1]]);
  });
});
