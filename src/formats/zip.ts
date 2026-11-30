// Unzipping a file from elsewhere with limits (attack hunt ML1-5): every Office, EPUB and Visio reader goes through
// here, so a small archive that would unpack to gigabytes is refused before anything is unpacked. The sizes come from
// the archive's own directory; fflate unpacks each entry into a buffer of exactly that size, so a directory that lies
// cannot make an entry grow past it.
import { unzipSync, type Unzipped } from 'fflate';

export interface ZipLimits { maxEntry?: number; maxTotal?: number; maxFiles?: number; want?: (name: string) => boolean }
const MB = 1024 * 1024;

export function safeUnzip(bytes: Uint8Array, o: ZipLimits = {}): Unzipped {
  const maxEntry = o.maxEntry ?? 256 * MB, maxTotal = o.maxTotal ?? 1024 * MB, maxFiles = o.maxFiles ?? 20000;
  let total = 0, count = 0;
  return unzipSync(bytes, {
    filter: f => {
      if (o.want && !o.want(f.name)) return false;
      if (++count > maxFiles) throw new Error(`it holds more than ${maxFiles.toLocaleString('en-US')} files`);
      if (f.originalSize > maxEntry) throw new Error(`${f.name} would unpack to more than ${Math.round(maxEntry / MB)} MB`);
      total += f.originalSize;
      if (total > maxTotal) throw new Error(`it would unpack to more than ${Math.round(maxTotal / MB)} MB`);
      return true;
    },
  });
}

/** XML from a file, parsed only when it declares no entities of its own: entity tricks ("billion laughs") can make
 *  a small file expand to gigabytes inside the browser's XML parser, before any of our limits see it. */
export function parseSafeXml(text: string): Document {
  if (/<!ENTITY/i.test(text)) throw new Error('it declares its own XML entities, which PDFBrick does not read');
  return new DOMParser().parseFromString(text, 'application/xml');
}
