// @vitest-environment happy-dom
// check (what a document must be before it goes out) and workflow files (a flow that runs outside the studio).
import { describe, it, expect, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { readConditions, checkPdf } from '../src/terminal/check';
import { flowFromFile, flowToFile, flowScript, flowFileName } from '../src/workflow/flowfile';
import type { Renderer } from '../src/engine/pdfium';
import type { Workflow } from '../src/workflow/steps';

// the page text the renderer would read: one string a page
const textOf = (pages: string[]) => ({ withDoc: async (_b: Uint8Array, fn: (e: unknown, d: unknown) => unknown) => fn({ getPageTextRuns: (_d: unknown, p: { t: string }) => ({ toPromise: async () => ({ runs: [{ text: p.t }] }) }) }, { pages: pages.map(t => ({ t })) }) }) as unknown as Renderer;

async function pdf(o: { pages?: number; author?: string; script?: boolean; field?: string } = {}) {
  const d = await PDFDocument.create();
  for (let i = 0; i < (o.pages ?? 1); i++) d.addPage([612, 792]);
  if (o.author) d.setAuthor(o.author);
  if (o.script) d.catalog.set(PDFName.of('OpenAction'), d.context.obj({ S: 'JavaScript', JS: PDFString.of('app.alert(1)') }));
  if (o.field !== undefined) { const f = d.getForm().createTextField('name'); f.addToPage(d.getPage(0), { x: 50, y: 700 }); if (o.field) f.setText(o.field); }
  return d.save();
}

describe('check', () => {
  it('reads conditions, --contains more than once, and refuses what is not a check', () => {
    const c = readConditions(['a.pdf', '--pages', '3', '--contains', 'Invoice', '--contains=Total', '--no-metadata', '--json']);
    expect(c.files).toEqual(['a.pdf']);
    expect(c.json).toBe(true);
    expect(c.want.get('contains')).toEqual(['Invoice', 'Total']);
    expect(() => readConditions(['a.pdf', '--colour'])).toThrow(/not a check/);
    expect(() => readConditions(['a.pdf'])).toThrow(/say what to check/);
  });
  it('passes and fails each condition with its reason', async () => {
    const ok = await checkPdf(await pdf({ pages: 3, field: 'Ann' }), readConditions(['--pages', '3', '--no-metadata', '--no-javascript', '--fields-filled', '--max-size', '1MB', '--contains', 'invoice']).want, textOf(['x', 'Invoice 42', 'y']));
    expect(ok.every(r => r.ok)).toBe(true);
    expect(ok.find(r => r.check.startsWith('contains'))!.detail).toBe('on page 2');
    const bad = await checkPdf(await pdf({ pages: 2, author: 'Ann Lee', script: true, field: '' }), readConditions(['--pages', '3', '--no-metadata', '--no-javascript', '--fields-filled', '--max-size', '1KB', '--contains', 'invoice']).want, textOf(['x', 'y']));
    expect(bad.map(r => r.ok)).toEqual([false, false, false, false, false, false]);
    expect(bad.find(r => r.check.startsWith('no personal'))!.detail).toMatch(/Author/);
    expect(bad.find(r => r.check === 'every field filled')!.detail).toMatch(/name/);
  });
  it('a file with no signature fails --signed', async () => {
    const [r] = await checkPdf(await pdf(), readConditions(['--signed']).want, textOf(['']));
    expect(r).toMatchObject({ ok: false, detail: 'no signature' });
  });
});

describe('workflow files', () => {
  const flow: Workflow = { id: 'x', name: 'Monthly: report', steps: [{ step: 'compress', params: { level: 'high' } }, { step: 'watermark', params: { text: 'DRAFT' } }] };
  it('round-trips, keeping only real steps and their own settings', () => {
    const back = flowFromFile(flowToFile(flow));
    expect(back.name).toBe('Monthly: report');
    expect(back.steps.map(s => s.step)).toEqual(['compress', 'watermark']);
    expect(back.steps[0].params.level).toBe('high');
    expect(back.steps[1].params.text).toBe('DRAFT');
  });
  it('refuses what is not a workflow, and drops settings a step does not have', () => {
    expect(() => flowFromFile('{')).toThrow(/not JSON/);
    expect(() => flowFromFile('{"steps":[]}')).toThrow(/not a PDFBrick workflow/);
    expect(() => flowFromFile(JSON.stringify({ pdfbrick: 'workflow', steps: [{ step: 'format-disk', params: {} }] }))).toThrow(/not a Workflow Studio step/);
    const f = flowFromFile(JSON.stringify({ pdfbrick: 'workflow', steps: [{ step: 'compress', params: { level: 'low', evil: 'x', other: { a: 1 } } }] }));
    expect(f.steps[0].params).toEqual({ level: 'low' });
  });
  it('the script runs the flow file beside it on each PDF in a folder', () => {
    expect(flowFileName(flow.name)).toBe('Monthly  report.flow.json');
    const ps = flowScript(flow);
    expect(ps).toContain("Join-Path $PSScriptRoot 'Monthly  report.flow.json'");
    expect(ps).toContain('Get-ChildItem -Path $In -Filter *.pdf -File');
    expect(ps).toContain("@('flow',");
  });
});
