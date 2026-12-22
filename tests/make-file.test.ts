// @vitest-environment happy-dom
/* A new deck, workbook, document or page from a description: it passes the same check any file gets, whatever is in it. */
import { describe, expect, it } from 'vitest';
import { bookSheets, deckPages, docHtml, makeOffice, readDeck, readDoc, readPage, readSheets, webPage } from '../src/office/make-file';
import { readOffice } from '../src/office/changes';

const picture = async () => '<img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==" alt="" data-chart="{&quot;type&quot;:&quot;bar&quot;,&quot;title&quot;:&quot;&quot;,&quot;data&quot;:{&quot;labels&quot;:[&quot;Q1&quot;,&quot;Q2&quot;],&quot;series&quot;:[{&quot;name&quot;:&quot;Net&quot;,&quot;values&quot;:[1,2]}]}}">';
const long = 'A sentence that says one thing about the work and goes on for a while so that it has to wrap over the line. ';
const deck = (look?: string, k = 1) => ({ title: 'Plan', ...(look ? { look } : {}), slides: [
  { layout: 'cover', title: 'Moving the office '.repeat(k).trim(), text: 'What it takes, and when' },
  { layout: 'points', title: 'Why now', lines: ['The lease ends in May', 'The room is full', long.repeat(k)], notes: 'Start with the lease.' },
  { layout: 'columns', title: 'Two places', text: 'Both can be had by April.', columns: [{ title: 'North', lines: ['Near the station', long.repeat(k)] }, { title: 'South', lines: ['Cheaper', 'Parking'] }] },
  { layout: 'numbers', title: 'In numbers', numbers: [{ value: '42', label: 'people' }, { value: '$1,250,000', label: 'a year, with everything in it that we pay for now' }, { value: '12%', label: 'less than now' }], text: 'From the offers of March.' },
  { layout: 'table', title: 'The offers', rows: [['Place', 'Rent', 'Note'], ...Array.from({ length: 6 * k }, (_, i) => [`Place ${i + 1}`, `${i + 1},000`, i % 2 ? long : 'Good'])] },
  { layout: 'chart', title: 'Rent by quarter', chart: { type: 'bar', labels: ['Q1', 'Q2'], series: [{ name: 'Net', values: [1, 2] }] }, lines: ['It doubles'] },
  { layout: 'steps', title: 'How', lines: Array.from({ length: 4 * k }, (_, i) => `Step ${i + 1}: ask, sign and move`) },
  { layout: 'section', title: 'What we need from you' },
  { layout: 'quote', title: 'From the staff survey', text: 'More daylight, please.', lines: ['Question 4'] },
  { layout: 'closing', title: 'Questions', text: 'Ask Sam' },
] });

describe('a deck', () => {
  for (const look of [undefined, 'Paper', 'Night', 'Forest', 'Harbour']) it(`of 10 slides passes the slide check (${look ?? 'no look chosen'})`, async () => {
    const m = await makeOffice('plan.pptx', deck(look), picture); expect(m.problems).toEqual([]);
    const r = await readOffice({ name: 'plan.pptx', bytes: m.bytes }) as { slides: number; content: { title: string; notes?: string }[] };
    expect(r.content).toHaveLength(10); expect(r.content.map(s => s.title)[1]).toBe('Why now'); expect(r.content[1].notes).toBe('Start with the lease.');
  });
  it('with far too much on each slide goes on over the next one, and loses nothing', async () => {
    const d = deck('Paper', 6), m = await makeOffice('plan.pptx', d, picture); expect(m.problems).toEqual([]);
    const said = (await deckPages(readDeck(d), picture)).flatMap(p => p.frames.map(f => f.html)).join(' ').replace(/<[^>]*>/g, ' ');
    expect(said.split('goes on for a while').length - 1).toBe(6 + 6 + 18); for (let i = 1; i <= 36; i++) expect(said).toContain(`Place ${i} `); expect(said).toContain('Step 24:');
  });
  it('says which slide is wrong and why', () => {
    expect(() => readDeck({ slides: [{ layout: 'table', title: 'x' }] })).toThrow('slide 1: a table slide needs rows'); expect(() => readDeck({ slides: [] })).toThrow('at least one');
    expect(() => readDeck({ slides: [{ layout: 'chart', title: 'x', chart: { type: 'bar', labels: ['a', 'b'], series: [{ name: 's', values: [1] }] } }] })).toThrow('has 1 values for 2 labels'); expect(() => readDeck({ slides: [{ layout: 'points', colour: 'red' }] })).toThrow('does not take colour');
    expect(readDeck('```json\n{"title":"a","slides":[{"layout":"cover","title":"b","text":"","rows":[],"chart":null}]}\n```').slides[0]).toEqual({ layout: 'cover', title: 'b' });
  });
});

describe('a workbook', () => {
  const book = { title: 'Budget', sheets: [{ name: 'Budget', rows: [['Item', 'Planned', 'Spent', 'Left'], ['Rent', 1000, 900, '=B2-C2'], ['Food', 400, 450, '=B3-C3'], ['Total', '=SUM(B2:B3)', '=SUM(C2:C3)', '=SUM(D2:D3)']], formats: ['text', 'currency', 'currency', 'currency'], total: true, chart: { type: 'bar', range: 'A1:C3', title: 'Planned and spent' } }] };
  it('has live formulas, headings and its chart', async () => {
    const m = await makeOffice('b.xlsx', book); expect(m.problems).toEqual([]);
    const said = JSON.stringify(await readOffice({ name: 'b.xlsx', bytes: m.bytes })); expect(said).toContain('=SUM(D2:D3)'); expect(said).toContain('$1,350.00');
    const [s] = await bookSheets(readSheets(book)); expect(s.charts).toHaveLength(1); expect(s.styles.get('3,3')).toMatchObject({ b: true, fmt: 'currency' });
  });
  it('a formula that gives an error is said', async () => { const m = await makeOffice('b.xlsx', { title: '', sheets: [{ name: 'A', rows: [['x'], ['=1/0']] }] }); expect(m.problems[0].where).toBe('A!A2'); });
  it('a chart past the cells and a bad sheet name are refused', async () => { await expect(makeOffice('b.xlsx', { sheets: [{ name: 'A', rows: [['x', 1]], chart: { type: 'bar', range: 'A1:B9' } }] })).rejects.toThrow('goes past'); expect(() => readSheets({ sheets: [{ name: 'a/b', rows: [] }] })).toThrow('cannot be'); });
});

it('a Word document holds its blocks in order', async () => {
  const m = await makeOffice('d.docx', { title: 'Offer', blocks: [{ kind: 'heading 1', text: 'Terms' }, { kind: 'paragraph', text: 'One <b>& two' }, { kind: 'numbers', items: ['a', 'b'] }, { kind: 'table', rows: [['Item', 'Price'], ['Desk', '200']] }] }); expect(m.problems).toEqual([]);
  const r = await readOffice({ name: 'd.docx', bytes: m.bytes }) as { content: { kind: string; text?: string }[] };
  expect(r.content.filter(b => b.kind !== 'paragraph' || b.text?.trim()).map(b => b.kind)).toEqual(['title', 'heading 1', 'paragraph', 'numbers', 'table']); expect(JSON.stringify(r)).toContain('One <b>& two'); expect(docHtml(readDoc({ title: '<img>', blocks: [] }))).not.toContain('<img>');
});
it('a web page has one main heading, no script and nothing that was given as code', async () => {
  const h = await webPage(readPage({ title: 'Café <script>', accent: 'javascript:1', sections: [{ kind: 'hero', title: 'Coffee', text: 'Fresh', button: 'Visit' }, { kind: 'questions', title: 'Asked', items: [{ title: 'When?', text: 'Daily"><script>alert(1)</script>' }] }, { kind: 'table', title: 'Prices', rows: [['Cup', 'Price'], ['Small', '2']] }, { kind: 'action', title: 'Come by', text: 'Main street' }] }));
  expect(h.match(/<h1/g)).toHaveLength(1); expect(h).not.toMatch(/<script/i); expect(h).not.toContain('javascript:'); expect(h).toContain('href="#part-4"'); expect(h).not.toMatch(/https?:\/\//);
});

describe('from a sentence', () => {
  it('a mistake goes back to the model once, with what was wrong', async () => {
    const { written } = await import('../src/office/make-ui'), asked: string[] = [], say = ['{"title":"a","slides":[{"layout":"table","title":"t"}]}', '{"title":"a","slides":[{"layout":"cover","title":"t"}]}'];
    const d = await written('deck', 'a deck', async (_s, u) => { asked.push(u); return say[asked.length - 1]; }, async r => readDeck(r));
    expect(d!.slides[0].layout).toBe('cover'); expect(asked).toHaveLength(2); expect(asked[1]).toContain('a table slide needs rows');
    await expect(written('deck', 'x', async () => 'no', async r => readDeck(r))).rejects.toThrow('JSON'); expect(await written('deck', 'x', async () => null, async r => readDeck(r))).toBeNull();
  });
  it('a line that asks for a new file is told from one about a file that is there', async () => {
    const { makingOf } = await import('../src/office/make-ui');
    expect(makingOf('Make me a 10-slide deck about solar power')?.kind).toBe('deck'); expect(makingOf('create a spreadsheet for my monthly budget')?.kind).toBe('sheet'); expect(makingOf('build a web page for a small bakery')?.kind).toBe('page');
    for (const s of ['make slides from this pdf', 'make a spreadsheet', 'make a presentation of this document', 'how do I make a deck about cats', 'convert the pdf to a word document for me']) expect(makingOf(s), s).toBeNull();
  });
});
