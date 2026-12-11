/* Whether a PDF holds a signature, read from its bytes without parsing it (round 3, T39-4, T39-4b): a signature's
   byte range is looked for in the file itself, and, when the file packs objects into compressed object streams, in
   those streams too (a signature dictionary stored in one is not in the raw bytes). */
import { Unzlib } from 'fflate';

const WINDOW = 8 << 20, WHOLE = 64 << 20;
/** At most this much is unpacked from object streams in all, so a huge or hostile file is not unpacked without end. */
export const INFLATE_CAP = 64 << 20;

const latin1 = (x: Uint8Array) => new TextDecoder('latin1').decode(x);
const BYTE_RANGE = /\/ByteRange\s*\[/;
/* a name written with #xx escapes is the same name: /Obj#53tm is /ObjStm */
const NAME = (s: string) => [...s].map(c => `(?:${c}|#${c.charCodeAt(0).toString(16)})`).join('');
const OBJSTM = new RegExp(`/Type\\s*/${NAME('ObjStm')}(?![A-Za-z0-9#])`, 'gi');
const SIG_TYPE = new RegExp(`/Type\\s*/${NAME('Sig')}(?![A-Za-z0-9#])`);
const SIG_FIELD = new RegExp(`/FT\\s*/${NAME('Sig')}(?![A-Za-z0-9#])`, 'g');

/** The dictionary round position `at` (the innermost << >> holding it), or '' when it is not inside one. */
function enclosing(text: string, at: number): string {
  let depth = 0, start = -1;
  for (let i = at; i > 0; i--) {
    if (text[i] === '>' && text[i - 1] === '>') { depth++; i--; }
    else if (text[i] === '<' && text[i - 1] === '<') { if (depth === 0) { start = i - 1; break; } depth--; i--; }
  }
  if (start < 0) return '';
  depth = 0;
  for (let i = start; i < text.length - 1; i++) {
    if (text[i] === '<' && text[i + 1] === '<') { depth++; i++; }
    else if (text[i] === '>' && text[i + 1] === '>') { depth--; i++; if (depth === 0) return text.slice(start, i + 1); }
  }
  return '';
}

/** Whether unpacked objects hold a signature: a byte range, a signature dictionary, or a signature field with a value. */
export function holdsSignature(text: string): boolean {
  if (BYTE_RANGE.test(text) || SIG_TYPE.test(text)) return true;
  for (const m of text.matchAll(SIG_FIELD)) if (/\/V\s*(?:\d+\s+\d+\s+R|<<)/.test(enclosing(text, m.index!))) return true;
  return false;
}

/** The object streams' contents in this part of the file, unpacked, until `budget` bytes have come out in all. */
function* objectStreams(b: Uint8Array, budget: { left: number }): Generator<Uint8Array> {
  const text = latin1(b);
  for (const m of text.matchAll(OBJSTM)) {
    if (budget.left <= 0) return;
    /* the dictionary ends and its data starts after the keyword "stream" and one line end */
    const s = /stream(\r\n|\n|\r)/g;
    s.lastIndex = m.index!;
    const hit = s.exec(text);
    if (!hit || hit.index - m.index! > 4096) continue;
    const from = hit.index + hit[0].length;
    const dict = enclosing(text, m.index!);
    const len = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dict)?.[1];
    let to = len !== undefined ? from + Number(len) : text.indexOf('endstream', from);
    if (to < from || to > b.length) to = text.indexOf('endstream', from);
    if (to < from) to = b.length;
    const data = b.subarray(from, to);
    /* only zlib data (FlateDecode) is unpacked; an object stream stored as it is was in the raw bytes already */
    if (data.length < 2 || (data[0] & 0x0f) !== 8 || ((data[0] << 8) | data[1]) % 31 !== 0) continue;
    const parts: Uint8Array[] = [];
    let got = 0, broke = false;
    const z = new Unzlib(chunk => { parts.push(chunk); got += chunk.length; });
    try {
      for (let k = 0; k < data.length && got < budget.left; k += 16384) z.push(data.subarray(k, k + 16384), k + 16384 >= data.length);
    } catch { broke = true; }
    budget.left -= got;
    if (!got && broke) continue;
    const out = new Uint8Array(got);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    yield out;
  }
}

/** Whether the file holds a signature: its byte range in the raw bytes (the whole file under 64 MB, else its first
 *  and last 8 MB, as a signature added in an earlier save may sit well before the end), or a signature inside the
 *  compressed object streams found there (at most 64 MB unpacked in all). */
export function looksSigned(b: Uint8Array): boolean {
  const parts = b.length < WHOLE ? [b] : [b.subarray(0, WINDOW), b.subarray(b.length - WINDOW)];
  if (parts.some(p => BYTE_RANGE.test(latin1(p)))) return true;
  const budget = { left: INFLATE_CAP };
  for (const p of parts) for (const unpacked of objectStreams(p, budget)) if (holdsSignature(latin1(unpacked))) return true;
  return false;
}
