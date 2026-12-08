// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import * as P from '../src/formats/parse';
import { readExif } from '../src/formats/exif';
import { mapClip } from '../src/formats/map';

// every sample below is made up
describe('files from other kinds of work', () => {
  it('calendars: events sorted, all-day and zones said as written', () => {
    const r = P.icsRows('BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART;TZID=America/Toronto:20261130T090000\r\nDTEND;TZID=America/Toronto:20261130T093000\r\nSUMMARY:Change window\\, PE1\r\nLOCATION:Ottawa\r\nORGANIZER;CN=Ops:mailto:ops@example.org\r\nRRULE:FREQ=WEEKLY\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nDTSTART;VALUE=DATE:20261128\r\nSUMMARY:Lab day\r\nDESCRIPTION:Bring the\r\n  console cable\r\nEND:VEVENT\r\nEND:VCALENDAR');
    expect(r[1]).toEqual(['2026-11-28', '', 'Lab day', '', '', '', 'Bring the console cable']);
    expect(r[2]).toEqual(['2026-11-30 09:00 America/Toronto', '2026-11-30 09:30 America/Toronto', 'Change window, PE1', 'Ottawa', 'Ops', 'repeats', '']);
  });
  it('contacts: name, phones with their kind, emails', () => {
    const r = P.vcfRows('BEGIN:VCARD\nVERSION:3.0\nN:Rahman;Sara;;;\nTEL;TYPE=CELL:+1 613 555 0100\nTEL;TYPE=WORK:+1 613 555 0101\nEMAIL:sara@example.org\nORG:Example Ltd;Lab\nEND:VCARD');
    expect(r[1].slice(0, 5)).toEqual(['Sara Rahman', 'Example Ltd, Lab', '', '+1 613 555 0100 (cell), +1 613 555 0101 (work)', 'sara@example.org']);
  });
  it('bank exports: OFX in either form, and QIF', () => {
    const o = P.ofxRows('<OFX><BANKMSGSRSV1><CURDEF>CAD<BANKTRANLIST><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261102120000<TRNAMT>-42.50<FITID>1<NAME>Grocery &amp; Co</STMTTRN><STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261101<TRNAMT>1500.00<FITID>2<NAME>Payroll</STMTTRN></BANKTRANLIST>');
    expect(o.currency).toBe('CAD');
    expect(o.rows.slice(1)).toEqual([['2026-11-01', 'Payroll', '1500.00', 'credit', '', ''], ['2026-11-02', 'Grocery & Co', '-42.50', 'debit', '', '']]);
    expect(P.qifRows('!Type:Bank\nD11/02\'26\nT-1,042.50\nPRent\nLHousing\n^\n')[1]).toEqual(['11/02/26', 'Rent', '-1042.50', 'Housing', '', '', '']);
  });
  it('references: BibTeX and RIS', () => {
    const [b] = P.bibtex('@article{k1, author = {Khan, Adeeb and Smith, J. R.}, title = {{EVPN} over {MPLS} in practice}, journal = "Network Journal", year = 2025, volume = {12}, pages = {1--9}, doi = {10.1000/xyz}}');
    expect(b).toMatchObject({ authors: ['Khan, Adeeb', 'Smith, J. R.'], title: 'EVPN over MPLS in practice', venue: 'Network Journal', volume: '12', year: '2025' });
    const [r] = P.ris('TY  - BOOK\nAU  - Doe, Jane\nTI  - Timing in packet networks\nPY  - 2020\nPB  - Example Press\nER  - \n');
    expect(r).toMatchObject({ authors: ['Doe, Jane'], title: 'Timing in packet networks', venue: 'Example Press', year: '2020' });
  });
  it('sequences: length and GC for DNA, none for protein', () => {
    const r = P.fastaRows('>seq1 test gene\nACGT\nGGCC\n>p1 protein\nMKV LLA\n');
    expect(r[1]).toEqual(['seq1', 'test gene', '8', '75.0', 'ACGTGGCC']);
    expect(r[2][3]).toBe('');
  });
  it('subtitles: SRT and VTT times and text', () => {
    expect(P.subtitles('1\n00:00:01,000 --> 00:00:02,500\nHello <i>there</i>\n\n2\n00:00:03,000 --> 00:00:04,000\nTwo\nlines\n')).toEqual([
      { start: '00:00:01', end: '00:00:02.500', text: 'Hello there' }, { start: '00:00:03', end: '00:00:04', text: 'Two\nlines' }]);
    expect(P.subtitles('WEBVTT\n\n00:05.000 --> 00:06.000\nShort form')[0].start).toBe('00:00:05');
  });
  it('maps: GPX, KML and GeoJSON shapes, distance and climb', () => {
    const g = P.gpx('<gpx><trk><name>Walk</name><trkseg><trkpt lat="45.3" lon="-75.9"><ele>80</ele></trkpt><trkpt lat="45.31" lon="-75.9"><ele>95</ele></trkpt></trkseg></trk><wpt lat="45.3" lon="-75.9"><name>Start</name></wpt></gpx>');
    expect(g.map(s => [s.name, s.kind, s.pts.length])).toEqual([['Walk', 'line', 2], ['Start', 'point', 1]]);
    const m = P.measure(g[0].pts);
    expect(m.km).toBeCloseTo(1.112, 2); expect(m.up).toBe(15);
    expect(P.kml('<kml><Placemark><name>Area</name><Polygon><outerBoundaryIs><LinearRing><coordinates>-75,45 -75,46 -74,46 -75,45</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark></kml>')[0].kind).toBe('area');
    expect(P.geojson('{"type":"FeatureCollection","features":[{"type":"Feature","properties":{"name":"Site"},"geometry":{"type":"Point","coordinates":[-75.7,45.4]}}]}')[0]).toEqual({ name: 'Site', kind: 'point', pts: [[-75.7, 45.4, undefined]] });
    const c = mapClip('Walk', g);
    expect(c.clip.page.ink.length).toBe(1);
    expect(c.clip.page.texts.some(t => /Walk: 1.11 km, climb 15 m/.test(t.text))).toBe(true);
  });
  it('photo details from EXIF', () => {
    const e = readExif(new Uint8Array(readFileSync('tests/fixtures/photo.jpg')));
    expect(e).toMatchObject({ 'Camera make': 'Fujifilm', 'Camera model': 'X-T5', Taken: '2026-11-28 19:30:00', Exposure: '1/250 s', Aperture: 'f/2.8', ISO: '400', 'Focal length': '23 mm', Altitude: '85 m' });
    expect(e.Place).toBe('45.320000, -75.758333');
  });
});

describe('data review fixes', () => {
  it('keeps QIF splits, GC % of known bases, and skips an empty GeoJSON polygon', async () => {
    const P = await import('../src/formats/parse');
    expect(P.qifRows('!Type:Bank\nD1/2/26\nT-30\nPShop\nSFood\n$-10\nSHome\n$-20\nEPaint\n^\n')[1][6]).toBe('Food -10; Home -20 (Paint)');
    expect(P.fastaRows('>s\nGGNN\n')[1][3]).toBe('100.0');
    expect(P.geojson('{"type":"FeatureCollection","features":[{"type":"Feature","geometry":{"type":"Polygon","coordinates":[]}},{"type":"Feature","geometry":{"type":"Point","coordinates":[1,2]}}]}')).toHaveLength(1);
  });
});
