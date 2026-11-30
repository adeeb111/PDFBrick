import type { ToolContext } from '../types';

const isTauri = () => '__TAURI_INTERNALS__' in window;

/** Converts with Microsoft Office or LibreOffice already on the PC (both run offline). */
export async function convertWithOffice(name: string, bytes: Uint8Array): Promise<Uint8Array> {
  if (!isTauri()) throw new Error('Office files are converted by the desktop app, using Microsoft Office or LibreOffice on your PC.');
  const { invoke } = await import('@tauri-apps/api/core');
  try { return new Uint8Array(await invoke<ArrayBuffer>('office_to_pdf', { name, bytes: Array.from(bytes) })); }
  catch (e) { throw new Error(`${name} was not converted: ${String(e)}. Microsoft Office or LibreOffice must be installed.`); }
}

export async function run(ctx: ToolContext, accept = '.doc,.docx,.rtf,.odt,.txt,.ppt,.pptx,.pps,.ppsx,.odp,.xls,.xlsx,.xlsm,.ods,.csv') {
  // the conversion uses the Office or LibreOffice installed on the PC: say so before any file is picked
  if (!('__TAURI_INTERNALS__' in window)) { ctx.toast('Converting Word, PowerPoint, Excel and web pages to PDF needs the PDFBrick desktop app, which uses the Office or LibreOffice on your PC.', 'bad'); return; }
  const files = await ctx.pickFiles(accept, true);
  if (!files.length) return;
  for (const f of files) {
    ctx.toast(`Converting ${f.name}…`);
    try { await ctx.openAsNew(f.name.replace(/\.[^.]+$/, '.pdf'), await convertWithOffice(f.name, f.bytes)); }
    catch (e) { ctx.toast((e as Error).message, 'bad'); }
  }
}
