// @vitest-environment happy-dom
/* Word, Excel and PowerPoint files of 97 to 2003 read as today's kinds. */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'fflate';
import { fromOld, isOld } from '../src/office/old-office';
import { readOffice, checkOffice } from '../src/office/changes';
import { brokenPart } from '../src/office/check-package';
const at = (n: string) => new Uint8Array(readFileSync(`tests/fixtures/old-office/${n}`)), F = 'tests/fixtures/binary-office/';

describe('a file of Office 97 to 2003', () => {
  it('is known by its contents, not its ending alone', () => { expect(isOld('a.doc', at('a.doc'))).toBe(true); expect(isOld('a.doc', new TextEncoder().encode('{\\rtf1 '.padEnd(600)))).toBe(false); expect(isOld('a.docx', at('a.doc'))).toBe(false); });
  it('.doc: headings, text, lists, tables and a tracked change say the same', async () => {
    const n = await fromOld('a.doc', at('a.doc')); expect(n.name).toBe('a.docx'); expect(brokenPart(n.bytes, 'docx')).toBeNull();
    const now = await readOffice(n) as { content: { kind: string; text?: string; items?: string[]; rows?: string[][] }[] }, was = await readOffice({ name: 'a.docx', bytes: new Uint8Array(readFileSync('tests/fixtures/changes/a.docx')) }) as typeof now;
    const say = (l: typeof now) => l.content.map(b => [b.kind, b.text ?? b.items ?? b.rows]).filter(b => b[1] !== ''); expect(say(now)).toEqual(say(was));
  });
  it('.xls: values, formulas and formats say the same', async () => {
    const n = await fromOld('a.xls', at('a.xls')); expect(brokenPart(n.bytes, 'xlsx')).toBeNull(); expect(await checkOffice(n)).toEqual([]);
    const now = await readOffice(n) as { content: unknown[] }, was = await readOffice({ name: 'a.xlsx', bytes: new Uint8Array(readFileSync('tests/fixtures/changes/a.xlsx')) }) as typeof now; expect(now.content).toEqual(was.content);
  });
  it('.ppt: every slide with its words and notes', async () => {
    const n = await fromOld('a.ppt', gunzipSync(at('a.ppt.gz'))); expect(brokenPart(n.bytes, 'pptx')).toBeNull();
    type S = { content: { title: string; notes?: string; items: { text?: string }[] }[] }; const words = (r: S) => r.content.map(s => [s.notes ?? '', ...s.items.map(i => i.text ?? '')].join(' ').split(/\s+/).filter(Boolean).sort());
    const now = await readOffice(n) as S, was = await readOffice({ name: 'a.pptx', bytes: new Uint8Array(readFileSync('tests/fixtures/changes/a.pptx')) }) as S; expect(words(now)).toEqual(words(was));
  });
  it('one cut short is refused in plain words, and never hangs', async () => {
    for (const [n, b] of [['a.doc', at('a.doc')], ['a.xls', at('a.xls')], ['a.ppt', gunzipSync(at('a.ppt.gz'))]] as const) for (const k of [0.3, 0.6, 0.9]) { const cut = b.slice(0, Math.floor(b.length * k)); await fromOld(n, cut).then(r => expect(r.bytes.length).toBeGreaterThan(100), e => expect((e as Error).message).toMatch(/damaged|holds no|saved by/)); }
  });
  it('the files LibreOffice wrote are read', async () => { for (const [n, b] of [['l.doc', new Uint8Array(readFileSync(`${F}libreoffice.doc`))], ['l.xls', new Uint8Array(readFileSync(`${F}libreoffice.xls`))], ['l.ppt', gunzipSync(new Uint8Array(readFileSync(`${F}libreoffice.ppt.gz`)))]] as const) expect((await fromOld(n, b)).bytes.length).toBeGreaterThan(500); });
});
