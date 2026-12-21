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
});
