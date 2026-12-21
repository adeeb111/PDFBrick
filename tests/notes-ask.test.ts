// @vitest-environment happy-dom
// BrickNote's Ask this notebook (notes/ask.ts) and a notebook's sources in .bricknote files (notes/store.ts).
import { describe, it, expect } from 'vitest';
import { notebookDocs, askDocs, answerHtml, pageText, NOTE, SRC } from '../src/notes/ask';
import { newNotebook, cleanNotebook, packNotebook, unpackNotebook, filesOf, type Notebook, type NSource } from '../src/notes/store';
import { sanitizeHtml } from '../src/text/sanitize';

function book(): Notebook {
  const nb = newNotebook('Lab', 'Notes');
  nb.sections[0].pages[0].title = 'Router upgrade';
  nb.sections[0].pages[0].html = '<p>The SAR-Hmc upgrade window is Saturday at 2 am.</p><ul data-check><li data-check="1">Back up the config</li></ul>';
  nb.sources = [
    { id: 'ns1', name: 'Lease.pdf', kind: 'link', path: 'C:\\Docs\\Lease.pdf', ver: 5, size: 10, at: 1 },
    { id: 'ns2', name: 'Quote.pdf', kind: 'attach', fileId: 'nf1', size: 10, at: 1 },
    { id: 'ns3', name: 'Gone.pdf', kind: 'link', path: 'C:\\Old\\Gone.pdf', size: 10, at: 1 },
  ];
  return nb;
}
const readers = {
  linked: async (s: NSource) => (s.path?.includes('Lease') ? { units: [{ where: 'Page 2', page: 2, text: 'The lease ends on 31 March 2027 and the monthly rent is $2,150.' }], modified: 9 } : null),
  attached: async () => [{ where: 'Page 1', page: 1, text: 'The quote for the switch replacement is $4,300 including installation.' }],
};

describe('Ask this notebook', () => {
  it('reads the pages and the sources it can, and says which it could not', async () => {
    const { docs, skipped } = await notebookDocs(book(), readers);
    expect(docs.map(d => d.path)).toEqual([`${NOTE}${book().sections[0].pages[0].id}`.slice(0, 5) + docs[0].path.slice(5), `${SRC}ns1`, `${SRC}ns2`]);
    expect(skipped).toEqual(['Gone.pdf']);
  });
  it('answers from a linked file, quoting it, with its page', async () => {
    const { docs } = await notebookDocs(book(), readers);
    const a = await askDocs(docs, 'When does the lease expire?');
    expect(a.found).toBe(true);
    expect(a.text).toContain('31 March 2027');
    expect(a.cites[0]).toMatchObject({ path: `${SRC}ns1`, page: 2 });
  });
  it('answers from the notebook\'s own pages and from attached files', async () => {
    const { docs } = await notebookDocs(book(), readers);
    const a = await askDocs(docs, 'When is the upgrade window?');
    expect(a.text).toContain('Saturday at 2 am');
    expect(a.cites[0].path.startsWith(NOTE)).toBe(true);
    expect((await askDocs(docs, 'How much is the switch quote?')).text).toContain('$4,300');
  });
  it('says nothing rather than guess', async () => {
    const { docs } = await notebookDocs(book(), readers);
    expect((await askDocs(docs, 'What colour is the office carpet?')).found).toBe(false);
  });
  it('saves an answer to a page as text the page keeps', () => {
    const html = answerHtml('When does the lease end?', { text: 'The lease ends on 31 March 2027 <b>.', cites: [{ path: 'src:ns1', name: 'Lease.pdf', where: 'Page 2', page: 2, text: '', score: 1, covered: 1 }] },
      { q: 'Q:', from: 'From', page: n => `page ${n}` }, c => c.name);
    expect(html).toContain('Lease.pdf, page 2');
    expect(html).toContain('&lt;b&gt;');
    expect(sanitizeHtml(html, true)).toContain('31 March 2027');
  });
  it('pages read as their text', () => {
    expect(pageText(book().sections[0].pages[0])).toBe('The SAR-Hmc upgrade window is Saturday at 2 am.\nBack up the config');
  });
});

describe('a notebook\'s sources in .bricknote files', () => {
  it('keeps linked and attached sources, and the attached file goes with the notebook', async () => {
    const nb = book();
    const bytes = await packNotebook(nb, async id => (id === 'nf1' ? new TextEncoder().encode('QUOTE') : null));
    const back = unpackNotebook(bytes);
    if (typeof back === 'string') throw new Error(back);
    const src = back.notebook.sources!;
    expect(src.map(s => [s.name, s.kind])).toEqual([['Lease.pdf', 'link'], ['Quote.pdf', 'attach'], ['Gone.pdf', 'link']]);
    const att = src.find(s => s.kind === 'attach')!;
    expect(att.fileId).not.toBe('nf1');
    expect(new TextDecoder().decode(back.files.get(att.fileId!)!)).toBe('QUOTE');
    expect(filesOf(back.notebook).some(f => f.id === att.fileId)).toBe(true);
  });
  it('drops sources that are not what they say', () => {
    const nb = cleanNotebook({ sections: [{ name: 'A', pages: [] }], sources: [
      { kind: 'link', name: 'x', path: '' }, { kind: 'attach', name: 'y', fileId: '../../etc' }, { kind: 'run', name: 'z' }, { kind: 'link', name: 'ok/../.pdf', path: 'C:\\a.pdf', ver: 'x' },
    ] })!;
    expect(nb.sources).toEqual([expect.objectContaining({ kind: 'link', name: 'ok_.._.pdf', path: 'C:\\a.pdf' })]);
    expect(nb.sources![0].ver).toBeUndefined();
  });
});
