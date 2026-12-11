// @vitest-environment happy-dom
// Round 3 (office): XML from Office files is never handed to the parser when it declares its own entities.
import { describe, it, expect, vi } from 'vitest';
import { readSources } from '../src/office/sources';

const B = 'http://schemas.openxmlformats.org/officeDocument/2006/bibliography';
const enc = (s: string) => new TextEncoder().encode(s);
const dec = (b: Uint8Array) => new TextDecoder().decode(b);

describe('H2-4: a bibliography part that declares entities', () => {
  it('is skipped before the parser sees it', () => {
    const spy = vi.spyOn(DOMParser.prototype, 'parseFromString');
    const bomb = `<?xml version="1.0"?><!DOCTYPE b [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;&a;&a;">]><b:Sources xmlns:b="${B}"><b:Source><b:Tag>x1</b:Tag><b:Title>&b;</b:Title></b:Source></b:Sources>`;
    expect(readSources({ 'customXml/item1.xml': enc(bomb) }, dec)).toEqual([]);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
  it('still reads a plain one', () => {
    const ok = `<?xml version="1.0"?><b:Sources xmlns:b="${B}"><b:Source><b:Tag>x1</b:Tag><b:SourceType>Book</b:SourceType><b:Title>A Title</b:Title></b:Source></b:Sources>`;
    expect(readSources({ 'customXml/item1.xml': enc(ok) }, dec).map(s => s.title)).toEqual(['A Title']);
  });
});

/* T109-1 T109-2 T109-3: character references that name no character are kept as written */
import { refChar } from '../src/office/docx-keep';
import { cp } from '../src/office/package';
import { smartWords } from '../src/office/smartart';
it('character references past U+10FFFF, surrogates and NUL stay as written', () => {
  expect(refChar(0x110000, '&#x110000;')).toBe('&#x110000;');
  expect(refChar(0xd800, '&#xD800;')).toBe('&#xD800;');
  expect(refChar(0x1f600, '')).toBe('😀');
  expect(cp(0xd800, '&#xD800;')).toBe('&#xD800;');
  expect(cp(0, '&#0;')).toBe('&#0;');
  expect(cp(9, '')).toBe('\t');
  const x = (tag: string) => `<${tag} modelId="1"><a:p><a:r><a:t>&#xD800;a&#x110000;</a:t></a:r></a:p></${tag}>`;
  expect(smartWords(x('dgm:pt'), x('dsp:sp'), '1')).toEqual(['&#xD800;a&#x110000;']);
});

/* T111-1: deeply nested tables keep the outer tables' look */
import { restoreTable } from '../src/office/docx-keep';
it('restores a table with 1,500 tables nested in it', () => {
  const nest = (n: number, tc: string) => { let x = '<w:p><w:r><w:t>a</w:t></w:r></w:p>'; for (let i = 0; i < n; i++) x = `<w:tbl><w:tblPr><w:tblW w:w="0"/></w:tblPr><w:tblGrid><w:gridCol w:w="100"/></w:tblGrid><w:tr><w:tc><w:tcPr>${tc}</w:tcPr>${x}<w:p/></w:tc></w:tr></w:tbl>`; return x; };
  expect(restoreTable(nest(1, ''), nest(1, '<w:vAlign w:val="center"/>'))).toContain('w:vAlign');
  const out = restoreTable(nest(1500, ''), nest(1500, '<w:vAlign w:val="center"/>'));
  expect(out.slice(0, 200)).toContain('w:vAlign');
});
