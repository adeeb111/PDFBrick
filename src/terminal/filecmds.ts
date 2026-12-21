// A file's text and facts, as Terminal commands: `text` (a file's text page by page, Word, Excel and PowerPoint too, a
// scan said to be one) and the facts `info` gives of a PDF (pages, sizes, locked, signed, form fields, links,
// attachments, words, scans). The text is read by the reader Ask's index uses (search/folders), so a page reads the
// same here, in Ask and for an AI agent. Nothing here writes a file.
import { ShError, type AppCmd, type Shell } from './sh';

type Def = (name: string, usage: string, help: string, cmd: AppCmd, window?: boolean) => void;
const ext = (p: string) => (/\.([a-z0-9]+)$/i.exec(p)?.[1] ?? '').toLowerCase();
const base = (p: string) => p.split(/[\\/]/).pop() ?? p;

/** "2-5", "1,3,7-9" as page numbers (1-based), within the file's pages. */
export function pagesOf(spec: unknown, total: number): number[] {
  const all = Array.from({ length: total }, (_, i) => i + 1);
  if (spec === undefined || spec === null || spec === '') return all;
  const out = new Set<number>();
  for (const part of String(spec).split(',')) {
    const m = /^\s*(\d+)\s*(?:-\s*(\d+)?\s*)?$/.exec(part);
    if (!m) throw new ShError(`pages: "${part.trim()}" is not a page or a range such as 2-5`);
    const a = +m[1], b = m[2] ? +m[2] : part.includes('-') ? total : a;
    for (let p = Math.max(1, a); p <= Math.min(total, b); p++) out.add(p);
  }
  return [...out].sort((x, y) => x - y);
}
/** A file's text, page by page: a PDF by the index's reader (its lines kept), any other file as the index reads it. */
export async function textFrom(path: string, bytes: Uint8Array): Promise<{ pages: { page: number; text: string }[]; total: number; pdf: boolean }> {
  const F = await import('../search/folders');
  if (ext(path) === 'pdf') {
    const units = await F.pdfUnits(`terminal:${path}`, bytes), total = units.pages ?? units.length;
    const by = new Map(units.filter(u => u.page).map(u => [u.page!, u.text]));
    return { pages: Array.from({ length: total }, (_, i) => ({ page: i + 1, text: by.get(i + 1) ?? '' })), total, pdf: true };
  }
  const units = await F.unitsOf(path, bytes, 20_000);
  return { pages: units.map((u, i) => ({ page: u.page ?? i + 1, text: `${u.where && !/^page \d+$/i.test(u.where) ? `## ${u.where}\n` : ''}${u.text}` })), total: units.length, pdf: false };
}
/** A line of a page that looks like a table row (cells two spaces or a tab apart) as a Markdown row. */
const rowOf = (l: string) => { const cells = l.trim().split(/\s{2,}|\t/); return cells.length >= 3 ? `| ${cells.join(' | ')} |` : l; };

export interface PdfFacts { file: string; bytes: number; pages: number; sizes: string[]; title?: string; author?: string; subject?: string; created?: string; modified?: string; encrypted: boolean; signed: boolean; fields: { name: string; type: string; value?: string }[]; links: number; attachments: number; words?: number; scans: number[] }
/** A PDF's facts, from its bytes: `info`, and Ask's facts of a named file (Host.fileFacts). */
export async function pdfFacts(file: string, bytes: Uint8Array): Promise<{ text: string; data: PdfFacts }> {
  const { PDFDocument, PDFName, PDFDict, PDFArray } = await import('pdf-lib');
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const encrypted = doc.isEncrypted, pages = doc.getPageCount();
  const inch = (n: number) => Math.round(n / 72 * 100) / 100;
  const sizes = [...new Set(doc.getPages().map(p => { const { width, height } = p.getSize(); return `${inch(width)} × ${inch(height)} in`; }))];
  let links = 0;
  for (const p of doc.getPages()) { const an = p.node.lookup(PDFName.of('Annots')); if (an instanceof PDFArray) for (let i = 0; i < an.size(); i++) { const d = an.lookup(i); if (d instanceof PDFDict && d.lookup(PDFName.of('Subtype'))?.toString() === '/Link') links++; } }
  let fields: { name: string; type: string; value?: string }[] = [], signed = false;
  try {
    fields = doc.getForm().getFields().map(f => {
      const type = f.constructor.name.replace(/^PDF/, '').toLowerCase();
      if (type === 'signature') { const v = f.acroField.dict.lookup(PDFName.of('V')); if (v) signed = true; }
      const g = f as unknown as { getText?: () => string | undefined; isChecked?: () => boolean; getSelected?: () => string[] };
      const value = g.getText?.() ?? (g.isChecked ? String(g.isChecked()) : g.getSelected?.().join(', '));
      return { name: f.getName(), type, ...(value ? { value } : {}) };
    });
  } catch { /* no form */ }
  const names = doc.catalog.lookup(PDFName.of('Names')), ef = names instanceof PDFDict ? names.lookup(PDFName.of('EmbeddedFiles')) : undefined;
  const attachments = ef instanceof PDFDict ? ((ef.lookup(PDFName.of('Names')) as { size(): number } | undefined)?.size() ?? 0) / 2 : 0;
  const t = await textFrom(file, bytes).catch(() => null), scans = t ? t.pages.filter(p => !p.text.trim()).map(p => p.page) : [];
  const words = t ? t.pages.reduce((n, p) => n + (p.text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)?.length ?? 0), 0) : undefined;
  const day = (d?: Date) => (d ? d.toISOString().slice(0, 10) : undefined);
  const data: PdfFacts = { file, bytes: bytes.length, pages, sizes, title: doc.getTitle() || undefined, author: doc.getAuthor() || undefined, subject: doc.getSubject() || undefined, created: day(doc.getCreationDate()), modified: day(doc.getModificationDate()), encrypted, signed, fields, links, attachments, ...(words !== undefined ? { words } : {}), scans };
  const text = [`${base(file)}: ${pages} page${pages === 1 ? '' : 's'}, ${(bytes.length / 1024).toFixed(0)} KB, ${sizes.join('; ')}.`, data.title ? `Title: ${data.title}.` : '', data.author ? `Author: ${data.author}.` : '', encrypted ? 'Locked (encrypted).' : '', signed ? 'Signed.' : 'Not signed.', fields.length ? `A form with ${fields.length} field${fields.length === 1 ? '' : 's'}.` : '', links ? `${links} link${links === 1 ? '' : 's'}.` : '', attachments ? `${attachments} attachment${attachments === 1 ? '' : 's'}.` : '', words !== undefined ? `${words} words.` : '', scans.length ? `No text on page${scans.length === 1 ? '' : 's'} ${scans.join(', ')} (scans: ocr makes them searchable).` : ''].filter(Boolean).join(' ');
  return { text, data };
}

/** A file's own bytes in the Terminal: an open file (/files) or one in a folder (/mnt). */
export async function bytesAt(sh: Shell, word: string): Promise<{ path: string; bytes: Uint8Array }> {
  const p = sh.path(word);
  const b = await (sh.fs as { bytes?(p: string): Promise<Uint8Array | null> }).bytes?.(p);
  if (!b) throw new ShError(`${word}: no such file${sh.places ? ' in the agents\' folders (ls /mnt lists them)' : ' (an open file in /files, or one in a mounted folder in /mnt)'}`);
  return { path: p, bytes: b };
}

/** Two files' differences in words: each page's lines that are only in one of them. */
export function diffPages(a: string[], b: string[]): { page: number; gone: string[]; added: string[] }[] {
  const out: { page: number; gone: string[]; added: string[] }[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const la = (a[i] ?? '').split('\n').map(x => x.trim()).filter(Boolean), lb = (b[i] ?? '').split('\n').map(x => x.trim()).filter(Boolean);
    const sa = new Set(la), sb = new Set(lb), gone = la.filter(x => !sb.has(x)), added = lb.filter(x => !sa.has(x));
    if (gone.length || added.length) out.push({ page: i + 1, gone, added });
  }
  return out;
}

const MAX = 200_000;
export function registerFileCommands(def: Def) {
  def('compare', 'compare OLD NEW [--json]', 'What differs between two files\' text, page by page: lines only in the first (-) and only in the second (+); the exit code is 1 when they differ (--json: same, pages with gone and added).', async (a, io, sh) => {
    const json = a.includes('--json'), w = a.filter(x => x !== '--json');
    if (w.length !== 2) throw new ShError('name two files, for example compare /mnt/Docs/v1.pdf /mnt/Docs/v2.pdf');
    const [f, g] = await Promise.all(w.map(x => bytesAt(sh, x)));
    const [x, y] = await Promise.all([textFrom(f.path, f.bytes), textFrom(g.path, g.bytes)]);
    const pages = diffPages(x.pages.map(p => p.text), y.pages.map(p => p.text)), same = !pages.length && x.total === y.total;
    if (json) { io.out(JSON.stringify({ first: f.path, second: g.path, same, pagesFirst: x.total, pagesSecond: y.total, pages }) + '\n'); return same ? 0 : 1; }
    io.out(`${x.total !== y.total ? `Pages: ${x.total} and ${y.total}.\n` : ''}${pages.length ? pages.slice(0, 50).map(p => `Page ${p.page}:${p.gone.map(l => `\n  - ${l}`).join('')}${p.added.map(l => `\n  + ${l}`).join('')}`).join('\n') : `No differences in their text (${x.total} and ${y.total} pages).`}\n`);
    return same ? 0 : 1;
  });
  def('text', 'text FILE [--pages 2-5] [--from N] [--max N] [--json]', 'A file\'s text page by page (PDF, Word, Excel, PowerPoint, text), lines kept, table rows as Markdown rows; a page with no text is said to be a scan (--json: the text with the pages read, the scans and where to go on).', async (a, io, sh) => {
    const json = a.includes('--json'), words: string[] = [], opt = new Map<string, string>();
    for (let i = 0; i < a.length; i++) { const m = /^--(pages|from|max)(?:=(.*))?$/.exec(a[i]); if (m) opt.set(m[1], m[2] ?? a[++i] ?? ''); else if (a[i] !== '--json') words.push(a[i]); }
    if (words.length !== 1) throw new ShError('name one file, for example text /mnt/Docs/report.pdf --pages 2-3');
    const f = await bytesAt(sh, words[0]), got = await textFrom(f.path, f.bytes), want = pagesOf(opt.get('pages'), got.total);
    const scans: number[] = [], parts: string[] = [];
    for (const p of want) {
      const t = got.pages[p - 1]?.text ?? '';
      if (!t.trim()) { if (got.pdf) scans.push(p); parts.push(`--- Page ${p} ---\n[no text on this page: it is a scan or a picture; ocr makes it searchable]`); continue; }
      parts.push(`--- Page ${p} ---\n${t.split('\n').map(rowOf).join('\n')}`);
    }
    const all = parts.join('\n\n'), from = Math.max(0, Number(opt.get('from')) || 0), max = Math.min(MAX, Math.max(1000, Number(opt.get('max')) || MAX));
    const shown = all.slice(from, from + max), more = from + max < all.length;
    const text = `${base(f.path)}, ${got.total} page${got.total === 1 ? '' : 's'}${want.length < got.total ? `, pages ${opt.get('pages')}` : ''}:\n\n${shown}${more ? `\n\n[… more: again with --from ${from + max}]` : ''}`;
    io.out(json ? JSON.stringify({ file: f.path, pages: got.total, read: want, scans, more, ...(more ? { next: from + max } : {}), text }) + '\n' : text + '\n');
    return 0;
  });
}
