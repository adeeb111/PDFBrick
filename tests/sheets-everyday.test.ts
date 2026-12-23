// @vitest-environment happy-dom
// Everyday tools in Sheets: sheet tabs deleted, copied and moved (also in an opened Excel file), indent, hidden columns,
// long text over empty cells, links, date and time.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
vi.mock('../src/app/state', () => ({ unsavedElsewhere: new Set(), studioUnsaved: { of: () => false }, state: { prefs: {} }, refresh: () => undefined }));
vi.mock('../src/project/project', () => ({ currentProject: () => null, keepWorkbook: () => undefined, noteShift: () => undefined, forgetShifts: () => undefined, usesOf: () => [] }));
const { newSheet, key, readXlsx, writeXlsx, removeSheet, copySheet, bookToJson, bookFromJson } = await import('../src/office/sheet-io');
const { renameTable } = await import('../src/office/sheet-table');
const { mergeXlsx, sheetHeld } = await import('../src/office/package');
const { brokenPart } = await import('../src/office/check-package');
const { openSheet } = await import('../src/office/sheet');

type S = ReturnType<typeof newSheet>;
const sheet = (name: string, cells: Record<string, string>) => { const s = newSheet(name); for (const [a, v] of Object.entries(cells)) { const m = /^([A-Z])(\d+)$/.exec(a)!; s.cells.set(key(Number(m[2]) - 1, m[1].charCodeAt(0) - 65), v); } return s; };
const at = (s: S, a: string) => s.cells.get(key(Number(a.slice(1)) - 1, a.charCodeAt(0) - 65));
const three = () => { const b = [sheet('One', { A1: '1', B1: '=Two!A1+1', B2: '=SUM(One:Three!A1)' }), sheet('Two', { A1: '5', A2: 'secret words' }), sheet('Three', { A1: '=Two!A1*2', A2: '=One!A1' })]; for (const s of b) s.names = { Rate: 'Two!$A$1' }; return b; };
/* a workbook as Excel has it: shared words, a note on Two, the second sheet in front */
const file = () => {
  const z = unzipSync(writeXlsx(three(), 'w')), put = (n: string, s: string) => { z[n] = strToU8(s); }, get = (n: string) => strFromU8(z[n]);
  put('xl/sharedStrings.xml', '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="2" uniqueCount="2"><si><t>secret words</t></si><si><t>kept words</t></si></sst>');
  put('xl/worksheets/sheet2.xml', get('xl/worksheets/sheet2.xml').replace(/<c r="A2"[^>]*>[\s\S]*?<\/c>/, '<c r="A2" t="s"><v>0</v></c>').replace('<sheetView ', '<sheetView tabSelected="1" ').replace('</worksheet>', '<legacyDrawing xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId9"/></worksheet>'));
  put('xl/worksheets/sheet1.xml', get('xl/worksheets/sheet1.xml').replace(' tabSelected="1"', '').replace('</row>', '<c r="D1" t="s"><v>1</v></c></row>'));
  put('xl/worksheets/_rels/sheet2.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId8" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="../comments1.xml"/><Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/vmlDrawing" Target="../drawings/vmlDrawing1.vml"/></Relationships>');
  put('xl/comments1.xml', '<comments xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><authors><author>x</author></authors><commentList><comment ref="A1" authorId="0"><text><t>a note</t></text></comment></commentList></comments>');
  put('xl/drawings/vmlDrawing1.vml', '<xml/>');
  put('[Content_Types].xml', get('[Content_Types].xml').replace('</Types>', '<Default Extension="vml" ContentType="application/vnd.openxmlformats-officedocument.vmlDrawing"/><Override PartName="/xl/comments1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.comments+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>'));
  put('xl/_rels/workbook.xml.rels', get('xl/_rels/workbook.xml.rels').replace('</Relationships>', '<Relationship Id="rIdSs" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>'));
  put('xl/workbook.xml', get('xl/workbook.xml').replace('<sheets>', '<bookViews><workbookView activeTab="1"/></bookViews><sheets>'));
  return zipSync(z);
};
const open = (b: Uint8Array) => { const book = readXlsx(b); book.forEach((s, i) => { s.from = i; }); return book; };
const save = (b: Uint8Array, book: S[]) => { const out = mergeXlsx(b, writeXlsx(book, 'w'), book), z = unzipSync(out); expect(brokenPart(out, 'xlsx', b)).toBeNull(); return { out, z, text: (n: string) => strFromU8(z[n]), again: readXlsx(out) }; };
const picked = (z: Record<string, Uint8Array>) => Object.entries(z).filter(([n, v]) => /^xl\/worksheets\/[^/]+\.xml$/.test(n) && /tabSelected="1"/.test(strFromU8(v))).map(([n]) => n);

it('a deleted sheet leaves #REF! where it was read, and a span of sheets closes up', () => {
  const b = three(); removeSheet(b, 1);
  expect(b.map(s => s.name)).toEqual(['One', 'Three']); expect(at(b[0], 'B1')).toBe('=#REF!+1'); expect(at(b[1], 'A1')).toBe('=#REF!*2'); expect(at(b[1], 'A2')).toBe('=One!A1');
  expect(at(b[0], 'B2')).toBe('=SUM(One:Three!A1)'); expect(b[0].names!.Rate).toContain('#REF!');
  const c = three(); removeSheet(c, 0); expect(at(c[1], 'A2')).toBe('=#REF!');
  const d = [sheet('A', { A1: '1' }), sheet('B', { A1: '2' }), sheet('C', { A1: '3' }), sheet('D', { A1: '=SUM(A:C!A1)' })]; removeSheet(d, 0); expect(at(d[2], 'A1')).toBe('=SUM(B:C!A1)'); removeSheet(d, 0); expect(at(d[1], 'A1')).toBe('=SUM(C!A1)');
});
it('a formula naming a table of the deleted sheet says #REF!', () => {
  const b = [sheet('One', { A1: '=SUM(Sales[Qty])' }), sheet('Two', { A1: 'Qty', A2: '4', A3: '5' })]; b[1].tables = [{ name: 'Sales', ref: 'A1:A3' }];
  removeSheet(b, 1); expect(at(b[0], 'A1')).toMatch(/^=SUM\(#REF!\)$/);
});
it('deleted from an opened Excel file: its note and words go too, and one sheet is in front', () => {
  const f = file(), b = open(f); expect(at(b[1], 'A2')).toBe('secret words'); expect(sheetHeld(f, b, b[1])).toBeUndefined();
  removeSheet(b, 1); const { z, text, again } = save(f, b);
  expect(again.map(s => s.name)).toEqual(['One', 'Three']); expect(at(again[0], 'B1')).toContain('#REF!'); expect(at(again[0], 'D1')).toBe('kept words');
  expect(z['xl/comments1.xml']).toBeUndefined(); expect(z['xl/drawings/vmlDrawing1.vml']).toBeUndefined(); expect(text('xl/sharedStrings.xml')).not.toContain('secret'); expect(text('[Content_Types].xml')).not.toContain('comments1');
  expect(picked(z)).toEqual(['xl/worksheets/sheet1.xml']); expect(text('xl/workbook.xml')).not.toContain('activeTab');
});
it('moved in an opened Excel file: the notes stay with it and the same sheet is in front', () => {
  const f = file(), b = open(f), [two] = b.splice(1, 1); b.push(two);
  const { z, text, again } = save(f, b);
  expect(again.map(s => s.name)).toEqual(['One', 'Three', 'Two']); expect(z['xl/comments1.xml']).toBeDefined(); expect(text('xl/workbook.xml')).toContain('activeTab="2"'); expect(picked(z)).toEqual(['xl/worksheets/sheet2.xml']);
  expect(at(again[0], 'B1')).toBe('=Two!A1+1');
});
it('copied in an opened Excel file: cells, look and tables, under names of their own', () => {
  const f = file(), b = open(f); b[0].tables = [{ name: 'Table1', ref: 'A1:B2' }]; b[0].cells.set(key(4, 0), '=ROWS(Table1)&"Table1"'); b[0].hiddenCols = [3]; b[0].styles.set(key(0, 0), { align: 'left', ind: 2 });
  copySheet(b, 0); expect(b.map(s => s.name)).toEqual(['One', 'One (2)', 'Two', 'Three']); expect(b[1].tables![0].name).toBe('Table2'); expect(at(b[1], 'A5')).toBe('=ROWS(Table2)&"Table1"'); expect(b[1].id).not.toBe(b[0].id);
  const { again, z } = save(f, b);
  expect(again.map(s => s.name)).toEqual(['One', 'One (2)', 'Two', 'Three']); expect(again[1].hiddenCols).toEqual([3]); expect(again[1].styles.get(key(0, 0))).toMatchObject({ align: 'left', ind: 2 });
  expect(again[1].tables![0].name).toBe('Table2'); expect(picked(z)).toHaveLength(1);
});
it('a sheet with a pivot table, and a locked or macro workbook, are left to Excel', () => {
  const f = unzipSync(file()), b = open(zipSync(f)), wb = strFromU8(f['xl/workbook.xml']), rel = strFromU8(f['xl/_rels/workbook.xml.rels']);
  expect(sheetHeld(zipSync({ ...f, 'xl/pivotCache/pivotCacheDefinition1.xml': strToU8('<pivotCacheDefinition><cacheSource type="worksheet"><worksheetSource ref="A1:B2" sheet="Two"/></cacheSource></pivotCacheDefinition>') }), b, b[1])).toBe('pivot');
  expect(sheetHeld(zipSync({ ...f, 'xl/workbook.xml': strToU8(wb.replace('<bookViews>', '<workbookProtection lockStructure="1"/><bookViews>')) }), b, b[1])).toBe('locked');
  expect(sheetHeld(zipSync({ ...f, 'xl/_rels/workbook.xml.rels': strToU8(rel.replace('</Relationships>', '<Relationship Id="v" Type="http://schemas.microsoft.com/office/2006/relationships/vbaProject" Target="vbaProject.bin"/></Relationships>')) }), b, b[1])).toBe('macros');
});
it('only a row height changed is saved into the opened file', () => {
  const f = file(), b = open(f); b[0].rowH = [[0, 30]]; expect(save(f, b).again[0].rowH).toEqual([[0, 30]]);
});
it('hidden columns, indent and links come back from the opened file and the project', () => {
  const f = file(), b = open(f); b[2].hiddenCols = [0, 4]; b[2].styles.set(key(0, 0), { align: 'right', ind: 3 }); b[2].cells.set(key(5, 0), '=HYPERLINK("https://example.org/a?b=1&c=2","Read, it")');
  const s = save(f, b).again[2]; expect(s.hiddenCols).toEqual([0, 4]); expect(s.styles.get(key(0, 0))).toMatchObject({ align: 'right', ind: 3 }); expect(at(s, 'A6')).toBe('=HYPERLINK("https://example.org/a?b=1&c=2","Read, it")');
  const back = bookFromJson(JSON.parse(JSON.stringify(bookToJson(b))))[2]; expect(back.styles.get(key(0, 0))).toEqual({ align: 'right', ind: 3 });
});
it('a table is renamed only where it is the table', () => {
  expect(renameTable('=Sales[Sales]+OldSales[x]+Sales!A1&"Sales"', 'Sales', 'New')).toBe('=New[Sales]+OldSales[x]+Sales!A1&"Sales"');
});

let el: HTMLElement;
const $ = <T extends HTMLElement>(q: string) => el.querySelector<T>(q)!;
const show = (...book: S[]) => { openSheet(undefined, { name: 'w', book } as never); el = document.querySelector<HTMLElement>('.sheetapp')!; };
const mouse = (type: string, r: number, c: number) => (type === 'pointerdown' ? $('.grid') : window).dispatchEvent(new PointerEvent(type, { clientX: 46 + 96 * c + 40, clientY: 24 + 24 * r + 12, bubbles: true, cancelable: true, button: 0 }));
const click = (r: number, c: number) => { mouse('pointerdown', r, c); mouse('pointerup', r, c); };
const press = (c: string) => $(`[data-c="${c}"]`).click();
const menu = (on: HTMLElement) => { const out: { label: string; off?: boolean; run: () => void }[] = []; on.dispatchEvent(new CustomEvent('pb-menu', { detail: out, bubbles: true })); return (label: string) => out.find(x => x.label === label); };
const tabs = () => [...el.querySelectorAll('.stab')].map(x => x.textContent);
const cell = (text: string) => [...el.querySelectorAll<HTMLElement>('.gcells .cell')].find(x => x.textContent === text);
for (const [k, n] of [['clientWidth', 1200], ['clientHeight', 600]] as const) Object.defineProperty(HTMLElement.prototype, k, { configurable: true, get: () => n });
beforeEach(() => { document.body.innerHTML = ''; });
afterEach(() => { document.querySelectorAll('.sheetapp, .dialog-wrap, .menu').forEach(e => e.remove()); });

it('the tab menu copies, moves and deletes a sheet, and Undo takes each back', () => {
  show(...three()); const tab = (i: number) => menu(el.querySelectorAll<HTMLElement>('.stab')[i]);
  expect(tab(0)('Move left')!.off).toBe(true); tab(0)('Move right')!.run(); expect(tabs()).toEqual(['Two', 'One', 'Three']);
  tab(0)('Make a copy')!.run(); expect(tabs()).toEqual(['Two', 'Two (2)', 'One', 'Three']); press('undo'); press('undo'); expect(tabs()).toEqual(['One', 'Two', 'Three']);
  tab(1)('Delete sheet')!.run(); expect(tabs()).toEqual(['One', 'Three']); expect(cell('#REF!')).toBeTruthy(); press('undo'); expect(tabs()).toEqual(['One', 'Two', 'Three']); $('.stab').click(); expect(cell('6')).toBeTruthy();
  el.remove(); show(sheet('Only', {})); expect(menu($('.stab'))('Delete sheet')!.off).toBe(true);
});
it('long text runs over empty cells up to the next filled one; numbers do not', () => {
  const long = 'A long line of words that needs far more room than one cell has to give';
  show(sheet('S', { A1: long, A2: long, C2: 'x', A3: '12345678901234567890', B4: long })); const run = (n: number) => el.querySelectorAll<HTMLElement>('.run')[n];
  expect(el.querySelectorAll('.run')).toHaveLength(3); expect(parseInt(run(0).style.right)).toBeLessThan(-300); expect(run(1).style.right).toBe('-96px');
});
it('hidden columns are not drawn, are stepped over, and come back', () => {
  show(sheet('S', { A1: 'a', B1: 'b', C1: 'c' })); const heads = () => [...el.querySelectorAll('.ch')].slice(0, 3).map(x => x.textContent);
  const col = (n: number) => { const h = $(`[data-col="${n}"]`); h.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 })); };
  col(1); menu($('.grid'))('Hide columns')!.run(); expect(heads()).toEqual(['A', 'C', 'D']); expect(cell('b')).toBeUndefined();
  click(0, 0); $('.grid').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); expect($('.fref').textContent).toBe('C1');
  col(2); menu($('.grid'))('Show hidden columns')!.run(); expect(heads()).toEqual(['A', 'B', 'C']);
});
it('indent steps in from the side the text stands at, and out again', () => {
  show(sheet('S', { A1: 'a', B1: 'b' })); click(0, 0); press('indent'); press('indent'); expect(cell('a')!.style.paddingLeft).toBe('22px'); press('outdent'); press('outdent'); press('outdent'); expect(cell('a')!.style.paddingLeft).toBe('');
  click(0, 1); press('right'); press('indent'); expect(cell('b')!.style.paddingRight).toBe('13px'); press('center'); expect(cell('b')!.style.paddingRight).toBe('');
});
it('today and the time go into the cell as a date and a time', () => {
  show(sheet('S', {})); click(0, 0); press('today'); const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  expect($<HTMLTextAreaElement>('.finput').value).toBe(day); expect($<HTMLSelectElement>('[data-c="fmt"]').value).toBe('date');
  click(1, 0); press('now'); expect($<HTMLTextAreaElement>('.finput').value).toMatch(/^\d\d:\d\d$/); expect($<HTMLSelectElement>('[data-c="fmt"]').value).toBe('time');
});
it('a border that two cells share is drawn once', () => {
  const e = { s: 'medium' }, s = sheet('S', { A1: 'a', B1: 'b' }); s.styles.set(key(0, 0), { bd: { r: e, l: e } }); s.styles.set(key(0, 1), { bd: { l: e } }); show(s);
  expect(cell('a')!.style.boxShadow.match(/inset/g)).toHaveLength(1); expect(cell('b')!.style.boxShadow).toContain('inset');
});
