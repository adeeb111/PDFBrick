// @vitest-environment happy-dom
// 1.1 Part 9: Write's navigation pane, cross-references and text blocks.
import { describe, it, expect, vi, beforeEach } from 'vitest';
const H = vi.hoisted(() => ({ answer: null as null | Record<string, unknown>, toasts: [] as string[] }));
vi.mock('../src/app/form', async orig => ({ ...(await orig<typeof import('../src/app/form')>()), askForm: async () => H.answer }));
vi.mock('../src/app/dom', async orig => ({ ...(await orig<typeof import('../src/app/dom')>()), toast: (m: string) => { H.toasts.push(m); } }));
import { unzipSync, strFromU8 } from 'fflate';
import { contents } from '../src/office/flow';
import { htmlToDocx, docxToHtml } from '../src/office/docx-io';
import { headingsIn, fillNav, insertXref, saveBlock, readBlocks, putBlock, followRef } from '../src/office/write-nav';
import { sanitizeHtml } from '../src/text/sanitize';

const DOC = '<h1 data-hid="_Ref000000001">Intro</h1><p>See <span data-xref="_Ref000000001" data-show="text">x</span> on page <span data-xref="_Ref000000001" data-show="page">#</span>.</p><h2>Plan</h2><p>Body</p>';
const page = { w: 612, h: 792, margin: 72 };

beforeEach(() => { H.answer = null; H.toasts.length = 0; localStorage.clear(); document.body.innerHTML = ''; });

describe('cross-references', () => {
  it('are filled in from their heading: its words, or the page it is on', () => {
    const out = contents(DOC, [3, 5]);
    expect(out).toContain('data-show="text">Intro</span>');
    expect(out).toContain('data-show="page">3</span>');
  });
  it('say so when their heading is gone', () => {
    expect(contents('<p><span data-xref="_Ref9" data-show="text">x</span></p>')).toContain('(heading not found)');
  });
  it('survive cleaning, and go to Word as REF and PAGEREF fields to a bookmark on the heading', () => {
    expect(sanitizeHtml(DOC, true)).toBe(DOC);
    const z = unzipSync(htmlToDocx(contents(DOC, [3, 5]), page, 'T'));
    const xml = strFromU8(z['word/document.xml']);
    expect(xml).toMatch(/<w:bookmarkStart w:id="\d+" w:name="_Ref000000001"\/>/);
    expect(xml).toContain('REF _Ref000000001 \\h');
    expect(xml).toContain('PAGEREF _Ref000000001 \\h');
    /* and come back from Word as they went */
    const back = docxToHtml(htmlToDocx(contents(DOC, [3, 5]), page, 'T')).html;
    expect(back).toContain('data-hid="_Ref000000001"');
    expect(back).toMatch(/<span data-xref="_Ref000000001" data-show="text">Intro<\/span>/);
    expect(back).toMatch(/<span data-xref="_Ref000000001" data-show="page">3<\/span>/);
  });
  it('are put in at the caret, giving the heading a bookmark name', async () => {
    const ed = document.createElement('div'); ed.className = 'ork-frame'; ed.contentEditable = 'true';
    ed.innerHTML = '<h1>One</h1><p>Text here</p><h2>Two</h2>';
    document.body.append(ed);
    const p = ed.querySelector('p')!.firstChild!, r = document.createRange(); r.setStart(p, 4); r.collapse(true);
    getSelection()!.removeAllRanges(); getSelection()!.addRange(r);
    H.answer = { to: '1', show: 'text' };
    expect(await insertXref(ed, () => undefined)).toBe(true);
    const h2 = ed.querySelector('h2')!;
    expect(h2.dataset.hid).toMatch(/^_Ref\d{9}$/);
    const span = ed.querySelector<HTMLElement>('span[data-xref]')!;
    expect(span.dataset.xref).toBe(h2.dataset.hid);
    expect(span.textContent).toBe('Two');
    expect(ed.querySelector('p')!.textContent).toBe('TextTwo here');
    /* a click on it goes to the heading */
    expect(followRef(span)).toBe(true);
    expect(getSelection()!.anchorNode).toBe(h2);
  });
  it('from Word, one to a bookmark that is not on a heading stays its words', () => {
    const html = '<p data-hid="_Ref000000007">Table 1</p><p>See <span data-xref="_Ref000000007" data-show="text">Table 1</span></p>';
    const back = docxToHtml(htmlToDocx(html, page, 'T')).html;
    expect(back).not.toContain('data-xref');
    expect(back).toContain('See Table 1');
  });
  it('need a heading to point at', async () => {
    const ed = document.createElement('div'); ed.innerHTML = '<p>No headings</p>';
    expect(await insertXref(ed, () => undefined)).toBe(false);
    expect(H.toasts[0]).toMatch(/no headings/);
  });
});

describe('navigation pane', () => {
  it('lists the headings by level, leaving out a table of contents and empty ones', () => {
    const ed = document.createElement('div');
    ed.innerHTML = '<div data-toc="1"><h1>Contents</h1></div><h1>A</h1><h2>B</h2><h3> </h3><h3>C</h3>';
    expect(headingsIn(ed).map(h => h.textContent)).toEqual(['A', 'B', 'C']);
    const pane = document.createElement('div');
    fillNav(pane, ed);
    const items = [...pane.querySelectorAll<HTMLElement>('[data-h]')];
    expect(items.map(b => b.textContent)).toEqual(['A', 'B', 'C']);
    expect(items.map(b => b.style.paddingInlineStart)).toEqual(['8px', '22px', '36px']);
  });
  it('says how to get headings when there are none', () => {
    const pane = document.createElement('div');
    fillNav(pane, null);
    expect(pane.textContent).toMatch(/Heading 1/);
  });
});

describe('text blocks', () => {
  it('keep the selection with its look, and put it back at a caret', async () => {
    const src = document.createElement('div'); src.innerHTML = '<p><b>Adeeb</b> Khan<span data-xref="_Ref1">Intro</span></p>'; document.body.append(src);
    const r = document.createRange(); r.selectNodeContents(src.querySelector('p')!);
    H.answer = { name: 'Signature' };
    await saveBlock(r);
    expect(readBlocks()).toEqual([{ name: 'Signature', html: '<b>Adeeb</b> KhanIntro' }]);
    /* a second block of the same name replaces it */
    H.answer = { name: 'Signature' };
    await saveBlock(r);
    expect(readBlocks()).toHaveLength(1);
    const ed = document.createElement('div'); ed.contentEditable = 'true'; ed.innerHTML = '<p>x</p>'; document.body.append(ed);
    const at = document.createRange(); at.setStart(ed.querySelector('p')!.firstChild!, 1); at.collapse(true);
    getSelection()!.removeAllRanges(); getSelection()!.addRange(at);
    document.execCommand = vi.fn(() => true) as never;
    expect(putBlock(ed, readBlocks()[0])).toBe(true);
    expect(document.execCommand).toHaveBeenCalledWith('insertHTML', false, '<b>Adeeb</b> KhanIntro');
  });
  it('need a selection, and a name', async () => {
    await saveBlock(null);
    expect(H.toasts[0]).toMatch(/Select/);
    const src = document.createElement('div'); src.textContent = 'words'; document.body.append(src);
    const r = document.createRange(); r.selectNodeContents(src);
    H.answer = { name: '  ' };
    await saveBlock(r);
    expect(readBlocks()).toEqual([]);
  });
  it('ignore damaged storage', () => {
    localStorage.setItem('pdfbrick.textBlocks', '{bad');
    expect(readBlocks()).toEqual([]);
    localStorage.setItem('pdfbrick.textBlocks', JSON.stringify([{ name: 1 }, { name: 'ok', html: '<p>x</p>' }]));
    expect(readBlocks()).toEqual([{ name: 'ok', html: '<p>x</p>' }]);
  });
});
