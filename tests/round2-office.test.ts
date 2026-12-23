// @vitest-environment happy-dom
// Second round, Word and PowerPoint: what was typed with changes tracked is stored; comparing two versions says what
// differs beside the words and leaves a table's and a list's own look; pictures, right-to-left text and the number a
// list starts at stay as they were.
import { describe, expect, it } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { trackEdits } from '../src/office/track';
import { redline } from '../src/office/redline';
import { changeOffice } from '../src/office/changes';
import { makeOffice } from '../src/office/make-file';
import { docxToHtml, htmlToDocx } from '../src/office/docx-io';
import { pptxToSlides, slidesToPptx } from '../src/office/pptx-io';
import { emptyPage } from '../src/draw/model';

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PNG = (n: number) => Uint8Array.from([...atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')].map(c => c.charCodeAt(0)).concat(n));
const R = (s: string, pr = '') => `<w:r>${pr && `<w:rPr>${pr}</w:rPr>`}<w:t xml:space="preserve">${s}</w:t></w:r>`, P = (s: string, pr = '') => `<w:p>${pr && `<w:pPr>${pr}</w:pPr>`}${s}</w:p>`;
const PIC = '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="914400" cy="914400"/><wp:docPr id="5" name="Picture 5" descr="A blue square"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="5" name="p"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdP"/><a:srcRect l="10000"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="914400" cy="914400"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:ln w="38100"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></a:ln></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
const NOTE = '<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteReference w:id="2"/></w:r>';
/* a small Word file: its body, and what a note, the header, the picture and the link say */
const word = (body: string, o: { note?: string; head?: string; pic?: number; link?: string } = {}) => ({ name: 'a.docx', bytes: zipSync(Object.fromEntries(Object.entries({
  '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>',
  '_rels/.rels': `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/></Relationships>`,
  'word/_rels/document.xml.rels': `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdN" Type="${REL}/numbering" Target="numbering.xml"/><Relationship Id="rIdF" Type="${REL}/footnotes" Target="footnotes.xml"/><Relationship Id="rIdH" Type="${REL}/header" Target="header1.xml"/><Relationship Id="rIdP" Type="${REL}/image" Target="media/image1.png"/><Relationship Id="rIdL" Type="${REL}/hyperlink" Target="${o.link ?? 'https://example.com/a'}" TargetMode="External"/></Relationships>`,
  'word/numbering.xml': `<w:numbering ${NS}><w:abstractNum w:abstractNumId="0">${[0, 1].map(l => `<w:lvl w:ilvl="${l}"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:pPr><w:ind w:left="${720 * (l + 1)}" w:hanging="360"/></w:pPr></w:lvl>`).join('')}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`,
  'word/footnotes.xml': `<w:footnotes ${NS}><w:footnote w:id="2">${P(R(o.note ?? 'The note.'))}</w:footnote></w:footnotes>`,
  'word/header1.xml': `<w:hdr ${NS}>${P(R(o.head ?? 'The header'))}</w:hdr>`,
  'word/document.xml': `<w:document ${NS}><w:body>${body}<w:sectPr><w:headerReference w:type="default" r:id="rIdH"/><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`,
}).map(([k, v]) => [k, strToU8(v)] as const).concat([['word/media/image1.png', PNG(o.pic ?? 0)] as const]))) });
const xml = (b: Uint8Array) => strFromU8(unzipSync(b)['word/document.xml']);
/* the paragraphs left with every change accepted or refused */
const read = (b: Uint8Array, accept: boolean) => {
  const d = new DOMParser().parseFromString(`<body>${docxToHtml(b).html}</body>`, 'text/html'), gone = accept ? 'del' : 'ins';
  d.querySelectorAll(`${gone}[data-rev]`).forEach(e => e.remove()); d.querySelectorAll('[data-mk]').forEach(e => { if (e.getAttribute('data-mk')!.startsWith(gone)) e.remove(); });
  return [...d.querySelectorAll('p,li,td')].filter(e => !e.querySelector('p')).map(e => [...e.childNodes].filter(n => !/^[UO]L$/.test((n as Element).tagName ?? '')).map(n => n.textContent).join('').trim());
};

describe('typing with changes tracked', () => {
  it('is heard by the box typed in, which stores it', () => {
    document.body.innerHTML = '<div id="root"><div class="box" contenteditable="true"><p>Hello</p></div></div>';
    const root = document.getElementById('root')!, box = root.querySelector<HTMLElement>('.box')!; let stored = '', n = 0;
    box.addEventListener('input', () => { stored = box.textContent!; n++; }); const stop = trackEdits(root, () => true);
    const t = box.querySelector('p')!.firstChild as Text, r = document.createRange(); r.setStart(t, 5); r.collapse(true); getSelection()!.removeAllRanges(); getSelection()!.addRange(r);
    t.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: ' world', bubbles: true, cancelable: true }));
    expect(box.innerHTML).toContain('<ins'); expect(stored).toBe('Hello world'); expect(n).toBe(1); stop();
  });
});

describe('two versions compared', () => {
  const LINK = (s: string) => `<w:hyperlink r:id="rIdL">${R(s)}</w:hyperlink>`, BODY = P(R('We agreed') + NOTE + R(' on it.')) + P(PIC) + P(R('See ') + LINK('the page') + R(' for more.')) + P(R('Paid each month.'));
  it('what differs beside the words is counted and named', async () => {
    const a = word(BODY), at = async (b: ReturnType<typeof word>) => { const r = await redline(a, b); return [r.marked, r.left, r.where]; };
    expect(await redline(a, word(BODY))).toEqual({ bytes: null, marked: 0, left: 0 });
    expect(await at(word(BODY, { note: 'Another note.' }))).toEqual([0, 1, { notes: 1 }]);
    expect(await at(word(BODY, { head: 'Another header' }))).toEqual([0, 1, { 'headers and footers': 1 }]);
    expect(await at(word(BODY, { pic: 7 }))).toEqual([0, 1, { pictures: 1 }]);
    expect(await at(word(BODY.replace(P(PIC), '')))).toEqual([0, 1, { pictures: 1 }]);
    expect(await at(word(BODY, { link: 'https://example.com/b' }))).toEqual([0, 1, { links: 1 }]);
    expect(await at(word(BODY.replace(R('Paid each month.'), R('Paid each ') + R('month.', '<w:b/>'))))).toEqual([0, 1, { formatting: 1 }]);
    /* (with a word changed too: that is marked, the rest is said) */
    expect(await at(word(BODY.replace('month', 'year'), { note: 'Another note.', pic: 7 }))).toEqual([1, 2, { notes: 1, pictures: 1 }]);
  });
  it('the same words cut into other pieces are the same', async () => {
    expect(await redline(word(BODY), word(BODY.replace(R('Paid each month.'), R('Paid ea') + R('ch month.'))))).toEqual({ bytes: null, marked: 0, left: 0 });
  });
  const TC = (s: string, pr = '') => `<w:tc><w:tcPr><w:tcW w:w="2000" w:type="dxa"/>${pr}</w:tcPr>${P(R(s))}</w:tc>`, TR = (...c: string[]) => `<w:tr>${c.join('')}</w:tr>`;
  const TBL = (...rows: string[]) => `<w:tbl><w:tblPr><w:tblW w:w="6000" w:type="dxa"/></w:tblPr><w:tblGrid><w:gridCol w:w="2000"/><w:gridCol w:w="2000"/><w:gridCol w:w="2000"/></w:tblGrid>${rows.join('')}</w:tbl>${P(R('After.'))}`;
  const HEAD = TR(TC('Item'), TC('Each'), TC('Sum')), DESK = TR(TC('Desk'), TC('2'), TC('200')), LAMP = TR(TC('Lamp'), TC('4'), TC('80')), TOTAL = (n: string) => TR(TC('Total of all', '<w:gridSpan w:val="2"/>'), TC(n));
  it('a row put in or taken out is that row: merged cells stay', async () => {
    const a = word(TBL(HEAD, DESK, TOTAL('200'))), b = word(TBL(HEAD, DESK, LAMP, TOTAL('280')));
    for (const [p, q, mark] of [[a, b, 'ins'], [b, a, 'del']] as const) {
      const r = await redline(p, q), x = xml(r.bytes!); expect([r.marked, r.left]).toEqual([2, 0]);
      expect(x.match(/<w:tbl>/g)).toHaveLength(1); expect(x.match(/<w:gridSpan w:val="2"\/>/g)).toHaveLength(1); expect(x.match(new RegExp(`<w:trPr>(?:(?!</w:trPr>)[\\s\\S])*<w:${mark} `, 'g'))).toHaveLength(1);
      expect(read(r.bytes!, true)).toEqual(read(q.bytes, true)); expect(read(r.bytes!, false)).toEqual(read(p.bytes, true));
    }
  });
  it('an item put in or taken out is that item: levels stay', async () => {
    const LI = (s: string, l = 0) => P(R(s), `<w:numPr><w:ilvl w:val="${l}"/><w:numId w:val="1"/></w:numPr>`), a = word(LI('Pay on time') + LI('By card', 1) + LI('Keep it clean') + P(R('After.'))), b = word(LI('Pay on time') + LI('By card', 1) + LI('By bank', 1) + LI('Keep it clean') + P(R('After.')));
    for (const [p, q] of [[a, b], [b, a]] as const) {
      const r = await redline(p, q), x = xml(r.bytes!); expect([r.marked, r.left]).toEqual([1, 0]); expect(x.match(/<w:ilvl w:val="1"\/>/g)).toHaveLength(2);
      expect(read(r.bytes!, true)).toEqual(read(q.bytes, true)); expect(read(r.bytes!, false)).toEqual(read(p.bytes, true));
    }
  });
  it('a table that has to be taken out whole is said', async () => {
    const wide = (s: string) => s.replace(/<\/w:tr>/g, `${TC('new')}</w:tr>`), r = await redline(word(TBL(HEAD, DESK, TOTAL('200'))), word(TBL(wide(HEAD), wide(DESK), wide(TOTAL('200'))))); expect(r.bytes).not.toBeNull(); expect(r.where?.text).toBe(1);
  });
});

describe('a picture between words', () => {
  it('stays as Word wrote it when the words round it change', async () => {
    for (const [find, to] of [['after', 'behind'], ['before', 'ahead']]) {
      const r = await changeOffice(word(P(R('Words before ') + PIC + R(' and after it.')) + P(R('End.'))), [{ do: 'replace_text', find, with: to }]), x = xml(r.bytes!);
      expect(x).toContain(to); expect(x.match(/<w:drawing>/g)).toHaveLength(1); for (const own of ['descr="A blue square"', '<a:srcRect l="10000"/>', '<a:ln w="38100">']) expect(x).toContain(own);
    }
    /* (both sides at once) */
    const r = await changeOffice(word(P(R('Words before ') + PIC + R(' and after it.')) + P(R('End.'))), [{ do: 'replace_text', find: 'after', with: 'behind' }, { do: 'replace_text', find: 'before', with: 'ahead' }]); expect(xml(r.bytes!)).toContain('descr="A blue square"');
  });
});

describe('words from the right', () => {
  const PAGE = { w: 612, h: 792, margin: 72 }, paras = (x: string) => [...x.matchAll(/<w:p>(?:(?!<\/w:p>)[\s\S])*<\/w:p>/g)].map(m => m[0]);
  it('are paragraphs from the right in a document made', async () => {
    const x = xml((await makeOffice('a.docx', { title: 'مرحبا', blocks: [{ kind: 'paragraph', text: 'هذا نص' }, { kind: 'numbers', items: ['واحد', 'اثنان'] }, { kind: 'table', rows: [['اسم', 'Price']] }, { kind: 'paragraph', text: 'Plain text' }] })).bytes);
    for (const p of paras(x)) expect(p.includes('<w:bidi/>'), p).toBe(/[\u0600-\u06ff]/.test(p)); expect(x.match(/<w:bidi\/>/g)).toHaveLength(5);
  });
  it('typed here are too; a paragraph read from a file keeps its own', async () => {
    const x = xml(htmlToDocx('<p data-style="normal">مرحبا world</p><p data-style="normal">Hello مرحبا</p><ul><li>واحد</li></ul>', PAGE, 'a')); expect(paras(x).map(p => p.includes('<w:bidi/>'))).toEqual([true, false, true]);
    const r = await changeOffice(word(P(R('مرحبا one')) + P(R('End.'))), [{ do: 'replace_text', find: 'one', with: 'two' }]); expect(xml(r.bytes!)).toContain('two'); expect(xml(r.bytes!)).not.toContain('<w:bidi/>');
  });
  it('beside other letters have runs of their own, marked from the right', async () => {
    const x = xml(htmlToDocx('<p data-style="normal">Hello مرحبا بكم world</p>', PAGE, 'a')), runs = [...x.matchAll(/<w:r>(?:(?!<\/w:r>)[\s\S])*<w:t[^>]*>([^<]*)<\/w:t><\/w:r>/g)].map(m => [m[1], m[0].includes('<w:rtl/>')]);
    expect(runs).toEqual([['Hello ', false], ['مرحبا بكم', true], [' world', false]]);
    const r = await changeOffice(word(P(R('قال ', '<w:rtl/>') + R('Word') + R(' شكرا', '<w:rtl/>'), '<w:bidi/>') + P(R('End.'))), [{ do: 'replace_text', find: 'Word', with: 'Excel' }]), y = xml(r.bytes!);
    expect(y).toContain('Excel'); expect(y.match(/<w:rtl\/>/g)).toHaveLength(2); expect(y).toContain('<w:bidi/>');
  });
});

describe('a numbered list on a slide', () => {
  it('keeps its kind of number and the number it starts at', () => {
    const page = { ...emptyPage(), frames: [{ id: 'f', x: 50, y: 50, w: 400, h: 200, html: '<ol start="5" style="list-style-type:lower-alpha"><li>five</li><li>six</li></ol><ol><li>one</li></ol>' }] };
    const b = slidesToPptx([page], { w: 960, h: 540 }, 'a'), x = strFromU8(unzipSync(b)['ppt/slides/slide1.xml']);
    expect(x.match(/<a:buAutoNum [^>]*>/g)).toEqual(['<a:buAutoNum type="alphaLcPeriod" startAt="5"/>', '<a:buAutoNum type="alphaLcPeriod" startAt="5"/>', '<a:buAutoNum type="arabicPeriod"/>']);
    const html = pptxToSlides(b).slides[0].frames.map(f => f.html).join(''); expect(html).toMatch(/<ol[^>]*list-style-type:\s*lower-alpha[^>]*start="5"|<ol[^>]*start="5"[^>]*lower-alpha/); expect(html.match(/<ol/g)).toHaveLength(2); expect(html.match(/start=/g)).toHaveLength(1);
  });
});
