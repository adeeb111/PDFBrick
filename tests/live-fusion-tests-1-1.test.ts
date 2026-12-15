// @vitest-environment happy-dom
// Live values in text, Document Fusion, the file's own tests and the simulator: nothing guessed, dropped or overwritten
// without a word (PB-NEW-030 to 065).
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFHexString, PDFName } from 'pdf-lib';
import { readFields, fieldsText, readLiveAttr, liveAttr, setLiveInHtml, liveInHtml, textStale } from '../src/project/live-text';
import { fuseBook, isFusion, newFusionId } from '../src/inspect/fusion';
import type { Row } from '../src/inspect/collect';
import { key } from '../src/office/sheet-io';
import { compare, compared, readTests, writeTests, readingTests, isSigned, UNREADABLE } from '../src/inspect/doc-tests';
import type { CheckPage } from '../src/inspect/consistency';
import { model, simulate, asFormulas } from '../src/inspect/simulate';
import { readNumber, sameUnit } from '../src/inspect/amount';
import { drawings } from '../src/draw/store';
import { marks, undoAll } from '../src/app/linked-undo';

describe('live values in text', () => {
  it('reads back a chart with a field left out, and only whole numbers as columns', () => {
    const f = { from: 0, to: 1, value: -1 };
    expect(readFields('network', fieldsText('network', f))).toEqual(f);
    expect(readFields('sankey', '0..2')).toBeNull();
    expect(readFields('sankey', '0.1+2.3')).toBeNull();
  });
  it('keeps a chart\'s options when it has no fields of its own', () => {
    const ref = { book: 'b', sheet: '', sheetId: 's', range: { r: 0, c: 0, r2: 3, c2: 1 }, chart: { type: 'bar' as const, title: '', w: 400, h: 300, vopts: { log: true, labels: true } } };
    expect(readLiveAttr(liveAttr(ref))).toEqual(ref);
    expect(readLiveAttr('b|s|0|0|3|1|bar|400|300|')).toBeNull();
  });
  it('keeps the format of a value, and changes only the item meant', () => {
    expect(setLiveInHtml('<span data-live="b|s|1|1"><b>10</b></span>', new Map([[0, { text: '12' }]])).html).toBe('<span data-live="b|s|1|1"><b>12</b></span>');
    expect(setLiveInHtml('<span data-live="b|s|1|1"><b>1</b><i>0</i></span>', new Map([[0, { text: '12' }]])).html).toBe('<span data-live="b|s|1|1"><b>12</b></span>');
    const two = '<span data-live="b|s|1|1">10</span><span data-live="b|s|1|1">10</span>';
    expect(setLiveInHtml(two, new Map([[1, { text: '12', attr: 'b|s|1|1', was: '10' }]])).html).toBe('<span data-live="b|s|1|1">10</span><span data-live="b|s|1|1">12</span>');
    expect(setLiveInHtml(two, new Map([[1, { text: '12', attr: 'b|s|2|1' }]])).n).toBe(0);
    expect(setLiveInHtml(two, new Map([[1, { text: '12', was: '11' }]])).n).toBe(0);
  });
  it('keeps a new fingerprint under the same picture, and shows an emptied cell as a dash once', () => {
    const r = setLiveInHtml('<img data-live="b|s|0|0|3|1|bar|400|300" data-lfp="aaaaaaaa" src="x">', new Map([[0, { src: 'x', fp: 'bbbbbbbb' }]]));
    expect(r.n).toBe(1); expect(r.html).toContain('data-lfp="bbbbbbbb"');
    const e = setLiveInHtml('<span data-live="b|s|1|1">10</span>', new Map([[0, { text: '' }]]));
    expect(liveInHtml(e.html)[0].text).toBe('—');
    expect(textStale(liveInHtml(e.html)[0], { text: '' }, null)).toBe(false);
  });
});

describe('Document Fusion', () => {
  const row = (name: string, v: Record<string, string>): Row => ({ file: name, name, values: new Map(Object.entries(v)), where: new Map(), doubts: new Map() });
  const names = { sheet: 'F', where: 'W', file: 'File' }, cols = [{ key: 'i', label: 'Item' }, { key: 't', label: 'Total' }];
  const list = (b: ReturnType<typeof fuseBook>) => { const out: string[][] = []; for (let r = 1; b[0].cells.get(key(r, 0)); r++) out.push([0, 1, 2].map(c => b[0].cells.get(key(r, c)) ?? '')); return out; };
  it('knows a line by what it says, not by its place', () => {
    const a = fuseBook([row('q.pdf', { i: 'Cable', t: '10' }), row('q.pdf', { i: 'Router', t: '20' })], cols, names);
    const b = fuseBook([row('q.pdf', { i: 'Desk', t: '99' }), row('q.pdf', { i: 'Cable', t: '11' }), row('q.pdf', { i: 'Router', t: '20' })], cols, names, a);
    expect(list(b)).toEqual([['q.pdf', 'Cable', '11'], ['q.pdf #2', 'Router', '20'], ['q.pdf #3', 'Desk', '99']]);
  });
  it('does not swap two files of one name opened in another order', () => {
    const one = [{ key: 't', label: 'Total' }];
    const a = fuseBook([row('inv.pdf', { t: '10' }), row('inv.pdf', { t: '20' })], one, names);
    expect(list(fuseBook([row('inv.pdf', { t: '20' }), row('inv.pdf', { t: '15' })], one, names, a)).map(x => x[1])).toEqual(['15', '20']);
  });
  it('keeps the values of a file that could not be read this time', () => {
    const a = fuseBook([row('a.pdf', { t: '10' }), row('b.pdf', { t: '20' })], cols, names);
    const b = fuseBook([row('b.pdf', { t: '21' })], cols, names, a, ['a.pdf']);
    expect(list(b).map(x => x[2])).toEqual(['10', '21']);
  });
  it('tells two columns of one name apart, and one project\'s workbook from another\'s', () => {
    const b = fuseBook([row('a.pdf', { i: '1', t: '2' })], [{ key: 'i', label: 'Total' }, { key: 't', label: 'Total' }], names);
    expect(list(b)).toEqual([['a.pdf', '1', '2']]);
    const x = newFusionId(), y = newFusionId();
    expect(x).not.toBe(y); expect([isFusion(x), isFusion('fusion'), isFusion('fusion-cells')]).toEqual([true, true, false]);
    expect(readLiveAttr(`${x}|fused-values|1|2`)?.book).toBe(x);
  });
});

describe('Undo everywhere', () => {
  it('leaves a file that was changed since', () => {
    const add = (id: string, text: string) => drawings.change(id, 0, p => { p.texts.push({ id: `DT:${id}${text}`, text, x: 0, y: 0, size: 10 }); });
    add('A', 'live'); add('B', 'live');
    const at = marks(['A', 'B']); add('B', 'mine');
    expect(undoAll(['A', 'B'], at)).toBe(1);
    expect(drawings.allPages('A').get(0)?.texts ?? []).toHaveLength(0);
    expect(drawings.allPages('B').get(0)!.texts).toHaveLength(2);
  });
});

describe('the file\'s own tests', () => {
  const page = (paras: [string, boolean?][], tables: string[][][] = []): CheckPage => ({ paras: paras.map(([text, heading]) => ({ text, heading: !!heading })), tables });
  const run = (k: string, v: string | undefined, pages: CheckPage[], totals = 0) => { const x = v === undefined ? { k } : { k, v }; return readingTests([x], { result: { findings: [], passed: { totals, dates: 0, refs: 0 } }, pages }, w => w).get(x)!; };
  it('does not compare what cannot be compared', () => {
    expect([compared('TBD', '>=', '1'), compared('n/a', '<=', '10,000'), compared('about 20,000', '<=', '10,000'), compared('€100', '<=', '$200'), compared('03/04/2026', '<', '2026-05-01'), compared('5 km', '<', '9 kg')]).toEqual([null, null, null, null, null, null]);
    expect([compare('€100', '=', '$100'), compare('€100', '!=', '$100'), compare('5 km', '<', '9 km'), compare('12 months', '>=', '6 months'), compare('US$100', '=', '100 USD'), compare('31 Jan 2027', '>', '2027-01-01'), compare('5%', '<', '10')]).toEqual([false, true, true, true, true, true, true]);
  });
  it('checks every value a label has', () => {
    const p = [page([['Total: 5'], ['Total: 900']])];
    expect(run('value', 'Total <= 100', p)).toMatchObject({ ok: false });
    expect(run('value', 'Total <= 1000', p).ok).toBe(true);
    expect(run('value', 'Total <= 100', [page([['Total: TBD']])]).ok).toBe(false);
  });
  it('passes nothing on a file without text, and no totals without a total', () => {
    expect([run('dates', undefined, [page([])]).why, run('totals', undefined, [page([['Hello there']])]).why, run('totals', undefined, [page([['Hello']])], 1).ok]).toEqual(['no-text', 'no-totals', true]);
  });
  it('takes a whole heading for a section, with or without its number', () => {
    expect(run('section', 'Terms and conditions', [page([['No terms and conditions apply', true]])]).ok).toBe(false);
    expect(run('section', 'Terms and conditions', [page([['3.1 Terms and Conditions:', true]])]).ok).toBe(true);
    expect(run('section', 'A plan', [page([['A plan', true]])]).ok).toBe(true);
  });
  it('keeps tests it does not know, says when they cannot be read, and drops none', async () => {
    const blank = async (set?: string) => { const d = await PDFDocument.create(); d.addPage(); if (set !== undefined) d.catalog.set(PDFName.of('PDFBrickTests'), PDFHexString.fromText(set)); return d.save({ useObjectStreams: false }); };
    expect((await readTests(await blank('{not json'))).tests).toEqual([{ k: UNREADABLE }]);
    expect((await readTests(await blank('{"tests":[{"k":"totals"},7]}'))).tests).toEqual([{ k: 'totals' }, { k: UNREADABLE }]);
    const later = { tests: [{ k: 'from-2-0', v: 'x' }], overrides: Array.from({ length: 30 }, (_, i) => ({ at: `t${i}`, failed: ['x'], how: 'print' })) };
    expect(await readTests(await writeTests(later, 'x').run(await blank()))).toEqual(later);
    expect((await readTests(new TextEncoder().encode('broken /PDFBrickTests <00>'))).tests).toEqual([{ k: UNREADABLE }]);
    expect((await readTests(new TextEncoder().encode('broken'))).tests).toEqual([]);
    expect([await isSigned(new TextEncoder().encode('broken /ByteRange [0 1 2 3]')), await isSigned(await blank())]).toEqual([true, false]);
  });
});

describe('the simulator', () => {
  it('takes columns for a formula only on evidence', () => {
    expect(model([['a', 'b', 'c'], ['2', '2', '4'], ['1', '3', '3'], ['5', '1', '5']]).products).toEqual([]);
    expect(model([['a', 'b', 'c'], ['2', '2', '4'], ['7', '3', '21'], ['5', '4', '20']]).products).toEqual([{ c: 2, a: 0, b: 1 }]);
  });
  it('does not add different currencies', () => {
    const t = [['Item', 'Amount'], ['a', '$10.00'], ['b', '€20.00'], ['Total', '$30.00']];
    expect(simulate(t, new Map([['1,1', '$15.00']])).rows[3][1]).toBe('$30.00');
    expect(asFormulas(t)[3][1]).toBe('$30.00');
    expect(simulate([['Item', 'Amount'], ['a', '$10.00'], ['b', '20.00'], ['Total', '$30.00']], new Map([['1,1', '$15.00']])).rows[3][1]).toBe('$35.00');
    /* typing another currency over a line stops its total too */
    expect(simulate([['Item', 'Amount'], ['a', '$10.00'], ['b', '$20.00'], ['Total', '$30.00']], new Map([['1,1', '€15.00']])).rows[3][1]).toBe('$30.00');
  });
  it('reads a large table quickly', () => {
    const rows = [Array.from({ length: 30 }, (_, i) => `h${i}`), ...Array.from({ length: 500 }, (_, r) => Array.from({ length: 30 }, (_, c) => String((r * 7 + c * 13) % 97 + 2)))];
    const at = performance.now(); model(rows);
    expect(performance.now() - at).toBeLessThan(5000);
  });
  it('knows which units can be the same', () => {
    expect([sameUnit('$', 'CAD'), sameUnit('US$', 'USD'), sameUnit('US$', 'CA$'), sameUnit('%', '€'), sameUnit('', '€'), sameUnit('€', 'EUR'), sameUnit('USD', 'CAD')]).toEqual([true, true, false, false, true, true, false]);
    expect([readNumber('$5')!.unit, readNumber('5 EUR')!.unit, readNumber('5k')!.unit, readNumber('5%')!.unit]).toEqual(['$', 'EUR', '', '%']);
  });
});
