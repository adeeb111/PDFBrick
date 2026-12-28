// What the kit says a file is (kit/src/identify.ts): by its contents, whatever its name says, and never a crash.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync, strToU8, zipSync } from 'fflate';
import { makeKit } from '../kit/src/client';
import { FORMATS } from '../src/formats/registry';

const kit = makeKit(), T = strToU8, fixture = (p: string) => { const b = new Uint8Array(readFileSync(`tests/fixtures/${p}`)); return p.endsWith('.gz') ? gunzipSync(b) : b; };
const zip = (parts: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, T(v)])));
const is = async (name: string, b: Uint8Array) => { const r = await kit.identify(name, b); if (!r.ok) throw new Error(r.error.code); return r; };
const pad = (start: number[] | string, n = 600) => { const b = new Uint8Array(n); b.set(typeof start === 'string' ? Uint8Array.from(start, c => c.charCodeAt(0)) : start); return b; };
const DOCX = { '[Content_Types].xml': '<Types/>', 'word/document.xml': '<w:p/>', 'docProps/app.xml': '<Properties><Pages>7</Pages></Properties>' };
/** A TIFF with these tags (number, type 3 or 4, value). */
const tiff = (tags: [number, number, number][]) => { const b = new Uint8Array(200), v = new DataView(b.buffer); b.set([0x49, 0x49, 42, 0, 8, 0, 0, 0]); v.setUint16(8, tags.length, true); tags.forEach(([t, k, x], i) => { const o = 10 + i * 12; v.setUint16(o, t, true); v.setUint16(o + 2, k, true); v.setUint32(o + 4, 1, true); if (k === 3) v.setUint16(o + 8, x, true); else v.setUint32(o + 8, x, true); }); return b; };
const ftyp = (brand: string, more = '') => { const s = `${brand}\0\0\0\0${more}`, b = new Uint8Array(8 + s.length); new DataView(b.buffer).setUint32(0, b.length); b.set(T(`ftyp${s}`), 4); return b; };

describe('what a file is', () => {
  it('tells the kinds packed as a ZIP apart by their parts, with pages, slides and sheets', async () => {
    expect(await is('a.docx', zip(DOCX))).toMatchObject({ kind: 'docx', label: 'Word document', pages: 7, warnings: [], fits: true, opensAs: 'docx' });
    expect(await is('a.pptx', zip({ 'ppt/presentation.xml': '<p:sldIdLst><p:sldId id="1"/><p:sldId id="2"/></p:sldIdLst>' }))).toMatchObject({ kind: 'pptx', pages: 2, warnings: [] });
    expect(await is('a.xlsx', zip({ 'xl/workbook.xml': '<sheets><sheet name="a"/><sheet name="b"/><sheet name="c"/></sheets>' }))).toMatchObject({ kind: 'xlsx', pages: 3, warnings: [] });
    const odf = (t: string, more = {}) => zipSync({ mimetype: [T(`application/vnd.oasis.opendocument.${t}`), { level: 0 }], ...Object.fromEntries(Object.entries({ 'content.xml': '<x/>', ...more }).map(([k, v]) => [k, T(v as string)])) });
    expect(await is('a.odt', odf('text', { 'meta.xml': '<m meta:page-count="4"/>' }))).toMatchObject({ kind: 'odt', pages: 4, warnings: [] }); expect((await is('a.ods', odf('spreadsheet'))).kind).toBe('ods'); expect((await is('a.odp', odf('presentation'))).kind).toBe('odp');
    expect((await is('a.epub', zip({ mimetype: 'application/epub+zip', 'META-INF/container.xml': '<c/>' }))).kind).toBe('epub'); expect((await is('photos.zip', zip({ 'notes.txt': 'a', 'b/c.csv': '1' }))).kind).toBe('zip');
    expect((await is('x.zip', zip({ 'META-INF/MANIFEST.MF': 'a', 'A.class': 'b' }))).warnings.join()).toMatch(/\.zip, but it is: Java program.*looks like a program/s);
  });
  it('tells the old Office files apart by what is in them', async () => {
    for (const [f, kind] of [['old-office/a.doc', 'doc'], ['old-office/a.xls', 'xls'], ['old-office/a.ppt.gz', 'ppt'], ['binary-office/libreoffice.doc', 'doc'], ['binary-office/libreoffice.xls', 'xls'], ['binary-office/libreoffice.ppt.gz', 'ppt']]) {
      const b = fixture(f), r = await is(`x.${kind}`, b); expect(r, f).toMatchObject({ kind, warnings: [] }); expect(r.pages ?? 1, f).toBeGreaterThan(0);
      expect((await is('x.pdf', b)).warnings, f).toEqual([`Its name ends in .pdf, but it is: ${r.label}.`]);
    }
  });
  it('photos and RAW: HEIC and AVIF by their brand, RAW apart from a plain TIFF', async () => {
    expect(await is('IMG_1.HEIC', ftyp('heic', 'mif1heic'))).toMatchObject({ kind: 'heic', label: 'iPhone photo (HEIC)', warnings: [] }); expect((await is('a.heic', ftyp('mif1', 'mif1heic'))).kind).toBe('heic'); expect((await is('a.avif', ftyp('avif', 'mif1avif'))).kind).toBe('avif');
    expect((await is('a.mp4', ftyp('isom', 'isomiso2'))).kind).toBe('mp4'); expect((await is('a.mov', ftyp('qt  '))).kind).toBe('mov');
    expect(await is('a.tif', tiff([[256, 3, 10], [257, 3, 10], [262, 3, 2]]))).toMatchObject({ kind: 'tiff', pages: 1, warnings: [] });
    expect(await is('a.nef', tiff([[256, 3, 10], [257, 3, 10], [262, 3, 32803]]))).toMatchObject({ kind: 'raw', warnings: [] }); expect((await is('a.tif', tiff([[50706, 4, 1]]))).warnings.join()).toContain('.tif, but it is: ');
    expect((await is('IMG_2.jpg', ftyp('heic', 'mif1heic'))).warnings).toEqual(['Its name ends in .jpg, but it is: iPhone photo (HEIC).']); expect(await is('s.jpg', fixture('photos/sydney.jpg'))).toMatchObject({ kind: 'jpeg', warnings: [] });
  });
  it('text by what it says of itself, else by its name', async () => {
    const say = async (name: string, s: string) => (await is(name, T(s))).kind;
    expect(await say('a.txt', 'Hello there')).toBe('txt'); expect(await say('noname', 'Hello there')).toBe('txt'); expect(await say('a.csv', 'a,b\n1,2')).toBe('csv'); expect(await say('a.py', '#!/usr/bin/python\nprint(1)')).toBe('py'); expect(await say('run', '#!/bin/sh\nls')).toBe('script');
    expect(await say('x', '<!DOCTYPE html><html><body>a</body></html>')).toBe('html'); expect(await say('x.txt', '{\\rtf1 a}')).toBe('rtf'); expect(await say('x', '{"a": 1}')).toBe('json'); expect(await say('x', 'BEGIN:VCALENDAR\n')).toBe('ics');
    expect(await say('x', 'From: a@example.com\nSubject: hi\nDate: x\n\nHello')).toBe('eml'); expect(await say('x.xml', '<?xml version="1.0"?><gpx></gpx>')).toBe('gpx'); expect(await say('x.xml', '<?xml version="1.0"?><other/>')).toBe('xml');
    expect(await is('x.txt', new Uint8Array([0xff, 0xfe, ...[...'Hello'].flatMap(c => [c.charCodeAt(0), 0])]))).toMatchObject({ kind: 'txt', warnings: [] });
  });
  it('says when the name lies, and what looks like a program', async () => {
    expect((await is('invoice.pdf', zip(DOCX))).warnings).toEqual(['Its name ends in .pdf, but it is: Word document.']); expect(await is('invoice.docx', T('%PDF-1.4\n%%EOF'))).toMatchObject({ kind: 'pdf', fits: false, opensAs: 'pdf' });
    const exe = await is('invoice.pdf', pad('MZ')); expect(exe.kind).toBe('exe'); expect(exe.warnings).toHaveLength(2); expect(exe.warnings[1]).toMatch(/looks like a program/); expect((await is('setup.exe', pad('MZ'))).warnings).toHaveLength(1);
    expect((await is('a.json', T('hello'))).warnings).toEqual(['Its name ends in .json, but it is: Plain text.']); expect((await is('a.docx', pad([1, 2, 0, 9, 0, 0, 5]))).warnings).toEqual(['Its name ends in .docx, but its contents do not look like that.']);
  });
  it('macros, passwords and a missing end', async () => {
    expect((await is('a.docm', zip({ ...DOCX, 'word/vbaProject.bin': 'x' }))).warnings).toEqual(['It has macros inside.']);
    const locked = zip({ 'a.txt': 'secret' }); for (let i = 0; i < locked.length - 4; i++) if (locked[i] === 0x50 && locked[i + 1] === 0x4b && locked[i + 2] === 1) locked[i + 8] |= 1; expect((await is('a.zip', locked)).warnings).toEqual(['It is locked with a password.']);
    expect((await is('a.pdf', fixture('locked/needs-password.pdf'))).warnings).toEqual(['It is locked with a password.']); expect(await is('a.pdf', fixture('locked/owner-locked.pdf'))).toMatchObject({ pages: 1, warnings: [expect.stringMatching(/limits what may be done/)] });
    const long = zip({ ...DOCX, 'word/media/a.bin': Array.from({ length: 5000 }, (_, i) => String.fromCharCode(33 + (i * i) % 90)).join('') }); expect(await is('a.docx', long.subarray(0, long.length - 500))).toMatchObject({ kind: 'docx', warnings: ['It looks cut short: its end is missing.'] });
    const jpg = fixture('photos/sydney.jpg'); expect((await is('a.jpg', jpg.subarray(0, jpg.length - 60))).warnings).toEqual(['It looks cut short: its end is missing.']); expect((await is('a.pdf', fixture('damaged/10-truncated.pdf'))).warnings.join()).toContain('cut short');
    const doc = fixture('old-office/a.doc'); expect((await is('a.doc', doc.subarray(0, 9000))).warnings).toEqual(['It looks cut short: its end is missing.']);
  });
  it('never throws and never hangs: random bytes, every beginning cut anywhere, a ZIP bomb', async () => {
    let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, heads = [...new Set(FORMATS.flatMap(f => f.magic ?? []))].map(h => h.match(/../g)!.map(x => parseInt(x, 16)));
    const starts = [...heads, [], [0x49, 0x49, 42, 0], [0x4d, 0x4d, 0, 42], [0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63], [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], [0x42, 0x4d], [0x4d, 0x5a], [0x52, 0x49, 0x46, 0x46]];
    for (const s of starts) for (const n of [1, 3, 9, 40, 131, 700, 5000]) for (const name of ['a', 'a.pdf', 'a.docx', 'a.doc', 'a.xml', '.']) { const b = Uint8Array.from({ length: n }, () => Math.floor(rnd() * 256)); b.set(s.slice(0, n)); for (const quick of [true, false]) { const r = await kit.identify(name, b, { quick }); expect(r, `${name} ${s} ${n}`).toMatchObject({ ok: true, size: n }); } }
    for (const f of ['old-office/a.doc', 'old-office/a.xls', 'medium/strip.cbz', 'medium/photo.nef', 'medium/book.mobi', 'photos/sydney.jpg']) { const b = fixture(f); for (let k = 1; k < 20; k++) expect((await kit.identify('a.bin', b.subarray(0, Math.ceil(b.length * k / 20)))).ok, `${f} ${k}`).toBe(true); }
    const bomb = zipSync({ 'word/document.xml': T('<w:p/>'), 'docProps/app.xml': new Uint8Array(60 * 1024 * 1024) }), t = Date.now(); expect(await is('a.docx', bomb)).toMatchObject({ kind: 'docx' }); expect(Date.now() - t).toBeLessThan(3000);
  }, 60_000);
  it('a quick look says the same kind, at once, for a large file too', async () => {
    const big = new Uint8Array(200 * 1024 * 1024); big.set(T('%PDF-1.7\n')); const t = performance.now(); for (let i = 0; i < 20; i++) expect(await kit.identify('a.pdf', big, { quick: true })).toMatchObject({ kind: 'pdf', fits: true, warnings: [] }); expect((performance.now() - t) / 20).toBeLessThan(20);
  });
});
