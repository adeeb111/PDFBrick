// @vitest-environment happy-dom
// Bug hunt round 1: sheets, formulas, bank files, JSON, Paper, charts, maps, drawings, CAD, comics, file detection and
// Compare. Each test is the tester's own input, all made up (the three .xlsx files are theirs, synthetic).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { Calc, show, literal, fromExcelDate, parseRef } from '../src/office/formula';
import { readXlsx, writeXlsx, newSheet, key, bookToJson, bookFromJson, parseDelimited, shiftFormula, used, type Sheet } from '../src/office/sheet-io';
import { readCamt, readHar, readGraph, readOpml, readGedcom } from '../src/formats/cheap';
import { harWaterfall, graphClip } from '../src/formats/cheap-draw';
import { jsonRows } from '../src/office/json-table';
import { readNumber, readPaper, settle, paperBook, type OcrWord } from '../src/paper/table';
import { chartData, chartSvg } from '../src/office/chart';
import { mapClip } from '../src/formats/map';
import { readDxf } from '../src/formats/dxf';
import { readCbz } from '../src/formats/cbz';
import { byContent } from '../src/formats/registry';
import { drawingLines } from '../src/inspect/canonical';
import { lineRows, tally } from '../src/inspect/linediff';
import { emptyPage, type DPage } from '../src/draw/model';

const fx = (n: string) => new Uint8Array(readFileSync(`tests/fixtures/hunt/${n}`));
const calcOf = (book: Sheet[]) => new Calc({ raw: (s, r, c) => book.find(b => b.name === s)?.cells.get(key(r, c)) ?? '', sheets: () => book.map(b => b.name), text: (s, r, c) => book.find(b => b.name === s)?.styles.get(key(r, c))?.fmt === 'text' });
const sheetXml = (x: Uint8Array) => strFromU8(unzipSync(x)['xl/worksheets/sheet1.xml']);

describe('sheets (001–010)', () => {
  it('001 text 00123 stays text through open, show and save', () => {
    const book = readXlsx(fx('text-input.xlsx'));
    expect(book[0].styles.get(key(0, 0))?.fmt).toBe('text');
    expect(show(calcOf(book).value('Data', 0, 0))).toBe('00123');
    expect(sheetXml(writeXlsx(book, 'T'))).toMatch(/t="inlineStr"><is><t xml:space="preserve">00123</);
    const s = newSheet('A'); s.cells.set(key(0, 0), '00123'); s.styles.set(key(0, 0), { fmt: 'text' });
    expect(show(calcOf([s]).value('A', 0, 0), 'text')).toBe('00123');
  });
  it('002 shared formulas are spread to every cell', () => {
    const book = readXlsx(fx('shared-formula.xlsx'));
    expect(book[0].cells.get(key(1, 1))).toBe('=A2*2');
    book[0].cells.set(key(1, 0), '30');
    expect(calcOf(book).value('Data', 1, 1)).toBe(60);
    expect(shiftFormula('$A1+A$1+SUM(B1:B3)&"A1"+LOG10(A1)', 2, 1)).toBe('$A3+B$1+SUM(C3:C5)&"A1"+LOG10(B3)');
  });
  it('003 a 1904 workbook keeps its calendar dates', () => {
    const book = readXlsx(fx('1904-date.xlsx'));
    expect(show(calcOf(book).value('Data', 0, 0), 'date')).toBe('1904-01-02');
  });
  it('004 EUR stays EUR in the saved file', () => {
    const s = newSheet('A'); s.cells.set(key(0, 0), '12.5'); s.styles.set(key(0, 0), { fmt: 'currency', cur: 'EUR' });
    const back = readXlsx(writeXlsx([s], 'T'))[0].styles.get(key(0, 0));
    expect(back).toMatchObject({ fmt: 'currency', cur: 'EUR' });
  });
  it('006 a workbook of 51 sheets keeps all 51, and too many is refused rather than cut', () => {
    const book = Array.from({ length: 51 }, (_, i) => newSheet(`S${i + 1}`));
    book[50].cells.set(key(0, 0), 'last');
    const back = bookFromJson(bookToJson(book));
    expect(back).toHaveLength(51);
    expect(back[50].cells.get(key(0, 0))).toBe('last');
    expect(() => bookFromJson(Array.from({ length: 300 }, () => ({ name: 'x' })))).toThrow(/sheets/);
  });
  it('007 a width for column BA stays on BA', () => {
    const s = newSheet('A'); s.colW.set(0, 80); s.colW.set(52, 210);
    const back = bookFromJson(bookToJson([s]))[0];
    expect(back.colW.get(0)).toBe(80);
    expect(back.colW.get(52)).toBe(210);
    expect(bookFromJson([{ name: 'A', colW: [[-1, 99], [99999, 99]] }])[0].colW.size).toBe(0);
  });
  it('008 cell positions past the sheet’s end are refused, and saving walks only real cells', () => {
    expect(used(bookFromJson([{ name: 'A', cells: [['999999999,0', 'x'], ['0,0', 'ok']] }])[0])).toEqual({ rows: 1, cols: 1 });
    const s = newSheet('A'); s.cells.set(key(1_000_000, 0), 'far'); s.cells.set(key(0, 0), 'near');
    const t = Date.now(); writeXlsx([s], 'T'); expect(Date.now() - t).toBeLessThan(2000);
  });
  it('010 sheet names are found whatever their case', () => {
    const d = newSheet('Data'), b = newSheet('Calc'); d.cells.set(key(0, 0), '17'); b.cells.set(key(0, 1), '=data!A1');
    expect(calcOf([d, b]).value('Calc', 0, 1)).toBe(17);
  });
});

describe('CSV (051–054)', () => {
  it('051 one empty quoted field is a record', () => expect(parseDelimited('""', ',')).toEqual([['']]));
  it('052 an unclosed quote is reported', () => { const p: string[] = []; parseDelimited('"unterminated', ',', p); expect(p[0]).toMatch(/never closed/); });
  it('053 CRLF inside quotes is kept', () => expect(parseDelimited('"a\r\nb",c\r\nd,e', ',')).toEqual([['a\r\nb', 'c'], ['d', 'e']]));
  it('054 text after a closing quote is reported', () => { const p: string[] = []; expect(parseDelimited('"a"junk', ',', p)).toEqual([['ajunk']]); expect(p[0]).toMatch(/after a closing quote/); });
});

describe('formulas and dates (055–060)', () => {
  const one = (f: string) => { const s = newSheet('A'); s.cells.set(key(0, 0), f); return show(calcOf([s]).value('A', 0, 0)); };
  it('055 A0 is not a cell', () => { expect(parseRef('A0')).toBeNull(); expect(one('=A0')).toBe('#REF!'); });
  it('056 overflow is #NUM!', () => expect(one('=1E308*10')).toBe('#NUM!'));
  it('057 a negative number to a fractional power is #NUM!', () => expect(one('=(-1)^0.5')).toBe('#NUM!'));
  it('058 an unclosed string is #VALUE!', () => expect(one('="abc')).toBe('#VALUE!'));
  it('059 1e3 is a number', () => expect(literal('1e3')).toBe(1000));
  it('060 serial 1 is 1900-01-01, and March 1900 on is unchanged', () => {
    expect(fromExcelDate(1).toISOString().slice(0, 10)).toBe('1900-01-01');
    expect(fromExcelDate(59).toISOString().slice(0, 10)).toBe('1900-02-28');
    expect(fromExcelDate(61).toISOString().slice(0, 10)).toBe('1900-03-01');
    expect(fromExcelDate(46000).toISOString().slice(0, 10)).toBe('2025-12-09');
  });
});

const camt = (stmts: string) => `<?xml version="1.0"?><Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt>${stmts}</BkToCstmrStmt></Document>`;
const stmt = (iban: string, ccy: string, ntries: string) => `<Stmt><Acct><Id><IBAN>${iban}</IBAN></Id><Ccy>${ccy}</Ccy></Acct>${ntries}</Stmt>`;
const ntry = (inner: string) => `<Ntry>${inner}<CdtDbtInd>CRDT</CdtDbtInd><Sts>BOOK</Sts><BookgDt><Dt>2026-11-29</Dt></BookgDt></Ntry>`;

describe('bank statements (005, 009, 041–045)', () => {
  it('005 two accounts and currencies are kept apart', () => {
    const c = readCamt(camt(stmt('DE001111', 'EUR', ntry('<Amt Ccy="EUR">10</Amt>')) + stmt('US002222', 'USD', ntry('<Amt Ccy="USD">20</Amt>'))));
    expect(c.currency).toBe('');
    expect(c.accounts).toEqual(['…1111', '…2222']);
    expect(c.rows[0].slice(-2)).toEqual(['Account', 'Currency']);
    expect(c.rows.slice(1).map(r => r.slice(-2))).toEqual([['…1111', 'EUR'], ['…2222', 'USD']]);
  });
  it('009 a file cut short is refused', () => {
    const full = camt(stmt('DE001111', 'EUR', ntry('<Amt Ccy="EUR">10</Amt>')));
    expect(() => readCamt(full.slice(0, full.indexOf('</Stmt>')))).toThrow(/cut short/);
  });
  it('041–045 amounts as written, no amount is not zero, DtTm value dates, every remittance line, INFO is not pending', () => {
    const c = readCamt(camt(stmt('KW001234', 'KWD',
      ntry('<Amt Ccy="KWD">1.234</Amt><ValDt><DtTm>2026-11-29T12:00:00Z</DtTm></ValDt><NtryDtls><TxDtls><RmtInf><Ustrd>One</Ustrd><Ustrd>Two</Ustrd></RmtInf></TxDtls></NtryDtls>')
      + ntry('') + '<Ntry><Amt Ccy="KWD">5</Amt><CdtDbtInd>CRDT</CdtDbtInd><Sts><Cd>INFO</Cd></Sts></Ntry>')));
    expect(c.rows[1][2]).toBe('1.234');
    expect(c.rows[1][3]).toBe('2026-11-29');
    expect(c.rows[1][1]).toBe('One Two');
    expect(c.booked).toBe(1);
    expect(c.noAmount).toBe(1);
    expect(c.info).toBe(1);
    expect(c.pending).toBe(0);
  });
});

describe('HAR, graphs, outlines, family trees (034–040, 082–085)', () => {
  it('034 a body size of 0 stays 0', () => expect(readHar(JSON.stringify({ log: { entries: [{ request: { url: 'https://a.test/' }, response: { bodySize: 0, content: { size: 125 } } }] } })).entries[0].size).toBe(0));
  it('085 TLS is drawn inside connect: the waterfall ends at 75 ms', () => {
    const h = readHar(JSON.stringify({ log: { entries: [{ time: 75, timings: { connect: 75, ssl: 50 } }] } }));
    expect((harWaterfall('H', h).page as DPage).texts[1].text).toContain('75 ms');
  });
  it('035 a key’s default labels the nodes', () => expect(readGraph('<graphml><key id="d0" for="node" attr.name="label"><default>Default</default></key><graph><node id="n"/></graph></graphml>').nodes[0].label).toBe('Default'));
  it('036 every graph in the file', () => expect(readGraph('<graphml><graph id="A"><node id="a"/></graph><graph id="B"><node id="b"/></graph></graphml>').nodes.map(n => n.id)).toEqual(['a', 'b']));
  it('037 a GEXF weight is kept', () => expect(readGraph('<gexf><graph><nodes><node id="a"/><node id="b"/></nodes><edges><edge source="a" target="b" weight="2.5"/></edges></graph></gexf>').edges[0].label).toBe('2.5'));
  it('084 an edge’s own direction wins', () => {
    const g = readGraph('<graphml><graph edgedefault="undirected"><node id="a"/><node id="b"/><edge source="a" target="b" directed="true"/></graph></graphml>');
    expect(graphClip('G', g).clip.page.links[0].arrow).toBe('to');
  });
  it('082 a self loop is kept', () => expect(graphClip('G', { nodes: [{ id: 'a', label: 'A' }], edges: [{ a: 'a', b: 'a', label: 'loop' }], directed: true, kind: 'GraphML' }).clip.page.links).toHaveLength(1));
  it('083 a node with only x does not spoil the layout', () => {
    const nodes = [...Array.from({ length: 4 }, (_, i) => ({ id: `n${i}`, label: `N${i}`, x: i * 5, y: i * 5 })), { id: 'a', label: 'A', x: 5 }];
    expect(graphClip('G', { nodes, edges: [], directed: true, kind: 'GraphML' }).clip.page.boxes.every(b => Number.isFinite(b.x) && Number.isFinite(b.y))).toBe(true);
  });
  it('038 a feed keeps its feed address', () => {
    const o = readOpml('<opml><body><outline text="Blog" htmlUrl="https://example.test" xmlUrl="https://example.test/rss"/></body></opml>');
    expect(o.items[0].url).toBe('https://example.test/rss');
    expect(o.items[0].site).toBe('https://example.test');
  });
  it('039 a deep outline is read to the bottom', () => {
    const xml = `<opml><body>${'<outline text="x">'.repeat(42)}${'</outline>'.repeat(42)}</body></opml>`;
    const o = readOpml(xml);
    expect(o.count).toBe(42);
    expect(o.cut).toBe(0);
  });
  it('040 CONC continues a name', () => expect(readGedcom('0 HEAD\n0 @I1@ INDI\n1 NAME Jane /Doe/\n2 CONC -Smith\n0 TRLR').people[0].name).toBe('Jane Doe-Smith'));
});

describe('JSON (046–050)', () => {
  it('046 a dotted key and a nested path are two columns', () => {
    const r = jsonRows('[{"a.b":1,"a":{"b":2}}]');
    expect(r[1]).toEqual(['1', '2']);
  });
  it('047 an outer key never overwrites the record’s own name', () => {
    const r = jsonRows('{"router1":{"name":"Core"}}');
    expect(r[0]).toEqual(['key', 'name']);
    expect(r[1]).toEqual(['router1', 'Core']);
  });
  it('048 fields beside the list are kept', () => expect(jsonRows('{"items":[{"x":1}],"version":2}')).toEqual([['x', 'version'], ['1', '2']]));
  it('049 an empty object is still a column', () => expect(jsonRows('[{"settings":{},"x":1}]')[0]).toEqual(['settings', 'x']));
  it('050 big whole numbers are exact', () => expect(jsonRows('[{"id":9007199254740993}]')[1][0]).toBe('9007199254740993'));
});

const line = (y: number, cells: [number, string][]): OcrWord[] =>
  cells.flatMap(([x, text]) => text.split(' ').map((s, i, all) => ({ s, x: x + all.slice(0, i).join(' ').length * 6 + (i ? 6 : 0), y, w: s.length * 6, h: 12, c: 95 })));

describe('Paper to Data (061–071)', () => {
  it('061–066 amounts in more ways', () => {
    expect(readNumber('.50')?.v).toBe(0.5);
    expect(readNumber('INR 1,23,456.78')?.v).toBe(123456.78);
    expect(readNumber('BDT ২৫০')?.v).toBe(250);
    expect(readNumber('+5.00')?.v).toBe(5);
    expect(readNumber('US$12.50')).toMatchObject({ v: 12.5, cur: 'USD' });
    expect(readNumber('JPY 250')).toMatchObject({ v: 250, cur: 'JPY' });
  });
  it('067 tax with no subtotal is part of the total', () => {
    const t = readPaper([...line(10, [[10, 'Item'], [200, '10.00']]), ...line(30, [[10, 'Tax'], [200, '1.00']]), ...line(50, [[10, 'Total'], [200, '11.00']])]);
    expect(t.kind).toBe('receipt');
    expect(t.flags).toHaveLength(0);
  });
  it('068 correcting away "Total" makes it a table again', () => {
    const t = readPaper([...line(10, [[10, 'Item'], [200, '10.00']]), ...line(30, [[10, 'Total'], [200, '10.00']])]);
    expect(t.kind).toBe('receipt');
    settle(t, 1, 0, 'Memo');
    expect(t.kind).toBe('table');
  });
  it('069 a quantity column stays a number beside prices', () => {
    const t = readPaper([...line(10, [[10, 'Tea'], [120, '2'], [200, 'EUR 10.00']]), ...line(30, [[10, 'Cake'], [120, '3'], [200, 'EUR 4.50']])]);
    const s = paperBook([{ page: 0, t }])[0];
    /* a whole number shows as printed (PT-219): no currency, and no decimals */
    expect(s.styles.get(key(0, 1))?.fmt).toBeUndefined();
    expect(s.styles.get(key(0, 1))?.align).toBe('right');
    expect(s.styles.get(key(0, 2))?.fmt).toBe('currency');
  });
  it('070 each amount keeps its own currency', () => {
    const t = readPaper([...line(10, [[10, 'A'], [200, 'EUR 10']]), ...line(30, [[10, 'B'], [200, 'USD 10']])]);
    const s = paperBook([{ page: 0, t }])[0];
    expect(s.styles.get(key(1, 1))?.cur).toBe('USD');
  });
  it('071 an item named "Total cereal" is an item', () => {
    const t = readPaper([...line(10, [[10, 'Total cereal'], [200, '5.00']]), ...line(30, [[10, 'Bread'], [200, '3.00']]), ...line(50, [[10, 'Total'], [200, '8.00']])]);
    expect(t.receipt?.items).toHaveLength(2);
    expect(t.flags).toHaveLength(0);
  });
});

describe('charts (072–076)', () => {
  const num = (s: string) => (s.trim() !== '' && !isNaN(Number(s)) ? Number(s) : null);
  it('072 a blank is no point, not zero', () => expect(chartData([['', 'S'], ['Jan', '8'], ['Feb', '']], num).series[0].values).toEqual([8, null]));
  it('073–074 a pie says what it leaves out', () => {
    expect(chartSvg('pie', { labels: ['a'], series: [{ name: 'S1', values: [1] }, { name: 'S2', values: [2] }] }, '', 400, 260)).toMatch(/Only S1 is shown/);
    expect(chartSvg('pie', { labels: ['x', 'y'], series: [{ name: 'S', values: [-10, 10] }] }, '', 400, 260)).toMatch(/Negative values .* left out: x/);
  });
  it('075 the legend names every series', () => {
    const svg = chartSvg('bar', { labels: ['a'], series: Array.from({ length: 7 }, (_, i) => ({ name: `Series ${i + 1}`, values: [i] })) }, '', 400, 260);
    expect(svg).toContain('Series 7');
  });
  it('076 small ticks are told apart', () => {
    const svg = chartSvg('bar', { labels: ['a'], series: [{ name: 'S', values: [0.001] }] }, '', 400, 260);
    const ticks = [...svg.matchAll(/text-anchor="end" font-size="10" fill="#5B6270">([^<]+)</g)].map(m => m[1]);
    expect(new Set(ticks).size).toBe(ticks.length);
  });
});

describe('maps (078–081)', () => {
  const route = (pts: [number, number][]) => mapClip('Map', [{ name: 'Route', kind: 'line', pts }]);
  it('078 crossing the date line goes the short way', () => {
    const p = route([[179, 0], [-179, 0], [178, 0]]).clip.page.ink[0].pts;
    expect(Math.abs(p[1][0] - p[0][0])).toBeLessThan(Math.abs(p[2][0] - p[1][0]));
  });
  it('079 the note says what was not drawn', () => {
    const o = mapClip('Map', Array.from({ length: 401 }, (_, i) => ({ name: '', kind: 'point' as const, pts: [[i / 100, 0] as [number, number]] })));
    expect(o.clip.page.boxes).toHaveLength(400);
    expect(o.note).toMatch(/400 places.*Not drawn: 1 more/);
  });
  it('080 a 200,000-point track draws', () => expect(route(Array.from({ length: 200_000 }, (_, i) => [i / 10000, 0] as [number, number])).clip.page.ink).toHaveLength(1));
  it('081 thinning keeps a spike', () => {
    const o = route(Array.from({ length: 3000 }, (_, i) => [i / 10000, i === 1 ? 1 : 0] as [number, number]));
    expect(new Set(o.clip.page.ink[0].pts.map(x => x[1])).size).toBeGreaterThan(1);
  });
  it('031 holes are drawn', () => {
    const o = mapClip('Map', [{ name: 'Park', kind: 'area', pts: [[0, 0], [10, 0], [10, 10], [0, 10]], holes: [[[4, 4], [6, 4], [6, 6]]] }]);
    expect(o.clip.page.ink).toHaveLength(2);
  });
});

const dxf = (...lines: string[]) => readDxf(`0\nSECTION\n2\nENTITIES\n${lines.join('\n')}\n0\nENDSEC\n0\nEOF`);
describe('DXF (086–090)', () => {
  it('086 a bulge is an arc', () => {
    const pts = dxf('0\nLWPOLYLINE\n90\n2\n10\n0\n20\n0\n42\n1\n10\n10\n20\n0').page.ink[0].pts;
    expect(pts.length).toBeGreaterThan(2);
    const ys = pts.map(p => p[1]); expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(1);
  });
  it('087 MTEXT pieces in order', () => expect(dxf('0\nMTEXT\n10\n0\n20\n0\n3\nFirst \n1\nLast').page.texts[0].text).toBe('First Last'));
  it('088 true colour', () => expect(dxf('0\nLINE\n10\n0\n20\n0\n11\n1\n21\n1\n420\n16711680').page.ink[0].col).toBe('#FF0000'));
  it('089 turned text is counted', () => expect(dxf('0\nTEXT\n10\n0\n20\n0\n50\n90\n1\nVertical').turned).toBe(1));
  it('090 a bad coordinate leaves that shape out, nothing else', () => {
    const d = dxf('0\nLINE\n10\n0\n20\n0\n11\n1\n21\n1', '0\nLINE\n10\noops\n20\n0\n11\n1\n21\n1');
    expect(d.damaged).toBe(1);
    expect(d.page.ink).toHaveLength(1);
    expect(d.page.ink[0].pts.flat().every(Number.isFinite)).toBe(true);
  });
  it('old POLYLINE without an origin keeps its first vertex', () => expect(dxf('0\nPOLYLINE\n70\n0\n0\nVERTEX\n10\n0\n20\n0\n0\nVERTEX\n10\n1\n20\n0\n0\nVERTEX\n10\n2\n20\n0\n0\nSEQEND').page.ink[0].pts).toHaveLength(3));
});

describe('comic books (091–093)', () => {
  const jpg = Uint8Array.of(255, 216, 255);
  it('091 the title’s entities are decoded', () => expect(readCbz(zipSync({ '1.jpg': jpg, 'ComicInfo.xml': strToU8('<ComicInfo><Title>A &amp; B</Title></ComicInfo>') })).title).toBe('A & B'));
  it('092 2,001 pages is over the limit', () => expect(() => readCbz(zipSync(Object.fromEntries(Array.from({ length: 2001 }, (_, i) => [`${i}.jpg`, jpg]))))).toThrow(/more than 2000 pages/));
  it('093 only ComicInfo.xml itself is the metadata', () => expect(readCbz(zipSync({ '1.jpg': jpg, 'OldComicInfo.xml': strToU8('<Title>Old</Title>'), 'ComicInfo.xml': strToU8('<Title>Correct</Title>') })).title).toBe('Correct'));
});

describe('file detection (094–096)', () => {
  it('094 a comment does not decide', () => expect(byContent(strToU8('<!-- urn:iso:std:iso:20022:tech:xsd:camt.053 -->\n<graphml></graphml>'))).toBe('graphml'));
  it('095 a prefixed root', () => expect(byContent(strToU8('<g:graphml xmlns:g="http://graphml.graphdrawing.org/xmlns"></g:graphml>'))).toBe('graphml'));
  it('096 UTF-16', () => {
    const s = '<graphml></graphml>', b = new Uint8Array(2 + s.length * 2); b[0] = 0xff; b[1] = 0xfe;
    for (let i = 0; i < s.length; i++) b[2 + i * 2] = s.charCodeAt(i);
    expect(byContent(b)).toBe('graphml');
  });
  it('a real CAMT root is still CAMT', () => expect(byContent(strToU8('<?xml version="1.0"?><Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt/></Document>'))).toBe('camt'));
});

describe('Compare (077, 097–100)', () => {
  it('077 identical long files are the same', () => {
    const a = Array.from({ length: 60_001 }, (_, i) => `line ${i}`);
    expect(tally(lineRows(a, [...a]))).toEqual({ added: 0, removed: 0, changed: 0, same: 60_001 });
    const b = [...a]; b[30_000] = 'changed';
    expect(tally(lineRows(a, b))).toEqual({ added: 0, removed: 0, changed: 1, same: 60_000 });
  });
  const pg = () => { const p = emptyPage(); p.boxes = [{ id: 'a', text: 'A', shape: 'box', x: 0, y: 0, w: 10, h: 10 }, { id: 'b', text: 'B', shape: 'box', x: 20, y: 0, w: 10, h: 10 }]; p.links = [{ id: 'l', a: 'a', b: 'b', arrow: 'to' }]; return p; };
  const differ = (x: DPage, y: DPage) => JSON.stringify(drawingLines(x)) !== JSON.stringify(drawingLines(y));
  it('097 reversed arrowheads', () => { const y = pg(); y.links[0].arrow = 'from'; expect(differ(pg(), y)).toBe(true); });
  it('098 rewiring between boxes that start alike', () => {
    const x = pg(); x.boxes[0].text = 'Port\n1'; x.boxes.push({ ...x.boxes[0], id: 'c', text: 'Port\n2' });
    const y = structuredClone(x); y.links[0].a = 'c';
    expect(differ(x, y)).toBe(true);
  });
  it('099 rows moved between tables', () => {
    const x = pg(), y = pg();
    x.tables = [{ rows: [['A'], ['B']] }, { rows: [['C'], ['D']] }] as DPage['tables']; y.tables = [{ rows: [['A'], ['D']] }, { rows: [['C'], ['B']] }] as DPage['tables'];
    expect(differ(x, y)).toBe(true);
  });
  it('100 "A | B" in one cell is not two cells', () => {
    const x = pg(), y = pg();
    x.tables = [{ rows: [['A | B']] }] as DPage['tables']; y.tables = [{ rows: [['A', 'B']] }] as DPage['tables'];
    expect(differ(x, y)).toBe(true);
  });
});

describe('graph ids', () => {
  it('two graphs reusing a node id stay apart', async () => {
    const { readGraph } = await import('../src/formats/cheap');
    const g = readGraph('<graphml><graph><node id="n0"/><node id="n1"/><edge source="n0" target="n1"/></graph><graph><node id="n0"/></graph></graphml>');
    expect(g.nodes.map(n => n.id)).toEqual(['n0', 'n1', '2:n0']);
    expect(g.edges[0]).toMatchObject({ a: 'n0', b: 'n1' });
  });
});
