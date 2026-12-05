// @vitest-environment happy-dom
// The last missing items: the slide master's texts edited here and saved into the master, a design written into an
// opened deck's theme, a document's own styles on list items and table cells, form fields filled from their text, and
// a later Word section with a first page of its own but no headers of its own.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { mergePptx } from '../src/office/package';
import { pptxToSlides, slidesToPptx, masterParas } from '../src/office/pptx-io';
import { htmlToDocx, docxToHtml } from '../src/office/docx-io';
import { parseSafeXml } from '../src/formats/zip';
import { sanitizePage, type DPage } from '../src/draw/model';

const load = (f: string) => new Uint8Array(readFileSync(join(__dirname, 'fixtures/office-corpus', f)));
const s = (b: Uint8Array, n: string) => { const z = unzipSync(b); return z[n] ? strFromU8(z[n]) : ''; };
const own = <T extends { id: string }>(l: T[]) => l.filter(x => !/^(LY|KP|CV:bg)/.test(x.id));
const plain = (pages: DPage[]) => pages.map(p => ({ ...p, covers: own(p.covers), frames: own(p.frames), pics: own(p.pics), boxes: own(p.boxes), ink: own(p.ink) }));
const page = { w: 595.28, h: 841.89, margin: 72 };

describe('the slide master', () => {
  it('its texts say where they came from, and a typed one is saved into the master', () => {
    const o = load('branded-deck.pptx'), { slides } = pptxToSlides(o);
    const f = slides[0].frames.find(x => x.id.startsWith('LY') && /ACME CORP/.test(x.html))!;
    expect(f.src).toMatch(/^ppt\/slide(Masters|Layouts)\/[\w.-]+\.xml#\d+$/);
    /* the same text on every slide has the same source */
    for (const p of slides) expect(p.frames.some(x => x.src === f.src)).toBe(true);
    const m = mergePptx(o, slidesToPptx(plain(slides), { w: 720, h: 540 }, 'x'), slides.map(p => ({ slide: p.slide, changed: false })), undefined, [{ src: f.src!, paras: masterParas('<p>GLOBEX LTD</p>') }]);
    const part = f.src!.split('#')[0];
    expect(s(m, part)).toContain('GLOBEX LTD'); expect(s(m, part)).not.toContain('ACME CORP');
    expect(s(m, part)).toMatch(/<a:bodyPr\b/);
    /* read back: the new text on every slide */
    for (const p of pptxToSlides(m).slides) expect(p.frames.some(x => /GLOBEX LTD/.test(x.html))).toBe(true);
    /* well formed */
    expect(() => parseSafeXml(s(m, part))).not.toThrow();
    expect(() => parseSafeXml(s(o, part))).not.toThrow();
  });
  it('a source that is not a master part, or names no shape there, changes nothing', () => {
    const o = load('branded-deck.pptx'), { slides } = pptxToSlides(o), fresh = slidesToPptx(plain(slides), { w: 720, h: 540 }, 'x');
    const at = slides.map(p => ({ slide: p.slide, changed: false }));
    const a = mergePptx(o, fresh, at), b = mergePptx(o, fresh, at, undefined, [{ src: 'ppt/slides/slide1.xml#2', paras: '<a:p/>' }, { src: 'ppt/slideMasters/slideMaster1.xml#99999', paras: '<a:p/>' }]);
    expect(s(b, 'ppt/slideMasters/slideMaster1.xml')).toBe(s(a, 'ppt/slideMasters/slideMaster1.xml'));
  });
  it('a project keeps only a real master source and the edited mark', () => {
    const base = { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], covers: [] };
    const p = sanitizePage({ ...base, frames: [{ id: 'LYTF:a', x: 0, y: 0, w: 10, h: 10, html: 'x', src: 'ppt/slideLayouts/slideLayout2.xml#5', mEdit: true }, { id: 'LYTF:b', x: 0, y: 0, w: 10, h: 10, html: 'x', src: '../../etc/passwd#1', mEdit: 'yes' }] });
    expect(p.frames[0].src).toBe('ppt/slideLayouts/slideLayout2.xml#5'); expect(p.frames[0].mEdit).toBe(true);
    expect(p.frames[1].src).toBeUndefined(); expect(p.frames[1].mEdit).toBeUndefined();
  });
});

describe('a design on an opened deck', () => {
  it('goes into the theme its masters use: fonts and accent', () => {
    const o = load('branded-deck.pptx'), { slides } = pptxToSlides(o);
    const m = mergePptx(o, slidesToPptx(plain(slides), { w: 720, h: 540 }, 'x'), slides.map(p => ({ slide: p.slide, changed: false })), { head: 'Georgia', body: 'Verdana', accent: '#1F7A4D' });
    const th = Object.keys(unzipSync(m)).filter(n => /^ppt\/theme\/theme\d+\.xml$/.test(n)).map(n => s(m, n)).join('');
    expect(th).toMatch(/majorFont>\s*<a:latin typeface="Georgia"/);
    expect(th).toMatch(/minorFont>\s*<a:latin typeface="Verdana"/);
    expect(th).toContain('<a:accent1><a:srgbClr val="1F7A4D"/></a:accent1>');
  });
  it('a font name that is not plain is not written', () => {
    const o = load('branded-deck.pptx'), { slides } = pptxToSlides(o), fresh = slidesToPptx(plain(slides), { w: 720, h: 540 }, 'x');
    const at = slides.map(p => ({ slide: p.slide, changed: false }));
    const m = mergePptx(o, fresh, at, { head: 'X"/><evil', body: 'Verdana', accent: '#1F7A4D' });
    expect(s(m, 'ppt/theme/theme1.xml')).toBe(s(mergePptx(o, fresh, at), 'ppt/theme/theme1.xml'));
  });
});

describe("a document's own styles on list items and table cells", () => {
  it('go to Word as that style and the list item comes back with it', () => {
    const styles = [{ id: 'Callout', name: 'Callout', css: 'font-weight:700' }];
    const bytes = htmlToDocx('<ul><li data-pstyle="Callout">A</li></ul><table><tbody><tr><td data-pstyle="Callout">B</td></tr></tbody></table>', { ...page, styles }, 'T');
    const xml = s(bytes, 'word/document.xml');
    expect(xml.match(/<w:pStyle w:val="Callout"\/>/g)?.length).toBe(2);
    expect(docxToHtml(bytes).html).toMatch(/<li data-pstyle="Callout"/);
  });
});

describe('form fields', () => {
  it('a check box and a date are saved as their text shows them', () => {
    const xml = s(htmlToDocx('<p><span data-cc="check" data-cc-on="0">☒</span> <span data-cc="check" data-cc-on="1">☐</span> <span data-cc="date" data-cc-on="2026-01-01">2026-07-04</span></p>', page, 'T'), 'word/document.xml');
    expect(xml.match(/<w14:checked w14:val="(\d)"\/>/g)).toEqual(['<w14:checked w14:val="1"/>', '<w14:checked w14:val="0"/>']);
    expect(xml).toContain('w:fullDate="2026-07-04T00:00:00Z"');
  });
  it('a date typed as words keeps the date it had', () => {
    const xml = s(htmlToDocx('<p><span data-cc="date" data-cc-on="2026-01-01">next week</span></p>', page, 'T'), 'word/document.xml');
    expect(xml).toContain('w:fullDate="2026-01-01T00:00:00Z"');
  });
});

describe('a later Word section with a first page of its own and no headers of its own', () => {
  it('keeps the first-page header of the section before', () => {
    const html = '<p>a</p><p data-break="1" data-sect="a4" data-sid="s1"><br></p><p>b</p><p data-break="1" data-sect="a4" data-sid="s2"><br></p><p>c</p>';
    const hf = { titlePg: true, header: { html: '<p>Head</p>' }, firstHeader: { html: '<p>First head</p>' } };
    const bytes = htmlToDocx(html, { ...page, sects: { s1: { hf } } }, 'T');
    /* the last section: its headers taken away, its first page kept on */
    const z = unzipSync(bytes); let doc = strFromU8(z['word/document.xml']);
    const last = doc.lastIndexOf('<w:sectPr');
    let tail = doc.slice(last).replace(/<w:(header|footer)Reference\b[^>]*\/>/g, '');
    if (!/<w:titlePg\b/.test(tail)) tail = tail.replace('</w:sectPr>', '<w:titlePg/></w:sectPr>');
    doc = doc.slice(0, last) + tail; z['word/document.xml'] = strToU8(doc);
    const back = docxToHtml(zipSync(z));
    const lastSid = Object.keys(back.page.sects ?? {}).pop()!;
    const hf2 = back.page.sects![lastSid].hf;
    expect(hf2?.titlePg).toBe(true);
    expect(hf2?.firstHeader?.html).toContain('First head');
  });
});
