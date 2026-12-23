// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { makeOffice } from '../src/office/make-file';
import { redline } from '../src/office/redline';
import { same } from '../src/office/pairs';
import { changeOffice, wordBlocks, type Block } from '../src/office/changes';
import { docxToHtml } from '../src/office/docx-io';
import { decide } from '../src/office/track';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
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

/* a Word file with this body, as Word writes it */
const xml = (b: Uint8Array) => strFromU8(unzipSync(b)['word/document.xml']);
const raw = async (body: string, notes = false) => {
  const z = unzipSync((await doc('a.docx', [T('x')])).bytes), put = (n: string, f: (s: string) => string) => { z[n] = strToU8(f(strFromU8(z[n]))); };
  put('word/document.xml', s => s.replace(/(<w:body>)[\s\S]*?(<w:sectPr[\s\S]*<\/w:body>)/, (_m, a, c) => a + body + c));
  if (notes) {
    z['word/footnotes.xml'] = strToU8('<w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:footnote w:id="2"><w:p><w:r><w:t>the note</w:t></w:r></w:p></w:footnote></w:footnotes>');
    put('[Content_Types].xml', s => s.replace('</Types>', '<Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/></Types>'));
    put('word/_rels/document.xml.rels', s => s.replace('</Relationships>', '<Relationship Id="rIdFn" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes" Target="footnotes.xml"/></Relationships>'));
  }
  return { name: 'a.docx', bytes: zipSync(z) };
};
const R = (s: string) => `<w:r><w:t xml:space="preserve">${s}</w:t></w:r>`, P = (s: string) => `<w:p>${s}</w:p>`, FN = '<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteReference w:id="2"/></w:r>', BR = '<w:r><w:br/></w:r>';
const both = async (a: string, b: string, notes = false) => { const r = await redline(await raw(a, notes), await raw(b, notes)); return { ...r, x: r.bytes ? xml(r.bytes) : '' }; };
describe('what stays whole', () => {
  it('a paragraph, an item and a table put in or taken out are marked with their ends, so no empty line, bullet or row is left behind', async () => {
    const a = await doc('a.docx', OLD), b = await doc('b.docx', [...OLD.slice(0, 2), T('Wholly new.'), { kind: 'table', rows: [['x', 'y'], ['1', '2']] }, { kind: 'bullets', items: ['Pay on day one', 'Keep it clean', 'Third'] }, ...OLD.slice(4)]), r = await redline(a, b), x = xml(r.bytes!);
    const paras = [...x.matchAll(/<w:p\b(?:(?!<\/w:p>)[\s\S])*<\/w:p>/g)].map(m => m[0]), of = (w: string) => paras.filter(p => p.includes(`>${w}<`));
    expect(of('Wholly new.')[0]).toMatch(/<w:rPr><w:ins [^>]*\/><\/w:rPr><\/w:pPr>/); expect(of('Third')[0]).toMatch(/<w:rPr><w:ins [^>]*\/><\/w:rPr><\/w:pPr>/);
    expect(of('The tenant pays for heat.')[0]).toMatch(/<w:rPr><w:del [^>]*\/><\/w:rPr><\/w:pPr>/); expect(x.match(/<w:trPr><w:ins /g)).toHaveLength(2);
    /* changed again, those marks are still there, and nothing is said to be lost */
    const again = await changeOffice({ name: 'a.docx', bytes: r.bytes! }, [{ do: 'replace_text', find: 'Wholly', with: 'Quite' }]); expect(again.warnings).toEqual([]); expect(xml(again.bytes!)).toMatch(/<w:rPr><w:ins [^>]*\/><\/w:rPr><\/w:pPr>(?:(?!<\/w:p>)[\s\S])*>Quite new\.</);
    /* decided here, nothing empty is left either */
    for (const [accept, want] of [[true, b], [false, a]] as const) { const d = document.createElement('div'); document.body.append(d); d.innerHTML = docxToHtml(r.bytes!).html; decide(d, accept, true); const w = document.createElement('div'); w.innerHTML = docxToHtml(want.bytes).html; const say = (q: Element) => [...q.querySelectorAll('p,h1,h2,h3,li,tr')].filter(e => !e.querySelector('p')).map(e => e.textContent); expect(say(d)).toEqual(say(w)); expect(d.querySelector('[data-mk]')).toBeNull(); }
  });
  it('words change round a note, a line break and a space that does not break, which stay', async () => {
    let r = await both(P(R('We agreed') + FN + R(' on it.')), P(R('We settled') + FN + R(' on it.')), true); expect(r.left).toBe(0); expect(r.x).toContain('footnoteReference'); expect(r.x).toMatch(/<w:delText[^>]*>agreed</);
    r = await both(P(R('We agreed') + FN), P(R('We agreed') + FN + R(' and more')), true); expect(r.x.indexOf(' and more')).toBeGreaterThan(r.x.indexOf('footnoteReference')); expect(r.x.slice(r.x.indexOf('<w:ins '), r.x.indexOf(' and more'))).not.toContain('superscript');
    r = await both(P(R('One') + BR + R('Two')), P(R('One') + BR + R('Six'))); expect(r.x.match(/<w:br\/>/g)).toHaveLength(1); expect(r.x.match(/<w:del /g)).toHaveLength(1);
    r = await both(P(R('Runs 10\u00a0km more')), P(R('Runs 10\u00a0km less'))); expect(r.x).toContain('10\u00a0km'); expect(r.x.match(/<w:del /g)).toHaveLength(1);
  });
  it("another person's insertion still to be decided keeps its words, marked taken out inside it", async () => {
    const ins = `<w:ins w:id="7" w:author="Bob" w:date="2026-01-01T00:00:00Z">${R('beta gamma delta')}</w:ins>`, r = await both(P(R('Alpha ') + ins + R(' end')), P(R('Alpha beta omega delta end')));
    expect(r.x).toMatch(/<w:ins [^>]*w:author="Bob"[^>]*><w:del [^>]*w:author="PDFBrick"[^>]*>(?:(?!<\/w:del>)[\s\S])*>gamma</); expect(r.x).not.toMatch(/w:author="Bob"[^>]*><w:ins /); expect(read(r.bytes!, true)).toEqual(['Alpha beta omega delta end']);
  });
  it('a cell of several paragraphs is marked paragraph by paragraph; a change of style alone is said', async () => {
    const tbl = (c: string[]) => `<w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="4000"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/></w:tcPr>${c.map(s => P(R(s))).join('')}</w:tc></w:tr></w:tbl>${P(R('z'))}`;
    const r = await both(tbl(['Alpha', 'Beta']), tbl(['Alpha', 'Gamma'])); expect(r).toMatchObject({ marked: 1, left: 0 }); expect(r.x).toMatch(/<w:delText[^>]*>Beta</);
    expect(await both(P(R('Terms')), P(`<w:pPr><w:pStyle w:val="Heading1"/></w:pPr>${R('Terms')}`))).toMatchObject({ bytes: null, left: 1 });
  });
  it('what cannot be marked does not stop the rest, however much there is', async () => {
    const PG = (n: number) => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>${n}</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`, many = (w: string, n: number) => Array.from({ length: 70 }, (_, i) => P(R(`Line ${i} of the page numbered `) + PG(1) + R(n ? ' x' : ''))).join('') + P(R(w));
    const r = await both(many('old end', 0), many('new end', 0).replace(/ PAGE <\/w:instrText><\/w:r><w:r><w:fldChar w:fldCharType="separate"\/><\/w:r><w:r><w:t>1</g, ' SEQ </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>2<')); expect(r.bytes).not.toBeNull(); expect(r.x).toMatch(/<w:delText[^>]*>old</);
  }, 60_000);
});
