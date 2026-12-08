// A Word, PowerPoint or Excel file about to replace the person's own, looked at first: it unpacks, its main part is there
// and every part of XML in it can be read. Office refuses a file with one broken part.
import { strFromU8 } from 'fflate';
import { safeUnzip } from '../formats/zip';
import type { OfficeKind } from './origin';

const MAIN: Record<OfficeKind, string> = { docx: 'word/document.xml', pptx: 'ppt/presentation.xml', xlsx: 'xl/workbook.xml' };
/* (a part larger than this is a sheet of hundreds of thousands of cells: reading it twice would hold the window up. It is
   only seen to be whole: its last tag closes its first) */
const MAX_PART = 8 * 1024 * 1024;

const whole = (b: Uint8Array) => {
  if ((b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0xfe && b[1] === 0xff)) return true;
  const d = new TextDecoder(), root = /<([A-Za-z_][\w.:-]*)/.exec(d.decode(b.subarray(0, 65536)).replace(/<!--[\s\S]*?-->/g, ''))?.[1];
  return !!root && d.decode(b.subarray(-4096)).replace(/(?:\s|<!--[\s\S]*?-->)+$/, '').endsWith(`</${root}>`);
};

/** What is wrong with the file (the part that cannot be read), or null when it is sound. */
export function brokenPart(bytes: Uint8Array, kind: OfficeKind): string | null {
  let z: Record<string, Uint8Array>;
  try { z = safeUnzip(bytes); } catch (e) { return (e as Error).message; }
  for (const need of ['[Content_Types].xml', '_rels/.rels', MAIN[kind]]) if (!z[need]?.length) return need;
  const parser = new DOMParser();
  for (const [name, b] of Object.entries(z)) {
    if (!/\.(xml|rels)$/i.test(name) || !b.length) continue;
    if (b.length > MAX_PART) { if (!whole(b)) return name; continue; }
    /* (a part in UTF-16 says so with its first bytes; read here as the XML reader would) */
    const text = b[0] === 0xff && b[1] === 0xfe ? new TextDecoder('utf-16le').decode(b) : b[0] === 0xfe && b[1] === 0xff ? new TextDecoder('utf-16be').decode(b) : strFromU8(b).replace(/^﻿/, '');
    if (parser.parseFromString(text, 'application/xml').getElementsByTagName('parsererror').length) return name;
  }
  return null;
}
