// @vitest-environment happy-dom
// Ask learning from your files and from what you do: acronyms as the files spell them out, words that come together in
// them (each widening a search, counting for less than your own word), and the order of passages learned from what
// you open and correct.
import { describe, it, expect, beforeEach } from 'vitest';
import { learnVocab, useVocab, related, spelledFromFiles, vocab } from '../src/agent/vocab';
import { features, rememberShown, learnFrom, rerank, ready, forgetRanker, learnedCount } from '../src/agent/ranker';
import { retrieve, terms } from '../src/agent/find';

beforeEach(() => { localStorage.clear(); useVocab({ acronyms: {}, near: {}, files: 0, at: 0 }); forgetRanker(); });
const doc = (n: string, text: string, modified?: number) => ({ path: n, name: n, modified, units: [{ where: 'Page 1', page: 1, text }] });
/* files where "tenancy" and "lease" keep coming together, and one that says only "lease" */
const corpus = [
  /* (notes where "tenancy" and "lease" come together among varied words, as real notes do) */
  ...Array.from({ length: 12 }, (_, i) => { const w = ['parking', 'heating', 'insurance', 'keys', 'painting', 'deposit', 'repairs', 'noise', 'garden', 'internet', 'cleaning', 'storage']; return doc(`notes${i}.txt`, `Call about the ${w[i]} and the ${w[(i + 5) % 12]}. The tenancy lease was checked. ${w[(i + 3) % 12]} next week, then the lease tenancy file. Budget ${i} and staffing.`); }),
  doc('Purchasing.txt', 'All Purchase Order (PO) requests go through finance. A PO needs two approvals.'),
  doc('Unit 4.txt', 'The lease runs for two years from March 1, 2027.'),
  /* other files, about other things, as a real folder has */
  ...Array.from({ length: 40 }, (_, i) => doc(`other${i}.txt`, `Quarterly report ${i}: call the team next week, check the file. Sales figures, marketing plans, shipping schedules, warehouse inventory, hiring plans, budget and staffing for the regional offices.`)),
];

describe('word meanings learned from the files', () => {
  it('learns acronyms as the files spell them out, and words that come together', async () => {
    const v = await learnVocab(corpus);
    expect(v.acronyms.po).toBe('purchase order');
    expect(related('tenancy').map(([w]) => w)).toContain(terms('lease')[0]);
    expect(related('tenancy')[0][1]).toBeLessThanOrEqual(0.5);
    expect(spelledFromFiles('what is the PO limit?')).toBe('what is the PO limit? purchase order');
    expect(vocab().files).toBe(corpus.length);
  });
  it('a related word finds the file that uses it, ranked below an exact match; without learning it is not found', async () => {
    const found = () => retrieve(corpus, 'tenancy length', 30).map(p => p.name);
    expect(found()).not.toContain('Unit 4.txt');
    await learnVocab(corpus);
    const after = found();
    expect(after).toContain('Unit 4.txt');
    expect(after.indexOf('Unit 4.txt')).toBeGreaterThan(after.indexOf('notes0.txt'));
  });
});

describe('the order learned from what you open', () => {
  const old = { score: 10, sure: 0.9, near: 0, covered: 1, named: false, modified: Date.now() - 900 * 86_400_000, path: 'old.pdf' };
  const fresh = { score: 7, sure: 0.8, near: 0, covered: 1, named: false, modified: Date.now() - 5 * 86_400_000, path: 'new.pdf' };
  it('starts after 20 lessons and then puts first what you keep choosing', () => {
    for (let i = 0; i < 25; i++) {
      rememberShown(`q${i}`, [old, fresh].map(p => ({ path: p.path, f: features(p, 10) })));
      expect(rerank([old, fresh], p => features(p, 10))[0]).toBe(i < 20 ? old : fresh);
      learnFrom(`q${i}`, 'new.pdf', true);
    }
    expect(ready()).toBe(true);
    expect(learnedCount()).toBe(25);
  });
  it('"Not right" on a source teaches it the other way', () => {
    for (let i = 0; i < 22; i++) { rememberShown(`n${i}`, [fresh, old].map(p => ({ path: p.path, f: features(p, 10) }))); learnFrom(`n${i}`, 'new.pdf', false); }
    expect(rerank([fresh, old], p => features(p, 10))[0]).toBe(old);
  });
  it('a question it did not show is not learned from', () => { learnFrom('never asked', 'x.pdf', true); expect(learnedCount()).toBe(0); });
});
