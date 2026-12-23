// @vitest-environment happy-dom
// BrickNote's Ask this notebook (notes/ask.ts) and a notebook's sources in .bricknote files (notes/store.ts).
import { describe, it, expect } from 'vitest';
import { notebookDocs, askDocs, answerHtml, pageText, NOTE, SRC } from '../src/notes/ask';
import { newNotebook, cleanNotebook, packNotebook, unpackNotebook, filesOf, type Notebook, type NSource } from '../src/notes/store';
import { sanitizeHtml } from '../src/text/sanitize';

function book(): Notebook {
  const nb = newNotebook('Lab', 'Notes');
  nb.sections[0].pages[0].title = 'Router upgrade';
  nb.sections[0].pages[0].html = '<p>The XR-Abc upgrade window is Saturday at 2 am.</p><ul data-check><li data-check="1">Back up the config</li></ul>';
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
    expect(pageText(book().sections[0].pages[0])).toBe('The XR-Abc upgrade window is Saturday at 2 am.\nBack up the config');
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

describe('Ask this notebook: what changed', () => {
  const contract = (salary: string, extra = '') => `Employment Agreement between Example Company and the Employee.\nPosition: Network Engineer.\nBase salary: ${salary} per year.\nVacation: 15 days per year.${extra}`;
  const docs = [
    { path: 'src:a', name: 'Contract_v1.pdf', modified: Date.parse('2024-01-02'), units: [{ where: 'Page 1', page: 1, text: `Dated 2024-01-02\n${contract('$95,000')}` }] },
    { path: 'src:b', name: 'Contract signed.pdf', modified: Date.parse('2024-01-12'), units: [{ where: 'Page 1', page: 1, text: `Dated 2024-01-12\n${contract('$98,000', '\nSigned by both parties.')}` }] },
    { path: 'src:c', name: 'Lease.pdf', modified: Date.parse('2024-03-01'), units: [{ where: 'Page 1', page: 1, text: 'Residential lease. Rent $2,150 per month.' }] },
  ];
  it('knows a what-changed question', async () => {
    const { asksWhatChanged } = await import('../src/notes/ask');
    expect(asksWhatChanged('What changed in my employment terms over the past three years?')).toBe(true);
    expect(asksWhatChanged('How did the rent change?')).toBe(true);
    expect(asksWhatChanged('When is the upgrade window?')).toBe(false);
  });
  it('compares the versions and says the number that moved, citing the newer one', async () => {
    const { whatChanged } = await import('../src/notes/ask');
    const a = (await whatChanged(docs, 'What changed in my employment terms?'))!;
    expect(a.text).toContain('Contract_v1.pdf (2024-01-02) → Contract signed.pdf (2024-01-12)');
    expect(a.text).toContain('$95,000 → $98,000');
    expect(a.text).toContain('+ Signed by both parties.');
    expect(a.cites[0]).toMatchObject({ path: 'src:b', page: 1 });
  });
  it('adds the other documents about it, with their money lines, oldest first', async () => {
    const { whatChanged } = await import('../src/notes/ask');
    const more = [...docs, { path: 'src:d', name: 'Salary letter.pdf', modified: Date.parse('2025-04-01'), units: [{ where: 'Page 1', page: 1, text: 'Dated 2025-04-01\nEmployment: your base salary is now $104,000 per year.' }] }];
    const a = (await whatChanged(more, 'What changed in my employment terms?'))!;
    expect(a.text).toContain('Salary letter.pdf (2025-04-01): Employment: your base salary is now $104,000 per year.');
    expect(a.cites.map(c => c.path)).toContain('src:d');
  });
  it('takes in what comes from the same sender, though it never says the question\'s words', async () => {
    const { whatChanged } = await import('../src/notes/ask');
    const firm = (name: string, date: string, body: string) => ({ path: `src:${name}`, name, modified: Date.parse(date), units: [{ where: 'Page 1', page: 1, text: `Example Company Inc.\nDate: ${date}\n${body}` }] });
    const set = [firm('Contract.pdf', '2024-01-02', 'Employment Agreement. Base salary: $95,000 per year.'), firm('Contract signed.pdf', '2024-01-12', 'Employment Agreement. Base salary: $98,000 per year. Signed.'),
      firm('Raise.pdf', '2026-04-01', 'Your pay rises 3% to $107,120.'), { path: 'src:x', name: 'Lease.pdf', modified: Date.parse('2024-03-01'), units: [{ where: 'Page 1', text: 'Harbour Properties\nRent: $2,150 per month.' }] }];
    const a = (await whatChanged(set, 'What changed in my employment terms?'))!;
    expect(a.text).toContain('Raise.pdf (2026-04-01): Your pay rises 3% to $107,120.');
    expect(a.text).not.toContain('Lease.pdf');
  });
  it('cites the page each changed line is on, not the first page of the file', async () => {
    const { whatChanged } = await import('../src/notes/ask');
    const lease = (name: string, date: string, rent: string, notice: string) => ({ path: `src:${name}`, name, modified: Date.parse(date), units: [{ where: 'Page 1', page: 1, text: `Residential lease. Dated ${date}. The tenant is Sample Person One.` }, { where: 'Page 2', page: 2, text: `The monthly rent is ${rent} due on the first day.` }, { where: 'Page 3', page: 3, text: `Either party may end this lease with ${notice} days written notice.` }] });
    const a = (await whatChanged([lease('Lease.pdf', '2026-03-01', '$1,450.00', '60'), lease('Lease 2.pdf', '2027-03-01', '$1,525.00', '60')], 'How did the rent change?'))!;
    expect(a.text).toContain('$1,450.00 → $1,525.00');
    expect(a.cites.filter(c => c.path === 'src:Lease 2.pdf').map(c => c.page)).toContain(2);
    expect(a.cites.map(c => c.page)).not.toContain(3);
  });
  it('gives way to the usual answer when nothing here has two versions', async () => {
    const { whatChanged } = await import('../src/notes/ask');
    expect(await whatChanged([docs[2]], 'What changed in the lease?')).toBeNull();
  });
});

describe('an answer saved in a page', () => {
  it('is not quoted as a source of its own while the file it came from is here', async () => {
    const nb = book(), pg = nb.sections[0].pages[0], q = 'What is the monthly rent?';
    pg.html += answerHtml(q, { text: 'The monthly rent is $1,900.', cites: [] }, { q: 'Asked:', from: 'From:', page: n => `page ${n}` }, c => c.name);
    pg.made = [{ q, at: 1, from: [{ key: 'file:C:\\Docs\\Lease.pdf', name: 'Lease.pdf', ver: '5' }] }];
    const a = await askDocs((await notebookDocs(nb, readers)).docs, q);
    expect(a.text).toContain('$2,150'); expect(a.text).not.toContain('$1,900');
    /* the file taken out of the notebook: the saved answer is all that is left, and is read */
    nb.sources = [];
    expect((await notebookDocs(nb, readers)).docs[0].units[0].text).toContain('$1,900');
  });
});
