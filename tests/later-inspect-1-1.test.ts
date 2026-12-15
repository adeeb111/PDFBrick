// @vitest-environment happy-dom
/* Small gaps left from the 1.1 hunt, in form answers, the check command, Size, Preflight and Time Machine. */
import { describe, it, expect } from 'vitest';
import { PDFDict, PDFDocument, PDFName, PDFString, StandardFonts } from 'pdf-lib';
import { csvRows, readAnswers } from '../src/forms/data';
import { fillForm } from '../src/core/pages-tools';
import { checkPdf, readConditions } from '../src/terminal/check';
import { preflight } from '../src/inspect/preflight';
import { scanFile, savedAt } from '../src/inspect/structure-scan';
import { sizeOfFile } from '../src/inspect/size';

const enc = (s: string) => new TextEncoder().encode(s);

describe('form answers', () => {
  it('a quote inside a cell is only a quote', () => {
    expect(csvRows('a,b\nsay "hi",x\n"one, two",y')).toEqual([['a', 'b'], ['say "hi"', 'x'], ['one, two', 'y']]);
  });
  it('more rows of answers are counted; two columns of one name with different answers are refused', () => {
    let more = 0;
    expect(readAnswers('a.csv', enc('Name\nAnn\nBob\nCy'), n => { more = n; })).toEqual({ Name: 'Ann' });
    expect(more).toBe(2);
    expect(() => readAnswers('a.csv', enc('Name,Name\nAnn,Bob'))).toThrow(/two columns/);
    expect(readAnswers('a.csv', enc('Name,Name\nAnn,Ann'))).toEqual({ Name: 'Ann' });
  });
  it('a box is ticked by its own word, in any case', async () => {
    const doc = await PDFDocument.create(), box = doc.getForm().createCheckBox('ok');
    box.addToPage(doc.addPage());
    /* its word is "Agree", as a form made elsewhere names it */
    const looks = (box.acroField.getWidgets()[0].dict.lookup(PDFName.of('AP')) as PDFDict).lookup(PDFName.of('N')) as PDFDict;
    looks.set(PDFName.of('Agree'), looks.get(PDFName.of('Yes'))!); looks.delete(PDFName.of('Yes'));
    const r = await fillForm(await doc.save(), { ok: 'agree' });
    expect((await PDFDocument.load(r.bytes)).getForm().getCheckBox('ok').isChecked()).toBe(true);
  });
});

describe('check', () => {
  const reader = (pages: string[]) => ({ withDoc: async (_: unknown, f: (e: unknown, d: unknown) => unknown) => f({ getPageTextRuns: () => ({ toPromise: async () => ({ runs: [] }) }), extractText: (_d: unknown, [i]: number[]) => ({ toPromise: async () => pages[i] }) }, { pages }) }) as never;
  it('finds what a stamp or text box says', async () => {
    const doc = await PDFDocument.create(), p = doc.addPage();
    p.node.addAnnot(doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'FreeText', Rect: [0, 0, 100, 20], Contents: PDFString.of('APPROVED by Ann') })));
    const bytes = await doc.save();
    expect((await checkPdf(bytes, readConditions(['--contains', 'approved by']).want, reader(['page text'])))[0].ok).toBe(true);
    expect((await checkPdf(bytes, readConditions(['--contains', 'page text']).want, reader(['page text'])))[0].ok).toBe(true);
  });
  it('text that cannot be read fails the check and says why', async () => {
    const doc = await PDFDocument.create(); doc.addPage();
    const r = await checkPdf(await doc.save(), readConditions(['--contains', 'x']).want, { withDoc: async () => { throw new Error('locked'); } } as never);
    expect(r[0]).toMatchObject({ ok: false, detail: 'the text could not be read (locked)' });
  });
  it('a form font that is not in the file counts when a field has no look yet', async () => {
    const doc = await PDFDocument.create(), form = doc.getForm(), f = form.createTextField('a');
    f.addToPage(doc.addPage(), { font: await doc.embedFont(StandardFonts.Helvetica) });
    const font = doc.context.register(doc.context.obj({ Type: 'Font', Subtype: 'TrueType', BaseFont: 'Corp', FontDescriptor: { Type: 'FontDescriptor', FontName: 'Corp' } }));
    form.acroForm.dict.set(PDFName.of('DR'), doc.context.obj({ Font: { Corp: font } }));
    f.acroField.setDefaultAppearance('/Corp 12 Tf 0 g');
    const run = async () => (await checkPdf(await doc.save({ updateFieldAppearances: false }), readConditions(['--fonts-embedded']).want, null as never))[0];
    expect((await run()).ok).toBe(true);
    form.acroForm.dict.set(PDFName.of('NeedAppearances'), doc.context.obj(true));
    expect(await run()).toMatchObject({ ok: false, detail: 'not in the file: Corp' });
  });
});

describe('preflight', () => {
  const page = async (content: string, set?: (d: PDFDocument) => void) => {
    const doc = await PDFDocument.create(), p = doc.addPage([400, 400]);
    p.node.set(PDFName.of('Contents'), doc.context.register(doc.context.stream(content)));
    set?.(doc);
    return doc.save();
  };
  const level = (r: Awaited<ReturnType<typeof preflight>>, id: string) => r.checks.find(c => c.id === id)?.level;
  it('a coarse colour picture written in the content is found; a mask is not one', async () => {
    const pic = (extra: string) => `q 300 0 0 300 0 0 cm BI /W 10 /H 10 /BPC 8 ${extra} ID ${'x'.repeat(300)} EI Q`;
    const r = await preflight(await page(pic('/CS /RGB')), 'print');
    expect(level(r, 'lowres')).toBe('fail');
    expect(level(r, 'rgb')).toBe('warn');
    expect(level(await preflight(await page(pic('/IM true')), 'print'), 'lowres')).toBe('ok');
  });
  it('a trim box without a bleed box is said; a file clipped to a page counts as attached', async () => {
    const box = [10, 10, 390, 390];
    const trim = await page('', d => d.getPage(0).node.set(PDFName.of('TrimBox'), d.context.obj(box)));
    expect(level(await preflight(trim, 'print'), 'bleed')).toBe('info');
    const both = await page('', d => { for (const k of ['TrimBox', 'BleedBox']) d.getPage(0).node.set(PDFName.of(k), d.context.obj(box)); });
    expect(level(await preflight(both, 'print'), 'bleed')).toBeUndefined();
    const clip = await page('', d => d.getPage(0).node.addAnnot(d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'FileAttachment', Rect: [0, 0, 9, 9] }))));
    expect(level(await preflight(clip, 'archive'), 'attachments')).toBe('warn');
  });
});

describe('earlier saves', () => {
  /* a small file saved three times, each save added to the end */
  const build = (after = '\n', prev = true) => {
    let s = '%PDF-1.4\n1 0 obj\n<</Type/Catalog/Pages 2 0 R>>\nendobj\n2 0 obj\n<</Type/Pages/Kids[3 0 R]/Count 1>>\nendobj\n3 0 obj\n<</Type/Page/Parent 2 0 R/MediaBox[0 0 100 100]>>\nendobj\n', last = 0;
    for (let i = 0; i < 3; i++) {
      const at = s.length, pad = [2000, 50, 10][i];
      s += `4 0 obj\n<</ModDate(D:2026010${i + 1}120000Z)/Title(${'x'.repeat(pad)})>>\nendobj\n`;
      const x = s.length;
      s += `xref\n4 1\n${String(at).padStart(10, '0')} 00000 n \ntrailer\n<</Size 5/Root 1 0 R/Info 4 0 R${prev && last ? `/Prev ${last}` : ''}>>\nstartxref\n${x}\n%%EOF${i < 2 ? after : '\n'}`;
      last = x;
    }
    return new Uint8Array([...s].map(c => c.charCodeAt(0)));
  };
  it('are found after a note on the last line, and where the chain is broken', () => {
    expect(scanFile(build()).versions.length).toBe(2);
    expect(scanFile(build(' % saved by X\n')).versions.length).toBe(2);
    expect(scanFile(build('\n', false)).versions.length).toBe(2);
  });
  it('have their dates', () => {
    const b = build(), v = scanFile(b).versions;
    expect(savedAt(b, 0, v[0])?.toISOString()).toBe('2026-01-01T12:00:00.000Z');
    expect(savedAt(b, v[0], v[1])?.toISOString()).toBe('2026-01-02T12:00:00.000Z');
    expect(savedAt(b, 0, 20)).toBeNull();
  });
  it('are counted by their own size, not the newest copy\'s', async () => {
    const r = await sizeOfFile(build());
    expect(r.parts.earlier).toBeGreaterThan(2050);
    expect(r.parts.earlier).toBeLessThan(2300);
    expect(r.locked).toBe(false);
  });
});
