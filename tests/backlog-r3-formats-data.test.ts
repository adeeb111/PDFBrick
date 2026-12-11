// @vitest-environment happy-dom
// Data readers: ICO size guard, OpenDocument not taken for a comic book, GraphML/GEXF edges, GEDCOM, CAMT, HAR, KML
// (backlog round 3).
import { describe, it, expect } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { sizeOf } from '../src/formats/open-more';
import { zipKind } from '../src/formats/registry';
import { readCamt, readGraph, readGedcom, readHar } from '../src/formats/cheap';
import { harWaterfall } from '../src/formats/cheap-draw';
import * as P from '../src/formats/parse';
import type { DPage } from '../src/draw/model';

describe('ICO size (T106-6)', () => {
  it('reads the largest picture of an ICO, a PNG inside by its own header', () => {
    const b = new Uint8Array(6 + 32 + 24), v = new DataView(b.buffer);
    v.setUint16(2, 1, true); v.setUint16(4, 2, true);
    b[6] = 16; b[7] = 16; v.setUint32(6 + 12, 0, true);
    v.setUint32(22 + 12, 38, true);
    b.set([0x89, 0x50, 0x4e, 0x47], 38); v.setUint32(38 + 16, 20000); v.setUint32(38 + 20, 20000);
    expect(sizeOf(b)).toEqual({ w: 20000, h: 20000 });
  });
});

describe('zipKind (T43-4)', () => {
  it('an OpenDocument file full of pictures is not a comic book', () => {
    const files: Record<string, Uint8Array> = { mimetype: strToU8('application/vnd.oasis.opendocument.text'), 'content.xml': strToU8('<x/>'), 'META-INF/manifest.xml': strToU8('<x/>') };
    for (let i = 0; i < 20; i++) files[`Pictures/${i}.png`] = new Uint8Array(4);
    expect(zipKind(zipSync(files))).toBeUndefined();
    const comic: Record<string, Uint8Array> = {};
    for (let i = 0; i < 5; i++) comic[`${i}.jpg`] = new Uint8Array(4);
    expect(zipKind(zipSync(comic))).toBe('cbz');
  });
});

describe('graphs', () => {
  it('a cross-graph edge keeps the plain id of a node only the other graph has (T106-8, T42-7)', () => {
    const g = readGraph('<graphml><graph edgedefault="directed"><node id="a"/><node id="b"/></graph><graph edgedefault="directed"><node id="a"/><edge source="b" target="a"/></graph></graphml>');
    expect(g.nodes.map(n => n.id)).toEqual(['a', 'b', '2:a']);
    expect(g.edges.map(e => `${e.a}>${e.b}`)).toEqual(['b>2:a']);
  });
  it('a GEXF graph that does not say its edge type is undirected (T46-5)', () => {
    expect(readGraph('<gexf><graph><nodes><node id="1"/><node id="2"/></nodes><edges><edge source="1" target="2"/></edges></graph></gexf>').directed).toBe(false);
    expect(readGraph('<gexf><graph defaultedgetype="directed"><nodes><node id="1"/></nodes></graph></gexf>').directed).toBe(true);
  });
});

describe('GEDCOM', () => {
  const ged = (body: string) => `0 HEAD\n${body}\n0 TRLR\n`;
  it('two records sharing one id are both kept (T43-5)', () => {
    const g = readGedcom(ged('0 @I1@ INDI\n1 NAME Ann /One/\n0 @I1@ INDI\n1 NAME Bob /Two/'));
    expect(g.people.map(p => p.name)).toEqual(['Ann One', 'Bob Two']);
  });
  it('a birthplace goes on in CONC and CONT lines (T87-5)', () => {
    const g = readGedcom(ged('0 @I1@ INDI\n1 NAME A\n1 BIRT\n2 PLAC Springfield, Sangamon Coun\n3 CONC ty, Illinois\n0 @I2@ INDI\n1 NAME B\n1 BIRT\n2 PLAC Boston,\n3 CONT Massachusetts'));
    expect(g.people.map(p => p.place)).toEqual(['Springfield, Sangamon County, Illinois', 'Boston, Massachusetts']);
  });
});

describe('CAMT Indian grouping (T43-2)', () => {
  it('reads 1,23,456.78 as 123456.78', () => {
    const c = readCamt('<?xml version="1.0"?><Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt><Stmt><Acct><Id><IBAN>IN001234</IBAN></Id><Ccy>INR</Ccy></Acct><Ntry><Amt Ccy="INR">1,23,456.78</Amt><CdtDbtInd>CRDT</CdtDbtInd><Sts>BOOK</Sts><BookgDt><Dt>2026-11-29</Dt></BookgDt></Ntry></Stmt></BkToCstmrStmt></Document>');
    expect(c.rows[1][2]).toBe('123456.78');
    expect(c.noAmount).toBe(0);
  });
});

describe('HAR waterfall (T107-1)', () => {
  it('one huge time still draws a handful of gridlines', () => {
    const h = readHar(JSON.stringify({ log: { entries: [{ time: 1e12, request: { url: 'https://a.test/' } }] } }));
    const page = harWaterfall('H', h).page as DPage;
    expect(page.ink.length).toBeLessThanOrEqual(21);
  });
});

describe('KML (T44-8)', () => {
  it('a placemark with no coordinates is counted', () => {
    const s = P.kml('<kml><Placemark><name>A</name><Point><coordinates></coordinates></Point></Placemark><Placemark><name>B</name><Point><coordinates>1,2</coordinates></Point></Placemark></kml>');
    expect(s.length).toBe(1);
    expect(P.badShapes).toBe(1);
  });
});
