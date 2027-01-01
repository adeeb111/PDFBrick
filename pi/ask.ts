// A piece of work for the program this page stands in, with nothing shown: a Word, Excel or PowerPoint file made into a
// PDF. It is asked for with the event pdfbrick-do ({ id, name, bytes }) and answered, always, with pdfbrick-done:
// { id, name, bytes, note } or { id, why }. One at a time, in the order asked.
import { OWN } from '../src/office/own-pdf';

/** A file this large, or one that takes longer, is given up on: the page is small and others may be waiting. */
const LARGEST = 40 * 1048576, LONGEST = 120_000;
export interface Ask { id: string; name: string; bytes: ArrayBuffer }
export type Done = { id: string; name: string; bytes: ArrayBuffer; note: string } | { id: string; why: string };
/** .doc and .xls are read as today's kinds first; .ppt is not in this version. */
export const makes = (name: string) => OWN.test(name) || /\.(doc|xls)$/i.test(name);

async function pdf(a: Ask): Promise<Done> {
  if (!makes(a.name)) return { id: a.id, why: 'This PDFBrick makes a PDF from Word, Excel, PowerPoint and CSV files.' };
  if (a.bytes.byteLength > LARGEST) return { id: a.id, why: 'The file is over 40 MB.' };
  const { ownPdf } = await import('../src/office/own-pdf'), { isOld, fromOld, leftWords } = await import('../src/office/old-office');
  let name = a.name, bytes: Uint8Array = new Uint8Array(a.bytes), left = '';
  if (isOld(name, bytes)) { const n = await fromOld(name, bytes); if (n.left.length) left = `Left out: ${leftWords(n.left)}.`; name = n.name; bytes = n.bytes; }
  /* the note is only what the PDF leaves out */
  const r = await ownPdf(name, bytes);
  return { id: a.id, name: a.name.replace(/\.[^.]+$/, '.pdf'), bytes: r.bytes.slice().buffer as ArrayBuffer, note: [left, ...r.notes].filter(Boolean).join(' ') };
}
let line: Promise<unknown> = Promise.resolve();
/** Only where the page stands in another one: that is who asks. */
export function doesWork(answer = (d: Done) => { dispatchEvent(new CustomEvent('pdfbrick-done', { detail: d })); }, longest = LONGEST) {
  addEventListener('pdfbrick-do', e => {
    const a = (e as CustomEvent<Ask>).detail;
    /* said at once, so whoever asks knows that this version can */
    e.preventDefault();
    line = line.then(async () => {
      let t = 0; const late = new Promise<Done>(ok => { t = window.setTimeout(() => ok({ id: a.id, why: 'It took too long.' }), longest); });
      answer(await Promise.race([pdf(a).catch((x: unknown) => ({ id: a.id, why: String((x as Error)?.message ?? x).slice(0, 300) })), late]));
      clearTimeout(t);
    });
  });
}
