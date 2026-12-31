// @vitest-environment happy-dom
/* Words hidden from AI: what an AI app looks for or replaces is not found inside one (hidden-part.ts). */
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
/* (the kit's worker is not here: its work is done in the test itself) */
vi.mock('../src/core/kit', async () => ({ kit: (await import('../kit/src/client')).makeKit() }));
import { partOf } from '../src/app/hidden-part';
import { findWords } from '../src/app/cli-read';
import { changeOffice, readOffice } from '../src/office/changes';

describe('a hidden word is one thing to an AI app', () => {
  it('a part of it is told from the whole', () => {
    const p = partOf(['Acme Ltd']), s = 'pay ACME  Ltd now';
    expect([p(s, 4, 3), p(s, 10, 3), p(s, 0, 6), p(s, 4, 9), p(s, 0, 17), p(s, 14, 3)]).toEqual([true, true, true, false, false, false]);
    expect(partOf([])(s, 4, 3)).toBe(false);
  });
  it('a search passes over it and goes on to the next place', async () => {
    const f = { name: 'x.txt', bytes: new TextEncoder().encode('Acme Ltd paid. Ltd is a word.\nAcme Ltd\n') } as never, find = async (w: string, h: string[]) => (await findWords(f, w, 200, 1e5, h)).hits.map(x => x.where);
    expect(await find('ltd', ['Acme Ltd'])).toEqual(['Line 1']); expect(await find('Acm', ['Acme Ltd'])).toEqual([]);
    expect(await find('acme ltd', ['Acme Ltd'])).toEqual(['Line 1', 'Line 2']); expect(await find('Acm', [])).toEqual(['Line 1', 'Line 2']);
  });
  it('nor is it found by a check', async () => {
    const { PDFDocument } = await import('pdf-lib'), d = await PDFDocument.create(); d.addPage(); const b = await d.save();
    const task = <T>(v: T) => ({ toPromise: async () => v }), eng = { getPageTextRuns: () => task({ runs: [{ text: 'Acme Ltd paid' }] }), extractText: () => task('Acme Ltd paid') };
    const r = { withDoc: async (_: Uint8Array, f: (e: unknown, d: unknown) => unknown) => f(eng, { pages: [0] }) } as never, { checkPdf } = await import('../src/terminal/check');
    const ok = async (w: string, h: string[]) => (await checkPdf(b, new Map([['contains', [w]]]), r, b, h))[0].ok;
    expect([await ok('Acm', []), await ok('Acm', ['Acme Ltd']), await ok('acme ltd', ['Acme Ltd']), await ok('paid', ['Acme Ltd'])]).toEqual([true, false, true, true]);
  });
  it('a place PowerPoint has no room for is refused', async () => { await expect(changeOffice({ name: 'a.pptx', bytes: new Uint8Array(readFileSync('tests/fixtures/changes/a.pptx')) }, [{ do: 'place', slide: 1, item: 2, x: 1e300 }])).rejects.toThrow(/at most 10,000/); });
  it('words are not replaced inside it', async () => {
    for (const k of ['docx', 'pptx']) {
      const f = { name: `a.${k}`, bytes: new Uint8Array(readFileSync(`tests/fixtures/changes/a.${k}`)) }, all = JSON.stringify(await readOffice(f)), w = /[A-Z][a-z]{4,}/.exec(all.slice(all.indexOf('"text"')))![0], part = w.slice(1, 4);
      await expect(changeOffice(f, [{ do: 'replace_text', find: part, with: 'QQ' }], { trial: true })).resolves.toBeTruthy();
      const r = await changeOffice(f, [{ do: 'replace_text', find: part, with: 'QQ' }], { hidden: [w] }).then(x => readOffice({ name: f.name, bytes: x.bytes! }), () => readOffice(f));
      expect(JSON.stringify(r)).toContain(w);
    }
  });
});
