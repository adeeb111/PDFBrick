// @vitest-environment happy-dom
// Round-3 backlog, formats group: SVG import (H2-2, T73-2, T87-6, T87-7, T40-3, T41-6, T127-6), draw.io (H2-1, T106-7,
// T108-2, T74-19, T87-8, T75-24), Excalidraw (T74-20, T76-40), svgpath (T4-18).
import { describe, it, expect } from 'vitest';
import { deflateSync, strToU8 } from 'fflate';
import { readDrawio, mxfileOf, readExcalidraw, readSvgShapes, pathPoints } from '../src/formats/diagrams';
import { pathOps } from '../src/draw/svgpath';


const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">${body}</svg>`;
const BOMB = '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;">]>';

describe('SVG import', () => {
  it('refuses a file that declares its own entities (H2-2)', () => {
    expect(() => readSvgShapes(`${BOMB}${svg('<text>&b;</text>')}`)).toThrow(/entities/);
  });
  it('very deep groups are counted, not followed into a stack overflow (T73-2)', () => {
    const deep = '<g>'.repeat(3000) + '<rect x="0" y="0" width="10" height="10" fill="red"/>' + '</g>'.repeat(3000);
    const [pg] = readSvgShapes(svg(`<rect x="0" y="0" width="5" height="5" fill="blue"/>${deep}`));
    expect(pg.page.boxes.length).toBe(1);
    expect(pg.skipped).toBeGreaterThan(0);
  });
  it('knows every CSS named colour (T87-6)', () => {
    const [pg] = readSvgShapes(svg('<rect width="10" height="10" fill="crimson"/><rect x="20" width="10" height="10" fill="rebeccapurple"/>'));
    expect(pg.page.boxes.map(b => b.fill)).toEqual(['#DC143C', '#663399']);
  });
  it('reads upper-case exponents (T87-7)', () => {
    expect(pathPoints('M 0 0 L 1E-3 0')).toEqual([[0, 0], [0.001, 0]]);
    expect(pathPoints('M 0 0 L 2.5E2 0')).toEqual([[0, 0], [250, 0]]);
    expect(pathPoints('M 0 0 L 1 1 2E1 3')).toEqual([[0, 0], [1, 1], [20, 3]]);
  });
  it('a smooth quadratic mirrors the control point before it (T40-3)', () => {
    const p = pathPoints('M 0 0 Q 50 -50 100 0 T 200 0');
    /* the T piece's middle sample (t = 0.5) is at (150, 25) */
    expect(p[12][0]).toBeCloseTo(150);
    expect(p[12][1]).toBeCloseTo(25);
  });
  it('arc flags written together with the next number (T41-6)', () => {
    expect(pathPoints('M 0 0 A 30 50 0 01162.55 162.45')).toEqual([[0, 0], [162.55, 162.45]]);
    expect(pathPoints('M 0 0 A 30 50 0 0 1 162.55 162.45')).toEqual([[0, 0], [162.55, 162.45]]);
  });
  it('a filled path that does not end in Z keeps its fill (T127-6)', () => {
    const [pg] = readSvgShapes(svg('<path d="M0 0 L10 0 L10 10" fill="red" stroke="black"/>'));
    expect(pg.page.ink[0].fill).toBe('#FF0000');
  });
  it('the device icons read e+ exponents too (T4-18)', () => {
    expect(pathOps('M 0 0 L 1e+1 0').length).toBe(pathOps('M 0 0 L 10 0').length);
    expect(String(pathOps('M 0 0 L 1e+1 0')[1])).toBe(String(pathOps('M 0 0 L 10 0')[1]));
  });
});

const cell = (id: string, style: string, x: number, extra = '', parent = '1') => `<mxCell id="${id}" value="${id}" style="${style}" vertex="1" parent="${parent}"><mxGeometry x="${x}" y="0" width="40" height="20" ${extra} as="geometry"/></mxCell>`;
const model = (cells: string) => `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells}</root></mxGraphModel>`;

describe('draw.io', () => {
  it('refuses a file that declares its own entities (H2-1)', () => {
    expect(() => readDrawio(`${BOMB}<mxfile><diagram>${model('')}</diagram></mxfile>`)).toThrow(/entities/);
  });
  it('a line from a text or a picture is drawn, not lost (T106-7)', () => {
    const [pg] = readDrawio(model(cell('t', 'text;', 0) + cell('b', 'rounded=1;', 200) + '<mxCell id="e" edge="1" parent="1" source="t" target="b"><mxGeometry relative="1" as="geometry"/></mxCell>'));
    expect(pg.page.ink.length).toBe(1);
    expect(pg.skipped).toBe(0);
  });
  it('a letter number for half a pair stays as written (T108-2)', () => {
    const [pg] = readDrawio(model(cell('x', 'rounded=1;', 0).replace('value="x"', 'value="A &amp;#xD800; B"')));
    expect(pg.page.boxes[0].text).toBe('A &#xD800; B');
  });
  it('named entities in a label are read (T74-19)', () => {
    const [pg] = readDrawio(model(cell('x', 'rounded=1;', 0).replace('value="x"', 'value="A &amp;copy; B &amp;apos;q&amp;apos;"')));
    expect(pg.page.boxes[0].text).toBe("A © B 'q'");
  });
  it('a child with relative geometry is placed as a share of its parent (T87-8)', () => {
    const parent = '<mxCell id="p" value="P" style="rounded=1;" vertex="1" parent="1"><mxGeometry x="0" y="0" width="200" height="100" as="geometry"/></mxCell>';
    const [pg] = readDrawio(model(parent + cell('c', 'rounded=1;', 0.5, 'relative="1"', 'p')));
    const p = pg.page.boxes[0], c = pg.page.boxes[1];
    expect(c.x - c.w / 2 - (p.x - p.w / 2)).toBeCloseTo(100);
  });
  it('a damaged diagram inside a draw.io PNG is said in words (T75-24)', () => {
    const chunk = (type: string, data: Uint8Array) => { const out = new Uint8Array(12 + data.length), d = new DataView(out.buffer); d.setUint32(0, data.length); out.set(strToU8(type), 4); out.set(data, 8); return out; };
    const sig = Uint8Array.of(0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A);
    const png = (c: Uint8Array) => { const out = new Uint8Array(sig.length + c.length); out.set(sig); out.set(c, 8); return out; };
    expect(() => mxfileOf(png(chunk('tEXt', strToU8('mxfile\0<mxfile>100%zz</mxfile>'))))).toThrow(/^the diagram in it is damaged$/);
    expect(() => mxfileOf(png(chunk('zTXt', new Uint8Array([...strToU8('mxfile'), 0, 0, 1, 2, 3, 4]))))).toThrow(/^the diagram in it is damaged$/);
    const ok = new Uint8Array([...strToU8('mxfile'), 0, 0, ...deflateSync(strToU8(encodeURIComponent('<mxfile/>')))]);
    expect(mxfileOf(png(chunk('zTXt', ok)))).toBe('<mxfile/>');
  });
});

describe('Excalidraw', () => {
  it('a file that is not JSON is refused in words (T74-20)', () => {
    expect(() => readExcalidraw('{bad json')).toThrow(/^this is not an Excalidraw scene$/);
  });
  it('a null element or point is passed over (T76-40)', () => {
    const [pg] = readExcalidraw(JSON.stringify({ type: 'excalidraw', elements: [null, { id: 'f', type: 'freedraw', x: 0, y: 0, points: [[0, 0], null, [5, 5]] }] }));
    expect(pg.page.ink[0].pts.length).toBe(2);
  });
});
