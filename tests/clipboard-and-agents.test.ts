// @vitest-environment happy-dom
/* Copy and cut in Sheets know which workbook, sheet and moment they came from; a table's columns are never cells; what an
   AI app asks for is made as a whole, on the thing it named, or not at all. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { openSheet, sheetInFront } from '../src/office/sheet';
import { newSheet, key, writeXlsx, shiftFormula, shiftRefs, moveRefs, type Sheet } from '../src/office/sheet-io';
import { mapRefs, renameRefs } from '../src/office/formula';
import { changeOffice, readOffice, type Block, type Slide } from '../src/office/changes';

const Clip = class extends Event { clipboardData: unknown; constructor(n: string, o: EventInit & { clipboardData?: unknown }) { super(n, { bubbles: true, cancelable: true, ...o }); this.clipboardData = o.clipboardData; } };
const board = () => { const kinds = new Map<string, string>(); return { kinds, setData: (t: string, v: string) => { kinds.set(t, v); }, getData: (t: string) => kinds.get(t) ?? '' }; };
const window1 = (cells: Record<string, string>, more: (book: Sheet[]) => void = () => {}) => {
  const s = newSheet('Sheet1'), book = [s], at = (a: string) => { const m = /^([A-Z])(\d+)$/.exec(a)!; return [Number(m[2]) - 1, m[1].charCodeAt(0) - 65] as const; };
  for (const [a, v] of Object.entries(cells)) s.cells.set(key(...at(a)), v); more(book);
  openSheet({ name: 'a.xlsx', bytes: writeXlsx(book, 'T') });
  const el = [...document.querySelectorAll<HTMLElement>('.sheetapp')].pop()!, grid = el.querySelector<HTMLElement>('.grid')!, sheets = () => sheetInFront()!.sheets;
  const kd = (k: string, o = {}) => { grid.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o })); };
  const go = (a: string) => { const [r, c] = at(a); kd('Home', { ctrlKey: true }); for (let i = 0; i < r; i++) kd('ArrowDown'); for (let i = 0; i < c; i++) kd('ArrowRight'); };
  const act = (c: string) => { let b = el.querySelector<HTMLElement>(`header [data-c="${c}"]`); if (!b) { b = document.createElement('button'); b.dataset.c = c; el.querySelector('header')!.append(b); } b.click(); };
  return { el, sheets, go, act, clip: (how: string, data: unknown) => { grid.dispatchEvent(new Clip(how, { clipboardData: data })); }, undo: () => kd('z', { ctrlKey: true }), redo: () => kd('y', { ctrlKey: true }), get: (a: string, i = 0) => sheets()[i].cells.get(key(...at(a))) };
};
beforeEach(() => { vi.stubGlobal('ClipboardEvent', Clip); });
afterEach(() => { document.querySelectorAll('.sheetapp, .dialog-wrap, .menu, .toast').forEach(e => e.remove()); vi.unstubAllGlobals(); });

describe('Sheets: the clipboard', () => {
  it('cells cut in one workbook change no formula of another, whatever the sheets are called', () => {
    const a = window1({ A1: '10', A2: '=A1*3', A3: '=$A$1+1' }), d = board(); a.go('A1'); a.clip('cut', d); a.el.remove();
    const b = window1({ A1: '100', B1: '=A1*2' }, k => { k[0].names = { Rate: 'Sheet1!$A$1' }; });
    b.go('C1'); b.clip('paste', d);
    expect([b.get('A1'), b.get('B1'), b.get('C1'), b.sheets()[0].names]).toEqual(['100', '=A1*2', '10', { RATE: 'Sheet1!$A$1' }]);
  });
  it('a block cut into another workbook still reads itself', () => {
    const a = window1({ A1: '10', B1: '=$A$1*2', C1: '=Sheet1!A1+1' }), d = board(); a.go('A1');
    a.el.querySelector('.grid')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true })); a.el.querySelector('.grid')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }));
    a.clip('cut', d); a.el.remove();
    const b = window1({ A1: '5' }, k => { k[0].name = 'Other'; }); b.go('A3'); b.clip('paste', d);
    expect([b.get('A3'), b.get('B3'), b.get('C3')]).toEqual(['10', '=$A$3*2', '=Other!A3+1']);
  });
  it('within one workbook a cut still takes its formulas along, on another sheet too', () => {
    const b = window1({ A1: '10', B1: '=A1*2' }, k => { const s = newSheet('Two'); s.cells.set(key(0, 0), '=Sheet1!A1'); k.push(s); }), d = board();
    b.go('A1'); b.clip('cut', d); b.go('C4'); b.clip('paste', d);
    expect([b.get('A1'), b.get('C4'), b.get('B1'), b.get('A1', 1)]).toEqual([undefined, '10', '=C4*2', '=Sheet1!C4']);
  });
  it('the same text copied somewhere else is only that text', () => {
    const b = window1({ A1: '25', B1: '=A1*2' }), d = board(); b.go('B1'); b.clip('copy', d); expect(d.getData('text/plain')).toBe('50');
    const other = board(); other.setData('text/plain', '50'); b.go('D5'); b.clip('paste', other); expect(b.get('D5')).toBe('50');
    const page = board(); page.setData('text/html', '<b>50</b>'); page.setData('text/plain', '50'); b.go('D6'); b.clip('paste', page); expect(b.get('D6')).toBe('50');
    /* its own copy, by either sign (the menu's Paste gets only the page) */
    b.go('B2'); b.clip('paste', d); expect(b.get('B2')).toBe('=A2*2');
    const menu = board(); menu.setData('text/html', d.getData('text/html')); menu.setData('text/plain', '50'); b.go('B3'); b.clip('paste', menu); expect(b.get('B3')).toBe('=A3*2');
  });
  it('a cut that was undone is a copy: nothing follows it', () => {
    const b = window1({ A1: '10', B1: '=A1*2' }), d = board(); b.go('A1'); b.clip('cut', d); b.undo(); expect(b.get('A1')).toBe('10');
    b.go('C1'); b.clip('paste', d); expect([b.get('A1'), b.get('B1'), b.get('C1')]).toEqual(['10', '=A1*2', '10']);
    /* undone and other work done after: the same number of steps, another cut */
    b.go('A1'); b.clip('cut', d); b.undo(); b.redo(); b.go('E1'); b.clip('paste', d); expect(b.get('E1')).toBe('10');
  });
  it('a row put in after the copy or the cut: what is pasted reads the cells it read', () => {
    const b = window1({ A5: '10', B5: '=$A$5*2', C1: '=A5' }), d = board(); b.go('B5'); b.clip('copy', d);
    b.go('A2'); b.act('rowins'); if (b.get('A6') !== '10') throw new Error('the row was not put in');
    b.go('E1'); b.clip('paste', d); expect(b.get('E1')).toBe('=$A$6*2');
    b.go('A6'); b.clip('cut', d); b.go('A2'); b.act('rowins'); b.go('F1'); b.clip('paste', d);
    expect([b.get('F1'), b.get('C1'), b.get('B7')]).toEqual(['10', '=F1', '=$F$1*2']);
  });
});

describe('formulas: a table\'s columns are names', () => {
  const f = '=SUM(Sales[Q1])+A1', row = (x: string, at = 0, d: 1 | -1 = 1) => shiftRefs(x, { target: 'S', home: 'S', row: true, at, d });
  it('copied, moved, and with rows put in, they stay', () => {
    expect(shiftFormula(f, 1, 1)).toBe('=SUM(Sales[Q1])+B2'); expect(row(f)).toBe('=SUM(Sales[Q1])+A2');
    for (const x of ['=SUM(Sales[Q2])', '=[@Q1]*2', '=Sales[[#This Row],[Q1]]', '=SUM(Sales[[Q1]:[Q4]])', "=Sales[Q1 '[A1]]", '=Sales[A1:B2]', '=Sales[A:A]', '=Sales[1:3]', '=COUNTA(Sales["Q1])&"Sales[A1]"']) { expect(shiftFormula(x, 1, 1), x).toBe(x); expect(row(x), x).toBe(x); expect(row(x, 0, -1), x).toBe(x); }
    expect(moveRefs('=Sales[A1]+A1', 'S', { sheet: 'S', r1: 0, c1: 0, r2: 0, c2: 0, dr: 2, dc: 0 })).toBe('=Sales[A1]+A3');
    expect(shiftFormula('=Sales[Q1]+B2+Sales[Q2]*C3', 1, 0)).toBe('=Sales[Q1]+B3+Sales[Q2]*C4');
  });
  it('another workbook\'s sheet is not this one\'s of the same name', () => {
    expect(row('=[1]S!A1+S!A1')).toBe('=[1]S!A1+S!A2'); expect(row("='[Q1.xlsx]S'!A1+A1")).toBe("='[Q1.xlsx]S'!A1+A2");
    expect(renameRefs('=[1]S!A1+S!A1', n => (n === 'S' ? 'T' : undefined))).toBe('=[1]S!A1+T!A1');
    expect(shiftFormula('=[1]S!A1', 1, 0)).toBe('=[1]S!A2');
  });
  it('an open bracket or quote breaks nothing', () => { for (const x of ['=Sales[Q1', '="[A1', "='[A1", '=[', '=]A1[', "=Sales['"]) expect(typeof mapRefs(x, () => undefined)).toBe('string'); expect(mapRefs('=Sales[Q1', () => undefined)).toBe('=Sales[Q1'); });
});

const file = (n: string) => ({ name: `a.${n}`, bytes: new Uint8Array(readFileSync(`tests/fixtures/changes/a.${n}`)) });
const word = async (b: Uint8Array) => (await readOffice({ name: 'a.docx', bytes: b })).content as Block[];
describe('changes an AI app asks for', () => {
  it('Word: a list\'s items keep the numbers they were read with', async () => {
    const r = await changeOffice(file('docx'), [{ do: 'insert', after: 4, item: 1, kind: 'bullets', items: ['New a', 'New b'] }, { do: 'insert', after: 4, item: 1, kind: 'bullets', items: ['New c'] }, { do: 'set_text', block: 4, item: 2, text: 'Keep it very clean' }]);
    expect((await word(r.bytes!))[3].items).toEqual(['Pay on day one', 'New a', 'New b', 'New c', 'Keep it very clean']);
  });
  it('Word: a list has no rows and a table no items', async () => {
    await expect(changeOffice(file('docx'), [{ do: 'set_text', block: 4, item: 1, row: 1, column: 1, text: 'x' }])).rejects.toThrow(/no rows/);
    await expect(changeOffice(file('docx'), [{ do: 'set_text', block: 5, item: 1, row: 1, column: 1, text: 'x' }])).rejects.toThrow(/leave item out/);
  });
  it('Word: a change passed over has changed nothing, half of it neither', async () => {
    /* a cell of three paragraphs, the last with a page number in it */
    const z = unzipSync(file('docx').bytes), k = 'word/document.xml', p = (s: string) => `<w:p><w:r><w:t xml:space="preserve">${s}</w:t></w:r></w:p>`, field = '<w:p><w:r><w:t xml:space="preserve">Page </w:t></w:r><w:fldSimple w:instr=" PAGE "><w:r><w:t>7</w:t></w:r></w:fldSimple></w:p>';
    const x = strFromU8(z[k]), at = x.indexOf('>200<'), a = x.lastIndexOf('<w:p>', at) > x.lastIndexOf('<w:p ', at) ? x.lastIndexOf('<w:p>', at) : x.lastIndexOf('<w:p ', at), b = x.indexOf('</w:p>', at) + 6;
    z[k] = strToU8(x.slice(0, a) + p('First line') + p('Second line') + field + x.slice(b)); const f = { name: 'a.docx', bytes: zipSync(z) }, was = await word(f.bytes);
    expect(was[4].rows![1][1].split('\n')).toHaveLength(3);
    for (const track of [true, false]) {
      const left: number[] = [], r = await changeOffice(f, [{ do: 'set_text', block: 5, row: 2, column: 2, text: 'Changed one\nChanged two\nNo number' }, { do: 'replace_text', find: '1,500', with: '1,650' }], { track, leave: n => left.push(n) });
      expect(left).toEqual([1]); expect(r.done.map(d => d.change)).toEqual([2]);
      const now = await word(r.bytes!); expect(now[4]).toEqual(was[4]); expect(now[2].text).toContain('1,650');
      expect(strFromU8(unzipSync(r.bytes!)[k])).not.toContain('Changed');
    }
  });
  it('PowerPoint: a row and a column on a thing that is no table are refused', async () => {
    const f = file('pptx'), c = (await readOffice(f)).content as Slide[]; let tried = 0;
    for (const s of c) for (const i of s.items) if (i.text !== undefined && !i.rows && !i.fixed) { tried++; await expect(changeOffice(f, [{ do: 'set_text', slide: s.slide, item: i.item, row: 1, column: 1, text: 'x' }])).rejects.toThrow(/leave row and column out|no text/); }
    expect(tried).toBeGreaterThan(1);
  });
});
