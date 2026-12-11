import { it, expect } from 'vitest';
import { untex, bibNames, writeBib } from '../src/research/bibtex';
import { flipName } from '../src/research/ref';
import { readCsl } from '../src/research/formats';
import { namesFrom } from '../src/research/meta';
import { shortName } from '../src/research/library';
import { styleCtx, entry } from '../src/research/styles';

/* T86-1 T87-2: more LaTeX accents */
it('reads the accents BibTeX files use', () => {
  expect(untex('\\^c \\~u \\\'l \\c{t} \\=y \\.e \\v{d} \\u{o} \\k{i}')).toBe('ĉ ũ ĺ ţ ȳ ė ď ŏ į');
  expect(untex('\\r{A}ngstr\\"om \\r{u}')).toBe('Ångström ů');
});

/* T3-25: and inside braces */
it('keeps an organisation with "and" whole', () => {
  expect(bibNames('{Smith and Co} and Lee, Bo')).toBe('Smith and Co; Lee, Bo');
  expect(bibNames('{{Smith and Co}}')).toBe('Smith and Co');
});

/* H9-34 T87-3: the month macro, bare */
it('writes the month as the BibTeX macro', () => {
  const b = writeBib([{ tag: 'a', author: 'Lee, Bo', title: 'T', year: '2024', date: '2024-03-15', kind: 'article' }]);
  expect(b).toMatch(/month = mar\n/);
  expect(b).toContain('title = {{T}}');
});

/* T87-1: capitalised particles */
it('keeps Van with the family name', () => {
  expect(flipName('Martin Van Buren')).toBe('Van Buren, Martin');
  expect(flipName('Jean de La Fontaine')).toBe('de La Fontaine, Jean');
});

/* T87-4: Crossref and OpenAlex search answers */
it('reads a search answer', () => {
  const w = (t: string) => ({ title: [t], type: 'journal-article', author: [{ family: 'Lee', given: 'Bo' }] });
  expect(readCsl(JSON.stringify({ message: { items: [w('Alpha'), w('Beta')] } })).map(r => r.title)).toEqual(['Alpha', 'Beta']);
  expect(readCsl(JSON.stringify({ meta: {}, results: [w('Alpha'), w('Beta')] })).length).toBe(2);
});

/* H9-36: lowercase particles in an author line */
it('finds names with lowercase particles', () => {
  expect(namesFrom('Jan van der Berg, Mary de la Cruz')).toBe('van der Berg, Jan; de la Cruz, Mary');
});

/* H9-31 */
it('a source with no author or title is Untitled', () => {
  expect(shortName({ author: '', title: '', year: '' })).toBe('Untitled');
});

/* T130-1: no author, the title is not said twice */
it('Harvard does not repeat the title of an authorless article', () => {
  const r = { tag: 'x', author: '', title: 'Climate Policy', year: '2020', kind: 'article' as const, container: 'Nature' };
  const h = entry(styleCtx('harvard', [r]), r);
  expect(h.split('Climate Policy').length).toBe(2);
});

/* T7-1: a failed open is tried again */
import { vi } from 'vitest';
it('Research storage opens again after a failed open', async () => {
  vi.resetModules();
  let opens = 0;
  vi.stubGlobal('indexedDB', { open: () => { opens++; const r: Record<string, unknown> = {}; setTimeout(() => (r.onerror as () => void)?.(), 0); return r; } });
  const lib = await import('../src/research/library');
  await lib.sources(); await new Promise(r => setTimeout(r, 0)); await lib.sources();
  expect(opens).toBe(2);
  vi.unstubAllGlobals();
});
