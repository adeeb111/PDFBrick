/* What a PDF has, seen from its bytes while the index holds them (no second reading of the file, no PDF engine): a
   password, a digital signature, form fields, attached files. Kept with each file as its 'marks' summary, shown as small
   icons in Your files. Object streams (where newer PDFs pack their dictionaries, compressed) are opened too. */
import { unzlibSync } from 'fflate';

export const LOCKED = 1, SIGNED = 2, FORM = 4, ATTACHED = 8;
/** How the marks were made: a file with another `v` is looked at again. */
export const MARKS_V = 'm1';

/** Read whole up to this size; a larger file by its first and last part (signatures and the password entry sit at the
 *  end, where a change is added; the catalogue is at the start or the end). */
const WHOLE = 16 * 1024 * 1024, PART = 4 * 1024 * 1024;
/** At most this much is unpacked from object streams in one file. */
const UNPACK = 16 * 1024 * 1024;

const latin1 = new TextDecoder('latin1');

function textOf(bytes: Uint8Array): string {
  if (bytes.length <= WHOLE) return latin1.decode(bytes);
  return `${latin1.decode(bytes.subarray(0, PART))}\n${latin1.decode(bytes.subarray(bytes.length - PART))}`;
}

function look(s: string, marks: number): number {
  if (!(marks & FORM) && /\/AcroForm\b/.test(s) && /\/Fields\s*\[\s*\d/.test(s)) marks |= FORM;
  if (!(marks & ATTACHED) && /\/EmbeddedFiles\b|\/Subtype\s*\/FileAttachment\b/.test(s)) marks |= ATTACHED;
  return marks;
}

/** The marks of a PDF's bytes (0: none). */
export function pdfMarks(bytes: Uint8Array): number {
  const s = textOf(bytes);
  let marks = 0;
  if (/\/Encrypt\s*(?:\d+\s+\d+\s+R|<<)/.test(s)) marks |= LOCKED;
  /* (a signature's byte range is never packed: it points at places in the file itself) */
  if (/\/ByteRange\s*\[/.test(s)) marks |= SIGNED;
  marks = look(s, marks);
  /* a locked file's packed parts can't be read; and when both are found there is nothing more to look for */
  if (marks & LOCKED || (marks & FORM && marks & ATTACHED) || bytes.length > WHOLE) return marks;
  let unpacked = 0;
  for (const m of s.matchAll(/\/Type\s*\/ObjStm\b/g)) {
    const at = s.indexOf('stream', m.index);
    if (at < 0) break;
    let from = at + 6;
    if (s[from] === '\r') from++;
    if (s[from] === '\n') from++;
    const end = s.indexOf('endstream', from);
    if (end < 0) break;
    try {
      const inner = unzlibSync(bytes.subarray(from, end));
      unpacked += inner.length;
      marks = look(latin1.decode(inner), marks);
    } catch { /* not packed the usual way: left */ }
    if ((marks & FORM && marks & ATTACHED) || unpacked > UNPACK) break;
  }
  return marks;
}
