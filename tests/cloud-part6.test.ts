// @vitest-environment happy-dom
/* 1.1 Part 6: a file shared through a cloud folder. The desktop app's commands are stood in for. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const calls: string[] = [];
let stampNow = 's1', changed = false, claimWait = 0, owner: string | undefined, holdSave: (() => void) | null = null;
vi.mock('../src/app/native', () => ({
  isTauri: () => true,
  fileOwner: async () => owner,
  claimFile: async (p: string, w: string) => { if (claimWait) await new Promise(r => setTimeout(r, claimWait)); calls.push(`claim ${p} ${w}`); return true; },
  releaseFile: async (p: string, w: string) => { calls.push(`release ${p} ${w}`); },
  fileStamp: async () => stampNow,
  saveToPath: async () => { if (holdSave) await new Promise<void>(r => { holdSave = r; }); if (changed) throw new Error('CHANGED: The file was changed after you opened it here.'); return 's2'; },
  changedElsewhere: (e: unknown) => String((e as Error).message).startsWith('CHANGED:'),
  missingFile: () => false,
  saveBeside: async (_p: string, name: string) => ({ path: `/d/${name}`, stamp: 's9' }),
  readPaths: async () => [],
}));

describe('6 shared through a cloud folder', () => {
  beforeEach(() => { calls.length = 0; changed = false; claimWait = 0; owner = undefined; holdSave = null; localStorage.setItem('pdfbrick.author', 'Sam'); });
  const tick = (ms = 20) => new Promise(r => setTimeout(r, ms));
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
  it('a crossed save, a copy saved, or the name changed: the owner file written at the start is the one taken away', async () => {
    const O = await import('../src/office/origin');
    const o = { path: '/d/Plan.docx', stamp: 's1', kind: 'docx' as const, shown: 'Plan.docx' };
    O.rememberOrigin('d2', o); await tick();
    changed = true; await O.writeBack(o, new Uint8Array([80, 75]));
    localStorage.setItem('pdfbrick.author', 'Samantha');
    O.forgetOrigin('d2'); await tick();
    expect(calls).toContain('release /d/Plan.docx Sam');
  });
  it('closed before the owner file was written: it is taken away again, and no timer is left', async () => {
    const O = await import('../src/office/origin');
    claimWait = 30;
    O.rememberOrigin('d3', { path: '/d/Quick.docx', stamp: 's1', kind: 'docx', shown: 'Quick.docx' });
    await tick(5); O.forgetOrigin('d3'); await tick(60);
    expect(calls).toEqual(['claim /d/Quick.docx Sam', 'release /d/Quick.docx Sam']);
  });
  it('the same file open twice: one owner file, taken away when the last one closes', async () => {
    const O = await import('../src/office/origin');
    O.rememberOrigin('w1', { path: '/d/Book.xlsx', stamp: 's1', kind: 'xlsx', shown: 'Book.xlsx' }); await tick();
    O.rememberOrigin('w2', { path: '/d/Book.xlsx', stamp: 's1', kind: 'xlsx', shown: 'Book.xlsx' }); await tick();
    expect(calls.filter(c => c.startsWith('claim'))).toHaveLength(1);
    O.forgetOrigin('w1'); await tick();
    expect(calls.filter(c => c.startsWith('release'))).toEqual([]);
    O.forgetOrigin('w2'); await tick();
    expect(calls.filter(c => c.startsWith('release'))).toEqual(['release /d/Book.xlsx Sam']);
  });
  it('a long or odd name: the copy\'s name is one Windows takes', async () => {
    const O = await import('../src/office/origin');
    localStorage.setItem('pdfbrick.author', 'A<b>|c?.');
    const o = { path: '/d/Report.docx', stamp: 's1', kind: 'docx' as const, shown: 'Report.docx' };
    changed = true; await O.writeBack(o, new Uint8Array([80, 75]));
    expect(o.path).toBe("/d/Report (A_b__c_'s copy).docx");
  });
});
