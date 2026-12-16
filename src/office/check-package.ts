// A Word, PowerPoint or Excel file about to replace the person's own, looked at first: it unpacks, its main part is there
// and every part of XML in it can be read. Office refuses a file with one broken part. Then that the parts hold together
// (package-graph.ts).
import { strFromU8 } from 'fflate';
import { safeUnzip } from '../formats/zip';
import { t } from '../i18n/i18n';
import type { OfficeKind } from './origin';
import { Unreadable } from '../tools/convert/xml-strict';
import { packageGraph } from './package-graph';

const MAIN: Record<OfficeKind, string> = { docx: 'word/document.xml', pptx: 'ppt/presentation.xml', xlsx: 'xl/workbook.xml' };
/* (a part larger than this is a sheet of hundreds of thousands of cells: the browser's reader would hold the window up,
   so it is read by the quicker strict reader only, which also sees a part in UTF-16 cut short, round 3 T118-2) */
const MAX_PART = 8 * 1024 * 1024;

/* a part in UTF-16 says so with its first bytes; read here as the XML reader would. Every part is read first by the
   strict reader, which never reads a DTD: Office refuses one, and its entities could make the browser's reader expand
   a small part to gigabytes (round 3, H2-3) */
const text = (b: Uint8Array) => (b[0] === 0xff && b[1] === 0xfe ? new TextDecoder('utf-16le').decode(b) : b[0] === 0xfe && b[1] === 0xff ? new TextDecoder('utf-16be').decode(b) : strFromU8(b).replace(/^\uFEFF/, ''));

/** Reads every part: the first that cannot be read, or what does not hold between them. */
function look(bytes: Uint8Array, kind: OfficeKind): { broken: string } | { faults: string[] } {
  let z: Record<string, Uint8Array>;
  /* (it can have grown past what the file opened was allowed: work is never left with no way to save it) */
  try { z = safeUnzip(bytes, { maxEntry: 1 << 30, maxTotal: 2 ** 31, maxText: 2 ** 31 }); } catch (e) { return { broken: (e as Error).message }; }
  for (const need of ['[Content_Types].xml', '_rels/.rels', MAIN[kind]]) if (!z[need]?.length) return { broken: need };
  const parser = new DOMParser(), graph = packageGraph(kind);
  for (const [name, b] of Object.entries(z)) {
    if (!/\.(xml|rels)$/i.test(name) || !b.length) continue;
    const s = text(b);
    try { graph.read(name, s); } catch (e) { if (e instanceof Unreadable) return { broken: name }; throw e; }
    if (b.length > MAX_PART) continue;
    if (parser.parseFromString(s, 'application/xml').getElementsByTagName('parsererror').length) return { broken: name };
  }
  return { faults: graph.faults(Object.keys(z), MAIN[kind]) };
}

/* what PDFBrick lays back as Office wrote it and never makes less of by itself, by the parts it is kept in. `whole`: it
   never writes such a part, so each of the original's must be there to the byte; the others can be changed here, so
   what each holds is counted: series, SmartArt points, fields */
const CARRIED: { re: RegExp; name: () => string; whole?: true; holds?: RegExp }[] = [
  { re: /\/charts\/chart[^/]*\.xml$/i, name: () => t('charts'), holds: /<(?:\w+:)?ser[\s>]/g },
  { re: /\/diagrams\/data[^/]*\.xml$/i, name: () => 'SmartArt', holds: /<(?:\w+:)?pt[\s>]/g },
  { re: /\/embeddings\/[^/]+$/i, name: () => t('embedded files'), whole: true },
  { re: /\/media\/[^/]+\.(mp4|mov|wmv|avi|m4v|mp3|wav|m4a)$/i, name: () => t('video and sound'), whole: true },
  { re: /^xl\/pivotTables\/[^/]+\.xml$/i, name: () => t('pivot tables'), holds: /<(?:\w+:)?pivotField[\s>]/g },
];
/* the parts of those kinds, unpacked */
const carriedParts = (b: Uint8Array) => Object.entries(safeUnzip(b, { maxEntry: 1 << 30, maxTotal: 2 ** 31, maxText: 2 ** 31, want: n => CARRIED.some(c => c.re.test(n)) }));
const same = (a: Uint8Array, b: Uint8Array) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
/** What the original holds more of than the file about to replace it: each kind named once. A file whose parts all fit
 *  together can still have lost one that went with everything that named it, or hold another in its place (PB-S14). A
 *  file that cannot be looked into is said to be one, never taken for complete (PB-S15). */
export function fewer(original: Uint8Array, bytes: Uint8Array): string[] {
  /* (a workbook made from a .csv has no package behind it to lose anything of) */
  if (original[0] !== 0x50 || original[1] !== 0x4b) return [];
  let was: [string, Uint8Array][], now: [string, Uint8Array][];
  try { was = carriedParts(original); now = carriedParts(bytes); } catch { return [t('parts that could not be compared')]; }
  return CARRIED.filter(({ re, whole, holds }) => {
    const a = was.filter(([n]) => re.test(n)), b = now.filter(([n]) => re.test(n));
    if (b.length < a.length) return true;
    if (whole) { const left = b.map(x => x[1]); return a.some(([, x]) => { const i = left.findIndex(y => same(x, y)); if (i < 0) return true; left.splice(i, 1); return false; }); }
    const n = (l: [string, Uint8Array][]) => l.reduce((k, [, x]) => k + (text(x).match(holds!)?.length ?? 0), 0);
    return n(b) < n(a);
  }).map(c => c.name());
}

/** What is wrong with the file (the part that cannot be read, or the part and what it points at that is not there), or
 *  null when it is sound. `original`: the file the work was opened from. What was already loose in it opened like that
 *  and is kept as it was, so it stops no save; anything new does. */
export function brokenPart(bytes: Uint8Array, kind: OfficeKind, original?: Uint8Array): string | null {
  const now = look(bytes, kind);
  if ('broken' in now) return now.broken;
  if (!now.faults.length) return null;
  const was = original ? look(original, kind) : null, before = new Set(was && 'faults' in was ? was.faults : []);
  return now.faults.find(f => !before.has(f)) ?? null;
}
