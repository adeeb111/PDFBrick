// @vitest-environment happy-dom
// Ask PDFBrick in the file you are reading: going to a chapter or page, summing up a page, a chapter or the whole
// book (the file's own sentences, each with its page), and saying plainly how it works.
import { describe, it, expect } from 'vitest';
import { docAsk, partOf, chapters, summarize, numberOf, type Here } from '../src/agent/here';
import { respond, aboutMe } from '../src/agent/chat';

const CH = [
  'Chapter 1 The Harbour. The town of Wells grew around its harbour in the eighteenth century. Fishing boats filled the harbour every morning. Merchants built warehouses along the harbour wall to store salt and grain. The harbour made the town rich.',
  'The merchants traded salt with towns along the coast. Salt was the most valuable cargo the harbour handled. Grain came from the farms inland.',
  'Chapter 2 The Storm. In 1841 a great storm destroyed half of the harbour wall. The warehouses flooded and the salt was lost. Many merchants left Wells after the storm. The town took twenty years to rebuild the harbour wall.',
  'The new wall was built of granite brought by rail. The railway changed the town again, as trains replaced the coastal boats.',
  'Chapter 3 The Railway. The railway reached Wells in 1862. Trains carried fish to the cities overnight. The railway station became the centre of the town. Tourists arrived by train every summer.',
];
function here(outline: { title: string; page: number; level: number }[] = [], current = 0) {
  const went: number[] = [];
  const h: Here & { current: number; went: number[] } = { name: 'Wells.pdf', pages: CH.length, current, outline: async () => outline, text: async p => CH[p] ?? '', go: p => went.push(p), went };
  return h;
}

describe('what is asked of the open file', () => {
  it.each([
    ['summarize chapter 1', 'summary'], ['sum up the book', 'summary'], ['key points of this page', 'summary'], ['tl;dr', 'summary'],
    ['go to chapter 2', 'go'], ['take me to page 4', 'go'], ['jump to the next chapter', 'go'],
  ])('%s → %s', (q, k) => expect(docAsk(q)?.kind).toBe(k));
  it('is not every question', () => { expect(docAsk('what did we pay Acme?')).toBeNull(); expect(docAsk('combine these into one pdf')).toBeNull(); });
  it('reads numbers in words and roman numerals', () => { expect([numberOf('2'), numberOf('two'), numberOf('second'), numberOf('II'), numberOf('iv')]).toEqual([2, 2, 2, 2, 4]); });
});

describe('chapters', () => {
  it('come from the contents list when there is one', async () => {
    const h = here([{ title: 'Introduction', page: 0, level: 0 }, { title: 'Methods', page: 2, level: 0 }, { title: 'Results', page: 4, level: 0 }]);
    expect(await partOf('summarize the second chapter', h, 0)).toEqual({ title: 'Methods', from: 2, to: 3 });
    expect(await partOf('go to methods', h, 0)).toEqual({ title: 'Methods', from: 2, to: 3 });
    expect(await partOf('summarize the last chapter', h, 0)).toEqual({ title: 'Results', from: 4, to: 4 });
  });
  it('are found from "Chapter N" headings when there is none', async () => {
    const h = here();
    expect((await chapters(h)).map(m => [m.title, m.page])).toEqual([['Chapter 1 The Harbour.', 0], ['Chapter 2 The Storm.', 2], ['Chapter 3 The Railway.', 4]]);
    expect(await partOf('summarize chapter two', h, 0)).toMatchObject({ from: 2, to: 3 });
    expect(await partOf('summarize this chapter', h, 3)).toMatchObject({ from: 2, to: 3 });
    expect(await partOf('go to the next chapter', h, 1)).toMatchObject({ from: 2 });
  });
  it('pages, ranges and the whole file', async () => {
    const h = here();
    expect(await partOf('summarize pages 2 to 3', h, 0)).toEqual({ title: 'Pages 2–3', from: 1, to: 2 });
    expect(await partOf('summarize this page', h, 3)).toEqual({ title: 'Page 4', from: 3, to: 3 });
    expect(await partOf('summarize the book', h, 0)).toBe('whole');
    expect(await partOf('go to chapter 9', h, 0)).toBeNull();
  });
});

describe('summaries and going there', () => {
  it('a chapter: its own most telling sentences, in order, with pages', async () => {
    const lines = await summarize(here(), { title: 'Chapter 2', from: 2, to: 3 });
    expect(lines.length).toBeGreaterThanOrEqual(3);
    expect(lines.every(l => CH[l.page].includes(l.text))).toBe(true);
    expect(lines.map(l => l.page)).toEqual([...lines.map(l => l.page)].sort());
    expect(lines.some(l => /storm/i.test(l.text))).toBe(true);
  });
  it('a whole book: a line for each chapter', async () => {
    const lines = await summarize(here(), 'whole');
    expect(lines.length).toBe(3);
    const [a, b, c] = lines.map(l => l.page);
    expect([a <= 1, b >= 2 && b <= 3, c === 4]).toEqual([true, true, true]);
  });
  it('the chat goes to a chapter and sums up the book', async () => {
    const h = here();
    const went = await respond('go to chapter 3', { docs: async () => [], attached: [], model: false, here: h });
    expect(went).toEqual({ kind: 'went', title: 'Chapter 3 The Railway.', page: 5 });
    expect(h.went).toEqual([4]);
    const sum = await respond('summarize the book', { docs: async () => [], attached: [], model: false, here: h });
    expect(sum.kind === 'summary' && sum.lines.length).toBe(3);
    const none = await respond('summarize chapter 12', { docs: async () => [], attached: [], model: false, here: h });
    expect(none.kind).toBe('none');
  });
  it('a model\'s summary is kept only when its numbers are in the lines it names', async () => {
    const h = here();
    const good = await respond('summarize chapter 2', { docs: async () => [], attached: [], model: true, here: h, ask: async () => JSON.stringify({ points: [{ text: 'A storm in 1841 wrecked the harbour wall.', from: [1] }] }) });
    expect(good.kind === 'summary' && good.from).toBe('model');
    const bad = await respond('summarize chapter 2', { docs: async () => [], attached: [], model: true, here: h, ask: async () => JSON.stringify({ points: [{ text: 'A storm in 1852 wrecked the wall.', from: [1] }] }) });
    expect(bad.kind === 'summary' && bad.from).toBe('files');
  });
});

describe('how it works', () => {
  it.each(['how do you work?', 'Are you online?', 'are you an AI?', 'is this ChatGPT', 'do you use the internet?', 'where do your answers come from'])('"%s"', q => expect(aboutMe(q)).toBe(true));
  it('is not other questions', () => expect(aboutMe('how does compress work?')).toBe(false));
  it('says what is on now', async () => {
    expect(await respond('how do you work?', { docs: async () => [], attached: [], model: false })).toEqual({ kind: 'about', model: false, meaning: false });
  });
});

describe('search in the chat', () => {
  it('finds words in the open file, as the reading bar does', async () => {
    const r = await respond('find railway', { docs: async () => [], attached: [], model: false, here: here(), findHere: async q => [{ k: 0, page: 4, before: 'The ', match: q, after: ' reached Wells' }] });
    expect(r).toMatchObject({ kind: 'hits', query: 'railway', total: 1, file: 'Wells.pdf' });
  });
  it('falls back to your folders when the open file has nothing', async () => {
    const r = await respond('find the lease', { docs: async () => [{ path: 'C:/l.pdf', name: 'lease.pdf', units: [{ where: 'Page 1', page: 1, text: 'Lease agreement for the office.' }] }], attached: [], model: false, here: here(), findHere: async () => [] });
    expect(r.kind === 'files' || r.kind === 'answer').toBe(true);
  });
  it('finds tools by name', async () => {
    const r = await respond('find the compress tool', { docs: async () => [], attached: [], model: false, tools: q => q.includes('compress') ? [{ id: 'compress', label: 'Compress', about: 'Make it smaller' }] : [] });
    expect(r).toEqual({ kind: 'tools', tools: [{ id: 'compress', label: 'Compress', about: 'Make it smaller' }] });
  });
});
