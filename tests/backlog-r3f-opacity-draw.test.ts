// @vitest-environment happy-dom
// Round-3 follow-up, opacity group (T106-3): Draw shapes and strokes have an opacity of their own (op, 0 to 1), kept in
// saved files, read from SVG, draw.io and Excalidraw, drawn on screen and written into the PDF as an ExtGState.
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib';
import { sanitizePage, emptyPage, cleanOp, opFromPercent, type DPage } from '../src/draw/model';
import { toPrims, toSvg } from '../src/draw/display';
import { saveDrawingsOp, readDrawings } from '../src/draw/pdf';
import { readSvgShapes, readDrawio, readExcalidraw } from '../src/formats/diagrams';
import { exportSvg } from '../src/draw/features';

const box = (op?: number) => ({ id: 'DB:1', text: 'A', shape: 'box' as const, x: 50, y: 50, w: 60, h: 30, fill: '#FF0000', ...(op === undefined ? {} : { op }) });
const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">${body}</svg>`;

describe('the model keeps an opacity (T106-3)', () => {
  it('survives a save and a reopen', () => {
    const p: DPage = { ...emptyPage(), boxes: [box(0.5)], ink: [{ id: 'K:1', col: '#00FF00', kind: 'pen', pts: [[0, 0, 2], [10, 10, 2]], op: 0.25 }] };
    const back = sanitizePage(JSON.parse(JSON.stringify(p)));
    expect(back.boxes[0].op).toBe(0.5);
    expect(back.ink[0].op).toBe(0.25);
  });
  it('is kept from 0 to 1, and left out when solid or not a number', () => {
    const ops = [-1, 0, 0.333, 1, 2, NaN, '0.5', null].map(op => sanitizePage({ boxes: [{ ...box(), op }] }).boxes[0]);
    expect(ops.map(b => b.op)).toEqual([0, 0, 0.33, undefined, undefined, undefined, undefined, undefined]);
    expect(ops.filter(b => 'op' in b).length).toBe(3);
    expect(cleanOp(0.999)).toBeUndefined();
  });
  it('older files without it open fully solid', () => {
    const b = sanitizePage({ boxes: [box()] }).boxes[0];
    expect('op' in b).toBe(false);
    expect(toSvg(toPrims({ ...emptyPage(), boxes: [b] }))).not.toMatch(/opacity/);
  });
  it('the Opacity field reads a percent; empty is solid', () => {
    expect(opFromPercent('40')).toBe(0.4);
    expect(opFromPercent('100')).toBeUndefined();
    expect(opFromPercent('')).toBeUndefined();
    expect(opFromPercent('-5')).toBe(0);
    expect(opFromPercent('abc')).toBeUndefined();
  });
});

describe('on screen and in an SVG export (T106-3)', () => {
  it('a box fades its outline and fill, not its words', () => {
    const prims = toPrims({ ...emptyPage(), boxes: [box(0.4)] });
    expect(prims.find(p => p.t === 'rect')?.op).toBe(0.4);
    expect(prims.find(p => p.t === 'text')?.op).toBeUndefined();
    const s = toSvg(prims);
    expect(s).toMatch(/<rect [^>]*fill-opacity="0.4" stroke-opacity="0.4"/);
    expect(s).not.toMatch(/<text [^>]*opacity/);
  });
  it('a circle, a diamond and a stroke fade too, and a highlighter fades further', () => {
    const p: DPage = { ...emptyPage(), boxes: [{ ...box(0.5), shape: 'circle' }, { ...box(0.5), id: 'DB:2', shape: 'diamond' }], ink: [{ id: 'K:1', col: '#000000', kind: 'pen', straight: true, pts: [[0, 0, 2], [10, 10, 2]], op: 0.6 }, { id: 'K:2', col: '#FFFF00', kind: 'hl', pts: [[0, 0, 12], [10, 10, 12]], op: 0.5 }] };
    const s = toSvg(toPrims(p));
    expect(s).toMatch(/<ellipse [^>]*fill-opacity="0.5"/);
    expect(s).toMatch(/fill="#FF0000" stroke="[^"]+" stroke-width="1.5"[^>]*stroke-opacity="0.5" fill-opacity="0.5"/);
    expect(s).toMatch(/stroke="#000000"[^>]*stroke-opacity="0.6"/);
    expect(s).toMatch(/stroke="#FFFF00"[^>]*stroke-opacity="0.175"/);
  });
  it('the SVG export carries it', () => {
    expect(exportSvg({ ...emptyPage(), boxes: [box(0.3)] }, { notes: true, drawing: true })).toMatch(/fill-opacity="0.3"/);
  });
});

async function pdfOf(p: DPage, mode: 'editable' | 'flatten' = 'flatten') {
  const d = await PDFDocument.create(); d.addPage([200, 200]);
  return saveDrawingsOp(new Map([[0, p]]), mode).run(await d.save());
}
async function inPdf(bytes: Uint8Array) {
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

describe('in the PDF (T106-3)', () => {
  it('a see-through box is drawn under an ExtGState with its ca and CA, inside q … Q', async () => {
    const { ops, states } = await inPdf(await pdfOf({ ...emptyPage(), boxes: [box(0.5)] }));
    const name = [...states].find(([, v]) => v.ca === 0.5)?.[0];
    expect(name).toBeTruthy();
    expect(states.get(name!)!.CA).toBe(0.5);
    expect(ops).toMatch(new RegExp(`q\\n/${name} gs\\n[^Q]*\\nB\\n`));
  });
  it('a solid box gets no ExtGState', async () => {
    const { ops } = await inPdf(await pdfOf({ ...emptyPage(), boxes: [box()] }));
    expect(ops).not.toMatch(/ gs\n/);
  });
  it('a see-through stroke too, and a highlighter keeps its own fade times it', async () => {
    const { states } = await inPdf(await pdfOf({ ...emptyPage(), ink: [{ id: 'K:1', col: '#000000', kind: 'pen', straight: true, pts: [[0, 0, 2], [10, 10, 2]], op: 0.6 }, { id: 'K:2', col: '#FFFF00', kind: 'hl', pts: [[0, 0, 12], [10, 10, 12]], op: 0.5 }] }));
    expect([...states.values()].map(v => v.ca).sort()).toEqual([0.18, 0.6]);
  });
  it('a drawing kept editable reopens with its opacity', async () => {
    const back = await readDrawings(await pdfOf({ ...emptyPage(), boxes: [box(0.45)] }, 'editable'));
    expect(back.get(0)?.boxes[0].op).toBe(0.45);
  });
});

describe('read from SVG (T106-3)', () => {
  const one = (body: string) => { const [pg] = readSvgShapes(svg(body)); return pg.page.boxes[0] ?? pg.page.ink[0]; };
  it('rgba() alpha', () => {
    const b = one('<rect width="10" height="10" fill="rgba(255, 0, 0, 0.5)"/>');
    expect(b).toMatchObject({ fill: '#FF0000', op: 0.5 });
    expect(one('<rect width="10" height="10" fill="rgb(255 0 0 / 25%)"/>')).toMatchObject({ fill: '#FF0000', op: 0.25 });
  });
  it('#RRGGBBAA and #RGBA', () => {
    expect(one('<rect width="10" height="10" fill="#00FF0080"/>')).toMatchObject({ fill: '#00FF00', op: 0.5 });
    expect(one('<rect width="10" height="10" fill="#00F8"/>')).toMatchObject({ fill: '#0000FF', op: 0.53 });
  });
  it('opacity, fill-opacity and stroke-opacity, and a group\'s opacity times its parts\'', () => {
    expect(one('<rect width="10" height="10" fill="red" opacity="0.4"/>').op).toBe(0.4);
    expect(one('<rect width="10" height="10" fill="red" style="fill-opacity:0.3"/>').op).toBe(0.3);
    expect(one('<line x1="0" y1="0" x2="10" y2="10" stroke="blue" stroke-opacity="0.7"/>')).toMatchObject({ col: '#0000FF', op: 0.7 });
    expect(one('<g opacity="0.5"><g opacity="0.5"><rect width="10" height="10" fill="red"/></g></g>').op).toBe(0.25);
    expect(one('<g fill-opacity="0.6"><rect width="10" height="10" fill="red"/></g>').op).toBe(0.6);
  });
  it('a solid shape has none, and a fully clear one is left out', () => {
    expect('op' in one('<rect width="10" height="10" fill="red"/>')).toBe(false);
    const [pg] = readSvgShapes(svg('<rect width="10" height="10" fill="rgba(0,0,0,0)"/><rect width="10" height="10" fill="red" opacity="0"/>'));
    expect(pg.page.boxes.length).toBe(0);
  });
});

describe('read from draw.io and Excalidraw (T106-3)', () => {
  const drawio = (style: string) => readDrawio(`<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="2" value="A" style="${style}" vertex="1" parent="1"><mxGeometry x="10" y="10" width="80" height="40" as="geometry"/></mxCell></root></mxGraphModel>`)[0].page.boxes[0];
  it('opacity, fillOpacity and strokeOpacity', () => {
    expect(drawio('rounded=0;fillColor=#FF0000;opacity=50;').op).toBe(0.5);
    expect(drawio('fillColor=#FF0000;fillOpacity=40;').op).toBe(0.4);
    expect(drawio('fillColor=#FF0000;opacity=50;fillOpacity=50;').op).toBe(0.25);
    expect(drawio('fillColor=none;strokeColor=#000000;strokeOpacity=30;').op).toBe(0.3);
    expect('op' in drawio('fillColor=#FF0000;')).toBe(false);
  });
  it('Excalidraw\'s opacity', () => {
    const [pg] = readExcalidraw(JSON.stringify({ type: 'excalidraw', elements: [{ id: 'a', type: 'rectangle', x: 0, y: 0, width: 50, height: 20, backgroundColor: '#ff0000', opacity: 60 }, { id: 'b', type: 'rectangle', x: 0, y: 40, width: 50, height: 20, opacity: 100 }] }));
    expect(pg.page.boxes.map(b => b.op)).toEqual([0.6, undefined]);
  });
});

describe('in a PowerPoint file (T106-3)', () => {
  it('a see-through box and stroke get an alpha on their colours', async () => {
    const { slidesToPptx } = await import('../src/office/pptx-io');
    const { unzipSync, strFromU8 } = await import('fflate');
    const p: DPage = { ...emptyPage(), boxes: [box(0.4)], ink: [{ id: 'K:1', col: '#000000', kind: 'pen', straight: true, pts: [[0, 0, 2], [10, 10, 2]], op: 0.6 }] };
    const xml = strFromU8(unzipSync(slidesToPptx([p], { w: 720, h: 405 }, 'T'))['ppt/slides/slide1.xml']);
    expect(xml).toMatch(/<a:srgbClr val="FF0000"><a:alpha val="40000"\/><\/a:srgbClr>/);
    expect(xml).toMatch(/<a:srgbClr val="000000"><a:alpha val="60000"\/><\/a:srgbClr>/);
    const solid = strFromU8(unzipSync(slidesToPptx([{ ...emptyPage(), boxes: [box()] }], { w: 720, h: 405 }, 'T'))['ppt/slides/slide1.xml']);
    expect(solid).not.toMatch(/a:alpha/);
  });
});
