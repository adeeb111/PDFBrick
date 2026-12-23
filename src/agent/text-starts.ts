// Where each piece of a PDF page's text starts, and whether it is drawn without ink (text render mode 3 or 7), for
// seen.ts: the page engine gives words and boxes, not how they are drawn.
import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRef, PDFStream, type PDFDocument, type PDFPage } from 'pdf-lib';
import { streamText, tokens, type M } from '../core/content';
import { displayMatrix } from '../draw/pdf';
import type { TextStart } from './seen';

const ONE: M = [1, 0, 0, 1, 0, 0];
const mul = (a: M, b: M): M => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
const inv = (m: M): M => { const d = m[0] * m[3] - m[1] * m[2]; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; };
/** How deep reused drawings inside one another are followed, and the most pieces kept. */
const DEEP = 12, MOST = 50_000;

/** The starts of the page's texts, in points from the top left of the page as shown. */
export function textStarts(doc: PDFDocument, page: PDFPage): TextStart[] {
  const out: TextStart[] = [], shown = inv(displayMatrix(page));
  const dict = (o: unknown): PDFDict | undefined => { const v = o instanceof PDFRef ? doc.context.lookup(o) : o; return v instanceof PDFDict ? v : undefined; };
  const run = (src: string, res: PDFDict | undefined, ctm0: M, mode0: number, deep: number) => {
    let ctm = ctm0, mode = mode0, tm = ONE, line = ONE, lead = 0, name = '';
    const stack: { ctm: M; mode: number; lead: number }[] = [], nums: number[] = [];
    const move = (x: number, y: number) => { line = mul([1, 0, 0, 1, x, y], line); tm = line; };
    const show = () => {
      const m = mul(mul(tm, ctm), shown), l = Math.hypot(m[0], m[1]);
      if (l && out.length < MOST) out.push({ x: m[4], y: m[5], dx: m[0] / l, dy: m[1] / l, none: mode === 3 || mode === 7 });
    };
    for (const tk of tokens(src)) {
      if (tk.t === 'num') { nums.push(tk.v); continue; }
      if (tk.t === 'name') { name = tk.v; continue; }
      if (tk.t === 'other') continue;
      const op = tk.v, a = nums.splice(0), last = name;
      name = '';
      if (op === 'q') stack.push({ ctm, mode, lead });
      else if (op === 'Q') { const s = stack.pop(); if (s) ({ ctm, mode, lead } = s); }
      else if (op === 'cm' && a.length >= 6) ctm = mul(a.slice(-6) as M, ctm);
      else if (op === 'BT') tm = line = ONE;
      else if (op === 'Tr' && a.length) mode = a[a.length - 1];
      else if (op === 'TL' && a.length) lead = a[a.length - 1];
      else if (op === 'Tm' && a.length >= 6) tm = line = a.slice(-6) as M;
      else if ((op === 'Td' || op === 'TD') && a.length >= 2) { if (op === 'TD') lead = -a[a.length - 1]; move(a[a.length - 2], a[a.length - 1]); }
      else if (op === 'T*') move(0, -lead);
      else if (op === 'Tj' || op === 'TJ') show();
      else if (op === "'" || op === '"') { move(0, -lead); show(); }
      else if (op === 'Do' && last && deep < DEEP) {
        const ref = dict(res?.get(PDFName.of('XObject')))?.get(PDFName.of(last)), x = ref instanceof PDFRef ? doc.context.lookup(ref) : ref;
        if (!(x instanceof PDFStream) || x.dict.get(PDFName.of('Subtype')) !== PDFName.of('Form')) continue;
        const arr = x.dict.lookup(PDFName.of('Matrix')), m = arr instanceof PDFArray ? arr.asArray().map(v => (v instanceof PDFNumber ? v.asNumber() : 0)) : [];
        run(streamText(doc, x), dict(x.dict.get(PDFName.of('Resources'))) ?? res, m.length === 6 ? mul(m as M, ctm) : ctm, mode, deep + 1);
      }
    }
  };
  run(streamText(doc, page.node.get(PDFName.of('Contents'))), page.node.Resources(), ONE, 0, 0);
  return out;
}
