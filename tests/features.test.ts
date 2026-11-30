import { describe, it, expect } from 'vitest';
import { emptyPage, parseTsv, type DPage } from '../src/draw/model';
import { copyItems, pasteClip, classifyText, makeTable, tableIntoBox, eraseStroke, lassoPick, formatOf, applyFormat, template, TEMPLATES, exportSvg, exportDrawio, drawnBounds, drawingTexts } from '../src/draw/features';
import { saveDrawingsOp, readDrawings } from '../src/draw/pdf';
import { PDFDocument } from 'pdf-lib';

const page = (): DPage => ({
  ...emptyPage(),
  boxes: [
    { id: 'A', text: 'PE1', shape: 'router', x: 100, y: 100, w: 80, h: 40 },
    { id: 'B', text: 'PE2', shape: 'router', x: 300, y: 100, w: 80, h: 40, lock: true },
  ],
  links: [{ id: 'L', a: 'A', b: 'B', label: 'LSP' }],
  ink: [{ id: 'H', col: '#ff0', kind: 'hl', pts: [[10, 10, 12], [50, 10, 12]] }],
});

describe('TopoDraw 2.9.2 fixes in PDFBrick', () => {
  it('TSV is quote-aware, padded and bounded with a message', () => {
    const r = parseTsv('a\t"b\tc"\td\n1\t2\n"x\ny"\t3\t4');
    expect(r.rows).toEqual([['a', 'b\tc', 'd'], ['1', '2', ''], ['x\ny', '3', '4']]);
    const big = parseTsv(Array.from({ length: 250 }, () => Array(40).fill('v').join('\t')).join('\n'));
    expect(big.rows.length).toBe(200); expect(big.rows[0].length).toBe(30); expect(big.cut).toMatch(/250 x 40/);
  });
  it('classifies Excel cells, CLI output and words', () => {
    expect(classifyText('a\tb\n1\t2').k).toBe('table');
    expect(classifyText('A:PE1# show router interface\n===============\nInterface   Adm  Opr\nsystem      Up   Up').k).toBe('cli');
    expect(classifyText('hello there').k).toBe('text');
  });
  it('a table pasted into a selected box goes inside it and the box grows', () => {
    const b = { id: 'X', text: 'Rack', shape: 'box' as const, x: 100, y: 100, w: 60, h: 30 };
    const t = tableIntoBox(makeTable([['a', 'b'], ['1', '2']], 0, 0), b);
    expect(t.x).toBeGreaterThan(b.x - b.w / 2); expect(t.y).toBeGreaterThan(b.y - b.h / 2);
    const w = t.cols.reduce((a, c) => a + c, 0);
    expect(t.x + w).toBeLessThanOrEqual(b.x + b.w / 2); /* the box grew to hold the table */
  });
  it('copy keeps a highlighter a highlighter and only takes lines whose two boxes go too', () => {
    const p = page();
    const c = copyItems(p, new Set(['A', 'H', 'L']));
    expect(c.page.links.length).toBe(0);
    const ids = pasteClip(p, c, 10, 10);
    expect(ids.length).toBe(2);
    expect(p.ink.filter(k => k.kind === 'hl').length).toBe(2);
    const both = copyItems(p, new Set(['A', 'B']));
    expect(both.page.links.length).toBe(1);
    pasteClip(p, both, 0, 50);
    const nl = p.links.at(-1)!;
    expect(nl.a).not.toBe('A'); expect(p.boxes.some(b => b.id === nl.a)).toBe(true);
    expect(p.boxes.at(-1)!.lock).toBeUndefined(); /* the pasted copy is not locked */
  });
  it('eraser cuts a long two-point stroke instead of missing it', () => {
    const parts = eraseStroke({ id: 'K', col: '#000', kind: 'pen', pts: [[0, 0, 2], [200, 0, 2]] }, { x: 100, y: 1 }, 6)!;
    expect(parts.length).toBe(2);
    expect(parts[0].pts.at(-1)![0]).toBeLessThan(100); expect(parts[1].pts[0][0]).toBeGreaterThan(100);
    expect(eraseStroke({ id: 'K', col: '#000', kind: 'pen', pts: [[0, 0, 2], [200, 0, 2]] }, { x: 100, y: 40 }, 6)).toBeNull();
  });
  it('lasso skips locked items and brings boxes inside a picked box', () => {
    const p = page();
    p.boxes.push({ id: 'BIG', text: 'Site', shape: 'box', x: 100, y: 300, w: 200, h: 120 }, { id: 'IN', text: 'in', shape: 'box', x: 160, y: 330, w: 30, h: 20 });
    const sel = lassoPick(p, [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 120 }, { x: 0, y: 120 }]);
    expect(sel.has('A')).toBe(true); expect(sel.has('B')).toBe(false);
    const sel2 = lassoPick(p, [{ x: 50, y: 260 }, { x: 140, y: 260 }, { x: 140, y: 320 }, { x: 50, y: 320 }]);
    expect(sel2.has('BIG') && sel2.has('IN')).toBe(true);
  });
  it('format painter skips locked items', () => {
    const p = page(); p.boxes[0].color = '#E5484D';
    const f = formatOf(p, 'A')!;
    expect(applyFormat(p, 'B', f)).toBe(false);
    expect(p.boxes[1].color).toBeUndefined();
  });
  it('every template builds connected boxes', () => {
    // some are laid out side by side, with nothing to join (a floor plan, a grid, frames, lines or arrows drawn instead)
    const unlinked = new Set(['wifi-floor', 'swot', 'fishbone', 'sequence', 'dashboard', 'roadmap', 'funnel', 'canvas', 'journey', 'storyboard']);
    for (const t of TEMPLATES) { const c = template(t.id, 400, 300); expect(c.page.boxes.length).toBeGreaterThan(2); if (!unlinked.has(t.id)) expect(c.page.links.length, t.id).toBeGreaterThan(1); }
  });
  it('exports only what is visible, with bounds that include the stroke', () => {
    const p = page(); p.notes.push({ id: 'N', text: 'secret note', x: 500, y: 500 });
    const hidden = exportSvg(p, { notes: false, drawing: true })!;
    expect(hidden).not.toContain('secret note');
    const bb = drawnBounds(p, { notes: false, drawing: true })!;
    expect(bb.x).toBeLessThan(10 - 6); /* highlighter is 12 wide */
    const pics: DPage = { ...emptyPage(), pics: [{ id: 'P', x: 0, y: 0, w: 10, h: 10, src: 'data:image/png;base64,AAAA' }] };
    expect(exportDrawio(pics, { notes: true, drawing: true })).toContain('shape=image');
  });
  it('drawing words are searchable: names, fields, labels and cells', () => {
    const p = page(); p.boxes[0].props = { Loopback: '10.0.0.1' };
    p.tables.push(makeTable([['Port', 'VLAN'], ['1/1/1', '100']], 0, 0));
    const all = drawingTexts(p).map(t => t.text);
    expect(all).toEqual(expect.arrayContaining(['PE1', 'Loopback: 10.0.0.1', 'LSP', '1/1/1']));
  });
  it('tables and pictures survive a save into the PDF and back', async () => {
    const doc = await PDFDocument.create(); doc.addPage([600, 400]);
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const dp: DPage = { ...emptyPage(), tables: [makeTable([['a', 'b'], ['1', '2']], 20, 20)], pics: [{ id: 'P', x: 100, y: 100, w: 50, h: 50, src: png }] };
    const out = await saveDrawingsOp(new Map([[0, dp]]), 'editable').run(await doc.save());
    const back = await readDrawings(out);
    expect(back.get(0)!.tables[0].rows[1]).toEqual(['1', '2']);
    expect(back.get(0)!.pics.length).toBe(1);
    const flat = await saveDrawingsOp(new Map([[0, dp]]), 'flatten').run(await doc.save());
    const reread = await PDFDocument.load(flat);
    expect(reread.getPageCount()).toBe(1);
  });
});
