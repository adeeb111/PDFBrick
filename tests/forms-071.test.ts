// @vitest-environment happy-dom
// 0.7.1 production-grade test, forms: formulas (ticked boxes, ROUND, numbers, empty fields, order, names with
// brackets), what fields accept, pattern rules from files, reader totals, filling in, and answers in and out.
import { describe, expect, it } from 'vitest';
import { PDFDocument, PDFName, PDFDict, PDFHexString, PDFString } from 'pdf-lib';
import { calculate, toNum, parseNum, parse, evaluate, truthy } from '../src/forms/expr';
import { applyEdits, check, simpleTotal, formulaProblem, fieldsOf, load, isDate } from '../src/forms/model';
import { matchWhole } from '../src/forms/pattern';
import { toCsv, toXfdf, readAnswers } from '../src/forms/data';
import { fillForm, formFields } from '../src/core/pages-tools';
import { run as fillFormTool } from '../src/tools/edit/fill-form';

const R = (f: string, v: Record<string, string> = {}) => calculate({ R: f }, v).values.R;

describe('form formulas', () => {
  it('a ticked box counts as true (PT-023)', () => {
    expect(R('IF([Agree], 25, 0)', { Agree: 'yes' })).toBe('25');
    expect(R('IF([Agree], 25, 0)', { Agree: '' })).toBe('0');
    expect(R('AND([A], [B])', { A: 'yes', B: '1' })).toBe('1');
    expect(R('NOT([A])', { A: 'yes' })).toBe('0');
    expect(truthy('no')).toBe(false);
    expect(truthy('0')).toBe(false);
  });
  it('dependencies are matched ignoring case (PT-282)', () => {
    const r = calculate({ Grand: '[total] * 2', Total: '[A] + [B]' }, { A: '1', B: '2', Total: '', Grand: '' });
    expect(r.values.Grand).toBe('6');
    expect(calculate({ X: '[y] + 1', Y: '[x] + 1' }, { X: '', Y: '' }).errors.X ?? calculate({ X: '[y] + 1', Y: '[x] + 1' }, {}).errors.Y).toMatch(/loop/);
  });
  it('ROUND halves away from zero on the decimal value (PT-284)', () => {
    expect(R('ROUND(-2.5)')).toBe('-3');
    expect(R('ROUND(2.5)')).toBe('3');
    expect(R('ROUND(1.005, 2)')).toBe('1.01');
    expect(R('ROUND(-0.125, 2)')).toBe('-0.13');
    expect(R('ROUND(1234, -2)')).toBe('1200');
  });
  it('only decimal numbers as people write them (PT-285)', () => {
    for (const s of ['0x10', '0b101', '1e3', 'Infinity', '12 apples', '1.2.3', '.', ',', '(5', '1,2,3,4']) expect(parseNum(s), s).toBeNull();
    expect(toNum('5%')).toBe(0.05);
    expect(toNum('$1,250.50')).toBe(1250.5);
    expect(toNum('1.234,56')).toBe(1234.56);
    expect(toNum('1,5')).toBe(1.5);
    expect(toNum('(12)')).toBe(-12);
    expect(R('SUM([A], 1)', { A: 'Infinity' })).toBe('1');
  });
  it('an empty field equals 0 in a number comparison (PT-286)', () => {
    expect(R('IF([Qty] = 0, "none", "some")', { Qty: '' })).toBe('none');
    expect(R('IF([Qty] = "", "blank", "x")', { Qty: '' })).toBe('blank');
    expect(R('IF([Qty] > 0, "some", "none")', { Qty: '' })).toBe('none');
  });
  it('field names with brackets (PT-479)', () => {
    expect(formulaProblem({ calc: '[form1[0].Qty[0]] * 2' }, ['form1[0].Qty[0]'])).toBeNull();
    expect(R('[form1[0].Qty[0]] * 2', { 'form1[0].Qty[0]': '4' })).toBe('8');
    expect(() => parse('[a[0] * 2')).toThrow(/not closed/);
    expect(evaluate(parse('[x]'), () => 'v')).toBe('v');
  });
});

describe('what a field accepts', () => {
  it('numbers (PT-287)', () => {
    for (const s of ['1.2.3', '.', ',', '(5', '1,2,3,4', '1e3']) expect(check({ accept: 'number' }, s), s).toBe('Must be a number.');
    for (const s of ['12', '-3.5', '$1,250.50', '(12)', '5%']) expect(check({ accept: 'number' }, s), s).toBeNull();
  });
  it('dates (PT-287)', () => {
    for (const s of ['1', '99/99/9999', '2026-02-31', '31/02/2026', 'Tuesday 5', 'March']) expect(isDate(s), s).toBe(false);
    for (const s of ['2026-11-30', '30/11/2026', '11/30/2026', '29/02/2024', '30 Nov 2026', 'November 30, 2026']) expect(isDate(s), s).toBe(true);
  });
  it('pattern rules cannot freeze the window (PT-342)', () => {
    const t0 = Date.now();
    expect(check({ accept: 'pattern', pattern: '(a+)+$' }, 'a'.repeat(30) + '!')).toBe('Does not match the expected form.');
    expect(check({ accept: 'pattern', pattern: '(a|aa)*b' }, 'a'.repeat(5000))).toBe('Does not match the expected form.');
    expect(Date.now() - t0).toBeLessThan(2000);
  });
  it('patterns match as the browser would', () => {
    const cases: [string, string][] = [
      ['[A-Z]{2}\\d{4}', 'AB1234'], ['[A-Z]{2}\\d{4}', 'AB123'], ['\\d{3}-\\d{4}', '555-1234'], ['(cat|dog)s?', 'dogs'],
      ['(cat|dog)s?', 'cow'], ['a.c', 'abc'], ['a.c', 'a\nc'], ['[^0-9]+', 'abc'], ['[^0-9]+', 'ab1'], ['\\w+@\\w+\\.com', 'me@ex.com'],
      ['x{2,3}', 'x'], ['x{2,3}', 'xxx'], ['x{2,3}', 'xxxx'], ['x{2,}', 'xxxxx'], ['^ab$', 'ab'], ['a|b', 'b'], ['[-a]+', 'a-a'],
      ['\\(\\d+\\)', '(12)'], ['(?:ab)+', 'abab'], ['', ''], ['colou?r', 'color'], ['[a-c\\d]*', 'ab3c'],
    ];
    for (const [p, s] of cases) expect(matchWhole(p, s), `${p} on ${s}`).toBe(new RegExp(`^(?:${p})$`).test(s));
    expect(matchWhole('(a)\\1', 'aa')).toBeNull();
    expect(matchWhole('(?=a)a', 'a')).toBeNull();
    expect(matchWhole('(', 'a')).toBeNull();
    expect(check({ accept: 'pattern', pattern: '(?=a)a' }, 'b')).toBeNull();
  });
});

async function totalsForm(names: string[], calc: string) {
  const d = await PDFDocument.create(), p = d.addPage([400, 400]), f = d.getForm();
  names.forEach((n, i) => f.createTextField(n).addToPage(p, { x: 20, y: 340 - i * 30, width: 100, height: 20 }));
  f.createTextField('Total').addToPage(p, { x: 20, y: 40, width: 100, height: 20 });
  const out = await applyEdits(await d.save(), { add: [], remove: [], change: [], rules: { Total: { calc } }, readerTotals: true });
  const back = await PDFDocument.load(out), total = back.getForm().getTextField('Total');
  const c = (total.acroField.dict.lookup(PDFName.of('AA')) as PDFDict | undefined)?.lookup(PDFName.of('C')) as PDFDict | undefined;
  const js = c?.lookup(PDFName.of('JS'));
  return { names: back.getForm().getFields().map(x => x.getName()), js: js instanceof PDFHexString || js instanceof PDFString ? js.decodeText() : null, action: c };
}

describe('reader totals', () => {
  it('the script is escaped: any field name gives a readable file (PT-030)', async () => {
    const r = await totalsForm(['1) Price', '2) Price'], 'SUM([1) Price], [2) Price])');
    expect(r.names).toEqual(['1) Price', '2) Price', 'Total']);
    expect(r.js).toBe('AFSimple_Calculate("SUM", new Array("1) Price", "2) Price"));');
    const evil = 'Fee :) ))) /S /Launch /F (calc.exe';
    const r2 = await totalsForm([evil], `SUM([${evil}])`);
    expect(r2.names).toContain(evil);
    expect(r2.action?.lookup(PDFName.of('S'))).toBe(PDFName.of('JavaScript'));
    expect(r2.action?.get(PDFName.of('F'))).toBeUndefined();
  });
  it('only real totals are written, with exact names (PT-283)', async () => {
    expect(simpleTotal('SUM([A]) - SUM([B])')).toBeNull();
    expect(simpleTotal('SUM([A]) + MAX([B])')).toBeNull();
    expect(simpleTotal('SUM([Cost, USD], [Tax])')).toEqual({ fn: 'SUM', fields: ['Cost, USD', 'Tax'] });
    expect(simpleTotal('[A+B] + [C]')).toEqual({ fn: 'SUM', fields: ['A+B', 'C'] });
    expect(simpleTotal('A + B + C')).toEqual({ fn: 'SUM', fields: ['A', 'B', 'C'] });
    expect(simpleTotal('average(A, B)')).toEqual({ fn: 'AVG', fields: ['A', 'B'] });
    expect((await totalsForm(['Price', 'Qty'], 'sum([price], [qty])')).js).toBe('AFSimple_Calculate("SUM", new Array("Price", "Qty"));');
  });
});

/** A stand-in for the app around the Fill in the form tool: `answer` gives what a person types into the form. */
async function runFill(bytes: Uint8Array, answer: (ui: { id?: string; k: string; label?: string; value?: unknown }[]) => Record<string, unknown>) {
  let cur = bytes, asked = 0;
  const toasts: string[] = [], forms: { id?: string; k: string; label?: string; value?: unknown }[][] = [];
  const ctx = {
    docId: 'd1',
    controller: { current: () => ({ bytes: cur }), apply: async (_id: string, op: { run: (b: Uint8Array) => Promise<Uint8Array> }) => { cur = await op.run(cur); } },
    form: async (_t: string, ui: { id?: string; k: string; label?: string; value?: unknown }[]) => { forms.push(ui); return ++asked > 3 ? null : answer(ui); },
    toast: (s: string) => { toasts.push(s); },
  };
  await fillFormTool(ctx as unknown as Parameters<typeof fillFormTool>[0]);
  return { out: cur, toasts, forms };
}

describe('filling in', () => {
  it('a ticked box shows the fields that depend on it and keeps their answers (PT-023)', async () => {
    const d = await PDFDocument.create(), p = d.addPage(), f = d.getForm();
    f.createCheckBox('Agree').addToPage(p, { x: 72, y: 700, width: 14, height: 14 });
    f.createTextField('Fee').addToPage(p, { x: 72, y: 660, width: 100, height: 20 });
    const det = f.createTextField('Details'); det.setText('keep me'); det.addToPage(p, { x: 72, y: 620, width: 200, height: 20 });
    const bytes = await applyEdits(await d.save(), { add: [], remove: [], change: [], rules: { Fee: { calc: 'IF([Agree], 25, 0)' }, Details: { showIf: '[Agree]' } }, readerTotals: false });
    const res = await runFill(bytes, ui => Object.fromEntries(ui.filter(x => x.id).map(x => [x.id, x.k === 'check' ? true : x.value])));
    const back = (await PDFDocument.load(res.out)).getForm();
    expect(back.getCheckBox('Agree').isChecked()).toBe(true);
    expect(back.getTextField('Fee').getText()).toBe('25');
    expect(back.getTextField('Details').getText()).toBe('keep me');
  });
  it("the PDF's own Required flag counts (PT-478)", async () => {
    const d = await PDFDocument.create(), p = d.addPage(), f = d.getForm();
    const nm = f.createTextField('Name'); nm.enableRequired(); nm.addToPage(p, { x: 72, y: 700, width: 100, height: 20 });
    f.createTextField('Note').addToPage(p, { x: 72, y: 660, width: 100, height: 20 });
    const res = await runFill(await d.save(), ui => Object.fromEntries(ui.filter(x => x.id).map(x => [x.id, x.label?.startsWith('Note') ? 'hello' : ''])));
    expect(res.forms[0].find(x => x.id)?.label).toBe('Name *');
    expect(res.toasts[0]).toMatch(/Name: Needs an answer/);
    expect((await PDFDocument.load(res.out)).getForm().getTextField('Name').getText()).toBeUndefined();
  });
  it('answers in any script are saved (PT-064)', async () => {
    const d = await PDFDocument.create(), p = d.addPage(), t = d.getForm().createTextField('Name');
    t.setText('John'); t.addToPage(p, { x: 72, y: 700, width: 200, height: 24 });
    d.getForm().createTextField('City').addToPage(p, { x: 72, y: 650, width: 200, height: 24 });
    const bytes = await d.save();
    for (const v of ['Иван Петров', 'অমিত']) {
      const r = await fillForm(bytes, { Name: v, City: 'Paris' });
      const back = await PDFDocument.load(r.bytes), form = back.getForm();
      expect(form.getTextField('Name').getText()).toBe(v);
      expect(form.getTextField('City').getText()).toBe('Paris');
      expect(form.acroForm.dict.get(PDFName.of('NeedAppearances'))?.toString()).toBe('true');
      /* the old drawing of "John" is gone */
      expect(form.getTextField('Name').acroField.getWidgets()[0].dict.get(PDFName.of('AP'))).toBeUndefined();
    }
  });
});

describe('answers out and back in', () => {
  const answers: Record<string, string> = { Name: 'Ann', Address: 'Line 1\tSuite 5', City: 'Paris', Notes: 'a "quoted", comma', Total: '=HYPERLINK("http://example.invalid/","Click")', Minus: '-5', Plus: '+1 555', Quote: "'=x", Multi: 'line one\r\nline two' };
  it('CSV keeps every answer in its place (PT-025) and does not write formulas (PT-050)', () => {
    const csv = toCsv([answers]);
    expect(csv).not.toMatch(/(^|,)"?=HYPERLINK/m);
    expect(csv).toContain(`"'=HYPERLINK`);
    expect(csv).toContain(',-5,');
    expect(readAnswers('a.csv', new TextEncoder().encode(csv))).toEqual(answers);
  });
  it('XFDF with several values for one field keeps them all (PT-289)', () => {
    const x = toXfdf({ A: 'one' }).replace('<value>one</value>', '<value>Red</value><value>Blue</value>');
    expect(readAnswers('a.xfdf', new TextEncoder().encode(x)).A).toBe('Red\nBlue');
  });
  it('radio buttons that share an export value keep which was chosen (PT-288)', async () => {
    for (const chosen of [0, 1]) {
      const d = await PDFDocument.create(), p = d.addPage(), f = d.getForm();
      const rg = f.createRadioGroup('Ship');
      rg.addOptionToPage('Yes', p, { x: 72, y: 700, width: 12, height: 12 }); rg.addOptionToPage('Yes', p, { x: 72, y: 680, width: 12, height: 12 });
      const w = rg.acroField.getWidgets(), on = w[chosen].getOnValue()!;
      rg.acroField.dict.set(PDFName.of('V'), on); w.forEach((x, i) => x.setAppearanceState(i === chosen ? on : PDFName.of('Off')));
      const bytes = await d.save();
      const exported = Object.fromEntries(fieldsOf(await load(bytes)).map(g => [g.name, g.value]));
      expect(exported.Ship).toBe(chosen ? 'Yes (2)' : 'Yes');
      expect((await formFields(bytes))[0].options).toEqual(['Yes', 'Yes (2)']);
      const blank = await PDFDocument.load(bytes); blank.getForm().getRadioGroup('Ship').clear();
      const filled = await fillForm(await blank.save(), exported);
      const ws = (await PDFDocument.load(filled.bytes)).getForm().getRadioGroup('Ship').acroField.getWidgets();
      expect(ws.map(x => x.getAppearanceState()?.toString())).toEqual(chosen ? ['/Off', on.toString()] : [on.toString(), '/Off']);
    }
  });
  it('every chosen item of a multi-select list goes out and comes back (PT-289)', async () => {
    const d = await PDFDocument.create(), p = d.addPage(), f = d.getForm();
    const ol = f.createOptionList('Colours'); ol.addOptions(['Red', 'Green', 'Blue']); ol.enableMultiselect(); ol.select(['Red', 'Blue']);
    ol.addToPage(p, { x: 200, y: 640, width: 100, height: 60 });
    const bytes = await d.save();
    const exported = Object.fromEntries(fieldsOf(await load(bytes)).map(g => [g.name, g.value]));
    expect(exported.Colours).toBe('Red\nBlue');
    const back = readAnswers('a.csv', new TextEncoder().encode(toCsv([exported])));
    const blank = await PDFDocument.load(bytes); blank.getForm().getOptionList('Colours').clear();
    const filled = await fillForm(await blank.save(), back);
    expect((await PDFDocument.load(filled.bytes)).getForm().getOptionList('Colours').getSelected()).toEqual(['Red', 'Blue']);
    expect(filled.skipped).toEqual([]);
  });
});
