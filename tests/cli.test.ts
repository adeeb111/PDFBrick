// @vitest-environment happy-dom
// pdfbrick.exe's page side (src/app/cli.ts): result names a Windows folder takes, and tools named exactly.
import { describe, it, expect, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
import { PDFDocument } from 'pdf-lib';
import { fileName, toolNamed, toWrite, tidy, text } from '../src/app/cli';

describe('command line', () => {
  it('a file cut short is said to be that, not in the parser\'s words', async () => {
    const d = await PDFDocument.create(); for (let i = 0; i < 5; i++) d.addPage();
    const whole = new TextDecoder('latin1').decode(await d.save({ useObjectStreams: false })), cut = Uint8Array.from(whole.slice(0, whole.indexOf('/Type', 200) + 3), c => c.charCodeAt(0));
    const e = await PDFDocument.load(cut).then(x => x.getPageCount()).catch(e => e as unknown);
    expect((e as Error).message).toMatch(/pars/i); expect(text(e)).toBe('the PDF is damaged or cut short.');
  });
  it('-o naming a file gets the file even when the tool changed nothing (DESKTOP-3)', () => {
    const doc = { name: 'in.pdf', bytes: new Uint8Array([1]) }, made = { name: 'x.pdf', bytes: new Uint8Array([2]) };
    expect(toWrite([], doc, false, false, true)).toEqual({ files: [doc], unchanged: true });
    /* no -o file, a failed run, or a run that made something: as before */
    expect(toWrite([], doc, false, false, false)).toEqual({ files: [], unchanged: false });
    expect(toWrite([], doc, false, true, true)).toEqual({ files: [], unchanged: false });
    expect(toWrite([made], doc, false, false, true)).toEqual({ files: [made], unchanged: false });
    expect(toWrite([made], doc, true, false, true).files).toEqual([made, doc]);
  });
  it('what only the window has is not said (W14)', () => {
    expect(tidy('Removed page 2. Ctrl+Z brings it back.')).toBe('Removed page 2.');
    expect(tidy('Filled in 2 fields. Undo takes the answers back out. Not filled: A.')).toBe('Filled in 2 fields. Not filled: A.');
    expect(tidy('Undo brings them back.')).toBe('');
    expect(tidy('Made a copy. It opened as a new tab.')).toBe('Made a copy.');
  });
  it('a result named from a title becomes a name a file can have', () => {
    expect(fileName('Report: final.pdf')).toBe('Report - final.pdf');
    expect(fileName('.hidden.pdf')).toBe('hidden.pdf');
    expect(fileName('::')).toBe('result');
    expect(fileName('plain.pdf')).toBe('plain.pdf');
  });
  it('drops direction marks, which would show a false type (PT-052)', () => {
    expect(fileName('run‮txt.exe')).toBe('runtxt.exe');
    expect(fileName('report‏⁦.pdf⁩')).toBe('report.pdf');
  });
  it('runs only the tool named, and says the near ones otherwise', () => {
    expect(toolNamed('compress').id).toBe('compress');
    expect(() => toolNamed('form')).toThrow(/no tool called form; did you mean .*form/);
    expect(() => toolNamed('zzzz')).toThrow(/no tool called zzzz \(pdfbrick tools lists them\)/);
  });
});
