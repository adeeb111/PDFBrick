// @vitest-environment happy-dom
// Copies of one file brought together (src/together/merge*): what joins by itself, what is asked, and that nothing is lost.
import { describe, expect, it } from 'vitest';
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { makeOffice } from '../src/office/make-file';
import { wordBlocks } from '../src/office/changes';
import { same } from '../src/office/pairs';
import { newSheet, key, readXlsx, writeXlsx } from '../src/office/sheet-io';
import { joinTexts, mergeCopies, sentences, type Copy } from '../src/together/merge';
import { formFields, fillForm } from '../src/core/pages-tools';

const T = (text: string, kind = 'paragraph') => ({ kind, text });
const doc = async (who: string, blocks: object[]): Promise<Copy> => ({ who, name: 'a.docx', bytes: (await makeOffice('a.docx', { title: 'Agreement', blocks })).bytes });
const lines = async (bytes: Uint8Array) => (await wordBlocks({ name: 'a.docx', bytes })).flatMap(b => b.items ?? b.rows?.flat() ?? [b.text ?? '']).map(s => s.trim()).filter(s => s && s !== 'Agreement');
const BASE = [T('Terms', 'heading 1'), T('The rent is 1,500 a month. It is paid on day one.'), T('The tenant pays for heat.'), { kind: 'bullets', items: ['No smoking', 'Keep it clean'] }, { kind: 'table', rows: [['Item', 'Price'], ['Desk', '200']] }, T('Signed in Ottawa.')];
const but = (f: (b: typeof BASE) => void) => { const b = structuredClone(BASE); f(b); return b; };

describe('words', () => {
  it('changes in different places join by themselves', async () => {
    const m = await mergeCopies(await doc('', BASE), [
      await doc('A', but(b => { (b[1] as { text: string }).text = 'The rent is 1,650 a month. It is paid on day one.'; b.splice(5, 0, T('Pets are welcome.')); })),
      await doc('B', but(b => { (b[2] as { text: string }).text = 'The owner pays for heat.'; (b[4] as unknown as { rows: string[][] }).rows[1][1] = '250'; })),
      await doc('C', but(b => { (b[3] as unknown as { items: string[] }).items[0] = 'No smoking inside'; })),
    ]);
    expect(m.clashes).toEqual([]);
    expect(await lines(await m.finish({}))).toEqual(['Terms', 'The rent is 1,650 a month. It is paid on day one.', 'The owner pays for heat.', 'No smoking inside', 'Keep it clean', 'Item', 'Price', 'Desk', '250', 'Pets are welcome.', 'Signed in Ottawa.']);
  });
  it('one sentence changed in two ways is asked; two sentences of a paragraph are not', async () => {
    const b = await doc('', BASE), P = (s: string) => but(x => { (x[1] as { text: string }).text = s; });
    const m = await mergeCopies(b, [await doc('A', P('The rent is 1,650 a month. It is paid on day one.')), await doc('B', P('The rent is 1,700 a month. It is paid on day one.'))]);
    expect(m.clashes).toHaveLength(1); expect(m.clashes[0]).toMatchObject({ where: 'Terms', options: [{ by: [0] }, { by: [1] }] });
    expect((await lines(await m.finish({ [m.clashes[0].id]: 1 })))[1]).toBe('The rent is 1,700 a month. It is paid on day one.');
    const two = await mergeCopies(b, [await doc('A', P('The rent is 1,650 a month. It is paid on day one.')), await doc('B', P('The rent is 1,500 a month. It is paid on day one. A receipt is given.'))]);
    expect(two.clashes).toEqual([]); expect((await lines(await two.finish({})))[1]).toBe('The rent is 1,650 a month. It is paid on day one. A receipt is given.');
  });
  it('taken out by one and changed by the other is asked; the same change by both is not', async () => {
    const b = await doc('', BASE), out = await doc('A', but(x => { x.splice(2, 1); })), other = await doc('B', but(x => { (x[2] as { text: string }).text = 'The tenant pays for heat and water.'; }));
    const m = await mergeCopies(b, [out, other]); expect(m.clashes).toHaveLength(1); expect(m.clashes[0].options.map(o => !!o.gone)).toEqual([true, false]);
    expect(await lines(await m.finish({ [m.clashes[0].id]: 0 }))).not.toContain('The tenant pays for heat.'); expect(await lines(await m.finish({ [m.clashes[0].id]: 1 }))).toContain('The tenant pays for heat and water.');
    expect((await mergeCopies(b, [other, other])).clashes).toEqual([]);
  });
  it('random edits: with nothing asked, every change of every copy is in the result', async () => {
    let seed = 7; const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
    for (let round = 0; round < 25; round++) {
      /* (the test's document tree is only let go between tasks) */
      await new Promise(r => setTimeout(r, 0));
      const l = Array.from({ length: 12 }, (_, i) => `Clause ${i} says that thing number ${i * 7} is kept in room ${i + 40}.`), base = await doc('', l.map(s => T(s))), of = Array.from({ length: 3 }, () => new Map<number, string>());
      /* each copy changes lines of its own */
      l.forEach((s, i) => { if (rnd(2)) of[rnd(3)].set(i, rnd(4) ? s.replace('kept', `kept safely ${round}`) : ''); });
      const m = await mergeCopies(base, await Promise.all(of.map((x, k) => doc(`P${k}`, l.flatMap((s, i) => { const v = x.has(i) ? x.get(i)! : s; return v ? [T(v)] : []; }))))), want = l.flatMap((s, i) => { const v = of.find(x => x.has(i))?.get(i) ?? s; return v ? [v] : []; });
      expect(m.clashes, `round ${round}`).toEqual([]); expect(await lines(await m.finish({})), `round ${round}`).toEqual(want);
    }
  }, 60_000);
  it('sentences are put together only when they stand apart', () => {
    expect(sentences('One. Two? Three').join('')).toBe('One. Two? Three');
    expect(joinTexts('A one. B two. C three.', ['A 1. B two. C three.', 'A one. B two. C 3.'], same)).toBe('A 1. B two. C 3.');
    expect(joinTexts('Pay 500 a month.', ['Pay 600 a month.', 'Pay 500 a week.'], same)).toBeNull();
  });
});

it('one copy that puts the same paragraph in twice keeps both; two copies that put it in once each give one', async () => {
  const b = await doc('', BASE), n = (k: number) => but(x => { x.splice(2, 0, ...Array.from({ length: k }, () => T('Note.'))); }), other = await doc('B', but(x => { (x[5] as { text: string }).text = 'Signed in Toronto.'; }));
  const count = async (...c: Copy[]) => { const m = await mergeCopies(b, c); expect(m.clashes).toEqual([]); return (await lines(await m.finish({}))).filter(s => s === 'Note.').length; };
  expect(await count(await doc('A', n(2)), other)).toBe(2); expect(await count(await doc('A', n(1)), await doc('B', n(1)))).toBe(1); expect(await count(await doc('A', n(2)), await doc('B', n(1)))).toBe(2);
});

describe('cells', () => {
  const book = (who: string, put: Record<string, string> = {}): Copy => { const s = newSheet('Costs'); for (const [k, v] of Object.entries({ '0,0': 'Rent', '0,1': '1500', '1,0': 'Heat', '1,1': '90', '2,1': '=B1+B2', ...put })) if (v) s.cells.set(k, v); return { who, name: 'a.xlsx', bytes: writeXlsx([s], 't', () => 0) }; };
  it('cells join; one cell typed in two ways is asked', async () => {
    const m = await mergeCopies(book(''), [book('A', { '0,1': '1650', '3,0': 'Water' }), book('B', { '1,1': '95', '0,1': '1700' })]);
    expect(m).toMatchObject({ kind: 'cells', joined: { cells: 2 } }); expect(m.clashes.map(c => [c.where, c.was, c.options.map(o => o.text)])).toEqual([['Costs, B1', '1500', ['1650', '1700']]]);
    const s = readXlsx(await m.finish({ [m.clashes[0].id]: 1 }))[0]; expect([key(0, 1), key(1, 1), key(2, 1), key(3, 0)].map(k => s.cells.get(k))).toEqual(['1700', '95', '=B1+B2', 'Water']);
  });
});
it('what a copy changed beside the cells is kept or said, each by its name', async () => {
  const book = (who: string, f: (s: ReturnType<typeof newSheet>) => void = () => {}): Copy => { const s = newSheet('Costs'); s.cells.set('0,0', 'Rent'); s.cells.set('1,0', 'Heat'); f(s); return { who, name: 'a.xlsx', bytes: writeXlsx([s], 't', () => 0) }; };
  const styled = book('A', s => { s.styles.set('0,0', { b: true }); }), laid = book('B', s => { s.merges = ['A1:C1']; s.freeze = true; s.hiddenRows = [4]; });
  const m = await mergeCopies(book(''), [styled, laid]), out = readXlsx(await m.finish({}))[0];
  expect(out.merges).toEqual(['A1:C1']); expect(m.left).toEqual(['Not carried over from A: formatting']);
  const two = await mergeCopies(book(''), [laid, book('C', s => { s.valid = [{ at: ['A2'], kind: 'list', list: ['x', 'y'] }] as never; s.names = { Heat: 'Costs!$A$2' }; })]);
  expect(two.left).toHaveLength(1); expect(two.left[0]).toMatch(/from C: .*named cells/);
  expect((await mergeCopies(book(''), [book('A'), book('B')])).left).toEqual([]);
});

describe('pdf', () => {
  const make = async () => { const d = await PDFDocument.create(), f = d.getForm(); for (let i = 1; i <= 3; i++) { const p = d.addPage([400, 500]); p.drawText(`Page ${i}`, { x: 30, y: 400 }); if (i === 1) for (const n of ['exits', 'lead']) f.createTextField(n).addToPage(p, { x: 30, y: n === 'exits' ? 300 : 200, width: 100, height: 20 }); } return d.save(); };
  const note = async (b: Uint8Array, page: number, text: string) => { const d = await PDFDocument.load(b), p = d.getPage(page), a = d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'Text', Rect: [10, 10, 30, 30], Contents: PDFString.of(text), P: p.ref })), l = p.node.Annots(); if (l) l.push(a); else p.node.set(PDFName.of('Annots'), d.context.obj([a])); return d.save(); };
  const c = (who: string, bytes: Uint8Array): Copy => ({ who, name: 'form.pdf', bytes });
  const notes = async (b: Uint8Array) => { const d = await PDFDocument.load(b); return d.getPages().map(p => (p.node.Annots()?.asArray() ?? []).map(r => d.context.lookup(r) as never as { lookup(n: PDFName): PDFString | undefined }).map(x => x.lookup(PDFName.of('Contents'))?.decodeText?.()).filter(Boolean)); };
  it('answers, comments and pages join; a different answer to one question is asked', async () => {
    const base = await make(), a = await note((await fillForm(base, { exits: '4', lead: 'Nurse' })).bytes, 1, 'From A'), d = await PDFDocument.load((await fillForm(base, { exits: '6' })).bytes); d.addPage([400, 500]).drawText('Extra page', { x: 30, y: 400 });
    const m = await mergeCopies(c('', base), [c('A', a), c('B', await note(await d.save(), 1, 'From B'))]);
    expect(m).toMatchObject({ kind: 'pdf', joined: { answers: 1, comments: 2, pages: 1 } }); expect(m.clashes.map(x => x.options.map(o => o.text))).toEqual([['4', '6']]);
    const out = await m.finish({ [m.clashes[0].id]: 1 }); expect(Object.fromEntries((await formFields(out)).map(f => [f.name, f.value]))).toEqual({ exits: '6', lead: 'Nurse' });
    expect((await PDFDocument.load(out)).getPageCount()).toBe(4); expect((await notes(out))[1].sort()).toEqual(['From A', 'From B']);
    expect(Object.fromEntries((await formFields(await m.finish({ [m.clashes[0].id]: 'both' }))).map(f => [f.name, f.value])).exits).toBe('4 / 6');
  });
  it('a page taken out, one changed, and one changed in two ways', async () => {
    const base = await make(), edit = async (f: (d: PDFDocument) => void) => { const d = await PDFDocument.load(base); f(d); return d.save(); }, mark = (n: number, s: string) => edit(d => { d.getPage(n).drawText(s, { x: 50, y: 60 }); });
    const m = await mergeCopies(c('', base), [c('A', await edit(d => d.removePage(1))), c('B', await mark(2, 'new'))]); expect(m.clashes).toEqual([]); expect((await PDFDocument.load(await m.finish({}))).getPageCount()).toBe(2);
    const two = await mergeCopies(c('', base), [c('A', await mark(2, 'one')), c('B', await mark(2, 'two'))]); expect(two.clashes).toHaveLength(1); expect((await PDFDocument.load(await two.finish({ [two.clashes[0].id]: 1 }))).getPageCount()).toBe(3);
  });
  it('one page put in twice by one copy stays twice', async () => {
    const base = await make(), d = await PDFDocument.load(base); for (let i = 0; i < 2; i++) d.addPage([400, 500]).drawText('Extra', { x: 30, y: 400 });
    const m = await mergeCopies(c('', base), [c('A', await d.save()), c('B', await note(base, 1, 'x'))]); expect((await PDFDocument.load(await m.finish({}))).getPageCount()).toBe(5);
  });
  it('a form field taken out is said, whichever copy is written into', async () => {
    const base = await make(), cut = async (page = false) => { const d = await PDFDocument.load(base), f = d.getForm(); f.removeField(f.getTextField('exits')); if (page) d.addPage([400, 500]).drawText('More', { x: 30, y: 400 }); return d.save(); }, more = async (n: number) => { const d = await PDFDocument.load(base); for (let i = 0; i < n; i++) d.addPage([400, 500]).drawText(`New ${i}`, { x: 30, y: 400 }); return d.save(); };
    const kept = await mergeCopies(c('', base), [c('B', await more(2)), c('A', await cut())]); expect(kept.left.join()).toContain('form fields taken out');
    const gone = await mergeCopies(c('', base), [c('A', await cut(true)), c('B', (await fillForm(base, { exits: '4' })).bytes)]); expect(gone.left.join()).toContain('The answer to exits is not in the finished file');
    expect((await formFields(await gone.finish({}))).map(f => f.name)).toEqual(['lead']);
  });
  it('the same file saved again by another program has nothing changed', async () => { const base = await make(), again = await (await PDFDocument.load(base)).save({ useObjectStreams: false }), m = await mergeCopies(c('', base), [c('A', again), c('B', base)]); expect(m).toMatchObject({ joined: {}, clashes: [], left: [] }); });
});
it('a kind with no parts to compare is taken whole', async () => { const f = (who: string, n: number): Copy => ({ who, name: 'x.png', bytes: new Uint8Array([n]) }), m = await mergeCopies(f('', 0), [f('A', 1), f('B', 2)]); expect(m.clashes[0].options).toHaveLength(2); expect(await m.finish({ file: 1 })).toEqual(new Uint8Array([2])); });
