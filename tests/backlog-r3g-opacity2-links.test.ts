// @vitest-environment happy-dom
// Round-3 follow-up, opacity2 group (T106-3b): lines between boxes (links) get an opacity of their own (op, 0 to 1),
// as boxes and strokes did in T106-3: kept in saved files, drawn on screen, in the PDF, SVG and PowerPoint, and read
// from draw.io edges and Excalidraw arrows. A line's words stay solid, as a box's do.
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib';
import { sanitizePage, emptyPage, type DPage, type DLink } from '../src/draw/model';
import { toPrims, toSvg } from '../src/draw/display';
import { saveDrawingsOp, readDrawings } from '../src/draw/pdf';
import { readDrawio, readExcalidraw } from '../src/formats/diagrams';
import { exportSvg } from '../src/draw/features';

const boxes = [
  { id: 'DB:1', text: 'A', shape: 'box' as const, x: 40, y: 50, w: 40, h: 20 },
  { id: 'DB:2', text: 'B', shape: 'box' as const, x: 160, y: 50, w: 40, h: 20 },
];
const pg = (l: Partial<DLink> = {}): DPage => ({ ...emptyPage(), boxes, links: [{ id: 'DL:1', a: 'DB:1', b: 'DB:2', color: '#FF0000', ...l }] });
const linkPrims = (p: DPage) => toPrims(p).filter(x => x.id === 'DL:1');

describe('the model keeps a line\'s opacity (T106-3b)', () => {
  it('survives a save and a reopen, kept from 0 to 1', () => {
    expect(sanitizePage(JSON.parse(JSON.stringify(pg({ op: 0.4 })))).links[0].op).toBe(0.4);
    const ops = [-1, 0.333, 1, 2, NaN, '0.5'].map(op => sanitizePage({ ...pg(), links: [{ id: 'DL:1', a: 'DB:1', b: 'DB:2', op }] }).links[0]);
    expect(ops.map(l => l.op)).toEqual([0, 0.33, undefined, undefined, undefined, undefined]);
  });
  it('older files without it open fully solid', () => {
    const l = sanitizePage(pg()).links[0];
    expect('op' in l).toBe(false);
    expect(toSvg(toPrims(sanitizePage(pg())))).not.toMatch(/opacity/);
  });
});

describe('on screen and in an SVG export (T106-3b)', () => {
  it('the line and its arrow head fade, its words do not', () => {
    const prims = linkPrims(pg({ op: 0.5, arrow: 'to', label: '10G' }));
    expect(prims.find(x => x.t === 'poly')?.op).toBe(0.5);
    expect(prims.find(x => x.t === 'text')?.op).toBeUndefined();
    const s = toSvg(prims);
    expect(s).toMatch(/stroke="#FF0000"[^>]*stroke-opacity="0.5"/);
    expect((s.match(/stroke-opacity="0.5"/g) ?? []).length).toBe(2);
    expect(s).not.toMatch(/<text [^>]*opacity/);
  });
  it('a wireless line fades its wave and its arcs (the arcs keep their own fade times it)', () => {
    const prims = linkPrims(pg({ op: 0.5, radio: true }));
    const polys = prims.filter(x => x.t === 'poly');
    expect(polys.length).toBeGreaterThan(1);
    expect(polys.every(x => x.op === 0.5)).toBe(true);
    expect(toSvg(prims)).toMatch(/stroke-opacity="0.475"/);
  });
  it('the SVG export carries it', () => {
    expect(exportSvg(pg({ op: 0.3 }), { notes: true, drawing: true })).toMatch(/stroke="#FF0000"[^>]*stroke-opacity="0.3"/);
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
  it('a see-through line is drawn under an ExtGState with its CA, inside q … Q', async () => {
    const { ops, states } = await statesOf(await pdfOf(pg({ op: 0.6 })));
    const name = [...states].find(([, v]) => v.CA === 0.6)?.[0];
    expect(name).toBeTruthy();
    expect(ops).toMatch(new RegExp(`q\\n/${name} gs\\n[^Q]*\\nS\\n`));
  });
  it('a solid line gets none', async () => {
    expect((await statesOf(await pdfOf(pg()))).ops).not.toMatch(/ gs\n/);
  });
  it('a drawing kept editable reopens with it', async () => {
    expect((await readDrawings(await pdfOf(pg({ op: 0.45 }), 'editable'))).get(0)?.links[0].op).toBe(0.45);
  });
});

describe('in a PowerPoint file (T106-3b)', () => {
  it('the line\'s colour gets an alpha; a solid one is written as before', async () => {
    const { slidesToPptx } = await import('../src/office/pptx-io');
    const { unzipSync, strFromU8 } = await import('fflate');
    const xml = (p: DPage) => strFromU8(unzipSync(slidesToPptx([p], { w: 720, h: 405 }, 'T'))['ppt/slides/slide1.xml']);
    expect(xml(pg({ op: 0.4 }))).toMatch(/<p:cxnSp>.*<a:ln [^>]*><a:solidFill><a:srgbClr val="FF0000"><a:alpha val="40000"\/><\/a:srgbClr>/);
    const solid = xml(pg());
    expect(solid).toMatch(/<a:ln [^>]*><a:solidFill><a:srgbClr val="FF0000"\/>/);
    expect(solid).not.toMatch(/a:alpha/);
  });
});

describe('read from draw.io and Excalidraw (T106-3b)', () => {
  const drawio = (style: string) => readDrawio(`<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>
    <mxCell id="2" value="A" style="" vertex="1" parent="1"><mxGeometry x="10" y="10" width="80" height="40" as="geometry"/></mxCell>
    <mxCell id="3" value="B" style="" vertex="1" parent="1"><mxGeometry x="200" y="10" width="80" height="40" as="geometry"/></mxCell>
    <mxCell id="4" style="${style}" edge="1" parent="1" source="2" target="3"><mxGeometry relative="1" as="geometry"/></mxCell></root></mxGraphModel>`)[0].page.links[0];
  it('an edge\'s opacity and strokeOpacity', () => {
    expect(drawio('endArrow=classic;opacity=50;').op).toBe(0.5);
    expect(drawio('strokeOpacity=30;').op).toBe(0.3);
    expect(drawio('opacity=50;strokeOpacity=50;').op).toBe(0.25);
    expect('op' in drawio('endArrow=classic;')).toBe(false);
  });
  it('an Excalidraw arrow joined to two shapes', () => {
    const els = (opacity: number) => JSON.stringify({ type: 'excalidraw', elements: [
      { id: 'a', type: 'rectangle', x: 0, y: 0, width: 50, height: 20 }, { id: 'b', type: 'rectangle', x: 200, y: 0, width: 50, height: 20 },
      { id: 'c', type: 'arrow', x: 50, y: 10, width: 150, height: 0, points: [[0, 0], [150, 0]], startBinding: { elementId: 'a' }, endBinding: { elementId: 'b' }, opacity }] });
    expect(readExcalidraw(els(40))[0].page.links[0].op).toBe(0.4);
    expect(readExcalidraw(els(100))[0].page.links[0].op).toBeUndefined();
  });
});
