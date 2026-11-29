// Locked PDFs on open (a tester's tax form would not open): an owner-locked file opens as an unlocked working copy,
// one that needs a password asks for it, and a plain file is left alone. The PDF engine is stood in for; the files
// are real, made with qpdf from a made-up page.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

const calls: (string | undefined)[] = [];
let answers: (Record<string, string> | null)[] = [];
vi.mock('../src/app/state', () => ({
  renderer: {
    withDoc: async (_b: Uint8Array, _fn: unknown, pw?: string) => {
      calls.push(pw);
      if (pw === 'needs' || (pw ?? '') !== (globalThis as { pdfPw?: string }).pdfPw) throw new Error('password');
      return new Uint8Array([1, 2, 3]);
    },
  },
}));
vi.mock('../src/app/form', () => ({ askForm: async () => answers.shift() ?? null }));
vi.mock('../src/app/dom', () => ({ toast: () => undefined }));

const { unlockForOpen } = await import('../src/app/unlock');
const file = (n: string) => ({ name: n, bytes: new Uint8Array(readFileSync(`tests/fixtures/locked/${n}`)) });

describe('locked PDFs open', () => {
  beforeEach(() => { calls.length = 0; answers = []; });
  it('a plain PDF is left alone', async () => {
    const { PDFDocument } = await import('pdf-lib');
    const d = await PDFDocument.create(); d.addPage();
    expect(await unlockForOpen({ name: 'plain.pdf', bytes: await d.save() })).toBeUndefined();
    expect(calls).toHaveLength(0);
  });
  it('an owner-locked PDF opens without asking', async () => {
    (globalThis as { pdfPw?: string }).pdfPw = '';
    expect(await unlockForOpen(file('owner-locked.pdf'))).toEqual(new Uint8Array([1, 2, 3]));
    expect(calls).toEqual([undefined]);
  });
  it('a PDF that needs a password asks, and gives up on cancel', async () => {
    (globalThis as { pdfPw?: string }).pdfPw = 'open-me';
    answers = [{ pw: 'wrong' }, { pw: 'open-me' }];
    expect(await unlockForOpen(file('needs-password.pdf'))).toEqual(new Uint8Array([1, 2, 3]));
    expect(calls).toEqual([undefined, 'wrong', 'open-me']);
    calls.length = 0; answers = [];
    expect(await unlockForOpen(file('needs-password.pdf'))).toBeNull();
  });
});
