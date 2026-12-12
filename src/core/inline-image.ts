/* Where a picture written inside page content (BI … ID data EI) ends. Its data is any bytes at all, so " EI " can stand in
   the middle of it: read on from there, the rest of the picture would be taken for drawing operators. */

const CHANNELS: Record<string, number> = { G: 1, DeviceGray: 1, CalGray: 1, RGB: 3, DeviceRGB: 3, CalRGB: 3, CMYK: 4, DeviceCMYK: 4, I: 1, Indexed: 1 };

/** The place just after EI, for a picture whose BI ends at `from`. Content whose
 *  picture never ends: its end. */
export function inlineImageEnd(s: string, from: number): number {
  /* the description, up to ID standing on its own (strings in it skipped) */
  const id = /\((?:\\[\s\S]|[^\\)])*\)|[\s\]>)]ID(?=\s)|^ID(?=\s)/g;
  id.lastIndex = from;
  let m = id.exec(s); while (m && m[0][0] === '(') m = id.exec(s);
  const ei = /\sEI(?=[\s%/[\]<>(){}]|$)/g;
  if (!m) { ei.lastIndex = from; const f = ei.exec(s); return f ? f.index + 3 : s.length; }
  const head = s.slice(from, m.index + 1), data = m.index + m[0].length + 1;
  const num = (re: RegExp) => Number(re.exec(head)?.[1] ?? NaN);
  const ends = (at: number) => { const f = /^\s*EI(?=[\s%/[\]<>(){}]|$)/.exec(s.slice(at, at + 12)); return f ? at + f[0].length : -1; };
  /* a length given (PDF 2.0), or known from the size of a picture that is not packed */
  const len = num(/\/(?:L|Length)\s+(\d+)/);
  if (Number.isFinite(len)) { const e = ends(data + len); if (e >= 0) return e; }
  if (!/\/(?:F|Filter)(?![A-Za-z])/.test(head)) {
    const w = num(/\/(?:W|Width)\s+(\d+)/), h = num(/\/(?:H|Height)\s+(\d+)/), mask = /\/(?:IM|ImageMask)\s+true/.test(head);
    const bits = mask ? 1 : num(/\/(?:BPC|BitsPerComponent)\s+(\d+)/), ch = mask ? 1 : CHANNELS[/\/(?:CS|ColorSpace)\s*\[?\s*\/(\w+)/.exec(head)?.[1] ?? ''];
    const size = h * Math.ceil((w * bits * ch) / 8);
    if (Number.isFinite(size)) { const e = ends(data + size); if (e >= 0) return e; }
  }
  /* else the first EI followed by what reads as page content, not by more of the picture's bytes */
  ei.lastIndex = Math.max(from, data - 1);
  let first = -1;
  for (let f = ei.exec(s); f; f = ei.exec(s)) {
    const at = f.index + 3; if (first < 0) first = at;
    if (/^[\t\n\f\r\x20-\x7e]*$/.test(s.slice(at, at + 24)) && follows(s.slice(at, at + 200))) return at;
  }
  return first < 0 ? s.length : first;
}
/** Whether text can be page content from its start: numbers, names, strings, then an operator PDF has. */
export const OPS = new Set("b B b* B* BDC BI BMC BT BX c cm CS cs d d0 d1 Do DP EI EMC ET EX f F f* G g gs h i j J K k l M m MP n q Q re RG rg ri s S SC sc SCN scn sh T* Tc Td TD Tf Tj TJ TL Tm Tr Ts Tw Tz v w W W* y ' \"".split(' '));
function follows(t: string): boolean {
  const m = /^(?:\s+|%[^\r\n]*|[+-]?(?:\d+\.?\d*|\.\d+)(?=[\s/[\]<>()%]|$)|\/[^\s/[\]<>(){}%]*|\((?:\\[\s\S]|[^\\()])*\)|<<|>>|<[0-9A-Fa-f\s]*>|[[\]])*/.exec(t)!, rest = t.slice(m[0].length);
  if (!rest) return true;
  const w = /^[A-Za-z'"*0-9]+/.exec(rest)?.[0] ?? '';
  return OPS.has(w) || (w.length === rest.length && t.length >= 200);
}
