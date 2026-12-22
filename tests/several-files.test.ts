// @vitest-environment happy-dom
// Tools given more than one file: Print several files with a locked one among them, and Mix fronts and backs from the
// command line.
import { describe, it, expect, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
const printed = vi.hoisted(() => [] as Uint8Array[]);
vi.mock('../src/app/print', () => ({ printBytes: async (_n: string, b: Uint8Array) => { printed.push(b); } }));
import { PDFDocument } from 'pdf-lib';
import { run as printFiles } from '../src/tools/organize/print-files';
import { runUnattended, type Options } from '../src/terminal/unattended';
import { controller } from '../src/app/state';

async function pdf(...widths: number[]) { const d = await PDFDocument.create(); for (const w of widths) d.addPage([w, 500]); return d; }
const widths = async (b: Uint8Array) => (await PDFDocument.load(b)).getPages().map(p => p.getWidth());

describe('Print several files', () => {
  const go = async (withDoc: () => Promise<Uint8Array>) => {
    const locked = await pdf(222); locked.context.trailerInfo.Encrypt = locked.context.register(locked.context.obj({ Filter: 'Standard', V: 4, R: 4 }));
    const files = [{ name: 'plain.pdf', bytes: await (await pdf(111)).save() }, { name: 'locked.pdf', bytes: await locked.save({ useObjectStreams: false }) }], said: string[] = [];
    printed.length = 0;
    await printFiles({ pickFiles: async () => files, toast: (m: string) => said.push(m), renderer: { withDoc } } as never);
    return { said, pages: await widths(printed[0]) };
  };
  it('unlocks a file that opens without a password, instead of printing it blank', async () => {
    const r = await go(async () => (await pdf(333)).save());
    expect(r.pages).toEqual([111, 333]); expect(r.said).toEqual([]);
  });
  it('leaves out by name one that needs its password', async () => {
    const r = await go(async () => { throw new Error('password'); });
    expect(r.pages).toEqual([111]); expect(r.said.join()).toContain('locked.pdf');
  });
});

describe('Mix fronts and backs from the command line', () => {
  const opts = (extra: Options['extra'], warned: string[] = []): Options => ({ flags: new Map(), extra, yes: true, say() {}, warn: m => warned.push(m) });
  it('takes two --with files in turn', async () => {
    const r = await runUnattended('collate', null, opts([{ name: 'f.pdf', bytes: await (await pdf(101, 103)).save() }, { name: 'b.pdf', bytes: await (await pdf(104, 102)).save() }]));
    expect(await widths(r.outputs[0].bytes)).toEqual([101, 102, 103, 104]);
  });
  it('takes the file it is run on as the fronts, and asks for the backs when there are none', async () => {
    const id = await controller.open('f.pdf', await (await pdf(101, 103)).save());
    const r = await runUnattended('collate', id, opts([{ name: 'b.pdf', bytes: await (await pdf(104, 102)).save() }]));
    expect(await widths(r.outputs[0].bytes)).toEqual([101, 102, 103, 104]);
    await expect(runUnattended('collate', id, opts([]))).rejects.toThrow('--with');
  });
});
