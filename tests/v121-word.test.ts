// @vitest-environment happy-dom
// Version 1.2 findings, Word: WD-01 to WD-09. One word of a paragraph is changed; everything else in it stays Word's own.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { strFromU8 } from 'fflate';
import { safeUnzip } from '../src/formats/zip';
import { mergeDocx } from '../src/office/package';
import { docxToHtml, htmlToDocx, picturesForWord } from '../src/office/docx-io';
import { brokenPart } from '../src/office/check-package';

const file = (n: string) => new Uint8Array(readFileSync(`tests/fixtures/v121/wd-${n}.docx`));
const body = (b: Uint8Array) => strFromU8(safeUnzip(b)['word/document.xml']);
/* (a moment between saves lets the test's DOM let go of the files it has read) */
async function save(o: Uint8Array, edit: (h: string) => string) { await new Promise(r => setTimeout(r)); const d = docxToHtml(o); return mergeDocx(o, htmlToDocx(await picturesForWord(edit(d.html)), d.page, 'x', { keep: true, bases: d.bases })); }
const para = (xml: string, word: string) => [...xml.matchAll(/<w:p\b(?:[^>]*\/>|[\s\S]*?<\/w:p>)/g)].map(m => m[0]).find(p => p.includes(word)) ?? '';
/* what follows the changed word, as Word wrote it */
const rest = (p: string) => p.slice(p.indexOf('</w:r>') + 6);

describe('one word changed in a paragraph', () => {
  it.each(['Choice', 'Combo', 'Date', 'Locked', 'Rich', 'AllCaps', 'Spacing', 'Double', 'Raised', 'Scale', 'Border', 'LinkTip', 'Roman', 'Abbrev'])('WD-02 to WD-08: the rest of "%s" is untouched', async k => {
    const o = file('forms'), out = await save(o, h => h.replace(`${k} Change`, `${k} Update`)), was = para(body(o), `${k} Change`), now = para(body(out), `${k} Update`);
    expect(now).not.toBe(''); expect(rest(now)).toBe(rest(was)); expect(brokenPart(out, 'docx', o)).toBe(brokenPart(o, 'docx'));
  });
  it('WD-01, WD-02: live fields and a picture\'s description survive five saves', async () => {
    const o = file('fields'); let cur: Uint8Array = o;
    for (let i = 0; i < 5; i++) cur = await save(cur, h => h.replaceAll(i ? `Step${i}` : 'Change', `Step${i + 1}`));
    for (const k of ['Field', 'Calc', 'Merge', 'Reference', 'Counter', 'Picture', 'WebLink', 'Control']) expect(rest(para(body(cur), `${k} Step5`))).toBe(rest(para(body(o), `${k} Change`)));
    expect(body(cur)).toMatch(/MERGEFIELD Customer/); expect(body(cur)).toMatch(/descr="Blue sample"/);
  }, 60_000);
  it('WD-06: the letters changed keep what Write does not show of them', async () => {
    const out = await save(file('forms'), h => h.replace(/(Spacing Change <\/span>)?(<span[^>]*>)?MixedCase/g, m => m.replace('MixedCase', 'OtherCase')));
    expect(para(body(out), 'Spacing Change')).toMatch(/<w:spacing w:val="50"\/>[\s\S]*OtherCase/); expect(para(body(out), 'Raised Change')).toMatch(/<w:position w:val="10"\/>[\s\S]*OtherCase/);
  });
  it.each([['its heading', 'Contents'], ['its first line', 'Introduction'], ['its last line', 'Details']])('a table of contents with a change in %s still ends, so the rest of the document stays Word\'s own', async (_k, word) => {
    const ends = (b: Uint8Array) => ['begin', 'end'].map(t => body(b).split(`w:fldCharType="${t}"`).length);
    const o = new Uint8Array(readFileSync('tests/fixtures/office-corpus/toc.docx')), marked = (b: Uint8Array) => docxToHtml(b).html.match(/data-ox="/g)!.length, all = marked(o); let cur: Uint8Array = o;
    for (let i = 0; i < 2; i++) {
      cur = await save(cur, h => h.replace(i ? `Step${i}` : word, `Step${i + 1}`));
      const [a, z] = ends(cur); expect(a).toBe(z); expect(body(cur)).toContain(`Step${i + 1}`);
      expect(marked(cur)).toBe(all);
      for (const k of ['Text of Introduction.', 'Text of Details.']) expect(para(body(cur), k)).toBe(para(body(o), k));
    }
  }, 60_000);
  it.each(['office-corpus/libreoffice-word', 'office-r5/r5-features'])('a section that ends in a paragraph with words gains no empty paragraph (%s)', async name => {
    const o = new Uint8Array(readFileSync(`tests/fixtures/${name}.docx`)), ends = (b: Uint8Array) => [...body(b).matchAll(/<w:p\b[^>]*>(?:(?!<\/w:p>)[\s\S])*?<w:sectPr\b(?:(?!<\/w:p>)[\s\S])*<\/w:p>/g)].map(m => m[0].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim());
    let cur: Uint8Array = o; expect(ends(o).join('')).not.toBe('');
    for (let i = 0; i < 3; i++) { cur = await save(cur, h => h); expect(ends(cur)).toEqual(ends(o)); expect(body(cur)).not.toContain('<!--PB'); expect(brokenPart(cur, 'docx', o)).toBe(brokenPart(o, 'docx')); }
    /* words added after it: the section ends after them */
    const last = ends(o)[0].split(' ').pop()!, more = await save(o, h => h.replace(new RegExp(`${last.replace('.', '\\.')}((?:</span>)?</p>)`), `${last}$1<p>Added at the end</p>`));
    expect(ends(more)).toEqual(['Added at the end']);
  }, 60_000);
  it('WD-09: a space that does not break, changed to one that does, is saved', async () => {
    const out = await save(file('forms'), h => h.replace(/alpha(?:&nbsp;|\u00a0)beta/, 'alpha beta'));
    expect(body(file('forms'))).toContain('alpha\u00a0beta'); expect(body(out)).toContain('alpha beta'); expect(body(out)).not.toContain('alpha\u00a0beta');
    expect(body(await save(out, h => h.replace('alpha beta', 'alpha\u00a0beta')))).toContain('alpha\u00a0beta');
  });
});
