// @vitest-environment happy-dom
// Round 2 of the 1.1 hunt, Office files: equations, slide animations, page breaks, references, pivots and number formats.
import { describe, it, expect } from 'vitest';
import { strFromU8, strToU8, zipSync } from 'fflate';
import { latexToOmml, ommlElement } from '../src/office/latex-math';
import { keptOmml, mathHtml, storeOmml } from '../src/office/omml';
import { pruneTiming } from '../src/office/pptx-timing';
import { brokenPart } from '../src/office/check-package';
import { outline } from '../src/office/convert-docs';
import { pivotGrid, type Pivot } from '../src/office/sheet-pivot';
import { ERR, formatText } from '../src/office/formula';
import { changeText } from '../src/office/sheet-clean';
import { footerFrames } from '../src/office/slide-tools';
import { docxToHtml, htmlToDocx } from '../src/office/docx-io';
import { mergeDocx } from '../src/office/package';
import { readSources } from '../src/office/sources';
import { safeUnzip } from '../src/formats/zip';
import type { Sheet } from '../src/office/sheet-io';

const shown = (tex: string) => mathHtml(ommlElement(latexToOmml(tex)!)!);

describe('equations', () => {
  it('an arrow is not the end of a bracket', () => {
    expect(shown('a \\rightarrow b')).toBe('a→b'); expect(shown('\\left( a \\rightarrow b \\right)')).toBe('(a→b)');
  });
  it('an array\'s column letters are not in its first cell', () => {
    const x = latexToOmml('\\begin{array}{c|c} a & b \\\\ 1 & 2 \\end{array}')!;
    expect([...x.matchAll(/<m:t[^>]*>([^<]*)/g)].map(m => m[1])).toEqual(['a', 'b', '1', '2']);
  });
  it('\\limits before its limits', () => {
    const x = latexToOmml('\\sum\\limits_{i=0}^n x')!;
    expect(x).toMatch(/<m:sub>.*i.*<\/m:sub><m:sup>.*n.*<\/m:sup>/); expect(x).not.toContain('>_<'); expect(x).not.toContain('limits');
  });
  it('a long one keeps its end; a \\left alone and thousands of brackets do not break it', () => {
    expect(latexToOmml(`${'x+'.repeat(1500)}z`)).toContain('>z<'); expect(latexToOmml(`${'x+'.repeat(6000)}z`)).toContain('z</m:t>');
    expect(latexToOmml('\\left( a + b')).toContain('>b<'); expect(() => latexToOmml('{'.repeat(8000))).not.toThrow();
  });
  it('a power taken away here is taken away in Word', () => {
    const stored = storeOmml(latexToOmml('x^2')!), el = document.createElement('span');
    el.innerHTML = 'x<sup>2</sup>'; expect(keptOmml(stored, el)).toContain('m:sSup');
    el.innerHTML = 'x2'; expect(keptOmml(stored, el) ?? '').not.toContain('m:sSup');
  });
});

describe('slides', () => {
  it('a movement outside any effect goes alone; the effects stay', () => {
    const eff = (id: number) => `<p:par><p:cTn id="${id}" presetClass="entr" nodeType="clickEffect"><p:childTnLst><p:set><p:cBhvr><p:tgtEl><p:spTgt spid="${id}"/></p:tgtEl></p:cBhvr></p:set></p:childTnLst></p:cTn></p:par>`;
    const x = `<p:timing><p:tnLst><p:par><p:cTn id="1" nodeType="tmRoot"><p:childTnLst>${eff(5)}<p:set><p:cBhvr><p:tgtEl><p:spTgt spid="9"/></p:tgtEl></p:cBhvr></p:set></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>`;
    const r = pruneTiming(x, new Map([[5, 1]])); expect(r.lost).toBe(1); expect(r.xml).toContain('spid="5"'); expect(r.xml).not.toContain('spid="9"');
  });
  it('the footer\'s parts stay apart on a narrow slide', () => {
    for (const w of [300, 420, 540, 960]) {
      const f = footerFrames('Words', true, 1, { w, h: 500 }, undefined, { auto: false, text: '7 Dec' });
      for (let i = 1; i < f.length; i++) expect(f[i].x, String(w)).toBeGreaterThanOrEqual(f[i - 1].x + f[i - 1].w);
    }
  });
});

describe('files', () => {
  it('a large part cut short is found', () => {
    const pkg = (sheet: string) => zipSync({ '[Content_Types].xml': strToU8('<Types><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/></Types>'), '_rels/.rels': strToU8('<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'), 'xl/workbook.xml': strToU8('<workbook/>'), 'xl/worksheets/sheet1.xml': strToU8(sheet) });
    const rows = '<row><c><v>1</v></c></row>'.repeat(400_000);
    expect(brokenPart(pkg(`<?xml version="1.0"?><worksheet>${rows}</worksheet>\n`), 'xlsx')).toBeNull();
    expect(brokenPart(pkg(`<?xml version="1.0"?><worksheet>${rows}<row><c>`), 'xlsx')).toBe('xl/worksheets/sheet1.xml');
  });
  it('headings inside a quotation are parts of the outline', () => {
    expect(outline('<blockquote><h2>Inside</h2><p>One</p></blockquote><blockquote>Said</blockquote>', 'x')).toEqual([{ title: 'Inside', points: ['One', 'Said'] }]);
  });
  it('a source of a kind not known here is not called a book', () => {
    const src = (x: string) => readSources({ 'customXml/item1.xml': strToU8(`<b:Sources xmlns:b="http://schemas.openxmlformats.org/officeDocument/2006/bibliography"><b:Source><b:Tag>A</b:Tag>${x}<b:Title>T</b:Title><b:URL>ftp://x.org/a</b:URL></b:Source></b:Sources>`) }, strFromU8)[0];
    expect(src('<b:SourceType>Patent</b:SourceType>')).toMatchObject({ kind: 'other', url: 'ftp://x.org/a' }); expect(src('<b:SourceType>Book</b:SourceType>').kind).toBe('book');
  });
});

describe('Word', () => {
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', SECT = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr>';
  const docx = (body: string) => zipSync({
    '[Content_Types].xml': strToU8('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
    '_rels/.rels': strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
    'word/document.xml': strToU8(`<w:document xmlns:w="${W}"><w:body>${body}${SECT}</w:body></w:document>`),
  });
  const save = (o: Uint8Array, change: (h: string) => string) => { const d = docxToHtml(o); return strFromU8(safeUnzip(mergeDocx(o, htmlToDocx(change(d.html), d.page, 'x', { keep: true, bases: d.bases })))['word/document.xml']); };
  const run = (s: string) => `<w:r><w:t xml:space="preserve">${s}</w:t></w:r>`, BR = '<w:r><w:br w:type="page"/></w:r>';
  it('every page break inside a paragraph starts a page, and the blocks after it stay in place', () => {
    const o = docx(`<w:p>${run('One')}${BR}${run('Two')}${BR}${run('Three')}</w:p><w:p>${run('After')}</w:p><w:p>${run('Last')}</w:p>`), h = docxToHtml(o).html;
    expect(h.match(/data-break/g)).toHaveLength(2);
    const x = save(o, q => q.replace('Last', 'End'));
    expect([...x.matchAll(/<w:t[^>]*>([^<]*)/g)].map(m => m[1])).toEqual(['One', 'Two', 'Three', 'After', 'End']);
  });
  it('a reference to a footnote\'s number stays one', () => {
    const f = '<w:fldSimple w:instr=" REF _Ref5 \\f \\h "><w:r><w:t>3</w:t></w:r></w:fldSimple>';
    const x = save(docx(`<w:p><w:bookmarkStart w:id="1" w:name="_Ref5"/>${run('Noted')}<w:bookmarkEnd w:id="1"/></w:p><w:p>${run('See ')}${f}</w:p>`), h => h.replace('See ', 'Look at '));
    expect(x).toContain('REF _Ref5 \\f \\h'); expect(x).toContain('Look at ');
  });
  it('a contents has a style for each of its levels', () => {
    const z = safeUnzip(htmlToDocx('<h1>A</h1><div data-toc="1"><p style="margin:0 0 2px 80px">Deep\t3</p></div>', { w: 595, h: 842, margin: 72 }, 'x'));
    const used = /w:val="(TOC\d)"/.exec(strFromU8(z['word/document.xml']))![1]; expect(used).toBe('TOC6'); expect(strFromU8(z['word/styles.xml'])).toContain(`w:styleId="${used}"`);
  });
});

describe('sheets', () => {
  it('an error is its own item in a pivot table', () => {
    const p = { name: 'P', ref: 'A1', rows: ['K'], cols: [], values: [{ field: 'V', fn: 'sum' }] } as unknown as Pivot;
    const g = pivotGrid(p, [['K', 'V'], ['a', 1], [ERR.na, 2], [null, 4]], { total: 'Total', blank: '(blank)' }) as unknown[][];
    expect(g.map(r => String(r[0]))).toEqual(expect.arrayContaining(['a', '#N/A', '(blank)'])); expect(g.find(r => r[0] === '(blank)')![1]).toBe(4);
  });
  it('0 and ? each hold their own place', () => {
    expect([formatText(5, '0??'), formatText(5, '??0'), formatText(5, '??0.00'), formatText(0, '?0'), formatText(1234, '?,??0')]).toEqual(['0 5', '  5', '  5.00', ' 0', '1,234']);
  });
  it('trim works after the mark for text', () => {
    const s = { name: 'S', cells: new Map([['0,0', "'  hello  you "]]), styles: new Map(), colW: new Map() } as unknown as Sheet;
    expect(changeText(s, { r1: 0, c1: 0, r2: 0, c2: 0 }, 'trim')).toBe(1); expect(s.cells.get('0,0')).toBe("'hello you");
  });
});
