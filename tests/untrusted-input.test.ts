import { describe, it, expect } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { textUnits } from '../src/search/extract';
import { readAnswers } from '../src/forms/data';

describe('files from elsewhere', () => {
  it('folder search skips an Office file whose text part claims to be huge', () => {
    const z = zipSync({ 'word/document.xml': strToU8('<w:p><w:t>hi</w:t></w:p>') });
    // the central directory's "uncompressed size" of the one entry, set to 2 GB
    const cd = z.findIndex((_, i) => z[i] === 0x50 && z[i + 1] === 0x4b && z[i + 2] === 0x01 && z[i + 3] === 0x02);
    new DataView(z.buffer, z.byteOffset).setUint32(cd + 24, 0x7fffffff, true);
    // (a size far beyond what its packed data can hold is a damaged directory, PT-417; refused before unpacking either way)
    expect(() => textUnits('big.docx', z)).toThrow(/would unpack to more than|damaged/);
  });

  it('XFDF answers that declare their own entities are refused', () => {
    const xfdf = '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;">]><xfdf><fields><field name="n"><value>&b;</value></field></fields></xfdf>';
    expect(() => readAnswers('a.xfdf', strToU8(xfdf))).toThrow(/could not be read/);
  });
});
