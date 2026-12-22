// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { batchOf, batchLine, runPanel } from '../src/workflow/bricks-ui';

describe('a run over many files', () => {
  const b = batchOf({
    total: 10, done: 6, idle: ['notes.txt'], bytesIn: 40e6, bytesOut: 12e6,
    review: [{ files: ['a.pdf', 'b.pdf'], why: 'needs a password' }, { files: ['c.pdf'], why: 'could not be read: damaged' }, { files: ['d.pdf'], why: 'needs a password' }],
  });
  it('groups the files not done by their reason, most first', () => {
    expect(b.notDone).toBe(4);
    expect(b.reasons).toEqual([{ why: 'needs a password', n: 3 }, { why: 'could not be read: damaged', n: 1 }]);
  });
  it('one line for the log', () => {
    expect(batchLine(b)).toBe('10 files in · 6 done · 4 not done · 1 with nothing to do · 40.0 MB → 12.0 MB');
  });
  it('the panel shows the numbers with bars, and nothing for one file', () => {
    const r = { trace: [], review: [], stopped: undefined };
    const html = runPanel(r, [], [], '', b);
    expect(html).toContain('bbatch');
    expect(html).toContain('needs a password');
    expect(html).toContain('Size: 40.0 MB in, 12.0 MB out');
    expect(runPanel(r, [], [], '', { ...b, total: 1 })).not.toContain('bbatch');
  });
  it('files a stopped run did not reach are not done, not files with nothing to do', () => {
    const c = batchOf({ total: 4, done: 1, idle: ['b.pdf', 'c.pdf'], cut: 'stopped by you', bytesIn: 1, bytesOut: 1, review: [{ files: ['d.pdf'], why: 'damaged' }] });
    expect(c).toMatchObject({ done: 1, notDone: 3, idle: 0 });
    expect(c.reasons[0]).toEqual({ why: 'stopped by you', n: 2 });
  });
  it('a locked file says it needs its password, not what PDFium answered', async () => {
    const { plainWhy } = await import('../src/workflow/steps');
    expect(plainWhy(new Error('Task rejected: {"code":4,"message":"FPDF_LoadMemDocument failed"}'))).toBe('needs a password: remove it in PDFBrick first');
  });
});
