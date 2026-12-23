// @vitest-environment happy-dom
// Release check of 1.3, documents: what Write does not show stays in paragraphs that hold a note, a comment or a page
// break; a note's own mark; OpenDocument parts that were dropped; Markdown notes with Windows line ends.
import { describe, expect, it } from 'vitest';
import { strFromU8, strToU8, zipSync } from 'fflate';
import { safeUnzip, parseSafeXml } from '../src/formats/zip';
import { mergeDocx } from '../src/office/package';
import { docxToHtml, htmlToDocx } from '../src/office/docx-io';
import { brokenPart } from '../src/office/check-package';
import { fieldsAndLooksLost } from '../src/office/losses';
import { odtToHtml } from '../src/formats/documents';
import { footnotes } from '../src/office/markdown';
import { docx, p, rel, SECT_A4, W_NS, XMLH } from './office-make';

const part = (b: Uint8Array, n: string) => strFromU8(safeUnzip(b)[n]);
const r = (s: string, pr = '') => `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}<w:t xml:space="preserve">${s}</w:t></w:r>`;
const ch = (k: string) => `<w:r><w:fldChar w:fldCharType="${k}"/></w:r>`;
const field = (code: string, shown: string) => `${ch('begin')}<w:r><w:instrText xml:space="preserve"> ${code} </w:instrText></w:r>${ch('separate')}${r(shown)}${ch('end')}`;
const PPR = '<w:pPr><w:pBdr><w:bottom w:val="single" w:sz="8" w:space="1" w:color="FF0000"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="FFF2CC"/><w:tabs><w:tab w:val="right" w:pos="9000"/></w:tabs></w:pPr>';
const rich = (name: string, end = '', start = '') => `<w:p>${PPR}${start}${r(`${name} words `)}${r('SECRET', '<w:vanish/>')}${field('MERGEFIELD City', 'Lakeside')}${r(' and ')}${field('DATE \\@ yyyy', '2025')}${r(' tail')}${end}</w:p>`;
const fn = (id: number, k = 'footnote') => `<w:r><w:${k}Reference w:id="${id}"/></w:r>`;
const c0 = (id: number) => `<w:commentRangeStart w:id="${id}"/>`, c1 = (id: number) => `<w:commentRangeEnd w:id="${id}"/><w:r><w:commentReference w:id="${id}"/></w:r>`;
const BR = '<w:r><w:br w:type="page"/></w:r>';
const notes = (k: string, l: number[]) => `${XMLH}<w:${k}s ${W_NS}><w:${k} w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:${k}><w:${k} w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:${k}>${l.map(i => `<w:${k} w:id="${i}">${p(`${k} text ${i}`)}</w:${k}>`).join('')}</w:${k}s>`;
const file = (body: string) => docx(body + SECT_A4, {
  extraRels: rel('rF', 'footnotes', 'footnotes.xml') + rel('rE', 'endnotes', 'endnotes.xml') + rel('rC', 'comments', 'comments.xml'),
  extraParts: { 'word/footnotes.xml': notes('footnote', [3, 5, 8]), 'word/endnotes.xml': notes('endnote', [2]), 'word/comments.xml': `${XMLH}<w:comments ${W_NS}>${[4, 9].map(i => `<w:comment w:id="${i}" w:author="Heron" w:date="2025-01-01T00:00:00Z">${p(`remark ${i}`)}</w:comment>`).join('')}</w:comments>` },
});
/* as Write saves it: what each note number was is told to the merge */
const save = (o: Uint8Array, edit = (h: string) => h): Uint8Array => {
  const d = docxToHtml(o), html = edit(d.html), keep = { footnote: new Map<string, string>(), endnote: new Map<string, string>() }, n = { f: 0, e: 0 };
  for (const [, id] of html.matchAll(/<sup[^>]*data-fn="([^"]+)"/g)) keep[id[0] === 'e' ? 'endnote' : 'footnote'].set(String(++n[id[0] as 'f' | 'e']), id.slice(1));
  const out = mergeDocx(o, htmlToDocx(html, d.page, 'x', { keep: true, bases: d.bases }), {}, keep), x = part(out, 'word/document.xml');
  parseSafeXml(x); expect(x).not.toMatch(/<!--(?:PB|\/PB)|w:pb[rn]=|w:was=|pbHere/); expect(brokenPart(out, 'docx', o)).toBeNull();
  return out;
};
const body = (b: Uint8Array) => part(b, 'word/document.xml');
const paras = (x: string) => [...x.matchAll(/<w:p\b(?:[^>]*\/>|[\s\S]*?<\/w:p>)/g)].map(m => m[0]);
const para = (x: string, word: string) => paras(x).find(q => q.replace(/<[^>]+>/g, '').includes(word)) ?? '';
/* without the numbers, which are counted anew */
const bare = (x: string) => x.replace(/(<w:(?:footnote|endnote|comment)\w+\b[^>]*w:id=")[^"]*/g, '$1');
const holds = (x: string) => ['SECRET', 'MERGEFIELD City', 'DATE \\@', '<w:pBdr>', 'w:fill="FFF2CC"', 'w:pos="9000"'].filter(k => !x.includes(k));
const breaks = (x: string) => (x.match(/<w:br w:type="page"\/>/g)?.length ?? 0) + (x.match(/<w:pageBreakBefore\/>/g)?.length ?? 0);
const noteWords = (b: Uint8Array, k: string) => { const all = new Map([...part(b, `word/${k}s.xml`).matchAll(new RegExp(`<w:${k} w:id="(\\d+)">([\\s\\S]*?)</w:${k}>`, 'g'))].map(m => [m[1], m[2].replace(/<[^>]+>/g, '').trim()])); return [...body(b).matchAll(new RegExp(`<w:${k}Reference\\b[^>]*w:id="(\\d+)"`, 'g'))].map(m => all.get(m[1])); };

const ALL = [rich('Plain'), rich('Foot', fn(5)), rich('Second', fn(3)), rich('End', fn(2, 'endnote')), rich('Said', c1(9), c0(9)), rich('Break', BR), rich('Next'), `<w:p>${PPR}${r('Half one')}${BR}${r('half two')}${r('SECRET', '<w:vanish/>')}</w:p>`, `<w:p>${BR}${r('Top')}</w:p>`, p('Last')];

describe('a Word file saved with nothing changed', () => {
  it('is Word\'s own, with notes, comments and page breaks in it', () => {
    const o = file(ALL.join('')), out = save(o);
    expect(paras(bare(body(out)))).toEqual(paras(bare(body(o))));
    expect(noteWords(out, 'footnote')).toEqual(['footnote text 5', 'footnote text 3']); expect(noteWords(out, 'endnote')).toEqual(['endnote text 2']);
    expect(body(save(save(out)))).toBe(body(out)); expect(fieldsAndLooksLost(o, out)).toEqual([]);
  });
  it('also a comment over several paragraphs, a list and a table with a note', () => {
    const li = (s: string, x = '') => `<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr><w:tabs><w:tab w:val="right" w:pos="9000"/></w:tabs></w:pPr>${r(s)}${r('SECRET', '<w:vanish/>')}${x}</w:p>`;
    const o0 = file(rich('One', '', c0(4)) + rich('Two') + rich('Three', c1(4)) + rich('Foot', BR) + li('item one') + li('item two', fn(8)) + p('Between') + `<w:tbl><w:tblPr><w:tblStyle w:val="Fancy"/></w:tblPr><w:tblGrid><w:gridCol w:w="4000"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/></w:tcPr>${rich('Cell', fn(3))}</w:tc></w:tr></w:tbl>` + p('Last'));
    const z = safeUnzip(o0); z['word/numbering.xml'] = strToU8(`${XMLH}<w:numbering ${W_NS}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`);
    const o = zipSync(z), out = save(o);
    expect(paras(bare(body(out)))).toEqual(paras(bare(body(o)))); expect(body(out)).toContain('Fancy');
  });
});

describe('one paragraph changed', () => {
  it('the others stay Word\'s own', () => {
    const o = file(ALL.join('')), x = body(save(o, h => h.replace('Last', 'Last one')));
    expect(paras(bare(x)).slice(0, -1)).toEqual(paras(bare(body(o))).slice(0, -1));
  });
  it.each(['Plain', 'Foot', 'Second', 'End', 'Said', 'Break', 'Next'])('"%s" keeps what Write does not show of it', k => {
    const o = file(ALL.join(''));
    for (const [a, b] of [[`${k} words`, `${k} new words`], [`${k} words`, `Now ${k} words`]]) {
      const out = save(o, h => h.replace(a, b)), x = body(out), q = para(x, k);
      expect(holds(q)).toEqual([]); expect(q.replace(/<w:instrText[\s\S]*?<\/w:instrText>|<[^>]+>/g, '')).toContain(b);
      expect(breaks(x)).toBe(breaks(body(o))); expect(noteWords(out, 'footnote')).toEqual(['footnote text 5', 'footnote text 3']);
      for (const m of ['commentRangeStart', 'commentRangeEnd', 'commentReference', 'endnoteReference']) expect(x.split(`<w:${m}`).length).toBe(2);
      expect(fieldsAndLooksLost(o, out)).toEqual([]);
    }
  });
  it('a word added after the fields leaves them fields', () => {
    const o = file(ALL.join(''));
    for (const k of ['Plain', 'Foot', 'Said', 'Break']) { const x = body(save(o, h => { const at = h.indexOf(' tail', h.indexOf(`${k} words`)); return `${h.slice(0, at)} added tail${h.slice(at + 5)}`; })); expect(holds(para(x, k))).toEqual([]); expect(x).toContain('added'); }
  });
  it('words added on both sides of a field, or in a paragraph with a page break in the middle, leave the fields', () => {
    const o = file(ALL.join('') + `<w:p>${r('Mid one ')}${field('DATE \\@ yyyy', '2025')}${BR}${r('mid two ')}${field('FORMTEXT', 'Pine')}${r(' end')}</w:p>${p('Last')}`);
    const x = body(save(o, h => h.replace(/ words /g, ' new words ').replace(/ and /g, ' or ').replace(/ tail/g, ' new tail')));
    for (const k of ['Plain', 'Foot', 'Said', 'Break', 'Next']) { expect(holds(para(x, `${k} new words`))).toEqual([]); expect(para(x, `${k} new words`).replace(/<w:instrText[\s\S]*?<\/w:instrText>|<[^>]+>|SECRET/g, '')).toBe(`${k} new words Lakeside or 2025 new tail`); }
    const y = save(o, h => h.replace('Mid one', 'Mid number one').replace(' end', ' the end')), q = body(y);
    expect(para(q, 'Mid number one')).toContain('DATE \\@'); expect(para(q, 'mid two')).toContain('FORMTEXT'); expect(para(q, 'mid two')).toContain('<w:pageBreakBefore/>');
    expect(breaks(q)).toBe(breaks(body(o))); expect(fieldsAndLooksLost(o, y)).toEqual([]);
  });
  it('a page break in the middle of one run stays between its words, once', () => {
    const o = docx(`${p('Zero')}<w:p><w:r><w:t xml:space="preserve">Before </w:t><w:br w:type="page"/><w:t>After</w:t></w:r></w:p>${p('Next')}${SECT_A4}`);
    for (const f of [(h: string) => h, (h: string) => h.replace('After', 'After!')]) {
      const x = body(save(o, f)), words = [...x.matchAll(/<w:t\b[^>]*>([^<]*)</g)].map(m => m[1].trim().replace('!', ''));
      expect(words).toEqual(['Zero', 'Before', 'After', 'Next']); expect(breaks(x)).toBe(1);
      expect(x).toMatch(/Before(?:(?!After)[\s\S])*(?:<w:br w:type="page"\/>|<w:pageBreakBefore\/>)(?:(?!Next)[\s\S])*After/);
    }
  });
  it('a paragraph taken away or put in does not leave a page break twice, or take a note\'s words', () => {
    const o = file(rich('Foot', fn(5)) + rich('Break', BR) + rich('Next', fn(3)) + p('Last'));
    const cut = (h: string, k: string) => { const d = new DOMParser().parseFromString(`<body>${h}</body>`, 'text/html'); [...d.body.children].find(e => e.textContent!.includes(k))!.remove(); return d.body.innerHTML; };
    const a = save(o, h => cut(h, 'Foot words')); expect(noteWords(a, 'footnote')).toEqual(['footnote text 3']); expect(breaks(body(a))).toBe(1);
    const b = save(o, h => cut(h, 'Break words')); expect(breaks(body(b))).toBe(1); expect(para(body(b), 'Next')).toContain('<w:pageBreakBefore/>');
    const c = save(o, h => h.replace(/<p(?=[^>]*data-break)/, '<p>Put in</p><p')); expect(breaks(body(c))).toBe(1); expect(para(body(c), 'Next')).toContain('<w:pageBreakBefore/>');
    const e = save(o, h => h.replace(' data-break="1"', '')); expect(breaks(body(e))).toBe(0);
  });
});

it('a note with a mark of its own keeps it when its paragraph is changed', () => {
  const o = file(`<w:p>${r('Star')}<w:r><w:footnoteReference w:customMarkFollows="1" w:id="5"/><w:t>*</w:t></w:r></w:p>${p('Last')}`);
  expect(body(save(o))).toContain('<w:footnoteReference w:customMarkFollows="1"');
  const x = para(body(save(o, h => h.replace('Star', 'Stars'))), 'Stars');
  expect(x).toContain('w:customMarkFollows="1"'); expect(x.replace(/<[^>]+>/g, '')).toBe('Stars*');
});

it('a field that became plain text, hidden text or a look that went is named; one taken out with its words is not', () => {
  const o = file(rich('Foot', fn(5)) + p('Last')), flat = docx(p('Foot words Lakeside and 2025 tail') + p('Last') + SECT_A4);
  expect(fieldsAndLooksLost(o, flat)).toEqual(['fields', 'hidden text', 'paragraph borders, shading or tab stops']);
  expect(fieldsAndLooksLost(o, docx(p('Last') + SECT_A4))).toEqual([]);
});

it('OpenDocument: the contents, frames on the page, list headings and numbered paragraphs come in', async () => {
  const ns = ['office', 'text', 'drawing', 'style', 'table'].map(n => `xmlns:${n === 'drawing' ? 'draw' : n}="urn:oasis:names:tc:opendocument:xmlns:${n}:1.0"`).join(' ');
  const q = (s: string) => `<text:p>${s}</text:p>`;
  const x = `<office:document-content ${ns}><office:body><office:text><text:tracked-changes><text:changed-region><text:deletion>${q('GONE')}</text:deletion></text:changed-region></text:tracked-changes>${q('Start')}<text:table-of-content><text:table-of-content-source><text:index-title-template>TEMPLATE</text:index-title-template></text:table-of-content-source><text:index-body><text:index-title>${q('Contents')}</text:index-title>${q('Line one 1')}</text:index-body></text:table-of-content><draw:frame><draw:text-box>${q('Framed')}</draw:text-box></draw:frame><draw:frame><draw:image/></draw:frame><text:list><text:list-header>${q('Heading')}</text:list-header><text:list-item>${q('Item')}</text:list-item></text:list><text:numbered-paragraph><text:number>7.</text:number>${q('Numbered')}</text:numbered-paragraph></office:text></office:body></office:document-content>`;
  const left: { pictures?: number } = {}, h = await odtToHtml(zipSync({ 'content.xml': strToU8(x) }), left);
  expect(h).toBe('<p>Start</p><p>Contents</p><p>Line one 1</p><p>Framed</p><p>Heading</p><ul><li>Item</li></ul><p>7. Numbered</p>'); expect(left.pictures).toBe(1);
});

it('Markdown notes are read with Windows line ends too', () => {
  const md = 'Words[^1] more[^b].\n\n[^1]: First\n  goes on\n[^b]: Second\n';
  expect(footnotes(md.replace(/\n/g, '\r\n'))).toBe(footnotes(md)); expect(footnotes(md)).toContain('1. First goes on');
});
