// Find papers looks a DOI up on OpenAlex by its address: the DOI's slashes stay slashes (OpenAlex does not match an
// encoded one), everything else that could break the address is encoded, and nothing is sent until a search is made.
// No network: fetch is replaced and only records what was asked.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { findPapers } from '../src/research/search';

function record() {
  const asked: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => { asked.push(String(url)); return new Response('{}', { status: 404 }); }));
  return asked;
}
const openAlex = (asked: string[]) => asked.filter(u => u.startsWith('https://api.openalex.org/'));

afterEach(() => { vi.unstubAllGlobals(); });

describe('OpenAlex lookup by DOI', () => {
  it('keeps the DOI slashes and uses the doi: form', async () => {
    const asked = record();
    await findPapers('https://doi.org/10.1000/xyz.123/abc');
    expect(openAlex(asked)).toEqual(['https://api.openalex.org/works/doi:10.1000/xyz.123/abc']);
    /* the address parses to the same path, so nothing in it is lost on the way */
    expect(new URL(openAlex(asked)[0]).pathname).toBe('/works/doi:10.1000/xyz.123/abc');
  });

  it('encodes characters that would end or change the address', async () => {
    const asked = record();
    await findPapers('10.1002/(SICI)1097-4636(199706)35:4<513::AID-JBM12>3.0.CO;2-#?x');
    const url = new URL(openAlex(asked)[0]);
    expect(url.search).toBe('');
    expect(url.hash).toBe('');
    expect(decodeURIComponent(url.pathname)).toBe('/works/doi:10.1002/(SICI)1097-4636(199706)35:4<513::AID-JBM12>3.0.CO;2-#?x');
  });

  it('a DOI with a dots-only piece cannot climb out of /works/', async () => {
    const asked = record();
    await findPapers('10.1000/../../authors');
    const url = new URL(openAlex(asked)[0]);
    expect(url.pathname.startsWith('/works/doi:10.1000')).toBe(true);
  });

  it('words, not a DOI, go to the search; nothing is asked for an empty box', async () => {
    const asked = record();
    await findPapers('   ');
    expect(asked).toEqual([]);
    await findPapers('cell membranes');
    expect(openAlex(asked)).toEqual(['https://api.openalex.org/works?per-page=20&search=cell%20membranes']);
  });
});
