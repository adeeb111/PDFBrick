// @vitest-environment happy-dom
/* 1.1 Part 6: a file shared through a cloud folder. The desktop app's commands are stood in for. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const calls: string[] = [];
let stampNow = 's1', changed = false;
vi.mock('../src/app/native', () => ({
  isTauri: () => true,
  fileOwner: async () => undefined,
  claimFile: async (p: string, w: string) => { calls.push(`claim ${p} ${w}`); return true; },
  releaseFile: async (p: string, w: string) => { calls.push(`release ${p} ${w}`); },
  fileStamp: async () => stampNow,
  saveToPath: async () => { if (changed) throw new Error('CHANGED: The file was changed after you opened it here.'); return 's2'; },
  changedElsewhere: (e: unknown) => String((e as Error).message).startsWith('CHANGED:'),
  missingFile: () => false,
  saveBeside: async (_p: string, name: string) => ({ path: `/d/${name}`, stamp: 's9' }),
  readPaths: async () => [],
}));

describe('6 shared through a cloud folder', () => {
  beforeEach(() => { calls.length = 0; changed = false; localStorage.setItem('pdfbrick.author', 'Sam'); });
  it('opened from disk: PDFBrick\'s owner file is left beside it, and taken away when closed', async () => {
    const O = await import('../src/office/origin');
    O.rememberOrigin('d1', { path: '/d/Report.docx', stamp: 's1', kind: 'docx', shown: 'Report.docx' });
    await new Promise(r => setTimeout(r, 20));
    expect(calls).toContain('claim /d/Report.docx Sam');
    O.forgetOrigin('d1');
    await new Promise(r => setTimeout(r, 20));
    expect(calls).toContain('release /d/Report.docx Sam');
  });
  it('saves crossed: theirs is kept, this work goes beside it under the person\'s name, and Save goes there', async () => {
    const O = await import('../src/office/origin');
    const o = { path: '/d/Report.docx', stamp: 's1', kind: 'docx' as const, shown: 'Report.docx' };
    changed = true;
    expect(await O.writeBack(o, new Uint8Array([80, 75]))).toBe(true);
    expect(o.path).toBe("/d/Report (Sam's copy).docx");
    expect(o.stamp).toBe('s9');
  });
});
