// The desktop app's own printing (Windows, and Linux through CUPS): the printers and what each can do, sending the
// print-ready PDF with the chosen settings, and the printer's queue. In the browser (and where the system does not offer
// it) these return nothing and the page prints through the system print window.
import { fromDesktop, isTauri } from '../app/native';
import { onLinux } from '../core/system';
import { t } from '../i18n/i18n';

export interface NativePaper { name: string; w: number; h: number } /* tenths of a millimetre */
export interface NativePrinter { name: string; isDefault: boolean; duplex: boolean; colour: boolean; collate: boolean; maxCopies: number; papers: NativePaper[]; jobs: number; /** Linux: it has not said yet what it can do */ unknown?: boolean; /** Linux: the edge it leaves unprinted, in tenths of a millimetre */ margin?: number; /** Linux: the paper it uses when it is told none */ usual?: NativePaper }
export interface NativeJob { id: number; document: string; status: string; pages: number; printed: number; mine: boolean; /** Linux: it left the queue a short while ago */ over?: boolean }
export interface NativeSettings { printer: string; copies: number; duplex: 'off' | 'long' | 'short'; collate: boolean; gray: boolean; name: string; /** Linux */ quality?: string }

const invoke = async <T>(cmd: string, args?: Record<string, unknown> | Uint8Array, opts?: { headers: Record<string, string> }) => {
  const { invoke: call } = await import('@tauri-apps/api/core');
  return call<T>(cmd, args, opts);
};

let why = '';
/** Why the Linux app lists no printer, in one sentence; empty elsewhere. */
export const noPrinter = () => why;

let cache: Promise<NativePrinter[] | null> | null = null;

/** The printers, or null where the app cannot print by itself (the browser, macOS). Read once a session;
 *  refresh asks again (a printer was just connected). */
export function printers(refresh = false): Promise<NativePrinter[] | null> {
  if (!isTauri()) return Promise.resolve(null);
  if (!cache || refresh) cache = invoke<NativePrinter[]>('list_printers').then(l => {
    /* (on Linux an empty list is asked for again next time: the printer may be set up by then) */
    if (onLinux()) { why = l.length ? '' : t('No printer is set up on this computer, so the system print window opens instead.'); if (!l.length) cache = null; }
    return l;
  }).catch(e => { /* (asked again next time) */
    cache = null;
    if (onLinux()) why = /not installed/.test(String(e)) ? t('The print system (CUPS) is not installed on this computer, so the system print window opens instead.') : t('The print system (CUPS) is not answering, so the system print window opens instead.');
    return null;
  });
  return cache;
}

/** A printer found on the network has not said what it can do: asked now, and kept in the list (Linux). */
export async function askPrinter(p: NativePrinter): Promise<NativePrinter> {
  const [now] = await invoke<NativePrinter[]>('list_printers', { only: p.name });
  return now ? Object.assign(p, now, { isDefault: p.isDefault }) : p;
}

export async function printPdf(bytes: Uint8Array, s: NativeSettings): Promise<string> {
  if (!onLinux()) return invoke<string>('print_pdf', bytes, { headers: { 'x-settings': encodeURIComponent(JSON.stringify(s)) } });
  let p = (await printers())?.find(x => x.name === s.printer);
  if (p?.unknown) p = await askPrinter(p);
  const plan = fitPaper(await sizesOf(bytes), p);
  if (plan.smaller.length) bytes = await shrink(bytes, plan);
  return fromDesktop(await invoke<string>('print_pdf', bytes, { headers: { 'x-settings': encodeURIComponent(JSON.stringify({ ...s, sheet: plan.sheet })) } }).catch(e => { throw new Error(fromDesktop(e)); }));
}

/** CUPS takes its paper from the job, not from the PDF, and one for the whole job: the printer's paper that every sheet
 *  fits on at its real size (tenths of a millimetre): the one of the largest sheet's size, else the one that is in the
 *  printer mostly, else the nearest. Only when a sheet is larger
 *  than any paper it has: the largest one, and which sheets are made smaller to fit inside its unprinted edge, and by how
 *  much. `other`: the paper's name when it is not the sheets' own size. */
export interface PaperPlan { sheet?: [number, number]; other: string; smaller: { i: number; k: number }[] }
export function fitPaper(sizes: { width: number; height: number }[], printer?: Pick<NativePrinter, 'papers' | 'margin' | 'usual'>): PaperPlan {
  const up = (a: number, b: number) => [Math.min(a, b), Math.max(a, b)] as [number, number], all = sizes.map(p => up(Math.round(p.width / 72 * 254), Math.round(p.height / 72 * 254)));
  if (!all.length) return { other: '', smaller: [] };
  const big: [number, number] = [Math.max(...all.map(s => s[0])), Math.max(...all.map(s => s[1]))], papers = (printer?.papers ?? []).map(p => ({ name: p.name, s: up(p.w, p.h) }));
  if (!papers.length) return { sheet: big, other: '', smaller: [] };
  /* (half a millimetre is how a size is rounded, not a larger sheet) */
  const near = 5, off = (s: [number, number]) => Math.max(Math.abs(s[0] - big[0]), Math.abs(s[1] - big[1]));
  const fits = (s: [number, number]) => s[0] >= big[0] - near && s[1] >= big[1] - near, usual = printer?.usual && { name: printer.usual.name, s: up(printer.usual.w, printer.usual.h) };
  const nearest = papers.filter(p => fits(p.s)).sort((a, b) => off(a.s) - off(b.s))[0], holds = nearest && off(nearest.s) > 20 && usual && fits(usual.s) ? usual : nearest;
  if (holds) return { sheet: holds.s, other: off(holds.s) > 20 ? holds.name : '', smaller: [] };
  const paper = papers.reduce((a, b) => (b.s[0] * b.s[1] > a.s[0] * a.s[1] ? b : a)), edge = Math.min(2 * (printer?.margin ?? 64), paper.s[0] / 2);
  const smaller = all.flatMap((s, i) => (s[0] <= paper.s[0] + near && s[1] <= paper.s[1] + near ? [] : [{ i, k: Math.min((paper.s[0] - edge) / s[0], (paper.s[1] - edge) / s[1]) }]));
  return { sheet: paper.s, other: paper.name, smaller };
}
async function shrink(bytes: Uint8Array, plan: PaperPlan) {
  const { PDFDocument } = await import('pdf-lib'), doc = await PDFDocument.load(bytes, { updateMetadata: false }), pages = doc.getPages();
  for (const { i, k } of plan.smaller) pages[i].scale(k, k);
  return doc.save();
}
/** A job's state in the queue, in the person's language (print.rs says it in English). */
const WORDS = () => [t('Waiting'), t('Printing'), t('Paused'), t('Cancelling'), t('Cancelled'), t('Error'), t('Paper jam'), t('Out of paper'), t('Door open'), t('Out of toner'), t('Printer offline'), t('Paper tray missing'), t('Remove the printed paper'), t('Waste toner full'), t('Connecting to the printer'), t('Blocked: the printer is stopped')];
export const queueWord = (status: string) => (onLinux() && WORDS() ? t(status) : status);

async function sizesOf(bytes: Uint8Array) {
  const [{ PDFDocument }, { shownSizeSafe }] = await Promise.all([import('pdf-lib'), import('../core/page-size')]);
  return (await PDFDocument.load(bytes, { updateMetadata: false })).getPages().map(p => { const { w, h } = shownSizeSafe(p); return { width: w, height: h }; });
}

export const jobs = (printer: string) => invoke<NativeJob[]>('list_jobs', { printer });
export const cancelJob = (printer: string, id: number) => invoke<void>('cancel_job', { printer, id });
