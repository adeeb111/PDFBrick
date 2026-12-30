// @vitest-environment happy-dom
// check (what a document must be before it goes out) and workflow files (a flow that runs outside the studio).
import { describe, it, expect, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { readConditions, checkPdf } from '../src/terminal/check';
import { flowFromFile } from '../src/workflow/flowfile';
import type { Renderer } from '../src/engine/pdfium';
import type { Workflow } from '../src/workflow/steps';

// the page text the renderer would read: one string a page
const textOf = (pages: string[], runs = pages.map(t => [t])) => ({ withDoc: async (_b: Uint8Array, fn: (e: unknown, d: unknown) => unknown) => fn({ getPageTextRuns: (_d: unknown, p: { i: number }) => ({ toPromise: async () => ({ runs: runs[p.i].map(text => ({ text })) }) }), extractText: (_d: unknown, [i]: number[]) => ({ toPromise: async () => pages[i] }) }, { pages: pages.map((_t, i) => ({ i })) }) }) as unknown as Renderer;

async function pdf(o: { pages?: number; author?: string; script?: boolean; field?: string } = {}) {
  const d = await PDFDocument.create(); d.setProducer(''); d.setCreator('');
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
  it('finds a word whose letters are placed one by one (kerned), which the runs give apart', async () => {
    const [r] = await checkPdf(await pdf(), readConditions(['--contains', 'SECOND UNSAVED']).want, textOf(['SECOND UNSAVED'], [[...'SECOND', ...'UNSAVED']]));
    expect(r).toMatchObject({ ok: true, detail: 'on page 1' });
  });
  it('one page is "1 page", never "1 pages"', async () => {
    const [r] = await checkPdf(await pdf({ pages: 1 }), readConditions(['--pages', '1']).want, textOf(['']));
    expect(r).toMatchObject({ check: 'exactly 1 page', ok: true, detail: '1 page' });
    const [m] = await checkPdf(await pdf({ pages: 2 }), readConditions(['--max-pages', '1']).want, textOf(['', '']));
    expect(m).toMatchObject({ check: 'at most 1 page', ok: false, detail: '2 pages' });
  });
  it('a file with no signature fails --signed', async () => {
    const [r] = await checkPdf(await pdf(), readConditions(['--signed']).want, textOf(['']));
    expect(r).toMatchObject({ ok: false, detail: 'no signature' });
  });
});

describe('workflow files', () => {
  const flow: Workflow = { id: 'x', name: 'Monthly: report', steps: [{ step: 'compress', params: { level: 'high' } }, { step: 'watermark', params: { text: 'DRAFT' } }] };
  it('round-trips, keeping only real steps and their own settings', () => {
    const back = flowFromFile(JSON.stringify({ pdfbrick: 'workflow', v: 1, name: flow.name, steps: flow.steps }));
    expect(back.name).toBe('Monthly: report');
    expect(back.steps.map(s => s.step)).toEqual(['compress', 'watermark']);
    expect(back.steps[0].params.level).toBe('high');
    expect(back.steps[1].params.text).toBe('DRAFT');
  });
  it('refuses what is not a workflow, a newer one, and settings a step does not have', () => {
    expect(() => flowFromFile('{')).toThrow(/not JSON/);
    expect(() => flowFromFile('{"steps":[]}')).toThrow(/not a PDFBrick workflow/);
    expect(() => flowFromFile(JSON.stringify({ pdfbrick: 'workflow', steps: [{ step: 'format-disk', params: {} }] }))).toThrow(/not a Workflow Studio step/);
    const one = (params: unknown, more = {}) => () => flowFromFile(JSON.stringify({ pdfbrick: 'workflow', steps: [{ step: 'compress', params }], ...more }));
    expect(one({ level: 'low', levle: 'high' })).toThrow(/"levle" is not a setting of Compress/);
    expect(one({ level: { a: 1 } })).toThrow(/cannot use/); expect(one('low')).toThrow(/not a list of settings/);
    expect(one({}, { v: 2 })).toThrow(/newer PDFBrick/); expect(one({}, { name: 42 })).toThrow(/name is not text/);
    expect(one({ level: 'low' })().steps[0].params).toEqual({ level: 'low' });
  });
});

describe('check: 0.7.1 fixes', () => {
  const blank = async () => { const d = await PDFDocument.create(); d.setProducer(''); d.setCreator(''); return d; };
  it('a flag is never taken as a value, a check is given once, and --contains needs text', () => {
    expect(() => readConditions(['--contains', '--fonts-embedded'])).toThrow(/--contains needs a value/);
    expect(readConditions(['--contains=--x']).want.get('contains')).toEqual(['--x']);
    expect(() => readConditions(['--pages', '2', '--pages', '3'])).toThrow(/given twice/);
    expect(() => readConditions(['--contains', ' '])).toThrow(/some text/);
  });
  it('--no-metadata looks at the title, the programs and XMP too', async () => {
    const d = await blank(); d.addPage(); d.setTitle('Salary review'); d.setCreator('Word (ann)');
    const [r] = await checkPdf(await d.save(), readConditions(['--no-metadata']).want, textOf(['']));
    expect(r.ok).toBe(false); expect(r.detail).toMatch(/^Title, Creator filled in/);
  });
  it('--fields-filled: a required box not ticked is empty, an optional one is not, a broken form fails', async () => {
    const want = readConditions(['--fields-filled']).want;
    const d = await blank(), pg = d.addPage();
    d.getForm().createCheckBox('news').addToPage(pg, { x: 50, y: 600 });
    expect((await checkPdf(await d.save(), want, textOf([''])))[0].ok).toBe(true);
    const c = d.getForm().createCheckBox('agree'); c.addToPage(pg, { x: 50, y: 700 }); c.enableRequired();
    const [r] = await checkPdf(await d.save(), want, textOf(['']));
    expect(r.ok).toBe(false); expect(r.detail).toBe('empty: agree');
    const b = await blank(); b.addPage(); b.catalog.set(PDFName.of('AcroForm'), b.context.obj({ Fields: [5] }));
    const [x] = await checkPdf(await b.save(), want, textOf(['']));
    expect(x.ok).toBe(false); expect(x.detail).toMatch(/the form could not be read/);
  });
  it('--fonts-embedded looks only at fonts the pages use', async () => {
    const want = readConditions(['--fonts-embedded']).want;
    const d = await blank(), pg = d.addPage(), ctx = d.context;
    ctx.register(ctx.obj({ Type: 'FontDescriptor', FontName: 'Dead' }));
    expect((await checkPdf(await d.save(), want, textOf([''])))[0].ok).toBe(true);
    const fd = ctx.register(ctx.obj({ Type: 'FontDescriptor', FontName: 'ABCDEF+Arial' }));
    pg.node.set(PDFName.of('Resources'), ctx.obj({ Font: { F1: ctx.register(ctx.obj({ Type: 'Font', Subtype: 'TrueType', BaseFont: 'Arial', FontDescriptor: fd })) } }));
    const [r] = await checkPdf(await d.save(), want, textOf(['']));
    expect(r.ok).toBe(false); expect(r.detail).toBe('not in the file: Arial');
  });
});

describe('check --signed, as the signature window judges it', () => {
  it('a broken hash, a loose signature or a certificate out of its dates fails, and says why', async () => {
    const S = await import('../src/secure/sign-pdf'), { vi } = await import('vitest');
    const cert = { subject: 'A', issuer: 'B', notBefore: new Date(2020, 0), notAfter: new Date(2030, 0) }, good = { signer: cert, digestOk: true, signatureOk: true, changedAfter: false, attached: true, mdp: null, signingTime: new Date(2024, 0), issuedByIncluded: true, selfSigned: false };
    const said = async (x: object) => { const spy = vi.spyOn(S, 'checkSignatures').mockResolvedValue([{ ...good, ...x }] as never); try { return (await checkPdf(await pdf(), readConditions(['--signed']).want, textOf([''])))[0]; } finally { spy.mockRestore(); } };
    expect(await said({})).toMatchObject({ ok: true, detail: '1 valid' });
    expect(await said({ selfSigned: true, issuedByIncluded: null })).toMatchObject({ ok: true, detail: expect.stringContaining('self-signed') });
    for (const [x, why] of [[{ weak: 'MD5' }, 'broken'], [{ attached: false }, 'not part of the document'], [{ signingTime: new Date(2035, 0) }, 'not valid when signed'], [{ issuedByIncluded: false }, 'issuer'], [{ changedAfter: true }, 'changed after'], [{ signatureOk: null }, 'not valid']] as const) expect(await said(x), why).toMatchObject({ ok: false, detail: expect.stringContaining(why) });
  });
});
