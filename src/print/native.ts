// The Windows app's own printing: the printers and what each can do, sending the print-ready PDF with the chosen
// settings, and the printer's queue. In the browser (and where Windows does not offer it) these return nothing and the
// page prints through the system print window.
import { isTauri } from '../app/native';

export interface NativePaper { name: string; w: number; h: number } /* tenths of a millimetre */
export interface NativePrinter { name: string; isDefault: boolean; duplex: boolean; colour: boolean; collate: boolean; maxCopies: number; papers: NativePaper[]; jobs: number }
export interface NativeJob { id: number; document: string; status: string; pages: number; printed: number; mine: boolean }
export interface NativeSettings { printer: string; copies: number; duplex: 'off' | 'long' | 'short'; collate: boolean; gray: boolean; name: string }

const invoke = async <T>(cmd: string, args?: Record<string, unknown> | Uint8Array, opts?: { headers: Record<string, string> }) => {
  const { invoke: call } = await import('@tauri-apps/api/core');
  return call<T>(cmd, args, opts);
};

let cache: Promise<NativePrinter[] | null> | null = null;

/** The printers, or null where the app cannot print by itself (the browser, or not Windows). Read once a session;
 *  refresh asks again (a printer was just connected). */
export function printers(refresh = false): Promise<NativePrinter[] | null> {
  if (!isTauri()) return Promise.resolve(null);
  if (!cache || refresh) cache = invoke<NativePrinter[]>('list_printers').catch(() => null);
  return cache;
}

export async function printPdf(bytes: Uint8Array, s: NativeSettings): Promise<string> {
  return invoke<string>('print_pdf', bytes, { headers: { 'x-settings': encodeURIComponent(JSON.stringify(s)) } });
}

export const jobs = (printer: string) => invoke<NativeJob[]>('list_jobs', { printer });
export const cancelJob = (printer: string, id: number) => invoke<void>('cancel_job', { printer, id });

/** A printer's paper in points, with its name. Windows gives tenths of a millimetre. */
export const paperPts = (p: NativePaper) => ({ name: p.name, w: (p.w / 254) * 72, h: (p.h / 254) * 72 });
