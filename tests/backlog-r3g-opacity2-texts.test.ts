// @vitest-environment happy-dom
// Round-3 follow-up, opacity2 group (T106-3b): words that are their own item on the Draw canvas (texts) get an opacity
// (op, 0 to 1): kept in saved files, drawn see-through on screen, in the PDF (ca for the fill), SVG and PowerPoint, and
// read from SVG, draw.io and Excalidraw. A box's own words stay solid.
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib';
import { sanitizePage, emptyPage, type DPage, type DText } from '../src/draw/model';
import { toPrims, toSvg } from '../src/draw/display';
import { saveDrawingsOp, readDrawings } from '../src/draw/pdf';
import { readSvgShapes, readDrawio, readExcalidraw } from '../src/formats/diagrams';
import { exportSvg } from '../src/draw/features';

const pg = (t: Partial<DText> = {}): DPage => ({ ...emptyPage(), texts: [{ id: 'DT:1', text: 'Hello\nthere', x: 20, y: 40, color: '#0000FF', ...t }] });

describe('the model keeps the words\' opacity (T106-3b)', () => {
  it('survives a save and a reopen, kept from 0 to 1', () => {
    expect(sanitizePage(JSON.parse(JSON.stringify(pg({ op: 0.4 })))).texts[0].op).toBe(0.4);
    const ops = [-1, 0.333, 1, 2, NaN, '0.5'].map(op => sanitizePage({ texts: [{ id: 'DT:1', text: 'x', x: 0, y: 0, op }] }).texts[0]);
    expect(ops.map(t => t.op)).toEqual([0, 0.33, undefined, undefined, undefined, undefined]);
  });
  it('older files without it open fully solid', () => {
    const t = sanitizePage(pg()).texts[0];
    expect('op' in t).toBe(false);
    expect(toSvg(toPrims(sanitizePage(pg())))).not.toMatch(/opacity/);
  });
});

describe('on screen and in an SVG export (T106-3b)', () => {
  it('every line of the words is see-through', () => {
    const prims = toPrims(pg({ op: 0.5 }));
    expect(prims.filter(x => x.t === 'text').map(x => x.op)).toEqual([0.5, 0.5]);
    expect((toSvg(prims).match(/<text [^>]*fill="#0000FF"[^>]*fill-opacity="0.5"/g) ?? []).length).toBe(2);
  });
  it('a box\'s own words stay solid', () => {
    const prims = toPrims({ ...emptyPage(), boxes: [{ id: 'DB:1', text: 'A', shape: 'box', x: 50, y: 50, w: 60, h: 30, op: 0.3 }] });
    expect(toSvg(prims)).not.toMatch(/<text [^>]*opacity/);
  });
  it('the SVG export carries it', () => {
    expect(exportSvg(pg({ op: 0.3 }), { notes: true, drawing: true })).toMatch(/<text [^>]*fill-opacity="0.3"/);
  });
});

async function pdfOf(p: DPage, mode: 'editable' | 'flatten' = 'flatten') {
  const d = await PDFDocument.create(); d.addPage([200, 200]);
  return saveDrawingsOp(new Map([[0, p]]), mode).run(await d.save());
}
async function statesOf(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes), page = doc.getPage(0), c = page.node.get(PDFName.of('Contents'));
  const refs = c instanceof PDFArray ? c.asArray() : [c];
  const ops = refs.map(r => { const s = doc.context.lookup(r as PDFRef); return s instanceof PDFRawStream ? new TextDecoder('latin1').decode(decodePDFRawStream(s).decode()) : ''; }).join('\n');
  const gs = page.node.Resources()?.lookupMaybe(PDFName.of('ExtGState'), PDFDict);
  const states = new Map<string, { ca?: number; CA?: number }>();
  for (const [k, v] of gs?.entries() ?? []) {
    const d = doc.context.lookup(v) as PDFDict, n = (key: string) => (d.lookupMaybe(PDFName.of(key), PDFNumber))?.asNumber();
    states.set(k.asString().slice(1), { ca: n('ca'), CA: n('CA') });
  }
  return { ops, states };
}

describe('in the PDF (T106-3b)', () => {
  it('see-through words are drawn under an ExtGState with their ca, inside q … Q', async () => {
    const { ops, states } = await statesOf(await pdfOf(pg({ op: 0.6 })));
    const name = [...states].find(([, v]) => v.ca === 0.6)?.[0];
    expect(name).toBeTruthy();
    expect(ops).toMatch(new RegExp(`q\\n/${name} gs\\n[^Q]*BT\\n`));
  });
  it('solid words get none', async () => {
    expect((await statesOf(await pdfOf(pg()))).ops).not.toMatch(/ gs\n/);
  });
  it('a drawing kept editable reopens with it', async () => {
    expect((await readDrawings(await pdfOf(pg({ op: 0.45 }), 'editable'))).get(0)?.texts[0].op).toBe(0.45);
  });
});

describe('in a PowerPoint file (T106-3b)', () => {
  it('the words\' colour gets an alpha; solid words are written as before', async () => {
    const { slidesToPptx } = await import('../src/office/pptx-io');
    const { unzipSync, strFromU8 } = await import('fflate');
    const xml = (p: DPage) => strFromU8(unzipSync(slidesToPptx([p], { w: 720, h: 405 }, 'T'))['ppt/slides/slide1.xml']);
    expect((xml(pg({ op: 0.4 })).match(/<a:rPr [^>]*><a:solidFill><a:srgbClr val="0000FF"><a:alpha val="40000"\/><\/a:srgbClr>/g) ?? []).length).toBe(2);
    const solid = xml(pg());
    expect(solid).toMatch(/<a:rPr [^>]*><a:solidFill><a:srgbClr val="0000FF"\/>/);
    expect(solid).not.toMatch(/a:alpha/);
  });
});

describe('read from SVG, draw.io and Excalidraw (T106-3b)', () => {
  const svg = (body: string) => readSvgShapes(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">${body}</svg>`)[0].page.texts[0];
  it('SVG words: fill-opacity, rgba(), opacity and a group\'s opacity', () => {
    expect(svg('<text x="10" y="20" fill="blue" fill-opacity="0.4">Hi</text>')).toMatchObject({ text: 'Hi', color: '#0000FF', op: 0.4 });
    expect(svg('<text x="10" y="20" fill="rgba(0,0,255,0.5)">Hi</text>')).toMatchObject({ color: '#0000FF', op: 0.5 });
    expect(svg('<g opacity="0.5"><text x="10" y="20" opacity="0.5">Hi</text></g>').op).toBe(0.25);
    expect('op' in svg('<text x="10" y="20" fill="blue">Hi</text>')).toBe(false);
  });
  const drawio = (style: string) => readDrawio(`<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="2" value="Words" style="${style}" vertex="1" parent="1"><mxGeometry x="10" y="10" width="80" height="40" as="geometry"/></mxCell></root></mxGraphModel>`)[0].page.texts[0];
  it('draw.io text: opacity and textOpacity', () => {
    expect(drawio('text;opacity=50;').op).toBe(0.5);
    expect(drawio('text;textOpacity=40;').op).toBe(0.4);
    expect('op' in drawio('text;')).toBe(false);
  });
  it('Excalidraw text: opacity', () => {
    const [p] = readExcalidraw(JSON.stringify({ type: 'excalidraw', elements: [{ id: 'a', type: 'text', x: 0, y: 0, width: 50, height: 20, text: 'Hi', opacity: 60 }, { id: 'b', type: 'text', x: 0, y: 40, width: 50, height: 20, text: 'Yo', opacity: 100 }] }));
    expect(p.page.texts.map(t => t.op)).toEqual([0.6, undefined]);
  });
});
