// The desktop app's own printing (Windows, and Linux through CUPS): the printers and what each can do, sending the
// print-ready PDF with the chosen settings, and the printer's queue. In the browser (and where the system does not offer
// it) these return nothing and the page prints through the system print window.
import { isTauri } from '../app/native';
import { onLinux } from '../core/system';
import { t } from '../i18n/i18n';

export interface NativePaper { name: string; w: number; h: number } /* tenths of a millimetre */
export interface NativePrinter { name: string; isDefault: boolean; duplex: boolean; colour: boolean; collate: boolean; maxCopies: number; papers: NativePaper[]; jobs: number }
export interface NativeJob { id: number; document: string; status: string; pages: number; printed: number; mine: boolean }
export interface NativeSettings { printer: string; copies: number; duplex: 'off' | 'long' | 'short'; collate: boolean; gray: boolean; name: string }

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

export async function printPdf(bytes: Uint8Array, s: NativeSettings): Promise<string> {
  const all = onLinux() ? { ...s, ...paperOf(await sizesOf(bytes)) } : s;
  return invoke<string>('print_pdf', bytes, { headers: { 'x-settings': encodeURIComponent(JSON.stringify(all)) } });
}

/** CUPS takes its paper from the job, not from the PDF: the largest sheet's size (tenths of a millimetre), and whether
 *  the sheets differ. */
export function paperOf(sizes: { width: number; height: number }[]): { sheet?: [number, number]; mixed: boolean } {
  const all = sizes.map(p => [Math.min(p.width, p.height), Math.max(p.width, p.height)].map(v => Math.round(v / 72 * 254)) as [number, number]);
  const big = all.reduce<[number, number] | undefined>((a, b) => (a && a[0] * a[1] >= b[0] * b[1] ? a : b), undefined);
  return { sheet: big, mixed: !!big && all.some(p => Math.abs(p[0] - big[0]) > 10 || Math.abs(p[1] - big[1]) > 10) };
}
async function sizesOf(bytes: Uint8Array) {
  const [{ PDFDocument }, { shownSizeSafe }] = await Promise.all([import('pdf-lib'), import('../core/page-size')]);
  return (await PDFDocument.load(bytes, { updateMetadata: false })).getPages().map(p => { const { w, h } = shownSizeSafe(p); return { width: w, height: h }; });
}

export const jobs = (printer: string) => invoke<NativeJob[]>('list_jobs', { printer });
export const cancelJob = (printer: string, id: number) => invoke<void>('cancel_job', { printer, id });
