// @vitest-environment happy-dom
/* Word files: what was not edited stays as the file had it (multilevel numbers, columns, tables with lists, column breaks,
   comments), AI apps see every paragraph, and a comparison counts what it cannot mark. */
import { describe, it, expect } from 'vitest';
import { strFromU8, strToU8, zipSync } from 'fflate';
import { safeUnzip } from '../src/formats/zip';
import { mergeDocx } from '../src/office/package';
import { docxToHtml, htmlToDocx } from '../src/office/docx-io';
import { changeOffice, wordBlocks } from '../src/office/changes';
import { redline } from '../src/office/redline';
import { fieldsAndLooksLost, keptOnSave, officeLosses } from '../src/office/losses';
import { docx, p, rel, SECT_A4 } from './office-make';

const part = (b: Uint8Array, n: string) => strFromU8(safeUnzip(b)[n] ?? new Uint8Array()), doc = (b: Uint8Array) => part(b, 'word/document.xml');
const save = (o: Uint8Array, change = (h: string) => h) => { const d = docxToHtml(o); return mergeDocx(o, htmlToDocx(change(d.html), d.page, 'x', { keep: true, bases: d.bases })); };
const f = (bytes: Uint8Array, name = 'a.docx') => ({ name, bytes });
const lvl = (i: number, fmt: string, text: string) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/></w:lvl>`;
const NUM = `<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="multilevel"/>${lvl(0, 'decimal', '%1.')}${lvl(1, 'decimal', '%1.%2')}${lvl(2, 'lowerRoman', '(%3)')}</w:abstractNum><w:num w:numId="4"><w:abstractNumId w:val="0"/></w:num>`;
const li = (t: string, l = 0, more = '') => p(t, `<w:numPr><w:ilvl w:val="${l}"/><w:numId w:val="4"/></w:numPr>${more}`);
const nums = (x: string) => [...x.matchAll(/<w:p\b(?:(?!<\/w:p>)[\s\S])*?<w:ilvl w:val="(\d)"\/><w:numId w:val="(\d+)"\/>(?:(?!<\/w:p>)[\s\S])*?<w:t[^>]*>([^<]*)/g)].map(m => `${m[1]}/${m[2]} ${m[3]}`);

describe('lists numbered 1.1', () => {
  const o = () => docx(li('Terms') + li('Fee', 1) + li('Length', 1) + li('Payment') + li('When', 1) + p('Between') + li('How', 1) + li('Late', 1) + SECT_A4, { numbering: NUM });
  it('an item edited, and one added, stay in the file’s own list; the others are Word’s own', () => {
    const x = doc(save(o(), h => h.replace('Length', 'Length now').replace('>When', '>When</li><li>Added')));
    expect(nums(x)).toEqual(['0/4 Terms', '1/4 Fee', '1/4 Length now', '0/4 Payment', '1/4 When', '1/4 Added', '1/4 How', '1/4 Late']);
    expect(x).toContain(li('Fee', 1)); expect(x).toContain(li('Late', 1)); expect(x).not.toMatch(/w:pb[a-z]="/);
  });
  it('an edit somewhere else leaves the numbered paragraphs verbatim', () => { const x = doc(save(o(), h => h.replace('Between', 'Beside'))); for (const s of [li('Fee', 1), li('How', 1), li('Late', 1)]) expect(x).toContain(s); });
  it('Write is told the levels above, and a list that goes on starts where it was', () => {
    const h = docxToHtml(o()).html; expect(h).toContain('data-lvt="%1.%n"'); expect(h).toMatch(/<ol start="2"[^>]*><li style="list-style-type:none"><ol start="2" data-lvt="%1\.%n"[^>]*>/);
  });
  it('a new Word file counts them the same way', () => {
    const d = docxToHtml(o()), n = part(htmlToDocx(d.html, d.page, 'x'), 'word/numbering.xml'); expect(n).toContain('<w:lvlText w:val="%1.%2"/>');
  });
  it('a list made another kind here is not put back', () => { const x = doc(save(docx(li('One') + li('Two') + SECT_A4, { numbering: NUM }), h => h.replace(/<ol/g, '<ul').replace(/<\/ol>/g, '</ul>'))); expect(nums(x).every(s => !s.startsWith('0/4 '))).toBe(true); });
});

describe('sections that run on (columns)', () => {
  const sect = (more: string, type = '') => `<w:sectPr>${type}<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/>${more}</w:sectPr>`;
  const run = '<w:type w:val="continuous"/>', two = '<w:cols w:num="2" w:space="720"/>';
  const o = docx(p('Title') + p('End one', sect('')) + p('Column words') + p('End two', sect(two, run)) + p('Tail') + sect('', run));
  it('stay when a word is edited, in the paragraph that ends one too', () => {
    for (const w of ['Tail', 'End two', 'End one']) { const x = doc(save(o, h => h.replace(w, `${w} x`))); expect(x).toContain(`${w} x`); expect(x.match(/<w:sectPr/g)).toHaveLength(3); expect(x).toContain(sect(two, run)); expect(x).not.toContain('w:pbs'); }
  });
});

describe('what an AI app reads and deletes', () => {
  const o = docx(p('Intro') + p('Chapter A total 100', '<w:pageBreakBefore/>') + p('Text') + SECT_A4);
  it('a paragraph that starts a page has its words, and deleting it says which they were', async () => {
    expect((await wordBlocks(f(o)))[1]).toMatchObject({ text: 'Chapter A total 100', starts: 'a new page' });
    const r = await changeOffice(f(o), [{ do: 'delete', block: 2 }]); expect(JSON.stringify(r)).toContain('Chapter A total 100');
  });
  it('deleting the words that start a section keeps the section', async () => {
    const s = docx(p('One', SECT_A4) + p('Two') + p('Three') + SECT_A4), n = (await wordBlocks(f(s))).findIndex(b => b.text === 'Two') + 1; expect(n).toBeGreaterThan(0);
    const x = doc((await changeOffice(f(s), [{ do: 'delete', block: n }])).bytes!); expect(x).not.toContain('Two'); expect(x.match(/<w:sectPr/g)).toHaveLength(2);
  });
});

it('a table with a list in it is Word’s own after an edit elsewhere', () => {
  const t = `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="dxa"/><w:jc w:val="center"/></w:tblPr><w:tblGrid><w:gridCol w:w="1500"/><w:gridCol w:w="3500"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="1500" w:type="dxa"/></w:tcPr>${li('In')}</w:tc><w:tc><w:tcPr><w:tcW w:w="3500" w:type="dxa"/></w:tcPr>${p('Cell')}</w:tc></w:tr></w:tbl>`, o = docx(p('Above') + t + p('Below') + SECT_A4, { numbering: NUM });
  expect(doc(save(o, h => h.replace('Above', 'Over')))).toContain(t);
  /* (one cell edited: its columns and the list’s numbers too) */
  const x = doc(save(o, h => h.replace('Cell', 'Cell 2'))); expect(x).toContain('<w:gridCol w:w="1500"/><w:gridCol w:w="3500"/>'); expect(nums(x)).toEqual(['0/4 In']);
});

describe('column breaks', () => {
  const o = docx('<w:p><w:r><w:t>left</w:t></w:r><w:r><w:br w:type="column"/></w:r><w:r><w:t>right</w:t></w:r></w:p>' + SECT_A4);
  it('stay in a paragraph that was edited', () => { for (const h of ['right now', 'right<br>more']) { const x = doc(save(o, s => s.replace('right', h))); expect(x).toContain('right'); expect(x.match(/<w:br w:type="column"\/>/g)).toHaveLength(1); } });
  it('are named when they are lost', () => { const z = safeUnzip(o); z['word/document.xml'] = strToU8(doc(o).replace(' w:type="column"', '')); expect(fieldsAndLooksLost(o, zipSync(z))).toEqual(['column breaks']); });
});

describe('comments', () => {
  const C = '<?xml version="1.0"?><w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:comment w:id="7" w:author="Reader" w:initials="R"><w:p><w:r><w:annotationRef/></w:r><w:r><w:t>Check this</w:t></w:r></w:p></w:comment></w:comments>';
  const o = docx(`<w:p><w:commentRangeStart w:id="7"/><w:r><w:t>Marked</w:t></w:r><w:commentRangeEnd w:id="7"/><w:r><w:commentReference w:id="7"/></w:r></w:p>${p('Other')}${SECT_A4}`, { extraRels: rel('rId8', 'comments', 'comments.xml'), extraParts: { 'word/comments.xml': C } });
  it('not touched: their part stays byte for byte, and the text still points at it', () => { for (const w of ['Other', 'Marked']) { const b = save(o, h => h.replace(w, `${w} x`)); expect(part(b, 'word/comments.xml')).toBe(C); expect(doc(b)).toContain('<w:commentReference w:id="7"/>'); } });
  it('one changed: written new', () => { const d = docxToHtml(o); d.page.comments![0].html = '<p>Done with</p>'; const b = mergeDocx(o, htmlToDocx(d.html, d.page, 'x', { keep: true, bases: d.bases })); expect(part(b, 'word/comments.xml')).toContain('Done with'); });
});

it('tracked formatting that is kept is not said to be lost', () => {
  const o = docx('<w:p><w:r><w:rPr><w:b/><w:rPrChange w:id="1" w:author="A"><w:rPr/></w:rPrChange></w:rPr><w:t>Bold now</w:t></w:r></w:p>' + SECT_A4), l = officeLosses('a.docx', o);
  expect(keptOnSave('a.docx', l, o).lost).toEqual([]); expect(doc(save(o, h => h.replace('Bold', 'Bolder')))).toContain('w:rPrChange');
});

describe('a comparison counts what it cannot mark', () => {
  const box = (v: number) => `<w:p><w:sdt><w:sdtPr><w14:checkbox xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"><w14:checked w14:val="${v}"/></w14:checkbox></w:sdtPr><w:sdtContent><w:r><w:t>${v ? '\u2612' : '\u2610'}</w:t></w:r></w:sdtContent></w:sdt><w:r><w:t xml:space="preserve"> Agreed</w:t></w:r></w:p>`;
  const fld = (s: string) => `<w:p><w:r><w:t xml:space="preserve">See </w:t></w:r><w:fldSimple w:instr=" REF ${s} "><w:r><w:t>4</w:t></w:r></w:fldSimple></w:p>`;
  const cols = (n: number) => SECT_A4.replace('</w:sectPr>', `<w:cols w:num="${n}"/></w:sectPr>`), S = SECT_A4;
  const run = (t: string, pr = '') => `<w:r>${pr && `<w:rPr>${pr}</w:rPr>`}<w:t xml:space="preserve">${t}</w:t></w:r>`;
  const del = (t: string) => `<w:p>${run('Kept ')}<w:del w:id="3" w:author="Other"><w:r><w:delText>${t}</w:delText></w:r></w:del></w:p>`;
  const ruby = (t: string) => `<w:p><w:r><w:ruby><w:rt><w:r><w:t>${t}</w:t></w:r></w:rt><w:rubyBase><w:r><w:t>base</w:t></w:r></w:rubyBase></w:ruby></w:r></w:p>`;
  const CASES: [string, string, string][] = [
    ['check boxes', box(1) + S, box(0) + S], ['page setup', p('A') + cols(1), p('A') + cols(2)], ['hidden text', `<w:p>${run('A')}${run('one', '<w:vanish/>')}</w:p>${S}`, `<w:p>${run('A')}${run('two', '<w:vanish/>')}</w:p>${S}`],
    ['formatting', p('A') + S, p('A', '<w:pBdr><w:top w:val="single" w:sz="4"/></w:pBdr>') + S], ['fields', fld('one') + S, fld('two') + S], ['phonetic guides', ruby('x') + S, ruby('y') + S],
    ['tracked changes', del('old words') + S, del('new words') + S], ['empty paragraphs', p('A') + p('B') + S, p('A') + '<w:p/>' + p('B') + S],
  ];
  for (const [what, a, b] of CASES) it(what, async () => { const r = await redline(f(docx(a)), f(docx(b))); expect(r.where).toHaveProperty(what); expect(r.left).toBeGreaterThan(0); });
  it('two copies of one file: nothing', async () => { for (const [, a] of CASES) expect(await redline(f(docx(a)), f(docx(a)))).toMatchObject({ bytes: null, marked: 0, left: 0 }); });
});
