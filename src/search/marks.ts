/* What a PDF has, seen from its bytes while the index holds them (no second reading of the file, no PDF engine): a
   password, a digital signature, form fields, attached files. Kept with each file as its 'marks' summary, shown as small
   icons in Your files. Object streams (where newer PDFs pack their dictionaries, compressed) are opened too. */
import { Unzlib } from 'fflate';
import { limitsInBytes, lockInBytes } from '../core/lock-kind';

export const LOCKED = 1, SIGNED = 2, FORM = 4, ATTACHED = 8, /** by its publisher (DRM): no password opens it here */ DRM = 16, /** its author does not allow copying: its words are not kept */ NOCOPY = 32;
/* (bit 5 of /P is copying, as in core/rights.ts, which has the app's languages with it: the kit reads marks too) */
/** The largest file whose words are read, and the largest that is not a PDF. */
export const READ_MAX = 100 * 1024 * 1024, OTHER_MAX = 25 * 1024 * 1024;
/** Pictures and eBooks are listed by name; their contents are not read for words. */
export const NAMED_ONLY = /\.(png|jpe?g|webp|hei[cf]|hif|epub)$/i;
/** Whether a file is listed by its name only, by what it is and its size. */
export const byNameOnly = (path: string, size: number) => NAMED_ONLY.test(path) || size > READ_MAX || (!/\.pdf$/i.test(path) && size > OTHER_MAX);
/** How the marks were made: a file with another `v` is looked at again. */
export const MARKS_V = 'm2';
/** Whether a PDF is to be looked at again: without marks, or locked and marked before NOCOPY was (the others are the same). */
export const marksOld = (m?: { v: string; x: unknown }) => !m || (m.v !== MARKS_V && (m.v !== 'm1' || !!(Number(m.x) & LOCKED)));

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

/** A packed part, unpacked a little at a time and stopped at `room`: a few hundred kilobytes can hold gigabytes. */
function unpack(packed: Uint8Array, room: number): Uint8Array {
  const parts: Uint8Array[] = []; let n = 0;
  const z = new Unzlib(chunk => { if (n < room) { const c = chunk.subarray(0, room - n); parts.push(c); n += c.length; } });
  for (let i = 0; i < packed.length && n < room; i += 4096) z.push(packed.subarray(i, i + 4096), i + 4096 >= packed.length);
  const out = new Uint8Array(n); let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

const ENCRYPT = /\/Encrypt\s*(?:\d+\s+\d+\s+R|<<)/;
/** Whether a PDF has a password: to open it, or only one that limits printing and the like. */
export const pdfLocked = (bytes: Uint8Array) => ENCRYPT.test(textOf(bytes));
/** The marks of a PDF's bytes (0: none). */
export function pdfMarks(bytes: Uint8Array): number {
  const s = textOf(bytes);
  let marks = 0;
  if (ENCRYPT.test(s)) { marks |= LOCKED; const kind = lockInBytes(bytes); if (kind && kind !== 'Standard' && kind !== 'Adobe.PubSec') marks |= DRM; const p = limitsInBytes(bytes); if (p !== null && !(p & 16)) marks |= NOCOPY; }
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
      const inner = unpack(bytes.subarray(from, end), UNPACK - unpacked);
      unpacked += inner.length;
      marks = look(latin1.decode(inner), marks);
    } catch { /* not packed the usual way: left */ }
    if ((marks & FORM && marks & ATTACHED) || unpacked >= UNPACK) break;
  }
  return marks;
}
