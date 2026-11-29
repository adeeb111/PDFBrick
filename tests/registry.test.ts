// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { FORMATS, ALL_EXTS, formatOf, looksLike, sniff, routeOf } from '../src/formats/registry';
import { rustList, siteTable } from '../scripts/formats';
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
    expect(looksLike(formatOf('a.dxf')!, new Uint8Array([1, 2, 3]))).toBe(true);    // no fixed start: the reader decides
  });
  it('refuses a misnamed file and says what it really is', () => {
    expect(() => checkContents({ name: 'statement.parquet', bytes: new TextEncoder().encode('%PDF-1.4 x') })).toThrow(/looks like PDF with the wrong name/);
    expect(() => checkContents({ name: 'data.json', bytes: new TextEncoder().encode('hello') })).toThrow(/not JSON/);
  });
});
