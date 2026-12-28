// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { FORMATS, ALL_EXTS, formatOf, looksLike, sniff, routeOf } from '../src/formats/registry';
import { rustList, siteTable, siteTools } from '../scripts/formats';
import { checkContents } from '../src/formats/open';

describe('Format registry', () => {
  it('declares each extension once', () => {
    expect(new Set(ALL_EXTS).size).toBe(ALL_EXTS.length);
    expect(new Set(FORMATS.map(f => f.id)).size).toBe(FORMATS.length);
  });
  it('is what the desktop app and the website say (run npm run formats if this fails)', () => {
    // Windows checkouts turn line ends into CRLF: compare the text, not the line ends
    const lf = (p: string) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
    expect(lf('src-tauri/src/files.rs')).toContain(rustList());
    expect(lf('site/index.html')).toContain(siteTable());
    expect(lf('site/index.html')).toContain(siteTools());
  });
  it('routes names and recognises contents', () => {
    expect(routeOf('Report.DOCX')).toBe('office');
    expect(routeOf('trace.pcapng')).toBe('capture');
    expect(routeOf('data.sav')).toBe('special');
    expect(routeOf('notes.xyz')).toBeNull();
    const pdf = new TextEncoder().encode('%PDF-1.7\n...');
    expect(looksLike(formatOf('a.pdf')!, pdf)).toBe(true);
    expect(looksLike(formatOf('a.parquet')!, pdf)).toBe(false);
    expect(sniff(pdf)?.id).toBe('pdf');
    expect(looksLike(formatOf('a.ics')!, new TextEncoder().encode('  BEGIN:VCALENDAR\n'))).toBe(true);
    expect(looksLike(formatOf('a.dxf')!, new Uint8Array([1, 2, 3]))).toBe(true);    /* no fixed start: the reader decides */
  });
  it('refuses a misnamed file and says what it really is', async () => {
    await expect(checkContents({ name: 'statement.parquet', bytes: new TextEncoder().encode('%PDF-1.4 x') })).rejects.toThrow(/looks like PDF with the wrong name/);
    await expect(checkContents({ name: 'data.json', bytes: new TextEncoder().encode('hello') })).rejects.toThrow(/not JSON/);
  });
});

describe('Opening by contents', () => {
  it('names an .xml by what is inside it, and nothing else', async () => {
    const { byContent, BY_CONTENT, ALL_EXTS } = await import('../src/formats/registry');
    const enc = (s: string) => new TextEncoder().encode(s);
    expect(byContent(enc('<?xml version="1.0"?><Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08">'))).toBe('camt');
    expect(byContent(enc('<?xml version="1.0"?><graphml xmlns="x">'))).toBe('graphml');
    expect(byContent(enc('<?xml version="1.0"?><opml version="2.0">'))).toBe('opml');
    expect(byContent(enc('<?xml version="1.0"?><project><name>pom</name></project>'))).toBeUndefined();
    // a general extension never joins the list that Explorer's menu is made from
    expect(BY_CONTENT.some(e => ALL_EXTS.includes(e))).toBe(false);
  });
});
