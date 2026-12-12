import { describe, it, expect, vi } from 'vitest';

vi.mock('../src/app/state', () => ({ state: {}, renderer: {}, refresh: () => {}, controller: {} }));
vi.mock('../src/app/dom', () => ({ esc: (s: string) => s, toast: () => {} }));
vi.mock('../src/app/native', () => ({ isTauri: () => false, readPaths: async () => [] }));
const { findIn } = await import('../src/search/folders');
const { parseQuery, matches } = await import('../src/library/vault');

const file = (name: string, text: string) => ({ name, units: [{ where: 'Page 1', page: 1, text }] });
const found = (text: string, q: string) => findIn([file('a.pdf', text)], q, false, false).length === 1;

describe('words found however the file wrote them', () => {
  it('an accent written apart, a Bengali vowel sign in two parts, a shaped Arabic letter', () => {
    expect(found('Café au lait', 'café')).toBe(true);
    expect(found('café', 'Café')).toBe(true);
    /* কো written as ক + ে + া */
    expect(found('কোন', 'কোন')).toBe(true);
    /* سلم in its presentation forms, as PDFs often give Arabic */
    expect(found('ﺳﻟﻡ', 'سلم')).toBe(true);
  });

  it('ligatures, full-width letters, soft hyphens and joiners', () => {
    expect(found('the ﬁle', 'file')).toBe(true);
    expect(found('ＡＢＣ', 'abc')).toBe(true);
    expect(found('Ex­ample', 'example')).toBe(true);
    expect(found('কি‍ছু', 'কিছু')).toBe(true);
  });

  it('a space matches any run of spaces or a no-break space', () => {
    expect(found('hello  world', 'hello world')).toBe(true);
    expect(found('10 000 €', '10 000 €')).toBe(true);
    expect(found('Mr. Smith', 'Mr. Smith')).toBe(true);
    expect(found('helloworld', 'hello world')).toBe(false);
  });

  it('the place shown is in the text compared, so its mark sits on the word', () => {
    const r = findIn([file('a.pdf', 'Un café noir')], 'café', false, false);
    const h = r[0].hits[0];
    expect(h.u.text.slice(h.at, h.at + h.len)).toBe('café');
  });

  it('the Vault finds them too, and takes one Chinese character as a word', () => {
    const doc = { path: 'a', name: 'a.pdf', text: 'Café 税', cat: 'other' as const };
    expect(matches({ ...doc, text: 'café 税' }, parseQuery('Café'))).toBe(true);
    expect(parseQuery('税').words).toEqual(['税']);
    expect(matches({ ...doc, text: 'café' }, parseQuery('税'))).toBe(false);
  });
});
