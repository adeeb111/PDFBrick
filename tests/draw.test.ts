import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, degrees } from 'pdf-lib';
import { elbowRoute, straightRoute, portAt, portPoint, smooth, snapShape, distToPolyline } from '../src/draw/geometry';
import { bbOf, emptyPage, sanitizePage, type DBox, type DPage } from '../src/draw/model';
import { readDrawings, readStates, saveDrawingsOp, withoutArt } from '../src/draw/pdf';
import { DrawStore } from '../src/draw/store';
import { toPrims } from '../src/draw/display';

const box = (id: string, x: number, y: number, w = 80, h = 40): DBox => ({ id, text: id, shape: 'box', x, y, w, h });

describe('TopoDraw geometry', () => {
  it('routes a right-angle line around a box in the way', () => {
    const A = box('A', 100, 100), B = box('B', 400, 300), wall = box('W', 250, 100, 60, 60);
    const r = elbowRoute(A, B, {}, [bbOf(wall)]);
    // every segment is level or upright
    for (let i = 1; i < r.pts.length; i++) expect(r.pts[i].x === r.pts[i - 1].x || r.pts[i].y === r.pts[i - 1].y).toBe(true);
    // the route does not cross the wall box
    const hit = r.pts.slice(1).some((q, i) => { const p = r.pts[i]; const b = bbOf(wall);
      return Math.max(p.x, q.x) > b.left + 2 && Math.min(p.x, q.x) < b.right - 2 && Math.max(p.y, q.y) > b.top + 2 && Math.min(p.y, q.y) < b.bottom - 2; });
    expect(hit).toBe(false);
  });

  it('ends straight lines on box edges and keeps ports on their spot', () => {
    const A = box('A', 0, 0), B = box('B', 200, 0);
    const r = straightRoute(A, B, {});
    expect(r.pts[0]).toEqual({ x: 40, y: 0 });
    expect(r.pts[1]).toEqual({ x: 160, y: 0 });
    const j = portAt(A, { x: 10, y: 25 });
    expect(j.v).toBe(1);
    expect(portPoint(A, j).y).toBe(20);
  });

  it('smooths strokes but keeps their ends', () => {
    const P = Array.from({ length: 10 }, (_, i) => [i * 10, i % 2 ? 10 : 0, 2] as [number, number, number]);
    const S = smooth(P, 'high');
    expect(S[0]).toEqual(P[0]);
    expect(S.at(-1)).toEqual(P.at(-1));
    expect(Math.max(...S.slice(1, -1).map(p => p[1]))).toBeLessThan(10);
  });

  it('recognises a rough line, box and circle', () => {
    const line = Array.from({ length: 12 }, (_, i) => [i * 10, i % 2, 2] as [number, number, number]);
    expect(snapShape(line)?.k).toBe('line');
    const rect: [number, number, number][] = [];
    for (let x = 0; x <= 100; x += 10) rect.push([x, 0, 2]);
    for (let y = 0; y <= 60; y += 10) rect.push([100, y, 2]);
    for (let x = 100; x >= 0; x -= 10) rect.push([x, 60, 2]);
    for (let y = 60; y >= 0; y -= 10) rect.push([0, y, 2]);
    expect(snapShape(rect)?.k).toBe('box');
    const circ = Array.from({ length: 40 }, (_, i) => [50 + 40 * Math.cos(i / 39 * 2 * Math.PI), 50 + 40 * Math.sin(i / 39 * 2 * Math.PI), 2] as [number, number, number]);
    expect(snapShape(circ)?.k).toBe('circle');
    expect(distToPolyline({ x: 5, y: 5 }, [[0, 0, 1], [10, 0, 1]])).toBe(5);
  });

  it('drops broken items from a damaged drawing instead of failing', () => {
    const p = sanitizePage({ boxes: [box('A', 1, 1), { id: 'x' }], links: [{ id: 'L', a: 'A', b: 'missing' }], ink: 'nope' });
    expect(p.boxes.length).toBe(1);
    expect(p.links.length).toBe(0);
    expect(p.ink.length).toBe(0);
  });
});

describe('drawings in PDFs', () => {
  const sample = (): DPage => {
    const p = emptyPage();
    p.boxes.push({ ...box('DB:a', 120, 120), props: { IP: '10.20.0.1' } }, box('DB:b', 320, 220));
    p.links.push({ id: 'DL:1', a: 'DB:a', b: 'DB:b', curve: 'elbow', arrow: 'to', label: 'uplink' });
    p.texts.push({ id: 'DT:1', text: 'Core GW — ünïcode ✓', x: 60, y: 60 });
    p.ink.push({ id: 'K:1', col: '#e5484d', kind: 'pen', pts: [[50, 300, 2], [80, 310, 2], [120, 305, 2]] });
    p.notes.push({ id: 'DN:1', text: 'Check MTU', x: 300, y: 320 });
    return p;
  };

  async function pdf(rotate = 0) {
    const d = await PDFDocument.create();
    d.addPage([595, 842]); d.addPage([595, 842]);
    if (rotate) d.getPage(0).setRotation(degrees(rotate));
    return d.save();
  }

  it('keeps an editable drawing, reopens it, and never paints it twice', async () => {
    const pages = new Map([[0, sample()]]);
    const once = await saveDrawingsOp(pages, 'editable').run(await pdf());
    const back = await readDrawings(once);
    expect(back.get(0)?.boxes.map(b => b.id)).toEqual(['DB:a', 'DB:b']);
    expect(back.get(0)?.boxes[0].props?.IP).toBe('10.20.0.1');
    const contents = async (b: Uint8Array) => { const d = await PDFDocument.load(b); return d.getPage(0).node.Contents()?.toString().split(' R').length ?? 0; };
    // pdf-lib wraps a loaded page's content in q/Q once; after that, re-saving must not grow the page
    const twice = await saveDrawingsOp(pages, 'editable').run(once);
    const thrice = await saveDrawingsOp(pages, 'editable').run(twice);
    expect(await contents(thrice)).toBe(await contents(twice));
    expect(thrice.byteLength).toBeLessThan(twice.byteLength + 200);
    const base = await withoutArt(twice);
    expect((await PDFDocument.load(base)).catalog.get(PDFName.of('PDFBrickArt'))).toBeUndefined();
  });

  it('keeps device icons, sheet names and captured states in the saved file', async () => {
    const p = sample(); p.title = 'Core'; p.boxes[0].icon = 'pbx';
    const store = new DrawStore(); store.load('d', new Map([[0, p]]));
    store.capture('d', 'Before the change');
    store.change('d', 0, q => { q.boxes.pop(); });
    const saved = await saveDrawingsOp(new Map([[0, store.page('d', 0)]]), 'editable', undefined, store.states('d')).run(await pdf());
    const back = await readDrawings(saved), states = await readStates(saved);
    expect(back.get(0)?.title).toBe('Core');
    expect(back.get(0)?.boxes[0].icon).toBe('pbx');
    expect(states.map(s => s.label)).toEqual(['Before the change']);
    const two = new DrawStore(); two.load('d', back); two.loadStates('d', states);
    expect(two.restoreState('d', states[0].id)).toBe(true);
    expect(two.page('d', 0).boxes.length).toBe(2);
    two.undo('d');
    expect(two.page('d', 0).boxes.length).toBe(1);
    // the icon is drawn as vector art in the flattened page too
    expect(toPrims(back.get(0)!).some(x => x.t === 'glyph')).toBe(true);
  });

  it('reopens files saved under the old orkpdf names and moves them to the new ones', async () => {
    const pages = new Map([[0, sample()]]);
    const saved = await saveDrawingsOp(pages, 'editable').run(await pdf());
    const d = await PDFDocument.load(saved);
    for (const [now, was] of [['PDFBrickDrawing', 'OrkpdfDrawing'], ['PDFBrickArt', 'OrkpdfArt']]) {
      d.catalog.set(PDFName.of(was), d.catalog.get(PDFName.of(now))!); d.catalog.delete(PDFName.of(now));
    }
    const old = await d.save();
    expect((await readDrawings(old)).get(0)?.boxes.map(b => b.id)).toEqual(['DB:a', 'DB:b']);
    const again = await PDFDocument.load(await saveDrawingsOp(pages, 'editable').run(old));
    expect(again.catalog.get(PDFName.of('OrkpdfDrawing'))).toBeUndefined();
    expect(again.catalog.get(PDFName.of('OrkpdfArt'))).toBeUndefined();
    expect(again.catalog.get(PDFName.of('PDFBrickDrawing'))).toBeDefined();
    expect((await withoutArt(old)).byteLength).toBeLessThan(old.byteLength);
  });

  it('flattening leaves art but no drawing data', async () => {
    const flat = await saveDrawingsOp(new Map([[0, sample()]]), 'flatten').run(await pdf());
    expect((await readDrawings(flat)).size).toBe(0);
    expect(flat.byteLength).toBeGreaterThan((await pdf()).byteLength);
  });

  it('draws on rotated pages without failing', async () => {
    for (const r of [90, 180, 270]) {
      const out = await saveDrawingsOp(new Map([[0, sample()]]), 'editable').run(await pdf(r));
      expect((await readDrawings(out)).size).toBe(1);
    }
  });

  it('turns every item into primitives and respects hidden layers', () => {
    const p = sample();
    p.ink.push({ id: 'K:2', col: '#000000', kind: 'pen', pts: [[1, 1, 2], [2, 2, 2]], layer: 'notes' });
    const all = toPrims(p);
    expect(new Set(all.map(x => x.id))).toEqual(new Set(['DB:a', 'DB:b', 'DL:1', 'DT:1', 'K:1', 'K:2', 'DN:1']));
    expect(toPrims(p, { notes: false }).some(x => x.id === 'DN:1' || x.id === 'K:2')).toBe(false);
  });
});

describe('DrawStore', () => {
  it('undoes and redoes drawing changes per document', () => {
    const s = new DrawStore();
    s.change('d', 0, p => p.boxes.push(box('A', 1, 1)));
    s.change('d', 0, p => p.boxes.push(box('B', 2, 2)));
    expect(s.page('d', 0).boxes.length).toBe(2);
    s.undo('d');
    expect(s.page('d', 0).boxes.length).toBe(1);
    s.redo('d');
    expect(s.page('d', 0).boxes.length).toBe(2);
    expect(s.isDirty('d')).toBe(true);
  });
});

describe('TopoDraw 2.9.2 routing fix (DR292-015)', () => {
  it('goes round a box sitting straight between two boxes', () => {
    const A = box('A', 100, 200), B = box('B', 500, 200), wall = box('W', 300, 200, 80, 200);
    const r = elbowRoute(A, B, {}, [bbOf(wall)]);
    const b = bbOf(wall);
    const hit = r.pts.slice(1).some((q, i) => { const p = r.pts[i];
      return Math.max(p.x, q.x) > b.left + 2 && Math.min(p.x, q.x) < b.right - 2 && Math.max(p.y, q.y) > b.top + 2 && Math.min(p.y, q.y) < b.bottom - 2; });
    expect(hit).toBe(false);
  });
});

describe('TopoDraw links', () => {
  it('draws a wireless link as a wave with broadcast arcs, and a typed link in its type\'s look', async () => {
    const { NET_KIT, kitClip } = await import('../src/draw/netkit');
    const epc = NET_KIT.find(k => k.id === '4G core')!;
    const page = (kitClip(epc, 300, 400, 560, 600) as { page: DPage }).page;
    const uu = page.links.find(l => l.label === 'LTE-Uu')!;
    expect(uu.radio).toBe(true);
    const prims = toPrims(page).filter(p => p.id === uu.id);
    expect(prims.filter(p => p.t === 'poly').length).toBe(7);        /* one wave, three arcs at each end */
    const e1 = kitClip(NET_KIT.find(k => k.id === 'E1/T1 over MPLS')!, 300, 400, 560, 600) as { page: DPage };
    const pw = e1.page.links.find(l => l.lt === 'pw')!, lines = toPrims(e1.page).filter(p => p.id === pw.id && p.t === 'poly');
    expect(lines[0]).toMatchObject({ stroke: '#534AB7', dash: 'dash' });
    expect((lines[0] as { pts: unknown[] }).pts.length).toBe(17);    /* curved over the links under it */
    expect(toPrims({ ...e1.page, legend: { x: 20, y: 700 } }).filter(p => p.id === 'legend' && p.t === 'text').map(p => (p as { s: string }).s))
      .toEqual(['Physical', 'E1 / T1', 'Pseudowire (circuit emulation)', 'Clock / timing']);
  });
});
