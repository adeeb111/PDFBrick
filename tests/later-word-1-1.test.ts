// @vitest-environment happy-dom
/* Gaps left from the 1.1 hunt in Write and Word files: equations edited, content controls, fields, headers with pictures,
   long footnotes, numbers as pages show them, tracked formatting, notes in text blocks. */
import { describe, it, expect, vi } from 'vitest';
import { strFromU8 } from 'fflate';
import type { DPage, HFSet } from '../src/draw/model';
import type { Prim } from '../src/draw/display';

/* a stand-in for the browser's layout: each piece of text between | a line 12 points high, in order */
const L = vi.hoisted(() => ({ last: [] as { frames: Map<string, unknown[]>; pageArt?: Map<number, unknown[]> }[] }));
vi.mock('../src/text/layout', async orig => ({
  ...(await orig<typeof import('../src/text/layout')>()),
  layoutPages: async (pages: Map<number, DPage>) => {
    const frames = new Map<string, unknown[]>();
    for (const p of pages.values()) for (const f of p.frames) {
      const prims: unknown[] = [], d = new DOMParser().parseFromString(`<body>${f.html}</body>`, 'text/html');
      let y = f.y, k = 0;
      const mark = (id: string) => prims.push({ t: 'rect', id, x: f.x, y: y + 8, w: 0, h: 0, r: 0, stroke: '#FFFFFF', fill: null, sw: 0 });
      for (const b of d.body.children) {
        b.querySelectorAll('[data-field]').forEach(() => mark(`__pf:${k++}`));
        b.querySelectorAll<HTMLElement>('sup[data-fn]').forEach(s => mark(`__fn:${s.dataset.fn}`));
        (b.textContent ?? '').split('|').forEach((s, i) => { y += 12; prims.push({ t: 'run', id: f.id, x: f.x, y, s, size: 10, color: '#000000', font: 'x', ...(/^H\d$/.test(b.tagName) && !i ? { outline: { level: 1, title: s } } : {}) }); });
      }
      frames.set(f.id, prims);
    }
    const out = { frames, fonts: new Map() }; L.last.push(out); return out;
  },
}));

import { safeUnzip, parseSafeXml } from '../src/formats/zip';
import { mergeDocx } from '../src/office/package';
import { docxToHtml, htmlToDocx } from '../src/office/docx-io';
import { bodyFields, contents, documentOp, paginate } from '../src/office/flow';
import { relined } from '../src/office/hf-edit';
import { around } from '../src/office/docx-keep';
import { replaceInHtml, replaceInPage } from '../src/text/replace';
import { blockFor } from '../src/office/write-nav';
import { decide } from '../src/office/track';
import { docx, p, png1, rel, rels, SECT_A4, W_NS, XMLH } from './office-make';

const part = (b: Uint8Array, n = 'word/document.xml') => strFromU8(safeUnzip(b)[n]);
const save = (o: Uint8Array, change = (h: string) => h, more?: Parameters<typeof mergeDocx>[4]) => { const d = docxToHtml(o), x = mergeDocx(o, htmlToDocx(change(d.html), d.page, 'x', { keep: true, bases: d.bases }), {}, undefined, more); parseSafeXml(part(x)); return x; };
const A4 = { w: 595.28, h: 841.89, margin: 72 };

describe('equations', () => {
  const M = 'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"';
  const r = (s: string) => `<m:r><m:t>${s}</m:t></m:r>`;
  const eq = `<w:p><m:oMathPara ${M}><m:oMath>${r('y = ')}<m:f><m:num>${r('a')}</m:num><m:den><m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>${r('x+1')}</m:e></m:rad></m:den></m:f><m:sSup><m:e>${r('z')}</m:e><m:sup>${r('2')}</m:sup></m:sSup></m:oMath></m:oMathPara></w:p>`;
  const edit = (f: (h: string) => string) => part(save(docx(eq + SECT_A4), f));
  it('letters changed in two places keep the fraction, the root and the line of its own', () => {
    const x = edit(h => h.replace('x+1', 'x+12').replace('>z<', '>zw<').replace('z<sup>', 'zw<sup>'));
    expect(x).toMatch(/<m:oMathPara[^>]*>/);
    expect(x).toContain('<m:rad>'); expect(x).toContain('<m:t>x+12</m:t>'); expect(x).toContain('<m:t>zw</m:t>'); expect(x).toContain('<m:t>2</m:t>');
    expect(x).toContain('<m:t>y = </m:t>');
  });
  it('a root sign taken out is written from what is shown, still on a line of its own', () => {
    const x = edit(h => h.replace('√', ''));
    expect(x).not.toContain('<m:rad>'); expect(x).toMatch(/<m:oMathPara><m:oMath>/);
  });
});

describe('content controls', () => {
  const sdt = (pr: string, c: string) => `<w:sdt><w:sdtPr>${pr}</w:sdtPr><w:sdtContent>${c}</w:sdtContent></w:sdt>`;
  it('a second paragraph in a one-line field keeps the field, its title and its hint', () => {
    const x = around(p('a') + p('b'), sdt('<w:alias w:val="Name"/><w:placeholder><w:docPart w:val="D"/></w:placeholder><w:showingPlcHdr/><w:text/>', p('a')));
    expect(x).toContain('<w:alias w:val="Name"/>'); expect(x).toContain('<w:docPart w:val="D"/>');
    expect(x).not.toContain('<w:text/>'); expect(x).not.toContain('showingPlcHdr');
  });
  it('one holding controls of its own keeps its wrapper; a repeating section its items', () => {
    expect(around(p('a!'), sdt('<w:tag w:val="T"/>', sdt('<w:text/>', p('a'))))).toContain('<w:tag w:val="T"/>');
    const item = (t: string) => sdt(`<w:tag w:val="${t}"/><w15:repeatingSectionItem/>`, p(t)), rep = sdt('<w15:repeatingSection/>', item('one') + item('two'));
    const two = around(p('one!') + p('two'), rep);
    expect(two.match(/repeatingSectionItem/g)).toHaveLength(2); expect(two).toContain(p('one!'));
    const three = around(p('1') + p('2') + p('3'), rep);
    expect(three.match(/repeatingSectionItem/g)).toHaveLength(1); expect(three).toContain(p('3'));
  });
  it('custom XML round paragraphs stays', () => {
    const body = `<w:customXml w:uri="u" w:element="order"><w:customXmlPr/>${p('One')}${p('Two')}</w:customXml>${p('Last')}${SECT_A4}`;
    expect(part(save(docx(body)))).toContain(`<w:customXml w:uri="u" w:element="order"><w:customXmlPr/>${p('One')}`);
    const x = part(save(docx(body), h => h.replace('Two', 'Two!')));
    expect(x).toMatch(/<w:customXml w:uri="u" w:element="order">[\s\S]*Two![\s\S]*<\/w:customXml>/);
  });
});

describe('fields', () => {
  const fld = (instr: string, shown: string) => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${instr} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>${shown}</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`;
  const mark = '<w:p><w:bookmarkStart w:id="1" w:name="_Ref5"/><w:r><w:t>Figure 1</w:t></w:r><w:bookmarkEnd w:id="1"/></w:p>';
  it('a reference to a figure or a paragraph number stays a field in a paragraph changed here', () => {
    const o = docx(`${mark}<w:p><w:r><w:t xml:space="preserve">See </w:t></w:r>${fld('REF _Ref5 \\h', 'Figure 1')}${fld('REF _Ref5 \\r \\h', '3')}</w:p>${SECT_A4}`);
    const x = part(save(o, h => h.replace('See ', 'Look at ')));
    expect(x).toContain('Look at '); expect(x).toContain(' REF _Ref5 \\h '); expect(x).toContain(' REF _Ref5 \\r \\h ');
    /* its bookmark deleted here: the words alone, so Word shows no error */
    expect(part(save(o, h => h.replace(/<p[^>]*>Figure 1<\/p>/, '').replace('See ', 'Look at ')))).not.toContain('REF _Ref5');
  });
  it('a citation with quoted settings stays one, and "pages in this section" is not the whole document\'s', () => {
    const o = docx(`<w:p><w:r><w:t>By</w:t></w:r>${fld('CITATION Smi20 \\f "see " \\l 1033', '(see Smith)')}${fld('SECTIONPAGES', '4')}</w:p>${SECT_A4}`), x = part(save(o, h => h.replace('By', 'From')));
    expect(x.replace(/&quot;/g, '"')).toContain('CITATION Smi20 \\f "see " \\l 1033'); expect(x).toContain(' SECTIONPAGES ');
  });
  it('a contents keeps its own levels, and its lines go to their headings', () => {
    const toc = `<w:p><w:pPr><w:pStyle w:val="TOC1"/></w:pPr>${fld('TOC \\o "1-5" \\h \\t "Box,2"', 'x')}</w:p>`;
    const o = docx(`${toc}<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:bookmarkStart w:id="1" w:name="_Toc77"/><w:r><w:t>One</w:t></w:r><w:bookmarkEnd w:id="1"/></w:p>${SECT_A4}`, { styles: '<w:style w:type="paragraph" w:styleId="TOC1"><w:name w:val="toc 1"/></w:style>' });
    const x = part(save(o, h => contents(h, ['iv'])));
    expect(x).toContain('TOC \\o &quot;1-5&quot; \\h \\t &quot;Box,2&quot;');
    expect(x).toMatch(/<w:hyperlink w:anchor="_Toc77"[^>]*>(?:(?!<\/w:hyperlink>)[\s\S])*<w:t>iv<\/w:t>/);
  });
  /* a contents as Word writes it: its field begins in the first line and ends in a paragraph of its own */
  const TOC_STYLES = { styles: ['toc 1', 'toc 2'].map((n, i) => `<w:style w:type="paragraph" w:styleId="TOC${i + 1}"><w:name w:val="${n}"/></w:style>`).join('') };
  const run = (x: string) => `<w:r>${x}</w:r>`, ch = (k: string) => run(`<w:fldChar w:fldCharType="${k}"/>`), code = (x: string) => run(`<w:instrText xml:space="preserve"> ${x} </w:instrText>`);
  const line = (words: string, n: number, lead = '') => `<w:p><w:pPr><w:pStyle w:val="TOC1"/></w:pPr>${lead}${run(`<w:rPr><w:b/></w:rPr><w:t>${words}</w:t>`)}${run('<w:tab/>')}${ch('begin')}${code(`PAGEREF _Toc${n} \\h`)}${ch('separate')}${run(`<w:t>${n}</w:t>`)}${ch('end')}</w:p>`;
  const field = (instr: string, lines: [string, number][]) => lines.map(([w, n], i) => line(w, n, i ? '' : `${ch('begin')}${code(instr)}${ch('separate')}`)).join('') + `<w:p>${ch('end')}</w:p>`;
  const head = (w: string, n: number) => `<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:bookmarkStart w:id="${n}" w:name="_Toc${n}"/><w:r><w:t>${w}</w:t></w:r><w:bookmarkEnd w:id="${n}"/></w:p>`;
  it('a contents whose headings were not changed stays as Word wrote it, with the pages it has now', () => {
    const toc = field('TOC \\o "1-1" \\h', [['1. One', 3], ['2. Two', 4]]), o = docx(`${toc}${head('One', 3)}${p('Text here')}${head('Two', 4)}${SECT_A4}`, TOC_STYLES);
    const x = part(save(o, h => contents(h.replace('Text here', 'Text there'), [3, 9])));
    expect(x).toContain('Text there'); expect(x).toContain(toc.replace('<w:t>4</w:t>', '<w:t>9</w:t>'));
    /* a heading changed: the contents is made again with it */
    const y = part(save(o, h => contents(h.replace(/(<h1\b(?:(?!<\/h1>)[\s\S])*)Two/, '$1Three'), [3, 9])));
    expect(y.match(/Three/g)).toHaveLength(2); expect(y).not.toContain('Two'); expect(y.match(/instrText[^>]*>\s*TOC/g)).toHaveLength(1);
  });
  it('a list of figures is not a contents of the headings, and stays Word\'s own', () => {
    const list = field('TOC \\h \\z \\c "Figure"', [['Figure 1 A chart', 5], ['Figure 2 A map', 6]]), o = docx(`${list}${head('One', 3)}${p('Text here')}${SECT_A4}`, TOC_STYLES);
    const x = part(save(o, h => { expect(h).not.toContain('data-toc'); return contents(h.replace('Text here', 'Text there'), [3]); }));
    expect(x).toContain('Text there'); expect(x).toContain(list);
  });
  it('a contents made from styles that are no headings here keeps all its lines', () => {
    const toc = field('TOC \\t "Clause,1"', [['1 Scope', 3], ['2 Terms', 4], ['3 Price', 5], ['4 Law', 6]]), o = docx(`${toc}${head('Schedule', 9)}${p('Text here')}${SECT_A4}`, TOC_STYLES);
    const x = part(save(o, h => contents(h.replace('Text here', 'Text there'), [3])));
    expect(x).toContain('Text there'); expect(x).toContain(toc);
  });
  it('lines that only look like a contents (Word\'s style, no field) stay text', () => {
    const lines = ['Agenda', 'Minutes'].map(w => `<w:p><w:pPr><w:pStyle w:val="TOC1"/></w:pPr><w:r><w:t>${w}</w:t></w:r></w:p>`).join(''), o = docx(`${lines}${head('One', 3)}${p('Text here')}${SECT_A4}`, TOC_STYLES);
    const x = part(save(o, h => contents(h.replace('Text here', 'Text there'), [3])));
    expect(x).toContain(lines); expect(x).not.toMatch(/instrText[^>]*>\s*TOC/);
  });
  it('a contents with a line of another style in it stays one contents when a heading is changed', () => {
    const toc = field('TOC \\o "1-1" \\h', [['One', 3], ['Two', 4], ['Three', 5]]).replace(/(<\/w:p>)(<w:p>)<w:pPr><w:pStyle w:val="TOC1"\/><\/w:pPr>/, '$1$2'), o = docx(`${toc}${head('One', 3)}${head('Two', 4)}${p('Text here')}${head('Three', 5)}${SECT_A4}`, TOC_STYLES);
    expect(docxToHtml(o).html.match(/data-toc=/g)).toHaveLength(1); expect(part(save(o, h => contents(h.replace('Text here', 'Text there'), [3, 4, 5])))).toContain(toc);
    const x = part(save(o, h => contents(h.replace(/(<h1\b(?:(?!<\/h1>)[\s\S])*)Three/, '$1Four'), [3, 4, 5])));
    expect(x.match(/instrText[^>]*>\s*TOC/g)).toHaveLength(1); expect(x.match(/Two/g)).toHaveLength(2); expect(x.match(/Four/g)).toHaveLength(2);
  });
  it('a list of figures that ends in the next heading goes back whole, with a bookmark that runs on from it', () => {
    const list = field('TOC \\h \\z \\c "Figure"', [['Figure 1 A chart', 5], ['Figure 2 A map', 6]]).replace(`<w:p>${ch('end')}</w:p>`, ''), last = `<w:p><w:pPr><w:pStyle w:val="Heading1"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="0"/></w:numPr></w:pPr>${ch('end')}<w:bookmarkStart w:id="3" w:name="_Toc3"/>${run('<w:t>One</w:t>')}</w:p>`;
    const o = docx(`${list}${last}${p('Text here')}<w:p>${run('<w:t>Next</w:t>')}<w:bookmarkEnd w:id="3"/></w:p>${SECT_A4}`, TOC_STYLES);
    expect(part(save(o, h => h.replace('Text here', 'Text there')))).toContain(`${list}${last}`);
    /* the block the bookmark ends in is taken away: it ends where it starts */
    const x = part(save(o, h => h.replace(/<p\b[^>]*>(?:(?!<\/p>)[\s\S])*Next(?:(?!<\/p>)[\s\S])*<\/p>/, '')));
    expect(x).not.toContain('Next'); expect(x).toContain('<w:bookmarkStart w:id="3" w:name="_Toc3"/><w:bookmarkEnd w:id="3"/>'); expect(x.match(/<w:bookmarkEnd /g)).toHaveLength(1);
  });
  it('a content control holding the end of a bookmark that starts before it stays one', () => {
    const c = `<w:sdt><w:sdtPr><w:alias w:val="Sources"/></w:sdtPr><w:sdtContent>${head('Sources', 4)}<w:p>${run('<w:t>A book</w:t>')}<w:bookmarkEnd w:id="8"/></w:p></w:sdtContent></w:sdt>`, o = docx(`${p('Text here')}<w:bookmarkStart w:id="8" w:name="Refs"/>${c}${SECT_A4}`, TOC_STYLES);
    const x = part(save(o, h => h.replace('Text here', 'Text there'))); expect(x).toContain('Text there'); expect(x).toContain(`<w:bookmarkStart w:id="8" w:name="Refs"/>${c}`);
  });
  it('a bookmark that stands between paragraphs stays', () => {
    const x = part(save(docx(`${p('A')}<w:bookmarkStart w:id="9" w:name="All"/>${p('B')}<w:bookmarkEnd w:id="9"/>${p('C')}${SECT_A4}`), h => h.replace('>C<', '>C!<')));
    expect(x.indexOf('w:name="All"')).toBeGreaterThan(x.indexOf('>A<')); expect(x.indexOf('w:name="All"')).toBeLessThan(x.indexOf('>B<'));
    expect(x.indexOf('<w:bookmarkEnd w:id="9"/>')).toBeGreaterThan(x.indexOf('>B<'));
  });
});

describe('words', () => {
  const run = (rpr: string, t: string) => `<w:r><w:rPr>${rpr}</w:rPr><w:t>${t}</w:t></w:r>`;
  it('Bengali takes the size and weight Word gives it; mixed words the usual ones', () => {
    const h = docxToHtml(docx(`<w:p>${run('<w:bCs/><w:sz w:val="20"/><w:szCs w:val="36"/>', 'বাংলা')}${run('<w:bCs/><w:sz w:val="20"/><w:szCs w:val="36"/>', 'abc')}</w:p>${SECT_A4}`)).html;
    expect(h).toMatch(/font-size:\s*18px;\s*font-weight:\s*700;?">বাংলা/); expect(h).toMatch(/font-size:\s*10px;?">abc/);
  });
  it('a character style and a language stay on words in a paragraph changed here', () => {
    const o = docx(`<w:p>${run('<w:rStyle w:val="Term"/><w:lang w:val="fr-FR"/>', 'mot')}<w:r><w:t>end</w:t></w:r></w:p>${SECT_A4}`, { styles: '<w:style w:type="character" w:styleId="Term"><w:name w:val="Term"/><w:rPr><w:i/></w:rPr></w:style>' });
    const x = part(save(o, h => h.replace('end', 'END')));
    expect(x).toContain('<w:rStyle w:val="Term"/>'); expect(x).toContain('<w:lang w:val="fr-FR"');
  });
  it('a heading of level 4 stays one when it is changed', () => {
    const o = docx(p('Deep', '<w:pStyle w:val="Heading4"/>') + SECT_A4, { styles: '<w:style w:type="paragraph" w:styleId="Heading4"><w:name w:val="heading 4"/></w:style>' });
    expect(part(save(o, h => h.replace('Deep', 'Deeper')))).toMatch(/<w:pStyle w:val="Heading4"\/>[\s\S]*Deeper/);
  });
  it('a change of colour and size can be rejected', () => {
    const h = docxToHtml(docx(`<w:p><w:r><w:rPr><w:color w:val="FF0000"/><w:sz w:val="40"/><w:rPrChange w:id="1" w:author="A" w:date="2026-01-02T03:04:05Z"><w:rPr><w:color w:val="0000FF"/><w:sz w:val="24"/></w:rPr></w:rPrChange></w:rPr><w:t>w</w:t></w:r></w:p>${SECT_A4}`)).html;
    expect(part(htmlToDocx(h, A4, 't'))).toMatch(/<w:rPrChange[^>]*><w:rPr><w:color w:val="0000FF"\/><w:sz w:val="24"\/><\/w:rPr>/);
    const d = document.createElement('div'); d.innerHTML = h; document.body.append(d); decide(d, false, true);
    expect(d.innerHTML).toMatch(/font-size:\s*12px/); expect(d.innerHTML).not.toMatch(/FF0000|255, 0, 0|20px/i);
  });
  it('spacing given in em is kept; a list numbered (a) stays so; a cell\'s one border is the only one written', () => {
    expect(part(htmlToDocx('<p style="font-size:10px;margin-top:2em">x</p>', A4, 't'))).toContain('w:before="400"');
    const num = '<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="lowerLetter"/><w:lvlText w:val="(%1)"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>';
    const li = p('One', '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>');
    const n = part(save(docx(li + p('z') + SECT_A4, { numbering: num }), h => h.replace('One', 'One!')), 'word/numbering.xml');
    expect(n.match(/w:lvlText w:val="\(%1\)"/g)).toHaveLength(2);
    const tbl = `<w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="4000"/></w:tblGrid><w:tr><w:tc><w:tcPr/>${p('A1')}</w:tc></w:tr></w:tbl>`;
    const x = part(save(docx(tbl + p('z') + SECT_A4), h => h.replace('<td ', '<td data-bd="bottom:#FF0000" ').replace(/(<td [^>]*style=")/, '$1').replace(/vertical-align/, 'border-bottom:0.75px solid #FF0000;vertical-align')));
    expect(x).toContain('<w:tcBorders><w:bottom w:val="single" w:sz="4" w:color="FF0000"/></w:tcBorders>');
  });
  it('a section that starts with a table gains no blank line', () => {
    const tbl = `<w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="4000"/></w:tblGrid><w:tr><w:tc><w:tcPr/>${p('A1')}</w:tc></w:tr></w:tbl>`;
    const o = docx(`${p('Before')}<w:p><w:pPr>${SECT_A4}</w:pPr></w:p>${tbl}${p('z')}${SECT_A4}`), x = part(save(o));
    expect(x.match(/<w:p[ >/]/g)).toHaveLength(4); expect(x.match(/<w:sectPr/g)).toHaveLength(2);
  });
  it('the spelling language goes into the file and comes back', () => {
    const o = docx(p('x') + SECT_A4), x = save(o, h => h, { lang: 'fr-FR' });
    expect(docxToHtml(o).page.lang).toBe('en'); expect(docxToHtml(x).page.lang).toBe('fr');
    expect(part(save(o, h => h, { lang: 'en-GB' }), 'word/styles.xml')).toContain('<w:lang w:val="en-US" w:eastAsia="en-US" w:bidi="ar-SA"/>');
    expect(docxToHtml(htmlToDocx('<p>x</p>', { ...A4, lang: 'bn' }, 't')).page.lang).toBe('bn');
  });
});

describe('headers', () => {
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const logo = '<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0"><wp:positionH relativeFrom="page"><wp:posOffset>777</wp:posOffset></wp:positionH><wp:extent cx="254000" cy="254000"/><wp:wrapNone/><wp:docPr id="3" name="Logo"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:blipFill><a:blip r:embed="rId1"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>';
  it('a logo beside the words stays where it was when the words are changed', () => {
    const o = docx(p('Text') + SECT_A4.replace('<w:pgSz', '<w:headerReference w:type="default" r:id="rId7"/><w:pgSz'), {
      extraRels: rel('rId7', 'header', 'header1.xml'), media: { 'image1.png': png1() },
      extraParts: { 'word/header1.xml': `${XMLH}<w:hdr ${W_NS}><w:p>${logo}<w:r><w:t>Old name</w:t></w:r></w:p></w:hdr>`, 'word/_rels/header1.xml.rels': rels(`<Relationship Id="rId1" Type="${R}/image" Target="media/image1.png"/>`) },
    });
    const d = docxToHtml(o), hf: HFSet = { ...d.page.hf, header: { html: relined(d.page.hf!.header!.html, 'New name'), from: d.page.hf!.header!.part } };
    const x = mergeDocx(o, htmlToDocx(d.html, { ...d.page, hf }, 'x', { keep: true, bases: d.bases }), {}, undefined, { from: { 'word/header1.xml': 'word/header1.xml' } }), z = safeUnzip(x);
    const name = Object.keys(z).find(k => /^word\/header[^/]*\.xml$/.test(k) && strFromU8(z[k]).includes('New name'))!, h = strFromU8(z[name]);
    parseSafeXml(h);
    expect(h).toContain('<wp:posOffset>777</wp:posOffset>'); expect(h.match(/<w:drawing>/g)).toHaveLength(1); expect(h).not.toContain('PBF');
    const id = /r:embed="([^"]+)"/.exec(h)![1], target = new RegExp(`Id="${id}"[^>]*Target="([^"]+)"`).exec(strFromU8(z[name.replace('word/', 'word/_rels/') + '.rels']))![1];
    expect(z[`word/${target}`]).toBeTruthy();
  });
  it('lines typed again keep tables, pictures, page numbers and the look of other words', () => {
    const img = '<img src="data:image/png;base64,AAAA">', h = `<table><tbody><tr><td>${img}Acme</td><td><b>Page</b> <span data-field="page">#</span></td></tr></tbody></table><p>one<br>two</p><p>three</p>`;
    expect(relined(h, 'Acme\nPage {page}\none\ntwo\nthree')).toBe(h);
    const x = relined(h, 'Acme Ltd\nPage {page} of {pages}\none\n2\nthree\nfour');
    expect(x).toContain(`${img}Acme Ltd</td>`); expect(x).toContain('<b>Page</b> <span data-field="page">#</span> of <span data-field="pages">#</span>');
    expect(x).toContain('<p>one<br>2</p><p>three</p><p>four</p>');
    expect(relined('<p>a</p><p>b</p><p>c</p>', 'a\nc')).toBe('<p>a</p><p>c</p>');
  });
});

describe('find and replace', () => {
  it('no match runs over a picture, a line break or a note\'s number', () => {
    expect(replaceInHtml('<p>ab<br>cd a<b>b</b>c</p>', /bc/g, 'X')).toEqual({ html: '<p>ab<br>cd a<b>X</b></p>', n: 1 });
    expect(replaceInHtml('<p>one<sup data-fn="f1">1</sup>2</p>', /12|e2/g, 'X').n).toBe(0);
  });
  it('reaches headers, footers, notes and comments, which are then written new', () => {
    const page = { texts: [], boxes: [], notes: [], tables: [], frames: [{ id: 'a', html: '<p>x</p>', flow: { margin: 72, hf: { header: { html: '<p>old</p>', part: 'word/header1.xml' } }, notes: [{ id: 'f1', html: '<p>old</p>', orig: '1' }], comments: [{ id: 'c1', author: 'A', html: '<p>old</p>' }] } }] } as unknown as DPage;
    expect(replaceInPage(page, /old/g, 'new')).toBe(3);
    expect(page.frames[0].flow!.hf!.header).toEqual({ html: '<p>new</p>', from: 'word/header1.xml' });
    expect(page.frames[0].flow!.notes).toEqual([{ id: 'f1', html: '<p>new</p>' }]);
  });
});

describe('laid out', () => {
  const doc = (html: string, flow: object = {}) => new Map([[0, { frames: [{ id: 'D', x: 72, y: 72, w: 450, h: 20, html, flow: { margin: 72, paper: 'a4', ...flow } }], texts: [], boxes: [], notes: [], links: [], ink: [], tables: [], pics: [], covers: [] } as unknown as DPage]]);
  const lay = async (html: string, flow: object = {}) => { L.last = []; const op = await documentOp(doc(html, flow), 'flatten', { w: 595.28, h: 841.89 }); const out = L.last.find(l => l.pageArt && l.frames.has('D') && l === [...L.last].reverse().find(q => q.pageArt)) as unknown as { frames: Map<string, Prim[]>; pageArt: Map<number, Prim[]> }; return { op, pages: [out.frames.get('D')!, ...[...out.pageArt.values()]] }; };
  const said = (pr: Prim[]) => pr.flatMap(q => (q.t === 'run' ? [q.s.trim()] : []));
  it('a footnote longer than a page goes on at the foot of the next ones, nothing lost or twice', async () => {
    const lines = Array.from({ length: 130 }, (_, i) => `n${i}`);
    const { pages } = await lay('<p>Text<sup data-fn="f1">1</sup></p>', { notes: [{ id: 'f1', html: `<p>${lines.join('|')}</p>` }] });
    const all = pages.flatMap(said).map(s => s.replace(/^1 /, '')).filter(s => /^n\d+$/.test(s));
    expect(all).toEqual(lines);
    expect(pages.length).toBeGreaterThan(2);
    for (const pr of pages) for (const q of pr) if (q.t === 'run') expect(q.y).toBeLessThan(841.89 - 72 + 2);
  });
  it('page numbers in the text and in a contents are those the pages show', async () => {
    const { op, pages } = await lay('<p>Page <span data-field="page">#</span> of <span data-field="pages">#</span></p><h1 data-break="1">Head</h1>' + `<p>${'x|'.repeat(90)}</p><h1>Last</h1><p>On <span data-field="page">#</span></p>`, { pageFmt: 'lowerRoman', pageStart: 4 });
    expect(op.headingPages).toEqual(['iv', 'v']);
    expect(said(pages[0])).toContain('Page iv of 2'); expect(said(pages[1])).toContain('On v');
    expect(pages.flat().some(q => q.id.startsWith('__'))).toBe(false);
    expect(bodyFields('<p><span data-field="secpages">#</span></p>', [{ page: '1', pages: 9, sec: 3 }])).toContain('>3<');
  });
  it('a heading row taller than half a page is repeated', () => {
    const run = (y: number, s: string): Prim => ({ t: 'run', id: 'a', x: 0, y, s, size: 10, color: '#000', font: 'x' });
    const prims: Prim[] = [{ t: 'rect', id: '__rep:60', x: 0, y: 0, w: 100, h: 300, r: 0, stroke: '#FFF', fill: null, sw: 0 }, run(50, 'Head'), ...[80, 110, 140, 170, 200, 230].map(y => run(y, `r${y}`))];
    const pages = paginate(prims, 0, 100);
    expect(pages.every(pg => said(pg).includes('Head'))).toBe(true);
    expect(pages.flatMap(said).filter(s => s !== 'Head')).toEqual(['r80', 'r110', 'r140', 'r170', 'r200', 'r230']);
  });
});

it('a text block brings its footnote, under an id of its own', () => {
  const b = blockFor({ name: 'a', html: '<p>x<sup data-fn="f1">1</sup><sup data-fn="f2">2</sup></p>', notes: [{ id: 'f1', html: '<p>note</p>' }] });
  expect(b.notes).toHaveLength(1); expect(b.notes[0].id).not.toBe('f1');
  expect(b.html.match(/data-fn/g)).toHaveLength(1); expect(b.html).toContain(b.notes[0].id);
});
