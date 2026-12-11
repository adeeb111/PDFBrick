// A Word, PowerPoint or Excel file about to replace the person's own, looked at first: it unpacks, its main part is there
// and every part of XML in it can be read. Office refuses a file with one broken part.
import { strFromU8 } from 'fflate';
import { safeUnzip } from '../formats/zip';
import type { OfficeKind } from './origin';
import { readableXml } from '../tools/convert/xml-strict';

const MAIN: Record<OfficeKind, string> = { docx: 'word/document.xml', pptx: 'ppt/presentation.xml', xlsx: 'xl/workbook.xml' };
/* (a part larger than this is a sheet of hundreds of thousands of cells: the browser's reader would hold the window up,
   so it is read by the quicker strict reader only, which also sees a part in UTF-16 cut short, round 3 T118-2) */
const MAX_PART = 8 * 1024 * 1024;

/* a part in UTF-16 says so with its first bytes; read here as the XML reader would. Every part is read first by the
   strict reader, which never reads a DTD: Office refuses one, and its entities could make the browser's reader expand
   a small part to gigabytes (round 3, H2-3) */
const text = (b: Uint8Array) => (b[0] === 0xff && b[1] === 0xfe ? new TextDecoder('utf-16le').decode(b) : b[0] === 0xfe && b[1] === 0xff ? new TextDecoder('utf-16be').decode(b) : strFromU8(b).replace(/^\uFEFF/, ''));

/** What is wrong with the file (the part that cannot be read), or null when it is sound. */
export function brokenPart(bytes: Uint8Array, kind: OfficeKind): string | null {
  let z: Record<string, Uint8Array>;
  try { z = safeUnzip(bytes); } catch (e) { return (e as Error).message; }
  for (const need of ['[Content_Types].xml', '_rels/.rels', MAIN[kind]]) if (!z[need]?.length) return need;
  const parser = new DOMParser();
  for (const [name, b] of Object.entries(z)) {
    if (!/\.(xml|rels)$/i.test(name) || !b.length) continue;
    const s = text(b);
    if (!readableXml(s, true)) return name;
    if (b.length > MAX_PART) continue;
    if (parser.parseFromString(s, 'application/xml').getElementsByTagName('parsererror').length) return name;
  }
  return null;
}
