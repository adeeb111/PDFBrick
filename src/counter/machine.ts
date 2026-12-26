// The print counter's hands: a customer's file as a PDF on A4 (or the shop's region's paper), and that PDF to a printer.
import { renderer } from '../app/state';
import { t } from '../i18n/i18n';
import type { Machine } from './desk';

/** How long a job may stay in the printer's queue before the counter says to look at the printer. */
const JOB_MS = 10 * 60_000;
export const machine: Machine = {
  async toPdf(name, bytes) {
    const { asPdf } = await import('../workflow/inputs'), r = await asPdf({ name, bytes });
    if (typeof r === 'string') return /\.(docx?|pptx?|xlsx?|odt|ods|odp|rtf|csv|png|jpe?g|webp|gif|bmp)$/i.test(name) ? 'damaged' : 'kind';
    try { const pages = await renderer.withDoc(r.bytes, async (_e, d) => d.pages.length); return pages ? { pdf: r.bytes, pages } : 'damaged'; }
    catch (e) { return /password/i.test(String((e as Error)?.message ?? e)) ? 'locked' : 'damaged'; }
  },
  async print(o, printer, tell) {
    const [{ layoutSheets }, { printSource, buildPrintPdf }, { printPdf, jobs }, { regionPaper }] = await Promise.all([import('../app/print-layout'), import('../print/build'), import('../print/native'), import('../office/paper')]);
    if (!printer) throw new Error(t('Choose a printer in Settings first.'));
    const sizes = await renderer.withDoc(o.pdf!, async (_e, d) => d.pages.map(p => ({ w: p.size.width, h: p.size.height }))), pages = sizes.map((_, i) => i), paper = regionPaper() === 'letter' ? 'letter' : 'a4';
    const opts = { which: 'all', range: '', subset: 'all', reverse: false, handling: 'scale', sizing: 'fit', scale: 100, paper, orient: 'auto', perSheet: 1, gray: !o.colour, marks: false, white: false } as const;
    const pdf = await buildPrintPdf(await printSource(o.pdf!, pages, true), layoutSheets(sizes, pages, opts), opts, { name: o.name }), job = `PDFBrick order ${o.no}.`;
    await printPdf(pdf, { printer, copies: o.copies, duplex: o.both ? 'long' : 'off', collate: true, gray: !o.colour, name: job });
    /* (handed to Windows; it is done when it has left the printer's queue, and stopped when it stays there) */
    for (const end = Date.now() + JOB_MS; ;) {
      const mine = await jobs(printer).then(l => l.find(j => j.mine && j.document.includes(job)), () => undefined); if (!mine) return;
      tell(mine.printed); if (/error|paper|offline|blocked|door|toner|jam/i.test(mine.status)) throw new Error(t('Look at the printer: {status}', { status: mine.status }));
      if (Date.now() > end) throw new Error(t('It is still in the printer\'s queue. Look at the printer.'));
      await new Promise(r => setTimeout(r, 1500));
    }
  },
};
