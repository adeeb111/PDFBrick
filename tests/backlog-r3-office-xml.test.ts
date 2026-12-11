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
