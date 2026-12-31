// Sharing a file from a phone: from its card in Files, from the viewer, and from Write, Slides and Sheets. The person
// picks what the other one gets (a PDF, pictures, the Word, PowerPoint or Excel file, only the words), then the phone's
// own share window opens. All of it is made on the phone.
import { controller, renderer } from '../app/state';
import { recovery } from '../core/recovery';
import { insist } from '../core/controller';
import { openedAs } from '../app/kept';
import { toast, esc, download } from '../app/dom';
import { sheet } from '../mobile/shell';
import { t, tn } from '../i18n/i18n';
import { pairReady } from '../pair/link';
import { edition } from '../core/edition';

export interface Shared {
  name: string; kind: string; key?: string; doc?: string;
  /** Opens a kept copy without leaving the screen it is on, for work that is not in its PDF yet. */
  open?: () => Promise<string | null>;
  /** The workbook open now, as an Excel file. */
  book?: () => Uint8Array;
}

/** Pictures are made of at most this many pages. */
const MAX_PICTURES = 30;
const WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', DECK = 'application/vnd.openxmlformats-officedocument.presentationml.presentation', BOOK = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const baseName = (n: string) => n.replace(/\.(pdf|docx?|pptx?|xlsx?|csv)$/i, '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim() || 'PDFBrick';
const file = (b: Uint8Array | Blob, name: string, type: string) => new File([b as BlobPart], name, { type });

const idOf = (f: Shared) => f.doc ?? (f.key ? openedAs(f.key) : undefined);
async function opened(f: Shared): Promise<string> {
  const id = idOf(f) ?? await f.open?.(); if (!id) throw new Error(t('Document is not loaded'));
  return id;
}
/** The file as a PDF with everything in it; null when the person decided against it. (One whose author limits what may be
 *  done with it is opened first, so those limits count and go with it.) */
export async function pdfOf(f: Shared): Promise<Uint8Array | null> {
  if (!idOf(f) && f.key) { const copy = await recovery.get(f.key); if (copy && !copy.drawings && !copy.redacted && !copy.book && !copy.rights) return copy.bytes; }
  return (await import('../app/sign')).shareBytes(await opened(f));
}
/** The words of a file, page by page. */
export async function textOf(f: Shared): Promise<string> {
  const pdf = await pdfOf(f), id = idOf(f); if (!pdf) return '';
  if (id) insist(id, 'copy');
  return renderer.withDoc(pdf, async (e, doc) => {
    const out: string[] = [];
    for (let i = 0; i < doc.pages.length; i++) out.push((await e.extractText(doc, [i]).toPromise()).replace(/\r\n?/g, '\n').trim());
    return out.filter(Boolean).join('\n\n');
  });
}
async function picturesOf(f: Shared): Promise<File[]> {
  const pdf = await pdfOf(f), id = idOf(f); if (!pdf) return [];
  if (id) insist(id, 'copy');
  return renderer.withDoc(pdf, async (e, doc) => {
    const n = doc.pages.length, out: File[] = []; if (n > MAX_PICTURES) throw new Error(t('Pictures can be made of up to {n} pages.', { n: MAX_PICTURES }));
    for (let i = 0; i < n; i++) {
      const px = await renderer.pixels(e, doc, i, Math.min(4, 1800 / Math.max(doc.pages[i].size.width, doc.pages[i].size.height)));
      const c = document.createElement('canvas'); c.width = px.width; c.height = px.height;
      c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0);
      const b = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', 0.88)); c.width = 0; if (!b) throw new Error(t('Pictures'));
      out.push(file(b, `${baseName(f.name)}${n > 1 ? ` ${i + 1}` : ''}.jpg`, 'image/jpeg'));
    }
    return out;
  });
}
/** A workbook that is not open, as an Excel file: worked out from its copy. */
async function bookOf(f: Shared): Promise<Uint8Array> {
  if (f.book) return f.book();
  const copy = f.key ? await recovery.get(f.key) : null; if (!copy?.book) throw new Error(t('Document is not loaded'));
  const [{ bookOfCopy }, { workbookFile }, { bookCalc }] = await Promise.all([import('../office/sheet-io'), import('../office/write-file'), import('../office/book-calc')]);
  const book = bookOfCopy(copy.book.sheets);
  if (copy.book.repack) await (await import('../office/shown-pictures')).readyPictures(copy.bytes);
  return workbookFile(book, bookCalc(() => book), copy.book.title, copy.book.repack ? copy.bytes : undefined);
}
/** A file in one of the forms it can be given in: xlsx, docx, pptx, pdf, pictures, text or md. */
export async function made(f: Shared, how: string): Promise<File[]> {
  const n = baseName(f.name);
  if (how === 'pictures') return picturesOf(f);
  if (how === 'text') { const x = await textOf(f); if (!x) throw new Error(t('No words were found in this file.')); return [file(new TextEncoder().encode(x), `${n}.txt`, 'text/plain')]; }
  if (how === 'md') {
    const { toMarkdowns, named } = await import('../formats/to-markdown'), kind = f.kind === 'xls' ? 'xlsx' : f.kind === 'doc' ? 'docx' : f.kind === 'ppt' ? 'pptx' : 'pdf', [src] = await made(f, kind); if (!src) return [];
    const [m] = await toMarkdowns([{ name: src.name, bytes: new Uint8Array(await src.arrayBuffer()) }]); if (!m.md) throw new Error(m.notes[0]);
    if (m.notes.length) toast(m.notes.join(' '));
    return [file(named([m])[0].bytes, `${n}.md`, 'text/markdown')];
  }
  if (how === 'xlsx') return [file(await bookOf(f), `${n}.xlsx`, BOOK)];
  if (how === 'docx' || how === 'pptx') { const { officeBytes } = await import('../office/saveas'); return [file(await officeBytes(await opened(f), how), `${n}.${how}`, how === 'docx' ? WORD : DECK)]; }
  const pdf = await pdfOf(f); return pdf ? [file(pdf, `${n}.pdf`, 'application/pdf')] : [];
}

const svg = (d: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const PAPER = '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/>';
/** What the other person gets; then the phone's own share window. */
export function shareFile(f: Shared) {
  const c = (k: string, ic: string, l: string, hint: string) => `<button class="mb-row press" data-k="${k}">${svg(ic)}<span><b>${esc(l)}</b><small>${esc(hint)}</small></span></button>`;
  const pdf = c('pdf', PAPER, t('PDF'), t('Looks the same everywhere')), pictures = c('pictures', '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><path d="m4 18 5-5 3 3 4-5 5 6"/>', t('Pictures'), t('Each page as a photo, for chats')), text = c('text', '<path d="M4 6h16M4 11h16M4 16h10"/>', t('Only the words'), t('A plain text file')), md = c('md', '<path d="M3 6h18v12H3z"/><path d="M6 15V9l2.5 3L11 9v6M16 9v6M14 13l2 2 2-2"/>', t('Markdown'), t('Text for AI tools, with its headings and tables'));
  const own = f.kind === 'doc' ? c('docx', PAPER, t('Word file'), t('They can change it')) : f.kind === 'ppt' ? c('pptx', PAPER, t('PowerPoint file'), t('They can change it')) : '';
  sheet(t('Share {name}', { name: baseName(f.name) }), `<div class="mb-shares">${f.kind === 'xls' ? c('xlsx', PAPER, t('Excel file'), t('They can change it')) + md : pdf + own + pictures + text + md}${pairReady() && !edition.leftOut.has('share:pc') ? c('pc', '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4"/>', t('To my PC'), t('Straight there, with a QR code')) : ''}</div>`, (s, close) => {
    const box = s.querySelector<HTMLElement>('.mb-shares')!; let ready: File[] = [], busy = false;
    const send = async () => {
      if (!navigator.canShare?.({ files: ready })) { for (const x of ready) download(x.name, new Uint8Array(await x.arrayBuffer()), x.type); close(); return; }
      try { await navigator.share({ files: ready }); close(); }
      catch (e) {
        const name = (e as Error).name;
        if (name === 'AbortError') close();
        /* (Safari opens its share window only soon after a tap: a file that took longer to make asks for one more) */
        else if (name === 'NotAllowedError' && s.isConnected) box.innerHTML = `<p class="mb-note">${esc(ready.length > 1 ? tn(ready.length, '{n} picture is ready.', '{n} pictures are ready.') : t('{name} is ready.', { name: ready[0].name }))}</p><button class="mb-sharego press" data-k="go">${esc(t('Share'))}</button>`;
        else { close(); toast(t('Could not share: {reason}', { reason: (e as Error).message }), 'bad'); }
      }
    };
    s.addEventListener('click', async e => {
      const k = (e.target as Element).closest<HTMLElement>('[data-k]')?.dataset.k; if (!k || busy) return;
      if (k === 'go') { await send(); return; }
      if (k === 'pc') { close(); await (await import('../pair/phone')).toPc(() => made(f, f.kind === 'doc' ? 'docx' : f.kind === 'ppt' ? 'pptx' : f.kind === 'xls' ? 'xlsx' : 'pdf')); return; }
      busy = true; box.innerHTML = `<p class="mb-shwait" role="status"><i></i>${esc(t('Getting it ready…'))}</p>`;
      try { ready = await made(f, k); busy = false; if (!s.isConnected) return; if (ready.length) await send(); else close(); }
      catch (err) { close(); toast(t('Could not share: {reason}', { reason: (err as Error).message }), 'bad'); }
    });
  });
}

/** The words of a file onto the clipboard. (Safari takes them only when they are promised within the tap.) */
export async function copyWords(f: Shared) {
  let none = false;
  const words = textOf(f).then(x => { if (!x) { none = true; throw new Error('none'); } return x; });
  try {
    if (typeof ClipboardItem === 'function' && navigator.clipboard.write) await navigator.clipboard.write([new ClipboardItem({ 'text/plain': words.then(x => new Blob([x], { type: 'text/plain' })) })]);
    else await navigator.clipboard.writeText(await words);
    toast(t('Copied.'));
  } catch { await words.catch(() => {}); toast(none ? t('No words were found in this file.') : t('The text could not be copied.'), 'bad'); }
}
/** For Write and Slides: the document open now. */
export const shareOpen = (id: string, kind: string) => shareFile({ name: controller.get(id).name, kind, doc: id });
