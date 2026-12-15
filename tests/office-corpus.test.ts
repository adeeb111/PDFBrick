// @vitest-environment happy-dom
/* Part 1 of the 1.1 plan, "lose nothing": every file in tests/fixtures/office-corpus is opened, edited a little and
   saved back the way PDFBrick saves a file it opened from disk. What PDFBrick does not edit must come back exactly,
   and the package must stay whole (every relationship points at a part, every part has a content type). */
import { moveRules } from '../src/office/sheet-cf';
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8 } from 'fflate';
import { safeUnzip } from '../src/formats/zip';
import { mergeDocx, mergeXlsx, moveRef } from '../src/office/package';
import { docxToHtml, htmlToDocx, hfFileOf, HF_FILE } from '../src/office/docx-io';
import { HF_KEYS } from '../src/draw/model';
import { readXlsx, writeXlsx, key, unkey, shiftRefs, type Sheet } from '../src/office/sheet-io';

const DIR = join(__dirname, 'fixtures/office-corpus');
const files = (ext: RegExp) => readdirSync(DIR).filter(f => ext.test(f)).sort();
const load = (f: string) => new Uint8Array(readFileSync(join(DIR, f)));

/** Every relationship target inside the package exists, and every part has a content type. */
function whole(bytes: Uint8Array) {
  const z = safeUnzip(bytes), problems: string[] = [];
  const ct = strFromU8(z['[Content_Types].xml']);
  const defaults = new Set([...ct.matchAll(/<Default\b[^>]*Extension="([^"]+)"/gi)].map(m => m[1].toLowerCase()));
  const overrides = new Set([...ct.matchAll(/PartName="\/([^"]+)"/g)].map(m => m[1]));
  for (const name of Object.keys(z)) {
    if (name.endsWith('/') || name === '[Content_Types].xml') continue;
    if (!overrides.has(name) && !defaults.has(name.split('.').pop()!.toLowerCase())) problems.push(`no content type: ${name}`);
    if (!name.endsWith('.rels')) continue;
    const base = name.slice(0, name.lastIndexOf('_rels/')).split('/').filter(Boolean);
    for (const r of strFromU8(z[name]).matchAll(/<Relationship\b[^>]*\/>/g)) {
      if (/TargetMode="External"/.test(r[0])) continue;
      const target = /Target="([^"]+)"/.exec(r[0])![1];
      const parts = target.startsWith('/') ? target.slice(1).split('/') : [...base, ...target.split('/')];
      const out: string[] = []; for (const p of parts) { if (p === '..') out.pop(); else if (p !== '.') out.push(p); }
      if (!z[out.join('/')]) problems.push(`${name} points at missing ${out.join('/')}`);
    }
  }
  for (const [part] of [...ct.matchAll(/PartName="\/([^"]+)"/g)].map(m => [m[1]])) if (!z[part]) problems.push(`content type for missing ${part}`);
  return problems;
}

const same = (a: Uint8Array | undefined, b: Uint8Array | undefined) => !!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]);
const measure: string[] = [];
/* the headers and footers as read, which the app keeps as the file's own (wordBytes in office/saveas.ts) */
const unchanged = (page: ReturnType<typeof docxToHtml>['page']) => {
  const keep: Record<string, string> = {};
  for (const k of HF_KEYS) { const p = page.hf?.[k]?.part; if (p) keep['word/' + HF_FILE[k]] = p; for (const [sid, sc] of Object.entries(page.sects ?? {})) { const q = sc.hf?.[k]?.part; if (q) keep['word/' + hfFileOf(sid, k)] = q; } }
  return keep;
};

describe('Word: saving back keeps every part PDFBrick does not edit', () => {
  /* the parts Write edits: the body, its lists and styles, and the footnotes and endnotes (their separators kept) */
  const EDITED = /^(word\/document\.xml|word\/_rels\/document\.xml\.rels|word\/styles\.xml|word\/numbering\.xml|word\/(footnotes|endnotes|comments|commentsExtended)\.xml|word\/_rels\/(footnotes|endnotes|comments)\.xml\.rels|\[Content_Types\]\.xml|word\/media\/.*-pb\d+\..*)$/;
  for (const f of files(/\.docx$/)) {
    it(f, () => {
      const orig = load(f);
      const { html, page } = docxToHtml(orig);
      const edited = html.replace(/<\/p>/, ' Edited in PDFBrick.</p>');
      const merged = mergeDocx(orig, htmlToDocx(edited, page, 'x'), unchanged(page));
      const O = safeUnzip(orig), M = safeUnzip(merged);
      const kept = Object.keys(O).filter(n => !EDITED.test(n));
      const lost = kept.filter(n => !same(O[n], M[n]));
      expect(lost, `${f}: parts changed or lost`).toEqual([]);
      expect(whole(merged), f).toEqual([]);
      /* the edit is there and the file reads back */
      expect(docxToHtml(merged).html).toContain('Edited in PDFBrick.');
      /* headers and footers the original had are still referenced by the last section */
      const refs = (b: Uint8Array) => (strFromU8(safeUnzip(b)['word/document.xml']).match(/<w:(?:header|footer)Reference\b/g) ?? []).length;
      if (refs(orig)) expect(refs(merged), `${f}: header/footer references`).toBeGreaterThan(0);
      measure.push(`${f}: ${kept.length}/${kept.length} untouched parts identical`);
    });
  }
});

/** A row or column inserted (d 1) or removed (d -1) the way Sheets does it (office/sheet.ts shift). */
function shift(book: Sheet[], s: Sheet, row: boolean, at: number, d: 1 | -1) {
  const moveKey = (k: string) => { const [r, col] = unkey(k), n = row ? r : col; if (d < 0 && n === at) return null; return n >= at + (d < 0 ? 1 : 0) ? key(row ? r + d : r, row ? col : col + d) : k; };
  const fix = (f: string, home: string) => shiftRefs(f, { target: s.name, home, row, at, d, sheets: book.map(b => b.name) });
  for (const map of [s.cells, s.styles] as Map<string, unknown>[]) {
    const next = new Map<string, unknown>();
    for (const [k, v] of map) { const nk = moveKey(k); if (nk) next.set(nk, typeof v === 'string' && v.startsWith('=') ? fix(v, s.name) : v); }
    map.clear(); for (const [k, v] of next) map.set(k, v);
  }
  for (const o of book) if (o !== s) for (const [k, v] of o.cells) if (v.startsWith('=')) o.cells.set(k, fix(v, o.name));
  for (const o of book) if (o.names) for (const [n, v] of Object.entries(o.names)) o.names[n] = fix(`=${v}`, o.name).slice(1);
  if (!row) { const w = new Map<number, number>(); for (const [c, v] of s.colW) { if (d < 0 && c === at) continue; w.set(c >= at + (d < 0 ? 1 : 0) ? c + d : c, v); } s.colW = w; }
  if (s.merges?.length) s.merges = s.merges.map(m => moveRef(m, [{ row, at, d }])).filter(m => m.includes(':'));
  /* as Sheets does: rules move with their cells */
  if (s.cf) s.cf = moveRules(s.cf, row, at, d);
  if (s.valid) s.valid = moveRules(s.valid, row, at, d);
  if (s.tables) s.tables = s.tables.map(t => ({ ...t, ref: moveRef(t.ref, [{ row, at, d }]) })).filter(t => t.ref.includes(':'));
  s.moves = [...(s.moves ?? []), { row, at, d }];
}
const sheetXml = (b: Uint8Array, n = 1) => strFromU8(safeUnzip(b)[`xl/worksheets/sheet${n}.xml`]);

describe('Excel: rows and columns inserted or removed move what sits beside the cells', () => {
  it('moveRef', () => {
    const ins = [{ row: true, at: 2, d: 1 as const }], del = [{ row: true, at: 2, d: -1 as const }], col = [{ row: false, at: 0, d: 1 as const }];
    expect(moveRef('A1:D1', ins)).toBe('A1:D1');
    expect(moveRef('B3:D3', ins)).toBe('B4:D4');
    expect(moveRef('B2:B5', ins)).toBe('B2:B6');
    expect(moveRef('B3:D3', del)).toBe('');
    expect(moveRef('B2:B5', del)).toBe('B2:B4');
    expect(moveRef('$A$1', col)).toBe('$B$1');
    expect(moveRef('Z9', col)).toBe('AA9');
    expect(moveRef('A:A', col)).toBe('A:A');
  });
  it('merged cells follow an inserted row; the cells keep their XML at their new place', () => {
    const orig = load('merged-form.xlsx'), book = readXlsx(orig), before = readXlsx(orig);
    shift(book, book[0], true, 1, 1);
    const merged = mergeXlsx(orig, writeXlsx(book, 'x'), book);
    expect(whole(merged)).toEqual([]);
    const x = sheetXml(merged);
    expect(x).toContain('<mergeCell ref="A1:D1"/>');
    expect(x).toContain('<mergeCell ref="B4:D4"/>');
    const after = readXlsx(merged);
    for (const [k, v] of before[0].cells) { const [r, c] = unkey(k); expect(after[0].cells.get(key(r >= 1 ? r + 1 : r, c)), k).toBe(v); }
    /* row numbers ascend, every cell sits in the row its reference names */
    const rows = [...x.matchAll(/<row\b[^>]*\br="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)];
    expect(rows.map(r => Number(r[1]))).toEqual([...rows.map(r => Number(r[1]))].sort((a, b) => a - b));
    for (const r of rows) for (const c of r[2].matchAll(/<c\b[^>]*\br="[A-Z]+(\d+)"/g)) expect(c[1]).toBe(r[1]);
  });
  it('a removed row takes its merged cells with it', () => {
    const orig = load('merged-form.xlsx'), book = readXlsx(orig);
    shift(book, book[0], true, 2, -1);
    const merged = mergeXlsx(orig, writeXlsx(book, 'x'), book);
    const x = sheetXml(merged);
    expect(x).not.toContain('B3:D3');
    expect(x).toMatch(/<mergeCells count="1">/);
    expect(whole(merged)).toEqual([]);
  });
  it('formulas in the cells are moved once, not again when saved (tester I)', () => {
    const orig = load('budget.xlsx'), book = readXlsx(orig);
    shift(book, book[0], true, 2, 1);
    book[0].cells.set(key(0, 9), '=SUM(B2:B6)');
    const x = sheetXml(mergeXlsx(orig, writeXlsx(book, 'x'), book));
    expect(x).toContain('<f>SUM(B2:B6)</f>');
    expect(x).toMatch(/<c r="E4"[^>]*><f>SUM\(B4:D4\)<\/f>/);
    expect(x).toMatch(/<c r="B6"[^>]*><f>SUM\(B2:B5\)<\/f>/);
  });
  it('conditional formatting and validation stretch over an inserted row', () => {
    const orig = load('conditional-validation.xlsx'), book = readXlsx(orig);
    shift(book, book[0], true, 3, 1);
    const x = sheetXml(mergeXlsx(orig, writeXlsx(book, 'x'), book));
    expect(x).toContain('sqref="B2:B6"');
    expect(x).toContain('sqref="C2:C6"');
  });
  it('a note moves with its cell; a note on a removed row goes', () => {
    const orig = load('cell-comments.xlsx'), z0 = safeUnzip(orig);
    const cpart = Object.keys(z0).find(n => /^xl\/(comments\/comment\d+|comments\d*)\.xml$/.test(n))!, vpart = Object.keys(z0).find(n => /\.vml$/.test(n))!;
    const refs = [...strFromU8(z0[cpart]).matchAll(/<comment\b[^>]*\sref="([A-Z]+)(\d+)"/g)].map(m => [m[1], Number(m[2])] as const);
    const book = readXlsx(orig);
    shift(book, book[0], true, 0, 1);
    const z = safeUnzip(mergeXlsx(orig, writeXlsx(book, 'x'), book));
    const now = [...strFromU8(z[cpart]).matchAll(/<comment\b[^>]*\sref="([A-Z]+)(\d+)"/g)].map(m => [m[1], Number(m[2])] as const);
    expect(now).toEqual(refs.map(([c, r]) => [c, r + 1]));
    const rows = [...strFromU8(z[vpart]).matchAll(/<(?:[\w-]+:)?Row>(\d+)<\/(?:[\w-]+:)?Row>/g)].map(m => Number(m[1]));
    expect(rows.sort()).toEqual(refs.map(([, r]) => r).sort());
    const book2 = readXlsx(orig); shift(book2, book2[0], true, refs[0][1] - 1, -1);
    const z2 = safeUnzip(mergeXlsx(orig, writeXlsx(book2, 'x'), book2));
    expect((strFromU8(z2[cpart]).match(/<comment\b/g) ?? []).length).toBe(refs.length - 1);
    expect((strFromU8(z2[vpart]).match(/<(?:[\w-]+:)?shape\b/g) ?? []).length).toBe(refs.length - 1);
  });
  it('a table, its chart and the chart\'s picture follow an inserted row', () => {
    const orig = load('table-chart.xlsx'), book = readXlsx(orig);
    shift(book, book[0], true, 0, 1);
    const z = safeUnzip(mergeXlsx(orig, writeXlsx(book, 'x'), book));
    expect(strFromU8(z['xl/tables/table1.xml'])).toContain('ref="A2:C5"');
    const chart = strFromU8(z['xl/charts/chart1.xml']);
    for (const f of chart.matchAll(/<c:f>([^<]*)<\/c:f>/g)) expect(f[1]).not.toMatch(/\$1\b|\$1:/);
    const o = strFromU8(safeUnzip(orig)['xl/drawings/drawing1.xml']), n = strFromU8(z['xl/drawings/drawing1.xml']);
    const rowsOf = (x: string) => [...x.matchAll(/<xdr:row>(\d+)<\/xdr:row>/g)].map(m => Number(m[1]));
    expect(rowsOf(n)).toEqual(rowsOf(o).map(r => r + 1));
  });
  it('Undo of a move: no moves left saves the original', () => {
    const orig = load('merged-form.xlsx'), book = readXlsx(orig);
    book[0].moves = [];
    expect(same(mergeXlsx(orig, writeXlsx(book, 'x'), book), orig)).toBe(true);
  });
  it('a row hidden in PDFBrick is hidden in the file; a sheet hidden too', () => {
    const orig = load('two-sheets.xlsx'), book = readXlsx(orig);
    book[0].hiddenRows = [0]; book[1].hidden = true;
    const merged = mergeXlsx(orig, writeXlsx(book, 'x'), book);
    expect(sheetXml(merged)).toMatch(/<row\b[^>]*\br="1"[^>]*hidden="1"/);
    expect(strFromU8(safeUnzip(merged)['xl/workbook.xml'])).toMatch(/<sheet\b[^>]*state="hidden"/);
    const back = readXlsx(merged);
    expect(back[0].hiddenRows).toEqual([0]);
    expect(back[1].hidden).toBe(true);
  });
  it('a renamed sheet: formulas and names that point at it follow', () => {
    const orig = load('two-sheets.xlsx'), book = readXlsx(orig);
    const old = book[1].name;
    book[1].name = 'Renamed sheet';
    for (const s of book) for (const [k, v] of s.cells) if (v.startsWith('=')) s.cells.set(k, v.split(`${old}!`).join("'Renamed sheet'!"));
    const merged = mergeXlsx(orig, writeXlsx(book, 'x'), book);
    expect(whole(merged)).toEqual([]);
    const back = readXlsx(merged);
    expect(back.map(s => s.name)).toEqual(book.map(s => s.name));
    expect([...back[0].cells]).toEqual([...book[0].cells]);
  });
});

describe('Excel: unchanged saves the original, edits keep everything else', () => {
  for (const f of files(/\.xls[xm]$/)) {
    it(`${f} unchanged gives the original bytes`, () => {
      const orig = load(f), book = readXlsx(orig);
      expect(same(mergeXlsx(orig, writeXlsx(book, 'x'), book), orig)).toBe(true);
    });
    it(`${f} one edited cell`, () => {
      const orig = load(f), book = readXlsx(orig), before = readXlsx(orig);
      const s = book[0];
      /* a free cell far from the data, so nothing the file had is touched */
      s.cells.set(key(60, 10), 'PB edit');
      const merged = mergeXlsx(orig, writeXlsx(book, 'x'), book);
      expect(whole(merged), f).toEqual([]);
      const O = safeUnzip(orig), M = safeUnzip(merged);
      /* parts PDFBrick does not edit come back exactly */
      const EDITED = /^(xl\/workbook\.xml|xl\/_rels\/workbook\.xml\.rels|xl\/styles\.xml|xl\/worksheets\/sheet1\.xml|xl\/calcChain\.xml|\[Content_Types\]\.xml)$/;
      const kept = Object.keys(O).filter(n => !EDITED.test(n));
      expect(kept.filter(n => !same(O[n], M[n])), `${f}: parts changed or lost`).toEqual([]);
      expect(M['xl/calcChain.xml']).toBeUndefined();
      /* every original cell of the edited sheet keeps its exact XML */
      const cellXml = (x: string) => new Map([...x.matchAll(/<c\b[^>]*?\br="([A-Z]+\d+)"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g)].map(m => [m[1], m[0]]));
      const a = cellXml(strFromU8(O['xl/worksheets/sheet1.xml'])), b = cellXml(strFromU8(M['xl/worksheets/sheet1.xml']));
      for (const [ref, xml] of a) expect(b.get(ref), `${f} ${ref}`).toBe(xml);
      expect(b.get('K61')).toBeDefined();
      /* blocks around the cells stay */
      for (const block of ['mergeCells', 'conditionalFormatting', 'dataValidations', 'drawing', 'tableParts', 'legacyDrawing']) {
        const had = new RegExp(`<${block}\\b`).test(strFromU8(O['xl/worksheets/sheet1.xml']));
        if (had) expect(strFromU8(M['xl/worksheets/sheet1.xml']), `${f} ${block}`).toMatch(new RegExp(`<${block}\\b`));
      }
      /* it reads back with the edit, and every other value as it was */
      const after = readXlsx(merged);
      expect(after[0].cells.get(key(60, 10))).toBe('PB edit');
      after[0].cells.delete(key(60, 10));
      before.forEach((sh, i) => expect([...after[i].cells], `${f} ${sh.name}`).toEqual([...sh.cells]));
      measure.push(`${f}: ${kept.length}/${kept.length} untouched parts and ${a.size}/${a.size} cells identical`);
    });
  }
  it('a changed cell inside a shared formula group writes the whole group out', () => {
    const orig = load('shared-formulas.xlsx'), book = readXlsx(orig);
    const groupCell = [...book[0].cells].find(([, v]) => v.startsWith('='))!;
    book[0].cells.set(groupCell[0], '=1+1');
    const merged = mergeXlsx(orig, writeXlsx(book, 'x'), book);
    const sheet = strFromU8(safeUnzip(merged)['xl/worksheets/sheet1.xml']);
    expect(sheet).not.toMatch(/t="shared"/);
    expect(whole(merged)).toEqual([]);
    expect(strFromU8(safeUnzip(merged)['xl/workbook.xml'])).toMatch(/fullCalcOnLoad="1"/);
  });
  it('renaming a table header renames its column', () => {
    const orig = load('table-chart.xlsx'), book = readXlsx(orig);
    const header = [...book[0].cells].find(([k]) => k.startsWith('0,'))!;
    book[0].cells.set(header[0], 'Renamed');
    const merged = mergeXlsx(orig, writeXlsx(book, 'x'), book);
    const z = safeUnzip(merged), table = Object.keys(z).find(n => /^xl\/tables\/.*\.xml$/.test(n));
    if (table) expect(strFromU8(z[table])).toContain('name="Renamed"');
  });
  it('a sheet added and one removed keep the package whole', () => {
    const orig = load('two-sheets.xlsx'), book = readXlsx(orig);
    book.pop();
    book.push({ ...book[0], id: 'new', name: 'Added', cells: new Map([[key(0, 0), 'hi']]), styles: new Map(), colW: new Map() });
    const merged = mergeXlsx(orig, writeXlsx(book, 'x'), book);
    expect(whole(merged)).toEqual([]);
    expect(readXlsx(merged).map(s => s.name)).toEqual(book.map(s => s.name));
  });
  it('macros come back byte for byte', () => {
    const orig = load('macros.xlsm'), book = readXlsx(orig);
    book[0].cells.set(key(0, 0), 'changed');
    const merged = mergeXlsx(orig, writeXlsx(book, 'x'), book);
    expect(same(safeUnzip(merged)['xl/vbaProject.bin'], safeUnzip(orig)['xl/vbaProject.bin'])).toBe(true);
  });
  it('the measure', () => { console.log(`lose-nothing measure\n  ${measure.join('\n  ')}`); expect(measure.length).toBeGreaterThan(0); });
});
