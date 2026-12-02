import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { zipSync, strToU8 } from 'fflate';
import { projectPdf, carriesProject, projectInPdf, readManifest, fitLines } from '../src/project/manifest';
import { StandardFonts } from 'pdf-lib';
import { unzipSync, strFromU8 } from 'fflate';

async function onePage(w: number) { const d = await PDFDocument.create(); d.addPage([w, 400]); return d.save(); }

describe('project inside a PDF', () => {
  it('shows every page and carries the project back out', async () => {
    const a = await onePage(300), b = await onePage(500);
    const brick = zipSync({ 'manifest.json': strToU8(JSON.stringify({ app: 'PDFBrick', kind: 'project', v: 1, name: 'Trip', docs: [{ file: 'docs/1.pdf', name: 'a.pdf' }, { file: 'docs/2.pdf', name: 'b.pdf' }], books: [], story: '' })), 'docs/1.pdf': a, 'docs/2.pdf': b });
    const pdf = await projectPdf('Trip', brick, [a, b], '0 workbooks');
    const shown = await PDFDocument.load(pdf);
    expect(shown.getPageCount()).toBe(2);                         /* any reader sees both files' pages */
    expect(shown.getPage(1).getWidth()).toBe(500);
    expect(carriesProject(pdf)).toBe(true);
    const back = (await projectInPdf(pdf)) as { name: string; bytes: Uint8Array };
    expect(back?.name).toBe('Trip.brick');
    const m = readManifest(JSON.parse(strFromU8(unzipSync(back!.bytes)['manifest.json'])));
    expect(typeof m === 'object' && m.docs.length).toBe(2);
  });
  it('a project of workbooks only gets a page saying so', async () => {
    const brick = zipSync({ 'manifest.json': strToU8('{"kind":"project","v":1,"name":"Books","docs":[],"books":[]}') });
    const pdf = await projectPdf('Books', brick, [], '2 workbooks');
    expect((await PDFDocument.load(pdf)).getPageCount()).toBe(1);
  });
  it('an ordinary PDF is not a project', async () => {
    const p = await onePage(300);
    expect(carriesProject(p)).toBe(false);
    expect(await projectInPdf(p)).toBeNull();
  });

  it('draws filled form fields into the pages, so the values stay visible', async () => {
    const d = await PDFDocument.create(); const page = d.addPage([400, 300]);
    const f = d.getForm().createTextField('name'); f.setText('Jane Example'); f.addToPage(page, { x: 40, y: 200, width: 200, height: 24 });
    const filled = await d.save();
    const pdf = await projectPdf('Form', zipSync({ 'manifest.json': strToU8('{"kind":"project","v":1,"docs":[],"books":[]}') }), [filled], '0 workbooks');
    const out = await PDFDocument.load(pdf);
    expect(out.getPageCount()).toBe(1);
    expect(out.getForm().getFields()).toHaveLength(0);           /* not fillable here: the fillable original is in the project */
    let seen = false;
    for (const [, o] of out.context.enumerateIndirectObjects()) if (o instanceof PDFRawStream && /<4A616E65204578616D706C65>|\(Jane Example\)/i.test(new TextDecoder('latin1').decode(decodePDFRawStream(o).decode()))) seen = true;
    expect(seen).toBe(true);                                       /* the value is drawn on the page */
  });

  it('a cover for any title: other scripts and emoji never stop the export; long titles wrap', async () => {
    const brick = zipSync({ 'manifest.json': strToU8('{"kind":"project","v":1,"docs":[],"books":[]}') });
    for (const name of ['Budget 2026', '预算 2026', 'Budget 📊', 'x'.repeat(100), 'A very long project title '.repeat(6)]) {
      const pdf = await projectPdf(name, brick, [], '1 workbook');
      expect((await PDFDocument.load(pdf)).getTitle()).toBe(name);              /* the real title, whatever the cover shows */
    }
    const d = await PDFDocument.create(), font = await d.embedFont(StandardFonts.Helvetica);
    const lines = fitLines('A very long project title '.repeat(6), font, 18, 483);
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(font.widthOfTextAtSize(l, 18)).toBeLessThanOrEqual(483);
    expect(fitLines('x'.repeat(100), font, 18, 483).every(l => font.widthOfTextAtSize(l, 18) <= 483)).toBe(true);
    expect(fitLines('预算 📊 2026', font, 18, 483)).toEqual(['?? ? 2026']);
    expect(fitLines('word '.repeat(400), font, 18, 483, 4)).toHaveLength(4);
    // the app's own picture of the title is used when there is one
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0x1f, 0x15, 0xc4, 0x89, 0, 0, 0, 13, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0, 1, 0, 0, 5, 0, 1, 0x0d, 0x0a, 0x2d, 0xb4, 0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
    let asked = '';
    const pdf = await projectPdf('预算', brick, [], '1 workbook', async (t, w) => { asked = `${t}|${w}`; return { png, w: 200, h: 24 }; });
    expect(asked).toBe('预算: a PDFBrick project|483');
    expect((await PDFDocument.load(pdf)).getPageCount()).toBe(1);
  });
});

import { packProject } from '../src/project/manifest';
describe('project archive checks (review)', () => {
  const man = (o: Record<string, unknown>) => readManifest({ kind: 'project', docs: [], books: [], ...o });
  it('only an absent version means version 1', () => {
    expect(typeof man({})).toBe('object');
    expect(typeof man({ v: 1 })).toBe('object');
    expect(man({ v: 2 })).toMatch(/newer PDFBrick/);
    expect(man({ v: '2' })).toBe('its version is not valid');
    expect(man({ v: null })).toBe('its version is not valid');
    expect(man({ v: 1.5 })).toBe('its version is not valid');
  });
  it('a story the contents list names must be packed', () => {
    const m = strToU8(JSON.stringify({ app: 'PDFBrick', kind: 'project', v: 1, name: 'S', docs: [], books: [], story: 'story.json' }));
    expect(packProject({ 'manifest.json': m })).toEqual({ error: 'story.json did not pack' });
    expect('zipped' in packProject({ 'manifest.json': m, 'story.json': strToU8('{}') })).toBe(true);
  });
});

describe('embedded project detection (review)', () => {
  it('a .brick attachment without a readable contents list is not offered as a project', async () => {
    const page = await onePage(300);
    const notes = zipSync({ 'notes.txt': strToU8('hello') });
    const pdf = await projectPdf('Notes', notes, [page], '0 workbooks');
    expect(carriesProject(pdf)).toBe(true);                 /* the mark is there… */
    // …but it is not a project: opened as a plain PDF, with a note saying why
    expect(await projectInPdf(pdf)).toEqual({ note: expect.stringContaining('opens here as a plain PDF') });
    const newer = zipSync({ 'manifest.json': strToU8('{"kind":"project","v":9}') });
    expect(await projectInPdf(await projectPdf('New', newer, [page], ''))).toEqual({ note: 'it holds a project saved by a newer PDFBrick (project version 9). It opens here as a plain PDF; update PDFBrick to open the whole project.' });
  });
});

describe('project PDF keeps what the files carry', () => {
  it("keeps each file's bookmarks (under one for the file) and its attached files", async () => {
    const { PDFName, PDFHexString } = await import('pdf-lib');
    const d = await PDFDocument.create(); d.addPage([300, 400]); d.addPage([300, 400]);
    // one bookmark "Results" going to page 2
    const ctx = d.context, root = ctx.obj({ Type: 'Outlines' }), rootRef = ctx.register(root);
    const item = ctx.obj({}); item.set(PDFName.of('Title'), PDFHexString.fromText('Results')); item.set(PDFName.of('Parent'), rootRef); item.set(PDFName.of('Dest'), ctx.obj([d.getPage(1).ref, PDFName.of('Fit')]));
    const itemRef = ctx.register(item); root.set(PDFName.of('First'), itemRef); root.set(PDFName.of('Last'), itemRef); d.catalog.set(PDFName.of('Outlines'), rootRef);
    await d.attach(new TextEncoder().encode('a,b\n1,2'), 'data.csv', { mimeType: 'text/csv' });
    const a = await onePage(200), b = await d.save();
    const brick = zipSync({ 'manifest.json': strToU8('{"kind":"project","v":1,"name":"P","docs":[],"books":[]}') });
    const pdf = await projectPdf('P', brick, [a, b], '0 workbooks', undefined, ['docs/Cover.pdf', 'docs/Report.pdf']);
    const t = new TextDecoder('latin1').decode(pdf);
    const hex = (s: string) => `<FEFF${[...s].map(c => c.charCodeAt(0).toString(16).padStart(4, '0').toUpperCase()).join('')}>`;
    expect(t).toContain(hex('Cover')); expect(t).toContain(hex('Report')); expect(t).toContain(hex('Results'));
    expect(t).toContain('Report - data.csv');
    const back = (await projectInPdf(pdf)) as { name: string };
    expect(back?.name).toBe('P.brick');
  });
});

describe('project inside a PDF: links and missing files (issue #1)', () => {
  it('a link to another page of the same file still goes to that page', async () => {
    const { PDFName, PDFArray, PDFDict } = await import('pdf-lib');
    const first = await onePage(300);
    const src = await PDFDocument.create();
    const p1 = src.addPage([300, 400]), p2 = src.addPage([300, 400]);
    const link = src.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 100, 20], Border: [0, 0, 0], Dest: [p2.ref, PDFName.of('XYZ'), 0, 400, 0] });
    p1.node.set(PDFName.of('Annots'), src.context.obj([src.context.register(link)]));
    const b = await src.save();
    const brick = zipSync({ 'manifest.json': strToU8(JSON.stringify({ app: 'PDFBrick', kind: 'project', v: 1, name: 'L', docs: [{ file: 'docs/1.pdf', name: 'a.pdf' }, { file: 'docs/2.pdf', name: 'b.pdf' }], books: [], story: '' })), 'docs/1.pdf': first, 'docs/2.pdf': b });
    const out = await PDFDocument.load(await projectPdf('L', brick, [first, b], '0 workbooks'));
    expect(out.getPageCount()).toBe(3);
    const a = out.getPage(1).node.Annots()!.lookup(0, PDFDict);
    const dest = a.lookup(PDFName.of('Dest'), PDFArray);
    /* the second file's page 2 is page 3 of the joined PDF */
    expect(dest.get(0)).toBe(out.getPage(2).ref);
    expect(dest.get(1).toString()).toBe('/XYZ');
  });

  it('a project whose contents list names a missing file is not offered', async () => {
    const brick = zipSync({ 'manifest.json': strToU8(JSON.stringify({ app: 'PDFBrick', kind: 'project', v: 1, name: 'Gap', docs: [{ file: 'docs/1.pdf', name: 'a.pdf' }, { file: 'docs/2.pdf', name: 'b.pdf' }], books: [], story: '' })), 'docs/1.pdf': await onePage(300) });
    const pdf = await projectPdf('Gap', brick, [await onePage(300)], '0 workbooks');
    const r = await projectInPdf(pdf);
    expect(r && 'note' in r ? r.note : '').toMatch(/1 of its files missing/);
  });
});

describe('carriesProject: finding the marker', () => {
  const enc = (s: string) => new TextEncoder().encode(s);
  it('finds it at the start, in the middle and at the end, and not a cut-short one', () => {
    expect(carriesProject(enc('/PDFBrickProject rest'))).toBe(true);
    expect(carriesProject(enc('//x /PDFBrickProject/ y'))).toBe(true);
    expect(carriesProject(enc('%PDF ... /PDFBrickProject'))).toBe(true);
    expect(carriesProject(enc('/PDFBrickProjec'))).toBe(false);
    expect(carriesProject(enc('PDFBrickProject /PDFBrick'))).toBe(false);
    expect(carriesProject(new Uint8Array(0))).toBe(false);
  });
  it('searches a large file quickly', () => {
    const big = new Uint8Array(64 * 1024 * 1024);
    for (let i = 0; i < big.length; i += 97) big[i] = 47;
    const t = performance.now();
    expect(carriesProject(big)).toBe(false);
    expect(performance.now() - t).toBeLessThan(1500);
  });
});
