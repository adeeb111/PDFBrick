// @vitest-environment happy-dom
// The document agent reading requests: plain words, misspellings, settings from the wording, the order, follow-ups,
// the grey hint, memory, and a model on this PC kept to real bricks.
import { describe, it, expect, beforeEach } from 'vitest';
import { understand } from '../src/agent/understand';
import { tokens, distance } from '../src/agent/words';
import { hint, remember, recall, propose, fromModel } from '../src/agent/agent';

const ids = async (text: string, ctx = {}) => (await understand(text, ctx)).steps.map(s => s.step);
const step = async (text: string, id: string, ctx = {}) => (await understand(text, ctx)).steps.find(s => s.step === id)!;
beforeEach(() => localStorage.clear());

describe('reading words, misspelled ones too', () => {
  it('corrects a word that is a letter or two off, and leaves short words alone', () => {
    expect(distance('recipts', 'receipt')).toBeLessThanOrEqual(2);
    const t = tokens('combne the recipts into a spredsheet and comprss them');
    expect(t.filter(x => x.fixed).map(x => `${x.said}>${x.word}`)).toEqual(['combne>combine', 'recipts>receipts', 'spredsheet>spreadsheet', 'comprss>compress']);
    expect(tokens('an on it').every(x => !x.fixed)).toBe(true);
  });
});

describe('requests to bricks', () => {
  it('scans that are pictures become PDFs first', async () => {
    expect(await ids('make these scans serchable', { kinds: { image: 3 } })).toEqual(['topdf', 'ocr']);
  });

  it.each([
    ['make them searchable and smaller', ['ocr', 'compress']],
    ['make these scans serchable', ['ocr']],
    ['combine everything into a web page', ['combine']],
    ['turn these receipts into a spreadsheet', ['combine']],
    ['merge into one pdf, add page numbers and a password', ['combine', 'numbers', 'protect']],
    ['add a password and compress', ['compress', 'protect']],
    ['clean them up so they are safe to share', ['secure']],
    ['rotate the pages to the left', ['rotate']],
    ['keep only the first 2 pages', ['pages']],
    ['watermark them DRAFT', ['watermark']],
    ['stamp them as paid', ['stamp']],
    ['mark it approved', ['stamp']],
    ['reverse the page order', ['reverse']],
    ['convert each file to pdf', ['topdf']],
    ['fit every page to A4', ['paper']],
    ['make a dark reading copy', ['dark']],
    ['turn them into PDF/A for archiving', ['pdfa']],
    ['remove the comments and flatten the forms', ['nocomments', 'flatten']],
  ])('“%s”', async (text, want) => {
    expect(await ids(text, { kinds: { pdf: 3 } })).toEqual(want);
  });

  it('settings come from the wording', async () => {
    expect((await step('make them tiny', 'compress')).params.level).toBe('high');
    expect((await step('compress them a bit', 'compress')).params.level).toBe('low');
    expect((await step('rotate to the left', 'rotate')).params.by).toBe(270);
    expect((await step('turn them upside down', 'rotate')).params.by).toBe(180);
    expect((await step('watermark them DRAFT', 'watermark')).params.text).toBe('DRAFT');
    expect((await step('watermark saying "for review only"', 'watermark')).params.text).toBe('FOR REVIEW ONLY');
    expect((await step('stamp them as paid in the top left', 'stamp')).params).toMatchObject({ word: 'Paid', spot: 'tl' });
    expect((await step('keep pages 1 to 3 and 5', 'pages')).params.which).toBe('1-3,5');
    expect((await step('keep only the last page', 'pages')).params.which).toBe('last');
    expect((await step('fit to letter size', 'paper')).params.paper).toBe('letter');
    expect((await step('combine them into a web page called Trip 2026', 'combine')).params).toMatchObject({ into: 'web', name: 'Trip 2026' });
    expect((await step('put them together into an excel workbook', 'combine')).params.into).toBe('sheet');
    expect((await step('combine into a word document', 'combine')).params.into).toBe('word');
  });

  it('puts the order right where it matters, and says why', async () => {
    const u = await understand('add a password, then compress and number the pages', { kinds: { pdf: 2 } });
    expect(u.steps.map(s => s.step)).toEqual(['compress', 'numbers', 'protect']);
    expect(u.notes.join(' ')).toMatch(/password goes last/);
    const w = await understand('combine into a web page and make them searchable', { kinds: { pdf: 2 } });
    expect(w.steps.map(s => s.step)).toEqual(['ocr', 'combine']);
  });

  it('makes pictures and documents PDFs first when a PDF-only brick comes before combining', async () => {
    const u = await understand('make them smaller', { kinds: { image: 4, word: 1 } });
    expect(u.steps.map(s => s.step)).toEqual(['topdf', 'compress']);
    expect(u.notes[0]).toMatch(/Make PDFs/);
    expect(await ids('combine into one pdf and add page numbers', { kinds: { image: 4 } })).toEqual(['combine', 'numbers']);
  });

  it('both a PDF and a web page: the first keeps the files for the second', async () => {
    const u = await understand('combine them into both a pdf and a web page', { kinds: { image: 3 } });
    expect(u.steps.map(s => [s.step, s.params.into, s.params.keep])).toEqual([['combine', 'pdf', true], ['combine', 'web', false]]);
  });

  it('only the pictures, the first 10 files', async () => {
    expect((await step('compress only the pictures', 'compress', { kinds: { image: 1, pdf: 1 } })).only).toEqual(['image']);
    expect((await step('make the first 10 files searchable', 'ocr')).first).toBe(10);
  });

  it('asks when it must, and guesses meanwhile', async () => {
    const u = await understand('combine them');
    expect(u.steps[0].params.into).toBe('pdf');
    expect(u.questions[0]).toMatch(/Into what/);
    expect((await understand('hello there')).questions[0]).toMatch(/What should happen/);
  });
});

describe('follow-ups change the last flow', () => {
  it('also, instead, without', async () => {
    const first = await understand('combine these into one pdf', { kinds: { pdf: 3 } });
    const more = await understand('also add page numbers', { last: first.steps });
    expect(more.followUp).toBe(true);
    expect(more.steps.map(s => s.step)).toEqual(['combine', 'numbers']);
    const instead = await understand('into a web page instead', { last: more.steps });
    expect(instead.steps.find(s => s.step === 'combine')!.params.into).toBe('web');
    const less = await understand('without the page numbers', { last: more.steps });
    expect(less.steps.map(s => s.step)).toEqual(['combine']);
    expect(less.notes[0]).toMatch(/Took out Page numbers/);
  });
});

describe('the grey hint', () => {
  it('finishes a common request, a remembered one, or the word being typed', () => {
    expect(hint('combine everything into a w')).toBe('eb page');
    expect(hint('make them sear')).toBe('chable');
    expect(hint('watermar')).toBe('k them CONFIDENTIAL');
    remember('scan the receipts into my expenses sheet', [{ step: 'combine', params: { into: 'sheet' } }]);
    expect(hint('scan the rec')).toBe('eipts into my expenses sheet');
    expect(hint('')).toBe('');
  });
});

describe('memory', () => {
  it('offers the flow you ran before for the same request, misspelled or reworded a little', async () => {
    remember('turn the receipts into a spreadsheet', [{ step: 'topdf', params: {} }, { step: 'ocr', params: { lang: 'eng' } }, { step: 'combine', params: { into: 'sheet' } }]);
    expect(recall('turn the recipts into a spredsheet')?.steps.length).toBe(3);
    const p = await propose('turn the receipts into a spreadsheet');
    expect(p.from).toBe('memory');
    expect(p.steps.map(s => s.step)).toEqual(['topdf', 'ocr', 'combine']);
    expect(recall('add a password')).toBeNull();
  });
});

describe('a model on this PC', () => {
  it('its flow is checked: an invented brick is sent back once, then given up', async () => {
    const asked: string[] = [];
    const ok = await fromModel('make them smaller', {}, async (_s, u) => { asked.push(u); return asked.length === 1 ? '{"steps":[{"brick":"teleport","params":{}}]}' : 'Sure! {"steps":[{"brick":"compress","params":{"level":"high"}}]}'; });
    expect(asked.length).toBe(2);
    expect(asked[1]).toMatch(/refused/);
    expect(ok!.steps).toEqual([{ step: 'compress', params: { level: 'high' }, only: undefined, first: undefined, mode: undefined }]);
    expect(await fromModel('x', {}, async () => '{"steps":[{"brick":"shell","params":{"cmd":"del"}}]}')).toBeNull();
    expect(await fromModel('x', {}, async () => 'I cannot help')).toBeNull();
  });
});

describe('after atomic-agent: lessons, name resolution, the answer held to a shape', () => {
  it('learns a word it did not know from the brick the person added, and unlearns it when they take it out', async () => {
    const { learn, lessons } = await import('../src/agent/agent');
    const asked = 'tidy my expenses folder';
    const proposed = (await propose(asked)).steps;
    learn(asked, proposed, [...proposed, { step: 'combine', params: { into: 'sheet' } }]);
    expect(lessons().map(l => [l.word, l.brick])).toContainEqual(['expenses', 'combine']);
    const again = await propose('sort the expenses');
    expect(again.steps.map(s => s.step)).toContain('combine');
    learn('sort the expenses', again.steps, again.steps.filter(s => s.step !== 'combine'));
    learn('sort the expenses', again.steps, again.steps.filter(s => s.step !== 'combine'));
    expect(lessons().some(l => l.word === 'expenses')).toBe(false);
    expect((await understand('tidy them')).fixed).toEqual([]);
  });
  it('resolves a brick a model named loosely, never to a merely similar one', async () => {
    const { resolveBrick } = await import('../src/agent/agent');
    expect(await resolveBrick('Compress')).toBe('compress');
    expect(await resolveBrick('functions.page_numbers')).toBe('numbers');
    expect(await resolveBrick('Page numbers')).toBe('numbers');
    expect(await resolveBrick('make_pdfs')).toBe('topdf');
    expect(await resolveBrick('"Combine into"')).toBe('combine');
    expect(await resolveBrick('compres')).toBe(null);
  });
  it('the model gets a shape with only real bricks and their own settings', async () => {
    const { flowSchema } = await import('../src/agent/agent');
    const s = await flowSchema() as { properties: { steps: { items: { anyOf: { properties: { brick: { const: string }; params: { properties: Record<string, { enum?: unknown[] }> } } }[] } } } };
    const one = s.properties.steps.items.anyOf;
    expect(one.map(x => x.properties.brick.const)).toContain('compress');
    expect(one.map(x => x.properties.brick.const)).not.toContain('protect');
    expect(one.find(x => x.properties.brick.const === 'compress')!.properties.params.properties.level.enum).toEqual(['low', 'medium', 'high']);
    expect([...(one.find(x => x.properties.brick.const === 'rotate')!.properties.params.properties.by.enum ?? [])].sort((a, b) => Number(a) - Number(b))).toEqual([90, 180, 270]);
    let got: object | null = null;
    await fromModel('smaller', {}, async (_s, _u, schema) => { got = schema; return '{"steps":[{"brick":"compress","params":{}}]}'; });
    expect(got).toEqual(s);
  });
});

describe('a protecting step the request asks for', () => {
  const flow = (text: string, steps: object[]) => fromModel(text, {}, async () => JSON.stringify({ steps }));
  const small = { brick: 'compress', params: {} };
  it('cannot be left out, turned off or done to only some files by the model', async () => {
    const q = 'remove metadata and compress it';
    expect(await flow(q, [small])).toBeNull();
    expect(await flow(q, [{ brick: 'secure', params: { metadata: false } }, small])).toBeNull();
    expect(await flow(q, [{ brick: 'secure', params: {}, first: 1 }, small])).toBeNull();
    expect((await flow(q, [{ brick: 'secure', params: {} }, small]))!.steps.map(s => s.step)).toEqual(['secure', 'compress']);
    expect((await flow(q, [{ brick: 'secure', params: {}, only: ['pdf'] }, small]))!.steps).toHaveLength(2);
  });
  it('redacting too, which the request is not otherwise read for', async () => {
    const q = 'redact the word Oak and compress it';
    expect(await flow(q, [small])).toBeNull();
    expect(await flow(q, [{ brick: 'redact', params: { words: '', pattern: '' } }, small])).toBeNull();
    expect(await flow(q, [{ brick: 'redact', params: { words: 'Oak' }, first: 1 }, small])).toBeNull();
    expect((await flow(q, [{ brick: 'redact', params: { words: 'Oak' } }, small]))!.steps).toHaveLength(2);
    expect((await flow('compress it, do not redact anything', [small]))!.steps).toHaveLength(1);
  });
});
