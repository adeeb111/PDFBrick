import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { STEPS } from '../src/workflow/steps';

async function pdf(n = 3) { const d = await PDFDocument.create(); for (let i = 0; i < n; i++) d.addPage([300 + i * 10, 400]); return d.save(); }

describe('more Workflow steps', () => {
  const ctx = { renderer: null as never, name: 'a.pdf', log: () => {} };
  const run = async (id: string, extra: Record<string, string | number | boolean> = {}) => {
    const d = STEPS.find(s => s.id === id)!;
    return PDFDocument.load(await d.run!(await pdf(), { ...d.defaults, ...extra }, ctx));
  };
  it('each new step turns a PDF into a PDF with its saved settings', async () => {
    expect((await run('blank', { where: 'each' })).getPageCount()).toBe(6);
    expect((await run('reverse')).getPage(0).getWidth()).toBe(320);
    expect(Math.round((await run('paper', { paper: 'letter' })).getPage(0).getWidth())).toBe(612);
    expect((await run('booklet')).getPageCount()).toBe(2);
    expect((await run('flatten')).getPageCount()).toBe(3);
    expect((await run('nocomments')).getPageCount()).toBe(3);
    expect((await run('dark')).getPageCount()).toBe(3);
  });
  it('every step has a summary and settings that the studio can show', () => {
    for (const s of STEPS) { expect(typeof s.summary(s.defaults)).toBe('string'); expect(Array.isArray(s.fields(s.defaults))).toBe(true); }
    expect(STEPS.length).toBeGreaterThanOrEqual(18);
  });
});
