// The print counter's hands: a customer's file as a PDF on A4 (or the shop's region's paper), and that PDF to a printer.
import { renderer } from '../app/state';
import { onLinux } from '../core/system';
import { t } from '../i18n/i18n';
import type { Machine } from './desk';

/** How long a job may stay in the printer's queue before the counter says to look at the printer. */
const JOB_MS = 10 * 60_000;
/** Waits until the job with this name is known to be printed; throws what the shop has to look at when it is not.
 *  Windows: printed when it has left the printer's queue. Linux: when CUPS says so, as one that was cancelled leaves the
 *  queue too. A queue that cannot be read says nothing: it is asked again. */
export async function printed(printer: string, job: string, tell: (n: number) => void, every = 1500, most = JOB_MS): Promise<void> {
  const { jobs, queueWord } = await import('../print/native');
  for (const end = Date.now() + most; ;) {
    const list = await jobs(printer).catch(() => null), mine = list?.find(j => j.mine && j.document.includes(job));
    if (list && !mine) { if (!onLinux()) return; throw new Error(t('The printer\'s queue no longer shows this job. Look at the printer.')); }
    if (mine) {
      tell(mine.printed); if (mine.over && mine.status === 'Printed') return;
      if (/cancel|error|paper|offline|blocked|door|toner|jam/i.test(mine.status)) throw new Error(t('Look at the printer: {status}', { status: queueWord(mine.status) }));
    }
    if (Date.now() > end) throw new Error(mine ? t('It is still in the printer\'s queue. Look at the printer.') : t('The printer\'s queue cannot be read, so it is not known whether this was printed. Look at the printer.'));
    await new Promise(r => setTimeout(r, every));
  }
}
export const machine: Machine = {
  async toPdf(name, bytes) {
    const { asPdf } = await import('../workflow/inputs'), r = await asPdf({ name, bytes });
    if (typeof r !== 'string' && await (await import('../core/pdf-rights')).refusedOf(r.bytes, 'print')) return 'locked';
    if (typeof r === 'string') return /\.(docx?|pptx?|xlsx?|odt|ods|odp|rtf|csv|png|jpe?g|webp|gif|bmp)$/i.test(name) ? 'damaged' : 'kind';
    try { const pages = await renderer.withDoc(r.bytes, async (_e, d) => d.pages.length); return pages ? { pdf: r.bytes, pages } : 'damaged'; }
    catch (e) { return /password/i.test(String((e as Error)?.message ?? e)) ? 'locked' : 'damaged'; }
  },
  async print(o, printer, tell) {
    const [{ layoutSheets }, { printSource, buildPrintPdf }, { printPdf }, { regionPaper }] = await Promise.all([import('../app/print-layout'), import('../print/build'), import('../print/native'), import('../office/paper')]);
    if (!printer) throw new Error(t('Choose a printer in Settings first.'));
    const sizes = await renderer.withDoc(o.pdf!, async (_e, d) => d.pages.map(p => ({ w: p.size.width, h: p.size.height }))), pages = sizes.map((_, i) => i), paper = regionPaper() === 'letter' ? 'letter' : 'a4';
    const opts = { which: 'all', range: '', subset: 'all', reverse: false, handling: 'scale', sizing: 'fit', scale: 100, paper, orient: 'auto', perSheet: 1, gray: !o.colour, marks: false, white: false } as const;
    const pdf = await buildPrintPdf(await printSource(o.pdf!, pages, true), layoutSheets(sizes, pages, opts), opts, { name: o.name }), /* (a name of its own each time: one that failed, or was printed before, is still in the list) */ job = `PDFBrick order ${o.no}. ${Date.now().toString(36)}`;
    await printPdf(pdf, { printer, copies: o.copies, duplex: o.both ? 'long' : 'off', collate: true, gray: !o.colour, name: job });
    await printed(printer, job, tell);
  },
};
