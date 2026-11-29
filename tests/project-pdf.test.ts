import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { zipSync, strToU8 } from 'fflate';
import { projectPdf, carriesProject, projectInPdf, readManifest } from '../src/project/manifest';
import { unzipSync, strFromU8 } from 'fflate';

async function onePage(w: number) { const d = await PDFDocument.create(); d.addPage([w, 400]); return d.save(); }

describe('project inside a PDF', () => {
  it('shows every page and carries the project back out', async () => {
    const a = await onePage(300), b = await onePage(500);
    const brick = zipSync({ 'manifest.json': strToU8(JSON.stringify({ app: 'PDFBrick', kind: 'project', v: 1, name: 'Trip', docs: [{ file: 'docs/1.pdf', name: 'a.pdf' }, { file: 'docs/2.pdf', name: 'b.pdf' }], books: [], story: '' })), 'docs/1.pdf': a, 'docs/2.pdf': b });
    const pdf = await projectPdf('Trip', brick, [a, b], '0 workbooks');
    const shown = await PDFDocument.load(pdf);
    expect(shown.getPageCount()).toBe(2);                         // any reader sees both files' pages
    expect(shown.getPage(1).getWidth()).toBe(500);
    expect(carriesProject(pdf)).toBe(true);
    const back = await projectInPdf(pdf);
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
    expect(out.getForm().getFields()).toHaveLength(0);           // not fillable here: the fillable original is in the project
    let seen = false;
    for (const [, o] of out.context.enumerateIndirectObjects()) if (o instanceof PDFRawStream && /<4A616E65204578616D706C65>|\(Jane Example\)/i.test(new TextDecoder('latin1').decode(decodePDFRawStream(o).decode()))) seen = true;
    expect(seen).toBe(true);                                       // the value is drawn on the page
  });
});
