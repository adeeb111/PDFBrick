// Unzipping a file from elsewhere with limits (attack hunt ML1-5): every Office, EPUB and Visio reader goes through
// here, so a small archive that would unpack to gigabytes is refused before anything is unpacked. The sizes come from
// the archive's own directory; fflate unpacks each entry into a buffer of exactly that size, so a directory that lies
// cannot make an entry grow past it.
import { unzipSync, type Unzipped } from 'fflate';
import { partName } from './registry';
import { t } from '../i18n/say';

export interface ZipLimits { maxEntry?: number; maxTotal?: number; /** XML and other text, which takes several times its size once read into memory (PB-A11) */ maxText?: number; maxFiles?: number; want?: (name: string) => boolean }
const MB = 1024 * 1024;
/* a PC with little memory unpacks less (navigator.deviceMemory is in GB, and only some browsers give it) */
const MEM_GB = typeof navigator !== 'undefined' ? (navigator as { deviceMemory?: number }).deviceMemory ?? 8 : 8;
const ALL = (MEM_GB <= 2 ? 256 : MEM_GB <= 4 ? 512 : 1024) * MB;
const TEXT = /\.(xml|rels|vml|svg|x?html?|json|csv|txt|opf|ncx)$/i;
/** The archive is over a limit (not damaged: it would unpack, to more than is safe). */
export class TooBig extends Error {}

export function safeUnzip(bytes: Uint8Array, o: ZipLimits = {}, /** told of a name that stands in the archive twice: only one of the two is given back */ twice?: (name: string) => void): Unzipped {
  const maxEntry = o.maxEntry ?? 256 * MB, maxTotal = o.maxTotal ?? ALL, maxText = o.maxText ?? maxTotal / 2, maxFiles = o.maxFiles ?? 20000;
  let total = 0, words = 0, count = 0, seen = 0;
  const names = new Set<string>();
  // (fflate's own errors carry a code; ours do not, and keep their words)
  try { const got = unzipSync(bytes, {
    filter: f => {
      /* every entry in the directory takes at least 46 bytes: a directory claiming more entries than fit in the file
         (a zip64 end record says up to 4 billion) is damage, refused before it is walked for hours; found by tests/fuzz */
      if (++seen * 46 > bytes.length) throw new Error(t('the file looks damaged or cut short'));
      if (twice) { const n = partName(f.name).toLowerCase(); if (names.has(n)) twice(f.name); names.add(n); }
      if (o.want && !o.want(partName(f.name))) return false;
      if (++count > maxFiles) throw new TooBig(t('it holds more than {n} files', { n: maxFiles.toLocaleString('en-US') }));
      // packed data grows at most about 1,032 times when unpacked (stored data not at all), and cannot be bigger than
      // the file: sizes beyond that are a damaged directory, not a big file
      if (f.size > bytes.length || f.originalSize > (f.compression === 0 ? f.size : f.size * 1032 + 1024)) throw new Error(t('the file looks damaged or cut short (a part says it is bigger than the data packed for it)'));
      if (f.originalSize > maxEntry) throw new TooBig(t('{name} would unpack to more than {mb} MB', { name: f.name, mb: Math.round(maxEntry / MB) }));
      total += f.originalSize;
      if (TEXT.test(f.name)) words += f.originalSize;
      if (words > maxText) throw new TooBig(t('it would unpack to more than {mb} MB', { mb: Math.round(maxText / MB) }));
      if (total > maxTotal) throw new TooBig(t('it would unpack to more than {mb} MB', { mb: Math.round(maxTotal / MB) }));
      return true;
    },
  }); return Object.keys(got).some(n => partName(n) !== n) ? Object.fromEntries(Object.entries(got).map(([n, b]) => [partName(n), b])) : got; } catch (e) { throw unzipError(e); }
}

/** fflate's own words ("invalid distance", "unexpected EOF") as a plain sentence; our own limits pass through. */
export function unzipError(e: unknown): Error {
  const code = (e as { code?: unknown })?.code;
  if (typeof code !== 'number') return e instanceof Error ? e : new Error(String(e));
  if (/unknown compression/i.test((e as Error).message)) return new Error(t('it is packed in a way PDFBrick does not read (not the usual ZIP compression)'));
  return new Error(t('the file looks damaged or cut short'));
}

/** XML from a file, parsed only when it declares no entities of its own: entity tricks ("billion laughs") can make
 *  a small file expand to gigabytes inside the browser's XML parser, before any of our limits see it. */
export function parseSafeXml(text: string): Document {
  if (/<!ENTITY/i.test(text)) throw new Error(t('it declares its own XML entities, which PDFBrick does not read'));
  // an empty part reads as an empty document, as before; a part that is not well-formed (cut inside a tag, not XML at
  // all) is damage, said so, never an empty document or slide
  // the declaration says nothing the parser needs (the text is already decoded), and some parsers refuse its
  // single-quoted form, which files made by Python libraries and LibreOffice use
  const body = text.replace(/^\uFEFF?\s*<\?xml\b[^?]*\?>/, '');
  /* a part that is only its declaration was cut short: damage, as any other part that is not well-formed */
  if (text.trim() && !body.trim()) throw new Error(t('part of it is damaged (not well-formed XML)'));
  const doc = new DOMParser().parseFromString(body.trim() ? body : '<x/>', 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error(t('part of it is damaged (not well-formed XML)'));
  return doc;
}
