// @vitest-environment happy-dom
// 0.7.1 fixes in the file readers (Muse's formats audit, issue #5).
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { zipSync, strToU8 } from 'fflate';
import * as P from '../src/formats/parse';
import { readCamt } from '../src/formats/cheap';
import { readDxf } from '../src/formats/dxf';
import { readMesh, bounds } from '../src/formats/mesh';
import { decodeText, formatOf } from '../src/formats/registry';
import { epubToHtml } from '../src/formats/epub';
import { notebookToHtml } from '../src/formats/notebook';

const g = (pairs: [number, string | number][]) => pairs.map(([c, v]) => `${c}\n${v}`).join('\n');

/** A GLB from its JSON and its data block. */
function glb(json: object, bin: Uint8Array) {
  const j = strToU8(JSON.stringify(json)), jl = (j.length + 3) & ~3, bl = (bin.length + 3) & ~3, out = new Uint8Array(12 + 8 + jl + 8 + bl), d = new DataView(out.buffer);
  d.setUint32(0, 0x46546C67, true); d.setUint32(4, 2, true); d.setUint32(8, out.length, true);
  d.setUint32(12, jl, true); d.setUint32(16, 0x4E4F534A, true); out.fill(0x20, 20, 20 + jl); out.set(j, 20);
  d.setUint32(20 + jl, bl, true); d.setUint32(24 + jl, 0x004E4942, true); out.set(bin, 28 + jl);
  return out;
}

describe('readers', () => {
  it('ML-34 KML points that are not real places are counted', () => {
    const shapes = P.kml('<kml><Placemark><name>R</name><LineString><coordinates>1,2 x,y 3,95 4,5</coordinates></LineString></Placemark></kml>');
    expect(shapes[0].pts.length).toBe(2); expect(P.badPoints).toBe(2);
  });
  it('ML-36 a BibTeX value with an escaped quote is read whole', () => {
    const r = P.bibtex('@article{k, title = "The \\"best\\" router", year = 2020}');
    expect(r[0].title).toBe('The "best" router'); expect(r[0].year).toBe('2020');
  });
  it('L-03 a wrapped RIS title keeps its second line', () => {
    const r = P.ris('TY  - JOUR\nTI  - A long title that\n  goes on here\nPY  - 2021\nER  - \n');
    expect(r[0].title).toBe('A long title that goes on here'); expect(r[0].year).toBe('2021');
  });
  it('ML-35 CAMT amounts with thousands marks are booked', () => {
    const t = fs.readFileSync('tests/fixtures/medium/statement.camt', 'utf8').replace('>2500.00<', '>2.500,00<').replace('>750.45<', '>1,750.45<');
    const c = readCamt(t);
    expect(c.rows.slice(1).map(r => r[2])).toEqual(['2500.00', '-1750.45', '-15.00']);
  });
  it('ML-37 and ML-38 DXF points are drawn, and a layer with nothing drawn is not listed', () => {
    const d = readDxf(g([[0, 'SECTION'], [2, 'ENTITIES'], [0, 'POINT'], [8, 'Survey'], [10, 1], [20, 1], [0, 'POINT'], [8, 'Survey'], [10, 9], [20, 9],
      [0, 'HATCH'], [8, 'Fill'], [10, 0], [20, 0], [0, 'ENDSEC'], [0, 'EOF']]));
    expect(d.page.ink.length).toBe(2); expect(d.layers).toEqual(['Survey']); expect(d.skipped).toBe(1);
  });
  it('ML-41 one vertex that is not a number does not hide the model', () => {
    const b = bounds({ pos: Float32Array.from([0, 0, 0, 1, 1, 1, NaN, 0, 0]), tri: Uint32Array.from([0, 1, 2]), name: 'm' });
    expect(b.size).toEqual([1, 1, 1]);
  });
  it('ML-39 a sparse accessor in a GLB is applied', () => {
    const bin = new Uint8Array(36 + 2 + 2 + 12), dv = new DataView(bin.buffer);
    [0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((v, i) => dv.setFloat32(i * 4, v, true));
    dv.setUint16(36, 2, true); [0, 0, 5].forEach((v, i) => dv.setFloat32(40 + i * 4, v, true));
    const m = readMesh('m.glb', glb({ asset: { version: '2.0' }, buffers: [{ byteLength: bin.length }],
      bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: 2 }, { buffer: 0, byteOffset: 40, byteLength: 12 }],
      accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', sparse: { count: 1, indices: { bufferView: 1, componentType: 5123 }, values: { bufferView: 2 } } }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }] }, bin));
    expect([...m.pos.slice(6)]).toEqual([0, 0, 5]);
  });
  it('ML-40 a GLB of lines only says so', () => {
    const bin = new Uint8Array(24); new DataView(bin.buffer).setFloat32(12, 1, true);
    expect(() => readMesh('m.glb', glb({ buffers: [{ byteLength: 24 }], bufferViews: [{ buffer: 0, byteLength: 24 }], accessors: [{ bufferView: 0, componentType: 5126, count: 2, type: 'VEC3' }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 }, mode: 1 }] }] }, bin))).toThrow(/only lines or points/);
  });
  it('ML-44 UTF-16 text with no byte-order mark is read', () => {
    const le = new Uint8Array([...'Name,Port\r\nPE1,1/1/1'].flatMap(c => [c.charCodeAt(0), 0]));
    const be = new Uint8Array([...'Name,Port'].flatMap(c => [0, c.charCodeAt(0)]));
    expect(decodeText(le)).toBe('Name,Port\r\nPE1,1/1/1'); expect(decodeText(be)).toBe('Name,Port');
    expect(decodeText(strToU8('plain text'))).toBe('plain text');
  });
  it('L-04 a file named only .csv is a CSV', () => expect(formatOf('.csv')?.exts).toContain('csv'));
  it('ML-31 a chapter that is only a picture is still counted', () => {
    const z = zipSync({ 'META-INF/container.xml': strToU8('<container><rootfiles><rootfile full-path="b.opf"/></rootfiles></container>'),
      'b.opf': strToU8('<package><metadata><title>B</title></metadata><manifest><item id="a" href="a.xhtml"/><item id="c" href="c.xhtml"/></manifest><spine><itemref idref="a"/><itemref idref="c"/></spine></package>'),
      'a.xhtml': strToU8('<html><body><svg><image href="cover.jpg"/></svg></body></html>'), 'c.xhtml': strToU8('<html><body><p>Text</p></body></html>') });
    const b = epubToHtml(z);
    expect(b.chapters).toBe(2); expect(b.html).toContain('[picture]');
  });
  it('ML-33 rich HTML output in a notebook keeps its formatting', async () => {
    const nb = await notebookToHtml(JSON.stringify({ cells: [{ cell_type: 'code', source: 'x', outputs: [{ output_type: 'execute_result', data: { 'text/html': '<b>Done</b>', 'text/plain': 'Done' } }] }] }), 'n');
    expect(nb.html).toMatch(/<b>Done<\/b>|font-weight/);
  });
});
