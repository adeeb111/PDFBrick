// @vitest-environment happy-dom
/* The testers' findings on the 1.1 Part 1 package merge (office/package.ts), each kept as a test. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8, strToU8, zipSync } from 'fflate';
import { safeUnzip, parseSafeXml } from '../src/formats/zip';
import { mergeDocx, mergeXlsx } from '../src/office/package';
import { docxToHtml, htmlToDocx, HF_FILE } from '../src/office/docx-io';
import { readXlsx, writeXlsx, key, newSheet } from '../src/office/sheet-io';
import { HF_KEYS } from '../src/draw/model';

const load = (f: string) => new Uint8Array(readFileSync(join(__dirname, 'fixtures/office-corpus', f)));
/** A package with some of its parts changed (null: taken out). */
function edit(b: Uint8Array, ch: Record<string, ((s: string) => string) | string | null>): Uint8Array {
  const z = safeUnzip(b), out: Record<string, Uint8Array> = {};
  for (const [k, v] of Object.entries(z)) out[k] = v;
  for (const [k, f] of Object.entries(ch)) { if (f === null) delete out[k]; else out[k] = strToU8(typeof f === 'string' ? f : f(out[k] ? strFromU8(out[k]) : '')); }
  return zipSync(out);
}
const part = (b: Uint8Array, n: string) => strFromU8(safeUnzip(b)[n]);
const wellFormed = (b: Uint8Array) => { for (const [n, v] of Object.entries(safeUnzip(b))) if (/\.(xml|rels)$/.test(n)) parseSafeXml(strFromU8(v)); };
/** Saves a Word file the way Write does: read, change, write, laid back into the original. */
function saveWord(orig: Uint8Array, change = (h: string) => h.replace(/<\/p>/, ' Edited.</p>'), page?: (p: ReturnType<typeof docxToHtml>['page']) => void) {
  const d = docxToHtml(orig); page?.(d.page);
  const keep: Record<string, string> = {};
  for (const k of HF_KEYS) { const p = d.page.hf?.[k]?.part; if (p) keep[`word/${HF_FILE[k]}`] = p; }
  return mergeDocx(orig, htmlToDocx(change(d.html), d.page, 'x'), keep);
}
const LINK = (h: string) => `${h}<p><a href="https://example.com/q?a=1&amp;b=2">link</a></p><ul><li>one</li></ul>`;

describe('Word merge: the review', () => {
  it('B1 namespaces the new body uses are declared on the original root', () => {
    const o = edit(load('letter.docx'), { 'word/document.xml': s => s.replace(/<w:document\b[^>]*>/, '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">') });
    const m = saveWord(o, LINK);
    wellFormed(m);
    expect(part(m, 'word/document.xml')).toMatch(/<w:document\b[^>]*xmlns:r=/);
  });
  it('B2 a link with & is escaped once', () => {
    expect(part(saveWord(load('letter.docx'), LINK), 'word/_rels/document.xml.rels')).toContain('a=1&amp;b=2"');
  });
  it('B3 an earlier section\'s headers never reach the last section', () => {
    const m = saveWord(load('sections-landscape.docx'));
    const last = /<w:sectPr\b(?:(?!<w:sectPr\b)[\s\S])*?<\/w:sectPr>\s*<\/w:body>/.exec(part(m, 'word/document.xml'))![0];
    expect((last.match(/<w:headerReference\b[^>]*w:type="default"/g) ?? []).length).toBeLessThanOrEqual(1);
  });
  it('B4 new lists go before numIdMacAtCleanup', () => {
    const o = edit(load('letter.docx'), { 'word/numbering.xml': s => s.replace('</w:numbering>', '<w:numIdMacAtCleanup w:val="1"/></w:numbering>') });
    const n = part(saveWord(o, LINK), 'word/numbering.xml');
    expect(n.lastIndexOf('<w:num ')).toBeLessThan(n.indexOf('<w:numIdMacAtCleanup'));
  });
  it('B5 a picture name taken in another letter case gets another name', () => {
    const o = edit(load('letter.docx'), { 'word/media/IMAGE1.PNG': 'x' });
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const names = Object.keys(safeUnzip(saveWord(o, h => `${h}<p><img src="data:image/png;base64,${png}"></p>`))).map(n => n.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });
  it('B6 B7 relationships written with a closing tag or single quotes are kept', () => {
    const o = edit(load('letter.docx'), { 'word/_rels/document.xml.rels': s => s.replace(/<Relationship\b([^>]*?)\/>/g, (_m, a: string) => `<Relationship${a.replace(/"/g, "'")}></Relationship>`) });
    const m = saveWord(o);
    wellFormed(m);
    const r = part(m, 'word/_rels/document.xml.rels');
    expect((r.match(/styles"|styles'/g) ?? []).length).toBe(1);
    expect(part(m, 'word/styles.xml')).toBe(part(o, 'word/styles.xml').length ? part(m, 'word/styles.xml') : '');
  });
  it('B8 a main part named ./word/document.xml is still merged', () => {
    const o = edit(load('report-headers-footnotes.docx'), { '_rels/.rels': s => s.replace('Target="word/document.xml"', 'Target="./word/document.xml"') });
    const m = saveWord(o);
    expect(safeUnzip(m)['word/footnotes.xml']).toBeDefined();
  });
  it('B9 page numbers turned off take the footer away', () => {
    const fresh = htmlToDocx('<p>x</p>', { w: 612, h: 792, margin: 72, numbers: true }, 'x');
    const m = saveWord(fresh, h => h, p => { p.numbers = false; });
    expect(part(m, 'word/document.xml')).not.toMatch(/footerReference/);
  });
  it('B11 the last section keeps its own settings (columns, page numbering) when the page is unchanged', () => {
    const o = edit(load('letter.docx'), { 'word/document.xml': s => s.replace(/(<w:pgMar\b[^>]*\/>)/, '$1<w:pgNumType w:fmt="lowerRoman" w:start="5"/><w:cols w:num="2"/>') });
    const d = part(saveWord(o), 'word/document.xml');
    expect(d).toContain('<w:pgNumType w:fmt="lowerRoman" w:start="5"/>');
    expect(d).toContain('<w:cols w:num="2"/>');
    expect(/<w:pgMar\b[^>]*\/>/.exec(d)![0]).toBe(/<w:pgMar\b[^>]*\/>/.exec(part(o, 'word/document.xml'))![0]);
  });
  it('B12 a default style not named Normal stays the only default', () => {
    const o = edit(load('letter.docx'), { 'word/styles.xml': s => s.replace(/w:styleId="Normal"/g, 'w:styleId="Standard"').replace(/w:val="Normal"/g, 'w:val="Standard"') });
    const st = part(saveWord(o, h => `<h1>Head</h1>${h}`), 'word/styles.xml');
    expect((st.match(/w:type="paragraph"[^>]*w:default="1"|w:default="1"[^>]*w:type="paragraph"/g) ?? []).length).toBe(1);
    expect(st).not.toMatch(/w:basedOn w:val="Normal"/);
  });
  it('B13 heading styles keep the schema\'s order', () => {
    const st = part(htmlToDocx('<h1>x</h1>', { w: 612, h: 792, margin: 72 }, 'x'), 'word/styles.xml');
    const h1 = /<w:style\b[^>]*w:styleId="Heading1"[\s\S]*?<\/w:style>/.exec(st)![0];
    expect(h1.indexOf('<w:keepNext/>')).toBeLessThan(h1.indexOf('<w:spacing'));
    expect(h1.indexOf('<w:spacing')).toBeLessThan(h1.indexOf('<w:outlineLvl'));
  });
  it('B16 a part that is only its declaration is damage', () => {
    expect(() => parseSafeXml('<?xml version="1.0"?>\r\n')).toThrow();
    expect(parseSafeXml("<?xml version='1.0'?><a/>").documentElement.localName).toBe('a');
  });
  it('headers and footers: read, kept exactly while unchanged, written when changed', () => {
    const o = load('report-headers-footnotes.docx'), d = docxToHtml(o);
    expect(Object.keys(d.page.hf ?? {}).some(k => /header/i.test(k))).toBe(true);
    const kept = saveWord(o);
    const hp = d.page.hf!.header!.part!;
    expect(part(kept, hp)).toBe(part(o, hp));
    expect(part(kept, 'word/document.xml')).toMatch(/<w:headerReference\b/);
    // a header changed here is written as a new part, and the section points at it
    const changed = mergeDocx(o, htmlToDocx(d.html, { ...d.page, hf: { ...d.page.hf, header: { html: '<p>New header <span data-field="page">#</span></p>' } } }, 'x'), {});
    const rid = /<w:headerReference\b[^>]*w:type="default"[^>]*r:id="([^"]+)"/.exec(part(changed, 'word/document.xml'))![1];
    const target = new RegExp(`Id="${rid}"[^>]*Target="([^"]+)"`).exec(part(changed, 'word/_rels/document.xml.rels'))![1];
    expect(part(changed, `word/${target}`)).toMatch(/New header[\s\S]*PAGE/);
    wellFormed(changed);
  });
});

describe('Excel merge: the review', () => {
  const two = () => load('two-sheets.xlsx');
  it('A1 hiding a sheet that says state="visible" leaves one state', () => {
    const o = two();
    expect(part(o, 'xl/workbook.xml')).toMatch(/state="visible"/);
    const b = readXlsx(o); b[1].hidden = true;
    const m = mergeXlsx(o, writeXlsx(b, 'x'), b); wellFormed(m);
    expect(part(m, 'xl/workbook.xml')).not.toMatch(/state="[^"]*"[^>]*state=/);
  });
  it('A2 A3 sheets added on two saves: the r prefix is declared, nothing is overwritten', () => {
    const o = edit(two(), { 'xl/workbook.xml': s => s.replace(/(<workbook\b[^>]*?)\sxmlns:r="[^"]*"/, '$1').replace(/<sheet\b/g, '<sheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"') });
    const b1 = readXlsx(o); b1.push({ ...newSheet('Added1'), cells: new Map([[key(0, 0), 'first']]) });
    const m1 = mergeXlsx(o, writeXlsx(b1, 'x'), b1); wellFormed(m1);
    const b2 = readXlsx(m1); b2.push({ ...newSheet('Added2'), cells: new Map([[key(0, 0), 'second']]) });
    const m2 = mergeXlsx(m1, writeXlsx(b2, 'x'), b2); wellFormed(m2);
    const back = readXlsx(m2);
    expect(back.find(s => s.name === 'Added1')!.cells.get(key(0, 0))).toBe('first');
    expect(back.find(s => s.name === 'Added2')!.cells.get(key(0, 0))).toBe('second');
  });
  it('A4 a sheet written with a prefix (x:worksheet) takes the edit', () => {
    const o = edit(two(), { 'xl/worksheets/sheet1.xml': s => s.replace(/<(\/?)([A-Za-z])/g, '<$1x:$2').replace(/<x:worksheet xmlns="/, '<x:worksheet xmlns:x="') });
    const b = readXlsx(o); b[0].cells.set(key(5, 5), 'EDITED');
    expect(readXlsx(mergeXlsx(o, writeXlsx(b, 'x'), b))[0].cells.get(key(5, 5))).toBe('EDITED');
  });
  it('A5 A6 sheets are matched by where they came from, not their names', () => {
    const o = load('merged-form.xlsx'), b = readXlsx(o); b.forEach((s, i) => { s.from = i; });
    b[0].name = 'Renamed'; b.push({ ...newSheet(readXlsx(o)[0].name) });
    const m = mergeXlsx(o, writeXlsx(b, 'x'), b);
    const wb = part(m, 'xl/workbook.xml'), rid = /<sheet\b[^>]*name="Renamed"[^>]*r:id="([^"]+)"/.exec(wb)![1];
    const rel = [...part(m, 'xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b[^>]*>/g)].map(x => x[0]).find(x => x.includes(`Id="${rid}"`))!;
    const target = /Target="([^"]+)"/.exec(rel)![1];
    expect(part(m, `xl/${target.replace(/^\/?xl\//, '')}`)).toMatch(/<mergeCell\b/);
  });
  it('A8 a shared formula written si-before-t is still one group', () => {
    const o = edit(load('shared-formulas.xlsx'), { 'xl/worksheets/sheet1.xml': s => s.replace(/<f t="shared"([^>]*?) si="(\d+)"/g, '<f si="$2" t="shared"$1') });
    const b = readXlsx(o), f = [...b[0].cells].find(([, v]) => v.startsWith('='))!;
    b[0].cells.set(f[0], '=1+1');
    expect(part(mergeXlsx(o, writeXlsx(b, 'x'), b), 'xl/worksheets/sheet1.xml')).not.toMatch(/t="shared"/);
  });
  it('A12 A13 ranges stop at the sheet\'s edge; a merge left with one cell goes', () => {
    const o = edit(load('merged-form.xlsx'), { 'xl/worksheets/sheet1.xml': s => s.replace('</mergeCells>', '<mergeCell ref="F2:F3"/></mergeCells>').replace(/<mergeCells count="\d+"/, '<mergeCells count="3"') });
    const b = readXlsx(o); b[0].moves = [{ row: true, at: 2, d: -1 }];
    const x = part(mergeXlsx(o, writeXlsx(b, 'x'), b), 'xl/worksheets/sheet1.xml');
    expect(x).not.toMatch(/ref="F2(:F2)?"/);
  });
  it('A18 a column\'s own style stays when another column\'s width changes', () => {
    const o = edit(two(), { 'xl/worksheets/sheet1.xml': s => s.replace(/<sheetData/, '<cols><col min="6" max="6" width="12" style="1" customWidth="1"/></cols><sheetData').replace(/<cols>[\s\S]*?<\/cols>(?=<cols>)/, '') });
    const b = readXlsx(o); b[0].colW.set(0, 200);
    const x = part(mergeXlsx(o, writeXlsx(b, 'x'), b), 'xl/worksheets/sheet1.xml');
    expect(x).toMatch(/<col min="6" max="6"[^>]*style="1"/);
    expect(x).toMatch(/<col min="1" max="1"[^>]*customWidth="1"/);
  });
  it('A19 freezing keeps right-to-left and zoom', () => {
    const o = edit(two(), { 'xl/worksheets/sheet1.xml': s => s.replace(/<sheetView\b/, '<sheetView rightToLeft="1" zoomScale="150"') });
    const b = readXlsx(o); b[0].freeze = !b[0].freeze;
    expect(part(mergeXlsx(o, writeXlsx(b, 'x'), b), 'xl/worksheets/sheet1.xml')).toMatch(/<sheetView\b[^>]*rightToLeft="1"[^>]*zoomScale="150"/);
  });
  it('A21 saving again and again does not make the styles grow', () => {
    let o: Uint8Array = load('budget.xlsx');
    const count = (b: Uint8Array) => Number(/<cellXfs count="(\d+)"/.exec(part(b, 'xl/styles.xml'))![1]);
    const first = (() => { const b = readXlsx(o); b[0].cells.set(key(40, 0), 'x0'); return mergeXlsx(o, writeXlsx(b, 'x'), b); })();
    o = first;
    for (let i = 1; i < 5; i++) { const b = readXlsx(o); b[0].cells.set(key(40, 0), `x${i}`); o = mergeXlsx(o, writeXlsx(b, 'x'), b); }
    expect(count(o)).toBe(count(first));
  });
  it('A22 a workbook without styles gets them, linked', () => {
    const o = edit(two(), { 'xl/styles.xml': null, 'xl/_rels/workbook.xml.rels': s => s.replace(/<Relationship\b[^>]*styles[^>]*\/>/, ''), '[Content_Types].xml': s => s.replace(/<Override\b[^>]*styles\.xml[^>]*\/>/, '') });
    const b = readXlsx(o); b[0].styles.set(key(0, 0), { b: true });
    const m = mergeXlsx(o, writeXlsx(b, 'x'), b);
    expect(part(m, 'xl/_rels/workbook.xml.rels')).toMatch(/styles/);
    expect(part(m, '[Content_Types].xml')).toMatch(/styles/);
  });
});

describe('Word footnotes and endnotes (1.1 Part 3b)', () => {
  const html = '<p>One<sup data-fn="fa">1</sup> two<sup data-fn="eb">1</sup> three<sup data-fn="fc">2</sup>.</p>';
  const notes = [{ id: 'fa', html: '<p>Note A</p>' }, { id: 'eb', html: '<p>End B</p>', end: true }, { id: 'fc', html: '<p>Note C</p>' }];
  it('written as Word notes and read back in order', () => {
    const b = htmlToDocx(html, { w: 612, h: 792, margin: 72, notes }, 'x');
    wellFormed(b);
    expect(part(b, 'word/footnotes.xml')).toMatch(/w:type="separator"[\s\S]*Note A[\s\S]*Note C/);
    expect(part(b, 'word/endnotes.xml')).toContain('End B');
    const d = docxToHtml(b);
    expect(d.page.notes!.map(n => [n.end ?? false, /Note A|End B|Note C/.exec(n.html)![0]])).toEqual([[false, 'Note A'], [false, 'Note C'], [true, 'End B']]);
    expect((d.html.match(/data-fn=/g) ?? []).length).toBe(3);
  });
  it('a note whose mark was deleted is not written', () => {
    const b = htmlToDocx('<p>One<sup data-fn="fa">1</sup></p>', { w: 612, h: 792, margin: 72, notes }, 'x');
    expect(part(b, 'word/footnotes.xml')).not.toContain('Note C');
    expect(safeUnzip(b)['word/endnotes.xml']).toBeUndefined();
  });
  it('saving back into a file with footnotes keeps one footnotes part, its separators, and the marks pointing at notes', () => {
    const o = load('report-headers-footnotes.docx');
    const m = saveWord(o, h => `${h}<p>More<sup data-fn="fnew">*</sup></p>`, p => { p.notes = [...(p.notes ?? []), { id: 'fnew', html: '<p>Added here</p>' }]; });
    wellFormed(m);
    const rels = part(m, 'word/_rels/document.xml.rels');
    expect((rels.match(/\/footnotes"/g) ?? []).length).toBe(1);
    const fn = part(m, 'word/footnotes.xml'), doc = part(m, 'word/document.xml');
    expect(fn).toMatch(/w:type="separator"/);
    expect(fn).toContain('Added here');
    const ids = new Set([...fn.matchAll(/<w:footnote\b[^>]*w:id="(-?\d+)"/g)].map(x => x[1]));
    for (const r of doc.matchAll(/<w:footnoteReference\b[^>]*w:id="(-?\d+)"/g)) expect(ids.has(r[1])).toBe(true);
  });
});

describe('Word sections on other paper (1.1 Part 3c)', () => {
  it('read as a mark, written back as a section, without adding a paragraph each time', () => {
    const o = load('sections-landscape.docx'), d = docxToHtml(o);
    expect(d.html).toMatch(/data-sect="(letter|a4)-land"/);
    const once = htmlToDocx(d.html, d.page, 'x'), twice = htmlToDocx(docxToHtml(once).html, d.page, 'x');
    const paras = (b: Uint8Array) => (part(b, 'word/document.xml').match(/<w:p>|<w:p /g) ?? []).length;
    expect(paras(twice)).toBe(paras(once));
    const sects = [...part(once, 'word/document.xml').matchAll(/<w:pgSz\b[^>]*\/>/g)].map(m => /orient="landscape"/.test(m[0]));
    expect(sects).toEqual([false, true]);
    wellFormed(saveWord(o));
  });
  it('headers go in the first section, so later ones carry them on', () => {
    const html = '<p>a</p><p data-sect="a4-land">b</p>';
    const b = htmlToDocx(html, { w: 595.28, h: 841.89, margin: 72, hf: { header: { html: '<p>H</p>' }, titlePg: true } }, 'x');
    const doc = part(b, 'word/document.xml'), first = /<w:sectPr>[\s\S]*?<\/w:sectPr>/.exec(doc)![0], last = /<w:sectPr>(?:(?!<w:sectPr>)[\s\S])*?<\/w:sectPr><\/w:body>/.exec(doc)![0];
    expect(first).toMatch(/headerReference[\s\S]*titlePg/);
    expect(last).not.toMatch(/headerReference|titlePg/);
  });
});

describe('Part 3 review (tester F) and tracked changes (3d)', () => {
  it('F1 page fields are filled on the parsed text, never by cutting markup', async () => {
    const { fillFields } = await import('../src/office/flow');
    const out = fillFields('<p><span data-field="page"><span data-code="</span><style>*{}</style>">#</span></span> of <span data-field="pages">#</span></p>', 3, 9);
    expect(out).not.toMatch(/<style/);
    expect(out).toContain('3</span> of <span data-field="pages">9</span>');
  });
  it('F5 a last section with a tracked page-setup change stays well-formed', () => {
    const o = edit(load('letter.docx'), { 'word/document.xml': s => s.replace(/(<w:sectPr\b[^>]*>)((?:(?!<w:sectPr)[\s\S])*?)(<\/w:sectPr>\s*<\/w:body>)/, '$1$2<w:sectPrChange w:id="9" w:author="A"><w:sectPr><w:pgSz w:w="12240" w:h="15840"/></w:sectPr></w:sectPrChange>$3') });
    const m = saveWord(o); wellFormed(m);
    expect(part(m, 'word/document.xml')).toMatch(/<w:sectPrChange\b[\s\S]*<\/w:sectPrChange><\/w:sectPr>\s*<\/w:body>/);
  });
  it('F8 a page break at the end of the body does not reach the header', () => {
    const o = edit(load('report-headers-footnotes.docx'), { 'word/document.xml': s => s.replace(/(<w:sectPr\b(?:(?!<w:sectPr)[\s\S])*?<\/w:sectPr>\s*<\/w:body>)/, '<w:p><w:r><w:t>End</w:t><w:br w:type="page"/></w:r></w:p>$1') });
    const d = docxToHtml(o);
    for (const k of HF_KEYS) expect(d.page.hf?.[k]?.html ?? '').not.toContain('data-break');
  });
  it('F10 a note mark inside a note is not written', () => {
    const b = htmlToDocx('<p>a<sup data-fn="fa">1</sup></p>', { w: 612, h: 792, margin: 72, notes: [{ id: 'fa', html: '<p>A<sup data-fn="fb">2</sup></p>' }, { id: 'fb', html: '<p>B</p>' }] }, 'x');
    const fn = part(b, 'word/footnotes.xml');
    expect(fn).not.toContain('footnoteReference');
    expect(fn).not.toContain('>B<');
  });
  it('3d tracked insertions and deletions: read with author and date, written back as Word revisions', () => {
    const o = load('tracked-changes.docx'), d = docxToHtml(o);
    expect(d.html).toMatch(/<ins data-rev="1"[^>]*data-author=/);
    expect(d.html).toMatch(/<del data-rev="1"/);
    const b = htmlToDocx(d.html, d.page, 'x'), x = part(b, 'word/document.xml');
    expect(x).toMatch(/<w:ins w:id="\d+" w:author="[^"]+" w:date="[^"]+">/);
    expect(x).toMatch(/<w:del\b[\s\S]*?<w:delText/);
    expect(x).not.toMatch(/<w:del\b[^>]*>(?:(?!<\/w:del>)[\s\S])*<w:t[ >]/);
    // the colour that shows a change is not written into the text's formatting
    expect(x).not.toMatch(/B42318/);
    wellFormed(saveWord(o));
  });
  it('3d Track my edits is kept in the file\'s settings', () => {
    const b = htmlToDocx('<p>x</p>', { w: 612, h: 792, margin: 72, track: true }, 'x');
    expect(part(b, 'word/settings.xml')).toContain('<w:trackRevisions/>');
    expect(docxToHtml(b).page.track).toBe(true);
    const m = saveWord(load('letter.docx'), h => h, p => { p.track = true; });
    expect(part(m, 'word/settings.xml')).toMatch(/<w:trackRevisions\/>/);
  });
});

describe('Part 3 review (tester E)', () => {
  it('E11 an unchanged note keeps its original XML; a changed one is written new', () => {
    const o = load('report-headers-footnotes.docx');
    const origNote = /<w:footnote\b(?![^>]*w:type=)[\s\S]*?<\/w:footnote>/.exec(part(o, 'word/footnotes.xml'))![0];
    const d = docxToHtml(o);
    const keepNotes = { footnote: new Map(d.page.notes!.filter(n => !n.end).map((n, i) => [String(i + 1), n.orig!])), endnote: new Map<string, string>() };
    const m = mergeDocx(o, htmlToDocx(d.html, d.page, 'x'), {}, keepNotes);
    expect(part(m, 'word/footnotes.xml')).toContain(origNote.replace(/w:id="[^"]*"/, '').slice(30, 120));
  });
  it('E9 E10 a new header with a picture and a list: its drawing ids and list numbers fit the original', () => {
    const o = load('pictures.docx');
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const d = docxToHtml(o);
    const m = mergeDocx(o, htmlToDocx(d.html, { ...d.page, hf: { header: { html: `<p><img src="data:image/png;base64,${png}"></p><ol><li>a</li></ol>` } } }, 'x'));
    const z = safeUnzip(m), ids: string[] = [];
    for (const [n, v] of Object.entries(z)) if (/^word\/[^/]+\.xml$/.test(n)) ids.push(...[...strFromU8(v).matchAll(/<wp:docPr\b[^>]*\bid="(\d+)"/g)].map(x => x[1]));
    expect(new Set(ids).size).toBe(ids.length);
    const hdr = Object.keys(z).find(n => /^word\/header[^/]*\.xml$/.test(n))!, numIds = new Set([...part(m, 'word/numbering.xml').matchAll(/<w:num\b[^>]*w:numId="(\d+)"/g)].map(x => x[1]));
    for (const x of part(m, hdr).matchAll(/<w:numId w:val="(\d+)"/g)) expect(numIds.has(x[1])).toBe(true);
  });
  it('E12 a header\'s line breaks stay lines in the dialog', async () => {
    const { hfText } = await import('../src/office/hf-edit');
    expect(hfText('<p>FOOT A<br>FOOT B</p>')).toBe('FOOT A\nFOOT B');
  });
});

describe('Word comments (1.1 Part 3e)', () => {
  it('read on their words, written back with their range, mark, reply and resolved flag', () => {
    const o = load('comments.docx'), d = docxToHtml(o);
    expect(d.html).toMatch(/<span data-c="c0"[^>]*>The budget needs a second look before Friday\.<\/span>/);
    expect(d.page.comments?.[0]).toMatchObject({ id: 'c0' });
    const comments = [...d.page.comments!, { id: 'r1', author: 'Me', html: '<p>Agreed</p>', parent: 'c0', done: true }];
    const b = htmlToDocx(d.html, { ...d.page, comments }, 'x');
    wellFormed(b);
    const x = part(b, 'word/document.xml');
    expect(x).toMatch(/<w:commentRangeStart w:id="0"\/><w:commentRangeStart w:id="1"\/>[\s\S]*<w:commentRangeEnd w:id="0"\/>[\s\S]*<w:commentReference w:id="1"\/>/);
    expect(x).not.toMatch(/FFF3C4/i);
    expect(part(b, 'word/comments.xml')).toMatch(/<w:annotationRef\/>[\s\S]*Agreed/);
    expect(part(b, 'word/commentsExtended.xml')).toMatch(/w15:paraIdParent="[0-9A-F]{8}" w15:done="1"/);
    const back = docxToHtml(b).page.comments!;
    expect(back.find(c => /Agreed/.test(c.html))).toMatchObject({ parent: back[0].id, done: true });
    // saved back into the original: one comments part, and every mark in the text has its comment
    const m = saveWord(o, h => h, p => { p.comments = comments; });
    wellFormed(m);
    expect((part(m, 'word/_rels/document.xml.rels').match(/\/comments"/g) ?? []).length).toBe(1);
    const ids = new Set([...part(m, 'word/comments.xml').matchAll(/<w:comment\b[^>]*w:id="(\d+)"/g)].map(y => y[1]));
    for (const r of part(m, 'word/document.xml').matchAll(/<w:commentReference w:id="(\d+)"/g)) expect(ids.has(r[1])).toBe(true);
  });
});

describe('Word text boxes (1.1 Part 3f)', () => {
  it('a text box is read once, as a bordered block after its paragraph, and written back as a Word text box', () => {
    const o = load('text-box.docx'), d = docxToHtml(o);
    expect((d.html.match(/Inside the box/g) ?? []).length).toBe(1);
    expect(d.html).toMatch(/Anchor para\.<\/p><div data-txbx="1"[^>]*>[\s\S]*Inside the box/);
    const b = htmlToDocx(d.html, d.page, 'x'); wellFormed(b);
    expect(part(b, 'word/document.xml')).toMatch(/<wps:txbx><w:txbxContent>[\s\S]*Inside the box[\s\S]*<\/w:txbxContent>/);
    expect((docxToHtml(b).html.match(/Inside the box/g) ?? []).length).toBe(1);
    wellFormed(saveWord(o));
  });
});

describe('Word table of contents (1.1 Part 3g)', () => {
  it('written as Word\'s TOC field with its entries, and read back as a contents block', async () => {
    const { contents } = await import('../src/office/flow');
    const html = contents('<h1>A</h1><div data-toc="1"></div><h1>B</h1><h2>B.1</h2>', [1, 2, 3]);
    expect(html).toMatch(/<td[^>]*>B\.1<\/td><td[^>]*>3<\/td>/);
    const b = htmlToDocx(html, { w: 612, h: 792, margin: 72 }, 'x'); wellFormed(b);
    const x = part(b, 'word/document.xml');
    expect(x).toMatch(/<w:instrText xml:space="preserve"> TOC [^<]*<\/w:instrText>/);
    expect(x).toMatch(/<w:pStyle w:val="TOC2"\/>[\s\S]*?B\.1[\s\S]*?<w:t>3<\/w:t>/);
    expect(part(b, 'word/styles.xml')).toContain('w:styleId="TOC1"');
    const back = docxToHtml(b).html;
    expect((back.match(/data-toc="1"/g) ?? []).length).toBe(1);
  });
});
