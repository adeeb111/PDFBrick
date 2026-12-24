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
    expect(() => readDeck({ slides: [{ layout: 'chart', title: 'x', chart: { type: 'bar', labels: ['a', 'b'], series: [{ name: 's', values: [1] }] } }] })).toThrow('has 1 values for 2 labels'); expect(() => readDeck({ slides: [{ layout: 'points', aside: 'said beside it' }] })).toThrow('does not take aside');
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
  it('a chart of words alone is refused, one with formulas is drawn', async () => { const of = (range: string) => makeOffice('b.xlsx', { sheets: [{ name: 'A', rows: [['Item', 'Sum'], ['Lamp', '=2*3'], ['Chair', '=2*4']], chart: { type: 'bar', range } }] }); await expect(of('A1:A3')).rejects.toThrow('holds no numbers'); expect((await of('A1:B3')).bytes.length).toBeGreaterThan(0); });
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

describe('what models get wrong', () => {
  const plainText = async (slides: unknown[]) => (await deckPages(readDeck({ title: 'd', slides }), picture)).map(p => p.frames.map(f => f.html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')).join(' '));
  it('JSON with single quotes, names without quotes, a comma too many, comments and words round it is read; half of one is not', () => {
    const d = readDeck(`Sure! Here it is:\n\`\`\`json\n{title: 'Sam's plan', "slides": [{'layout': 'Bullets', "title": “One”, "lines": ["a "b", c",], "notes": None,}, // more\n {"layout": "cover", "title": "x\ny"}]}\n\`\`\`\nHope {this} helps`.replace('"a "b", c"', '"a", "c"'));
    expect(d.title).toBe("Sam's plan"); expect(d.slides[0]).toEqual({ layout: 'points', title: 'One', lines: ['a', 'c'] }); expect(d.slides[1].title).toBe('x\ny');
    expect(() => readDeck('{"title":"a","slides":[{"layout":"cover","title":"b"')).toThrow('stops before its end'); expect(() => readDeck('{"title":"a","slides":[{"layout" "cover"}]}')).toThrow('look near');
    expect(readDeck('[{"title":"only the list"}]').slides[0].title).toBe('only the list'); expect(readDeck({ deck: { title: 'a', slides: [{ title: 'b' }] } }).title).toBe('a');
  });
  it('another word for a name is that name, a colour is passed over, and Markdown marks are not shown', () => {
    expect(readDeck({ slides: [{ type: 'content', heading: '**Why** now', bullets: ['- a', '**b**: c'], color: '#ff0000', id: 3, speakerNotes: 'Say it' }] }).slides[0]).toEqual({ layout: 'points', title: 'Why now', lines: ['a', 'b: c'], notes: 'Say it' });
    expect(readDeck({ slides: [{ layout: 'chart', title: 'x', chart: { type: 'column', labels: [2024, 2025], series: [{ name: 's', data: ['$1,200', '12%'] }] } }] }).slides[0].chart).toEqual({ type: 'bar', labels: ['2024', '2025'], series: [{ name: 's', values: [1200, 12] }] });
    expect(() => readDeck({ slides: [{ layout: 'chart', title: 'x', chart: { type: 'bar', labels: ['a'], series: [{ name: 's', values: ['lots'] }] } }] })).toThrow('"lots" is not one');
    expect(readDeck({ slides: [{ layout: 'table', rows: [{ Place: 'North', Rent: 5 }] }] }).slides[0].rows).toEqual([['Place', 'Rent'], ['North', '5']]);
    expect(readDoc({ title: 't', blocks: ['Just words', { type: 'heading', level: 2, text: 'H' }, { items: ['a'] }] }).blocks.map(b => b.kind)).toEqual(['paragraph', 'heading 2', 'bullets']);
  });
  it('a slide shows everything it was given, whatever its layout', async () => {
    const all = (await plainText([
      { layout: 'cover', title: 'C', text: 'c-text', lines: ['c-line'] }, { layout: 'columns', title: 'K', lines: ['k-line'], columns: [1, 2, 3, 4].map(n => ({ title: `col${n}`, lines: [`in${n}`] })) },
      { layout: 'numbers', title: 'N', text: 'n-text', lines: ['n-line'], numbers: [1, 2, 3, 4, 5].map(n => ({ value: `${n}00`, label: `num${n}` })) }, { layout: 'table', title: 'T', text: 't-text', rows: [['a', 'b'], ['c', 'd']], lines: ['t-line'] },
      { layout: 'points', title: 'P', text: 'p-text', lines: ['p-line'], rows: [['p-cell']] }, { layout: 'steps', title: 'S', text: 's-text', columns: [{ title: 's-col', lines: [] }] }, { layout: 'quote', title: 'Q', lines: ['q-line', 'q-by'] }])).join(' ');
    for (const w of ['c-text', 'c-line', 'k-line', 'col4', 'in4', 'n-text', 'n-line', 'num5', 't-text', 't-line', 'p-text', 'p-line', 'p-cell', 's-text', 's-col', 'q-line', 'q-by']) expect(all, w).toContain(w);
  });
  const WORDS: Record<string, string> = { capitals: 'COMMITMENTS MANAGEMENT WORKFLOWS', Chinese: '这个计划把我们的办公室搬到车站附近', Arabic: 'الخطة تنقل مكتبنا إلى مبنى أكثر إشراقا', Bengali: 'পরিকল্পনা আমাদের অফিসকে স্টেশনের কাছে', address: 'https://example.com/a/very/long/path/that-goes-on/and/on?query=strings', emoji: '🎉 👨‍👩‍👧‍👦 done' };
  for (const [name, w] of Object.entries(WORDS)) it(`far too many ${name} on every layout keep to their boxes and none is lost`, async () => {
    const long = `${`${w} `.repeat(Math.ceil(220 / w.length))}END`, l = Array.from({ length: 7 }, () => long);
    const d = { title: 'd', look: 'Night', slides: [{ layout: 'cover', title: w, text: long }, { layout: 'points', title: w, lines: l }, { layout: 'columns', title: w, text: long, columns: [{ title: w, lines: l }, { title: 'b', lines: ['one'] }, { title: '', lines: [long] }] }, { layout: 'numbers', title: w, numbers: [{ value: '1,234,567,890.12 km', label: long.slice(-190) }, { value: '4', label: 'x' }, { value: '5', label: 'y' }], text: long }, { layout: 'table', title: w, rows: [['a', w, 'c'], ...l.map(x => ['1', x, x])] }, { layout: 'chart', title: w, chart: { type: 'pie', labels: ['a'], series: [{ name: '', values: [1] }] }, lines: l }, { layout: 'steps', title: w, lines: l }, { layout: 'quote', title: w, text: long.repeat(4), lines: [long] }] };
    const pages = await deckPages(readDeck(d), picture), ends = (s: string) => s.split('END').length - 1;
    expect(ends(pages.flatMap(p => p.frames.map(f => f.html)).join(' '))).toBe(1 + 7 + 1 + 7 + 1 + 2 + 14 + 7 + 7 + 5);
    const m = await makeOffice('d.pptx', d, picture); expect(m.problems.filter(p => !/^slide 1,/.test(p.where) || !/needs about/.test(p.problem))).toEqual([]);
    for (const p of pages) for (const f of p.frames) expect(f.y + f.h).toBeLessThanOrEqual(540);
  });
});

describe('cells as they are meant', () => {
  const one = async (rows: unknown[][], formats?: string[]) => (await bookSheets(readSheets({ sheets: [{ name: 'A', rows, formats }] })))[0];
  it('codes keep their zeros, money and dates given as text are money and dates, and a formula works in a text column', async () => {
    const s = await one([['Code', 'Cost', 'Day', 'Status'], ['007', '€1,200.50', '2026-03-01', '=IF(B2>1000,"Over","OK")'], ['=> see note', '1,250,000', '', '=']], ['text', 'currency', 'date', 'text']);
    expect(s.cells.get('1,0')).toBe('007'); expect(s.styles.get('1,0')?.fmt).toBe('text'); expect(s.cells.get('1,1')).toBe('1200.5'); expect(s.styles.get('1,1')).toMatchObject({ fmt: 'currency', cur: 'EUR' }); expect(s.styles.get('1,2')?.fmt).toBe('date');
    expect(s.styles.get('1,3')?.fmt).toBeUndefined(); expect(s.styles.get('2,0')?.fmt).toBe('text'); expect(s.colW.get(1)!).toBeGreaterThan(110);
    expect((await makeOffice('b.xlsx', { sheets: [{ name: 'A', rows: [['Note'], ['=> see note'], ['=']] }] })).problems).toEqual([]);
  });
  it('a chart range is read in small letters too, and one that is too large says how large the sheet is', async () => { const s = { name: 'A', rows: [['x', 'y'], ['a', 1]] }; expect((await bookSheets(readSheets({ sheets: [{ ...s, chart: { type: 'column', range: 'a1:b2' } }] })))[0].charts).toHaveLength(1); await expect(bookSheets(readSheets({ sheets: [{ ...s, chart: { type: 'bar', range: 'A1:B9' } }] }))).rejects.toThrow('2 rows and 2 columns'); });
});
it('a page keeps one main heading with two openings or an opening further down, and reads from the right in Arabic', async () => {
  for (const kinds of [['hero', 'hero'], ['text', 'hero', 'hero'], ['text', 'cards']]) { const h = await webPage(readPage({ title: 't', accent: '#fff', sections: kinds.map((kind, i) => ({ kind, title: `s${i}`, button: 'Go' })) })); expect(h.match(/<h1/g), kinds.join()).toHaveLength(1); expect(h).toContain('href="#part-2"'); }
  expect(await webPage(readPage({ title: 'مخبز', sections: [{ kind: 'hero', title: 'خبز' }] }))).toContain('dir="rtl"');
});
it('reads what a small model really wrote: formats as objects, steps with their numbers', () => {
  expect(readSheets({ title: 'B', sheets: [{ name: 'E', rows: [['Item', 'Cost'], ['Rent', 1200]], formats: [{ category: 'Item', format: 'General' }, { category: 'Cost', format: 'Number' }] }] }).sheets[0].formats).toEqual(['general', 'number']);
  expect(readDeck({ title: 'M', slides: [{ layout: 'steps', title: 'S', lines: ['1. Sign the lease', '2. Move in'] }] }).slides[0].lines).toEqual(['Sign the lease', 'Move in']);
});
