// @vitest-environment happy-dom
// Third round, Word and PowerPoint: a deck keeps its own slide size, and what was not edited on a slide stays as the
// file had it (struck words, a cropped picture, "a)"); replacing, Enter and Accept all are steps of a tracked text; a
// text on its own paper makes a PDF of that size; an RTF or web page named .doc opens.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import { decide, keepStep, replaceTracked, trackEdits, undoTracked } from '../src/office/track';
import { docxToHtml, htmlToDocx } from '../src/office/docx-io';
import { picturesToPng, pptxToSlides, slidesToPptx } from '../src/office/pptx-io';
import { deckFile } from '../src/office/write-file';
import { slideSig } from '../src/office/origin';
import { fromOld, isOld } from '../src/office/old-office';
import { emptyPage, type DPage } from '../src/draw/model';

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));
const EMU = 12700, REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
/* a deck of one 720 x 405 pt slide holding these shapes; rIdPic is a picture */
const deck = (shapes: string): Uint8Array => {
  const z = unzipSync(slidesToPptx([emptyPage()], { w: 720, h: 405 }, 'deck'));
  const at = 'ppt/slides/slide1.xml', rels = 'ppt/slides/_rels/slide1.xml.rels';
  z[at] = strToU8(strFromU8(z[at]).replace('</p:spTree>', `${shapes}</p:spTree>`));
  z[rels] = strToU8(strFromU8(z[rels]).replace('</Relationships>', `<Relationship Id="rIdPic" Type="${REL}/image" Target="../media/own.png"/></Relationships>`));
  z['ppt/media/own.png'] = PNG;
  return zipSync(z);
};
const xfrm = (x: number, y: number, w: number, h: number, a = '') => `<a:xfrm${a}><a:off x="${x * EMU}" y="${y * EMU}"/><a:ext cx="${w * EMU}" cy="${h * EMU}"/></a:xfrm>`;
const box = (id: number, paras: string, y = 40) => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Words ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(40, y, 300, 60)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/>${paras}</p:txBody></p:sp>`;
const run = (s: string, a = '') => `<a:r><a:rPr lang="en-US" sz="1800"${a}/><a:t>${s}</a:t></a:r>`;
const slide1 = (b: Uint8Array) => strFromU8(unzipSync(b)['ppt/slides/slide1.xml']);
/* opened, changed and saved back into the file */
const saved = async (orig: Uint8Array, edit: (p: DPage) => void, pictures = false): Promise<string> => {
  const d = pptxToSlides(orig);
  if (pictures) await picturesToPng(d.slides, d.turns, d.crops);
  const sigs = new Map(d.slides.map(p => [p.slide!, slideSig(p)]));
  edit(d.slides[0]);
  return slide1((await deckFile('deck', d.size, structuredClone(d.slides), d.slides, [null], orig, sigs)).bytes);
};
const words = (p: DPage, from: string, to: string) => { const f = p.frames.find(q => q.html.includes(from))!; f.html = f.html.replace(from, () => to); };

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); document.body.innerHTML = ''; });

describe('PowerPoint: what was not edited stays', () => {
  it('a deck is saved at its own slide size, also before the viewer has opened it', async () => {
    const { controller, renderer } = await import('../src/app/state'), { drawings } = await import('../src/draw/store');
    const pdf = await PDFDocument.create(); pdf.addPage([720, 540]);
    const id = await controller.open('deck.pdf', await pdf.save());
    const p = emptyPage(); p.covers.push({ id: 'CV:bg1', x: 0, y: 0, w: 720, h: 540, fill: '#224466' });
    drawings.change(id, 0, q => Object.assign(q, p));
    vi.spyOn(renderer, 'withDoc').mockImplementation((async (b: Uint8Array, fn: (e: never, d: never) => unknown) => {
      const pages = (await PDFDocument.load(b)).getPages().map(q => ({ size: q.getSize() }));
      return fn({} as never, { pages } as never);
    }) as never);
    vi.spyOn(renderer, 'pixels').mockResolvedValue({ width: 1, height: 1, data: new Uint8ClampedArray([255, 255, 255, 255]) } as never);
    const out: Uint8Array[] = [], write = await import('../src/office/write-file'), real = write.deckFile;
    vi.spyOn(write, 'deckFile').mockImplementation(async (...a) => { const r = await real(...a); out.push(r.bytes); return r; });
    await (await import('../src/office/saveas')).downloadOffice(id, 'pptx');
    const z = unzipSync(out[0]);
    expect(strFromU8(z['ppt/presentation.xml'])).toContain(`<p:sldSz cx="${720 * EMU}" cy="${540 * EMU}"`);
    const s = strFromU8(z['ppt/slides/slide1.xml']);
    expect(s).toContain('<p:bg>'); expect(s).not.toContain('name="Cover"');
  });
  it('a struck price, raised and lowered words and spacing are read and written', async () => {
    const orig = deck(box(5, `<a:p>${run('Was 90', ' strike="sngStrike"')}${run(' now 70 m')}${run('2', ' baseline="30000"')}${run('x', ' baseline="-25000"')}${run('wide', ' spc="300"')}</a:p>`));
    const html = pptxToSlides(orig).slides[0].frames.map(f => f.html).join('');
    expect(html).toMatch(/line-through[^>]*>Was 90/); expect(html).toContain('<sup>2</sup>'); expect(html).toContain('<sub>x</sub>'); expect(html).toMatch(/letter-spacing: ?3px/);
    /* (the paragraph written anew: another run in it) */
    const s = await saved(orig, p => words(p, ' now 70 m', ' now <b>70</b> m'));
    const of = (t: string) => new RegExp(`<a:rPr([^>]*)>(?:(?!</a:r>).)*<a:t>${t}</a:t>`).exec(s)![1];
    expect(of('Was 90')).toContain('strike="sngStrike"'); expect(of('2')).toContain('baseline="30000"'); expect(of('x')).toContain('baseline="-25000"'); expect(of('wide')).toContain('spc="300"');
    expect(of('70')).not.toContain('strike');
  });
  it('a background not changed here stays as the file says it; one chosen here is written', async () => {
    const bg = '<p:bg><p:bgPr><a:solidFill><a:schemeClr val="accent1"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>', z = unzipSync(deck(box(5, `<a:p>${run('Hello')}</a:p>`)));
    z['ppt/slides/slide1.xml'] = strToU8(strFromU8(z['ppt/slides/slide1.xml']).replace(/(<p:cSld[^>]*>)/, `$1${bg}`));
    const orig = zipSync(z);
    expect(await saved(orig, p => words(p, 'Hello', 'Hello there'))).toContain(bg);
    const other = await saved(orig, p => { p.covers.find(c => c.id.startsWith('CV:bg'))!.fill = '#224466'; });
    expect(other).toContain('<a:srgbClr val="224466"/>'); expect(other).not.toContain(bg);
  });
  it('a list numbered a) keeps its bracket when its words are written anew', async () => {
    const it1 = (type: string, t: string) => `<a:p><a:pPr marL="342900" indent="-342900"><a:buAutoNum type="${type}"/></a:pPr>${run(t)}</a:p>`;
    const s = await saved(deck(box(5, it1('alphaLcParenR', 'first') + it1('alphaLcParenR', 'second')) + box(6, it1('arabicParenBoth', 'third'), 200)), p => { words(p, 'second', 'second <b>more</b>'); words(p, 'third', 'third <b>more</b>'); });
    expect(s.match(/type="alphaLcParenR"/g)).toHaveLength(2); expect(s).toContain('type="arabicParenBoth"'); expect(s).not.toContain('Period"');
  });
  it('a cropped and turned picture stays the file\'s own when something else on its slide is edited, and when it is moved', async () => {
    /* (what the browser does to draw it: here any picture drawn is these bytes) */
    vi.stubGlobal('Image', class { src = ''; naturalWidth = 40; naturalHeight = 30; async decode() { /* read */ } });
    const make = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((n: string) => (n === 'canvas' ? { width: 0, height: 0, getContext: () => ({ translate() {}, rotate() {}, drawImage() {} }), toDataURL: () => `data:image/png;base64,${btoa(String.fromCharCode(...PNG, 7))}` } : make(n))) as never);
    const pic = `<p:pic><p:nvPicPr><p:cNvPr id="7" name="Photo" descr="A blue square"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rIdPic"/><a:srcRect l="10000" t="20000"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(400, 100, 120, 80, ' rot="1800000"')}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:ln w="12700"/></p:spPr></p:pic>`;
    const orig = deck(box(5, `<a:p>${run('Hello')}</a:p>`) + pic);
    const kept = await saved(orig, p => words(p, 'Hello', 'Hello there'), true);
    expect(kept).toContain('Hello there'); expect(kept).toContain('descr="A blue square"'); expect(kept).toContain('<a:srcRect l="10000" t="20000"/>'); expect(kept).toContain(xfrm(400, 100, 120, 80, ' rot="1800000"'));
    const moved = await saved(orig, p => { p.pics[0].x += 20; }, true);
    expect(moved).toContain('descr="A blue square"'); expect(moved).toContain(xfrm(420, 100, 120, 80, ' rot="1800000"'));
  });
});

describe('a text with its changes tracked', () => {
  const start = (html: string) => {
    document.body.innerHTML = `<div id="root"><div class="box" contenteditable="true">${html}</div></div>`;
    const root = document.getElementById('root')!, ed = root.firstElementChild as HTMLElement;
    return { root, ed, stop: trackEdits(root, () => true) };
  };
  const caret = (n: Node, at: number) => { const r = document.createRange(); r.setStart(n, at); r.collapse(true); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); };
  it('Replace all marks the old words deleted and the new ones put in, in their look', () => {
    const r = replaceTracked('<p>The <b>total</b> is a total.</p><p>to<i>tal</i></p>', /total/g, 'sum');
    expect(r.n).toBe(3);
    const d = new DOMParser().parseFromString(`<body>${r.html}</body>`, 'text/html');
    /* (a word part plain and part italic is marked in both parts, each in its look) */
    expect([...d.querySelectorAll('del[data-rev]')].map(e => e.textContent)).toEqual(['total', 'total', 'to', 'tal']);
    expect([...d.querySelectorAll('ins[data-rev]')].map(e => e.textContent)).toEqual(['sum', 'sum', 'sum']);
    expect(d.querySelector('b ins')?.textContent).toBe('sum');
    d.querySelectorAll('del').forEach(e => e.remove());
    expect([...d.querySelectorAll('p')].map(p => p.textContent)).toEqual(['The sum is a sum.', 'sum']);
    /* (words already marked deleted are not found again) */
    expect(replaceTracked(r.html, /total/g, 'x').n).toBe(0);
  });
  it('a paragraph parted with Enter is marked, goes to Word so, and is one again when rejected', () => {
    const { ed, stop } = start('<p>One two</p>');
    (document as unknown as { execCommand: (c: string) => boolean }).execCommand = c => {
      if (c !== 'insertParagraph') return false;
      const p = ed.querySelector('p')!, q = p.cloneNode(false) as HTMLElement; q.append('\u00a0two'); (p.firstChild as Text).data = 'One'; p.after(q); caret(q.firstChild!, 0);
      ed.dispatchEvent(new Event('input', { bubbles: true })); return true;
    };
    caret(ed.querySelector('p')!.firstChild!, 3);
    ed.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertParagraph', bubbles: true, cancelable: true }));
    expect(ed.querySelectorAll('p')).toHaveLength(2);
    expect(ed.querySelector('p')!.dataset.mk).toMatch(/^ins\|/);
    expect(strFromU8(unzipSync(htmlToDocx(ed.innerHTML, { w: 595, h: 842, margin: 72 }, 'a'))['word/document.xml'])).toMatch(/<w:pPr>(?:(?!<\/w:pPr>).)*<w:rPr><w:ins /);
    decide(ed, false, true);
    expect([...ed.querySelectorAll('p')].map(p => p.textContent)).toEqual(['One two']);
    stop();
  });
  it('Accept all is a step of its own: Undo brings the marks back, then takes back the typing', () => {
    const { root, ed, stop } = start('<p>Hello</p>');
    caret(ed.querySelector('p')!.firstChild!, 5);
    ed.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: ' new', bubbles: true, cancelable: true }));
    expect(ed.querySelectorAll('ins')).toHaveLength(1);
    decide(ed, true, true); caret(ed.querySelector('p')!.firstChild!, 1);
    expect(ed.querySelectorAll('ins')).toHaveLength(0); expect(ed.textContent).toBe('Hello new');
    expect(undoTracked(root)).toBe(true); expect(ed.querySelector('ins')?.textContent).toBe(' new');
    expect(undoTracked(root)).toBe(true); expect(ed.textContent).toBe('Hello');
    /* (words replaced everywhere too) */
    keepStep(ed); ed.innerHTML = '<p>Bye</p>'; caret(ed.querySelector('p')!.firstChild!, 1);
    expect(undoTracked(root)).toBe(true); expect(ed.textContent).toBe('Hello');
    stop();
  });
  it('says that a look given to the words is not tracked', () => {
    document.body.innerHTML = '<div id="root"><div contenteditable="true"><p>Hello</p></div></div>';
    const root = document.getElementById('root')!, ed = root.firstElementChild as HTMLElement; let said = 0;
    const stop = trackEdits(root, () => true, () => { said++; }); caret(ed.querySelector('p')!.firstChild!, 1);
    ed.dispatchEvent(new InputEvent('beforeinput', { inputType: 'formatBold', bubbles: true, cancelable: true }));
    expect(said).toBe(1); stop();
  });
});

describe('papers and files under another name', () => {
  it('an A5 text and a label make a PDF of their own size', async () => {
    const layout = await import('../src/office/newfile'), seen: unknown[] = [];
    vi.spyOn(layout, 'layOut').mockImplementation(async (pages, _pdf, _mode, _slides, paper) => { seen.push([paper, Math.round(pages.get(0)!.frames[0].w)]); return new Uint8Array(); });
    const { ownPdf } = await import('../src/office/own-pdf');
    const a5 = await ownPdf('a.docx', htmlToDocx('<p>Hello</p>', { w: 420, h: 595, margin: 36 }, 'a'));
    const label = await ownPdf('b.docx', htmlToDocx('<p>Hello</p>', { w: 200, h: 150, margin: 20 }, 'b'));
    expect(seen).toEqual([[{ w: 420, h: 595 }, 348], [{ w: 200, h: 150 }, 160]]);
    expect([...a5.notes, ...label.notes].filter(n => /paper/.test(n))).toEqual([]);
  });
  it('an RTF text or a web page named .doc is read as what it is; anything else is still refused', async () => {
    const text = async (s: string) => { const b = strToU8(s, true); expect(isOld('a.doc', b)).toBe(true); const n = await fromOld('a.doc', b); expect(n.name).toBe('a.docx'); return docxToHtml(n.bytes).html; };
    expect(await text('{\\rtf1\\ansi Some \\b bold\\b0  words}')).toMatch(/Some .*bold.* words/);
    const web = await text('<html><head><meta charset="windows-1252"><title>T</title></head><body><h1>Caf\u00e9</h1><p>Words</p><script>no()</script></body></html>');
    expect(web).toContain('Caf\u00e9'); expect(web).toContain('Words'); expect(web).not.toContain('no()');
    expect(isOld('a.doc', strToU8('only some words'))).toBe(false); expect(isOld('a.xls', strToU8('{\\rtf1 x}'))).toBe(false);
  });
});
