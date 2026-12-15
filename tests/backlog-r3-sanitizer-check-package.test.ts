// @vitest-environment happy-dom
// Backlog round 3: the check before an Office file replaces the person's own reads no DTD (H2-3), and a big part in
// UTF-16 that was cut short is seen to be (T118-2).
import { describe, it, expect, vi } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { brokenPart } from '../src/office/check-package';

const docx = (extra: Record<string, Uint8Array>) => zipSync({
  '[Content_Types].xml': strToU8('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/></Types>'),
  '_rels/.rels': strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
  'word/document.xml': strToU8('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"/>'),
  ...extra,
});
const utf16 = (s: string) => { const b = new Uint8Array(2 + s.length * 2); b[0] = 0xff; b[1] = 0xfe; for (let i = 0; i < s.length; i++) { b[2 + 2 * i] = s.charCodeAt(i) & 0xff; b[3 + 2 * i] = s.charCodeAt(i) >> 8; } return b; };

describe('the Office check before saving', () => {
  it('a part with entities (a billion laughs) is broken, at once, and never given to the browser\'s reader', () => {
    const seen = vi.spyOn(DOMParser.prototype, 'parseFromString');
    const lol = '<?xml version="1.0"?><!DOCTYPE c [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;"><!ENTITY c "&b;&b;&b;&b;&b;&b;&b;&b;&b;&b;"><!ENTITY d "&c;&c;&c;&c;&c;&c;&c;&c;&c;&c;"><!ENTITY e "&d;&d;&d;&d;&d;&d;&d;&d;&d;&d;"><!ENTITY f "&e;&e;&e;&e;&e;&e;&e;&e;&e;&e;"><!ENTITY g "&f;&f;&f;&f;&f;&f;&f;&f;&f;&f;"><!ENTITY h "&g;&g;&g;&g;&g;&g;&g;&g;&g;&g;">]><comments>&h;&h;&h;&h;&h;</comments>';
    const t0 = Date.now();
    expect(brokenPart(docx({ 'word/comments.xml': strToU8(lol) }), 'docx')).toBe('word/comments.xml');
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(seen.mock.calls.some(([x]) => String(x).includes('<!ENTITY'))).toBe(false);
    seen.mockRestore();
    expect(brokenPart(docx({ 'word/comments.xml': strToU8('<?xml version="1.0"?><!DOCTYPE c [<!ENTITY a "x">]><c>&a;</c>') }), 'docx')).toBe('word/comments.xml');
    expect(brokenPart(docx({ 'word/comments.xml': strToU8('<w:comments xmlns:w="w"/>') }), 'docx')).toBeNull();
  });
  it('a big part in UTF-16 cut short is broken; whole, it is sound', () => {
    const rows = '<row r="1"><c r="A1"><v>1</v></c></row>'.repeat(120000);
    const whole = `<?xml version="1.0" encoding="UTF-16"?><worksheet><sheetData>${rows}</sheetData></worksheet>`;
    const cut = whole.slice(0, whole.length - 40);
    expect(brokenPart(docx({ 'word/big.xml': utf16(whole) }), 'docx')).toBeNull();
    expect(brokenPart(docx({ 'word/big.xml': utf16(cut) }), 'docx')).toBe('word/big.xml');
  });
});
