// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { makeOffice } from '../src/office/make-file';
import { redline } from '../src/office/redline';
import { same } from '../src/office/pairs';
import { changeOffice, wordBlocks, type Block } from '../src/office/changes';
import { docxToHtml } from '../src/office/docx-io';
const doc = async (name: string, blocks: object[]) => ({ name, bytes: (await makeOffice(name, { title: 'Agreement', blocks })).bytes });
const T = (text: string, kind = 'paragraph') => ({ kind, text });
/* the document as it reads with every change accepted (or rejected) */
const read = (b: Uint8Array, accept: boolean) => { const d = new DOMParser().parseFromString(`<body>${docxToHtml(b).html}</body>`, 'text/html').body; d.querySelectorAll(accept ? 'del[data-rev]' : 'ins[data-rev]').forEach(e => e.remove()); return [...d.querySelectorAll('p,h1,h2,h3,li,td')].filter(e => !e.querySelector('p,li')).map(e => e.textContent!.replace(/\s+/g, ' ').trim()).filter(Boolean); };
const OLD = [T('Terms', 'heading 1'), T('The rent is 1,500 a month in 2025.'), T('The tenant pays for heat.'), { kind: 'bullets', items: ['Pay on day one', 'Keep it clean'] }, { kind: 'table', rows: [['Item', 'Price'], ['Desk', '200']] }, T('Signed in Ottawa.')];
const NEW = [T('Terms', 'heading 1'), T('A new first line about who signs.'), T('The rent is 1,650 a month in 2026.'), { kind: 'bullets', items: ['Pay on day two', 'Keep it clean'] }, { kind: 'table', rows: [['Item', 'Price'], ['Desk', '250']] }, T('Signed in Ottawa.'), T('One more line at the end.')];
describe('two versions of a Word document', () => {
  it('accepted, it says what the new one says; rejected, what the old one did', async () => {
    const a = await doc('a.docx', OLD), b = await doc('b.docx', NEW), r = await redline(a, b); expect(r.left).toBe(0); expect(read(r.bytes!, true)).toEqual(read(b.bytes, true)); expect(read(r.bytes!, false)).toEqual(read(a.bytes, true));
    /* only the words that changed are marked */
    const d = new DOMParser().parseFromString(docxToHtml(r.bytes!).html, 'text/html'); expect([...d.querySelectorAll('del')].map(e => e.textContent!.trim())).toContain('1,500'); expect([...d.querySelectorAll('del')].some(e => /rent is/.test(e.textContent!))).toBe(false);
  });
  it('the same document gives nothing to mark', async () => { const a = await doc('a.docx', OLD); expect(await redline(a, { ...a, name: 'b.docx' })).toEqual({ bytes: null, marked: 0, left: 0 }); });
  it('any mix of changes comes out right', async () => {
    let s = 7; const rnd = (n: number) => (s = (s * 1103515245 + 12345) & 0x7fffffff) % n, W = 'alpha beta gamma delta rent price office lease tenant key day month year'.split(' ');
    for (let k = 0; k < 6; k++) { const line = () => T(Array.from({ length: 4 + rnd(9) }, () => W[rnd(W.length)]).join(' ')), old = Array.from({ length: 12 }, line), now = old.flatMap(x => { const q = rnd(6); return q === 0 ? [] : q === 1 ? [x, line()] : q === 2 ? [T(x.text.split(' ').map(w => (rnd(4) ? w : W[rnd(W.length)])).join(' '))] : [x]; }); if (!now.length) continue;
      const a = await doc('a.docx', old), b = await doc('b.docx', now), r = await redline(a, b); if (!r.bytes) continue; expect(read(r.bytes, true), `round ${k}`).toEqual(read(b.bytes, true)); expect(read(r.bytes, false)).toEqual(read(a.bytes, true)); }
  });
  it('pairs what is the same, in order', () => { expect(same(['a', 'b', 'c', 'd'], ['a', 'x', 'c', 'd'])).toEqual([[0, 0], [2, 2], [3, 3]]); expect(same([], ['a'])).toEqual([]); });
  it('keeps to its numbers', async () => { const a = await doc('a.docx', OLD), l: Block[] = await wordBlocks(a); expect(l[1].kind).toBe('heading 1'); expect((await changeOffice(a, [{ do: 'delete', block: l[1].block }])).done[0].before).toBe('Terms'); });
});
