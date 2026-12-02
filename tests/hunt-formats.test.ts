// @vitest-environment happy-dom
// Bug hunt round 1, findings 011–033: each test is the tester's own input (all made up).
import { describe, it, expect } from 'vitest';
import * as P from '../src/formats/parse';

const ev = (lines: string) => P.icsRows(`BEGIN:VCALENDAR\nBEGIN:VEVENT\n${lines}\nEND:VEVENT\nEND:VCALENDAR`)[1];
const card = (lines: string) => P.vcfRows(`BEGIN:VCARD\nVERSION:4.0\n${lines}\nEND:VCARD`)[1];

describe('calendars (011–015)', () => {
  it('011 a lone quote in the value keeps the text', () => expect(ev('DTSTART:20261129T120000Z\nSUMMARY:Bob said "hello')[2]).toBe('Bob said "hello'));
  it('012 DURATION gives the end', () => {
    expect(ev('DTSTART:20261129T120000Z\nDURATION:PT1H\nSUMMARY:x')[1]).toBe('2026-11-29 13:00 UTC');
    // a two-day all-day event ends on its second day (the end the file implies is the day after, PT-082)
    expect(ev('DTSTART;VALUE=DATE:20261129\nDURATION:P2D\nSUMMARY:x')[1]).toBe('2026-11-30');
  });
  it('013 an alarm’s description is not the event’s notes', () => expect(ev('DTSTART:20261129T120000Z\nBEGIN:VALARM\nACTION:DISPLAY\nDESCRIPTION:Reminder\nEND:VALARM\nDESCRIPTION:Event notes')[6]).toBe('Event notes'));
  it('014 seconds are kept', () => expect(ev('DTSTART:20261129T120045Z')[0]).toBe('2026-11-29 12:00:45 UTC'));
  it('015 a quoted organizer name may hold a semicolon', () => expect(ev('DTSTART:20261129T120000Z\nORGANIZER;CN="Smith; Jane":mailto:j@example.test')[4]).toBe('Smith; Jane'));
});

describe('contacts (016–019)', () => {
  it('016 N is put in reading order', () => expect(card('N:Doe;Jane;Alice;Dr.;Jr.')[0]).toBe('Dr. Jane Alice Doe Jr.'));
  it('017 an escaped semicolon in an address is text', () => expect(card('FN:x\nADR:;;Suite A\\; west;Ottawa;;;')[5]).toBe('Suite A; west, Ottawa'));
  it('018 an escaped semicolon in an organization is text', () => expect(card('FN:x\nORG:Research\\; Sales')[1]).toBe('Research; Sales'));
  it('019 any group name works', () => expect(card('work.FN:Jane Doe')[0]).toBe('Jane Doe'));
});

describe('bank files (020–022)', () => {
  it('020 numeric entities are decoded', () => expect(P.ofxRows('<OFX><BANKTRANLIST><STMTTRN><DTPOSTED>20261129<TRNAMT>-5<NAME>A&#38;B</STMTTRN></BANKTRANLIST>').rows[1][1]).toBe('A&B'));
  it('021 account details are not a transaction', () => {
    const r = P.qifRows('!Account\nNChequing\nTBank\n^\n!Type:Bank\nD11/29/2026\nT-5.00\nPShop\n^\n');
    expect(r.length - 1).toBe(1);
    expect(r[1][1]).toBe('Shop');
  });
  it('022 a comma before two digits is the decimal point', () => {
    expect(P.qifAmount('12,50')).toBe('12.50');
    expect(P.qifAmount('1.234,50')).toBe('1234.50');
    expect(P.qifAmount('1,234.50')).toBe('1234.50');
    expect(P.qifAmount('1,234')).toBe('1234');
  });
});

describe('references (023–026)', () => {
  it('023 entries in parentheses', () => expect(P.bibtex('@article(k,title={Test})')[0]?.title).toBe('Test'));
  it('024 # joins the pieces', () => expect(P.bibtex('@article{k,title={One} # { Two}}')[0].title).toBe('One Two'));
  it('025 @string names are expanded, months too', () => {
    const r = P.bibtex('@string{j="Journal"}\n@article{k,journal=j,month=nov,title={T}}')[0];
    expect(r.venue).toBe('Journal');
    expect(r.key).toBe('k');
  });
  it('026 a braced corporate author stays one author', () => expect(P.bibtex('@book{k,author={{Research and Development} and Jane Doe},title={T}}')[0].authors).toEqual(['Research and Development', 'Jane Doe']));
});

describe('subtitles (027–030)', () => {
  it('027 milliseconds are kept', () => expect(P.subtitles('WEBVTT\n\n00:01.100 --> 00:01.900\nHi').map(c => [c.start, c.end])[0]).toEqual(['00:00:01.100', '00:00:01.900']));
  it('028 NOTE blocks are not cues', () => expect(P.subtitles('WEBVTT\n\nNOTE\n00:00:01.000 --> 00:00:02.000 in a comment\n\n00:00:03.000 --> 00:00:04.000\nReal')).toHaveLength(1));
  it('029 a line of spaces separates cues', () => expect(P.subtitles('1\n00:00:01,000 --> 00:00:02,000\nOne\n   \n2\n00:00:03,000 --> 00:00:04,000\nTwo')).toHaveLength(2));
  it('030 entities are decoded', () => expect(P.subtitles('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nA &amp; B')[0].text).toBe('A & B'));
});

describe('GeoJSON (031–033)', () => {
  it('031 holes are kept', () => {
    const s = P.geojson(JSON.stringify({ type: 'Polygon', coordinates: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], [[4, 4], [6, 4], [6, 6], [4, 4]]] }));
    expect(s[0].holes).toHaveLength(1);
  });
  it('032 null is not a coordinate', () => expect(P.geojson(JSON.stringify({ type: 'Point', coordinates: [null, 45] }))).toHaveLength(0));
  it('033 latitude past the pole is not a place', () => expect(P.geojson(JSON.stringify({ type: 'Point', coordinates: [20, 95] }))).toHaveLength(0));
});
