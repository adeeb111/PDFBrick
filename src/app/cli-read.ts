// pdfbrick read FILE… (used by pdfbrick mcp's read_text and search_files): a file's words, a page at a time with the
// page's number, or the places that hold some words. Only reads; nothing is kept.
import { renderer } from './state';

type File = { name: string; bytes: Uint8Array };
export interface Want { pages: string; find: string; /** letters in one answer */ most: number; /** seconds to go on taking files */ seconds: number }
/** The settings as typed. */
export function readWant(flags: string[]): Want {
  const o: Want = { pages: '', find: '', most: 60_000, seconds: 600 };
  for (let i = 0; i < flags.length; i++) {
    const m = /^--([a-z]+)(?:=([\s\S]*))?$/.exec(flags[i]); if (!m) throw new Error(`${flags[i]}: pdfbrick read takes --pages, --find and --json`);
    const k = m[1]; if (k === 'json') continue;
    if (!['pages', 'find', 'most', 'seconds'].includes(k)) throw new Error(`--${k}: pdfbrick read takes --pages, --find and --json`);
    const v = m[2] ?? flags[++i] ?? '';
    if (k === 'pages' || k === 'find') o[k] = v.trim();
    else { const n = Number(v); if (!Number.isInteger(n) || n < 1) throw new Error(`--${k} takes a whole number`); if (k === 'most') o.most = n; else o.seconds = n; }
  }
  return o;
}

export interface Read { file: string; /** pages in the file */ pages: number; /** the pages this holds, from 1 */ read: number[]; /** pages asked for with no text on them */ noText: number[]; /** the page to go on from; none: all that was asked for is here */ next?: number; /** the page that was cut because it is longer than one answer */ cut?: number; text: string }
/** Pages of a PDF as Markdown, each after a line with its number, up to `most` letters: whole pages, and where to go on. */
export async function readPages(f: File, want: Want): Promise<Read> {
  const [{ extract }, { toMarkdown }, { parsePages }, { PDFDocument }] = await Promise.all([import('../rebuild/extract'), import('../rebuild/markdown'), import('./form'), import('pdf-lib')]);
  const total = (await PDFDocument.load(f.bytes, { updateMetadata: false })).getPageCount();
  const asked = want.pages ? [...new Set(parsePages(want.pages, total))] : Array.from({ length: total }, (_, i) => i);
  const out: Read = { file: f.name, pages: total, read: [], noText: [], text: '' };
  /* read some pages at a time, so page 1 of a long file does not wait for all of it */
  const step = 20;
  for (let at = 0; at < asked.length; at += step) {
    const only = asked.slice(at, at + step), d = await extract(renderer, f.bytes, { pictures: false, pageImages: false, only });
    for (const [k, i] of only.entries()) {
      const md = toMarkdown({ pages: [d.pages[k]], bodySize: d.bodySize }).trim();
      let part = `${out.text ? '\n\n' : ''}[Page ${i + 1} of ${total}]\n\n${md || '(no text on this page)'}`;
      if (out.text.length + part.length > want.most) {
        if (out.text) { out.next = i + 1; return out; }
        part = `${part.slice(0, want.most)}\n[… the rest of page ${i + 1} was left out]`; out.cut = i + 1;
      }
      out.text += part; out.read.push(i + 1); if (!md) out.noText.push(i + 1);
    }
  }
  return out;
}

export interface Hit { page?: number; where: string; text: string }
/** The places in one file that hold the words, one a page (or sheet, slide), each with the words around it. */
export async function findWords(f: File, words: string, most = 200): Promise<{ hits: Hit[]; more: number; noText: boolean }> {
  const { wordsOfBytes, findIn } = await import('../search/folders');
  const units = (await wordsOfBytes(f.name, f.bytes)).filter(u => u.where !== 'File name' && u.where !== 'Note'), hits: Hit[] = [];
  let more = 0;
  for (const u of units) {
    const h = findIn([{ name: '', units: [u] }], words, false, false)[0]?.hits[0];
    if (!h) continue;
    if (hits.length >= most) { more++; continue; }
    const from = Math.max(0, h.at - 90), to = Math.min(h.u.text.length, h.at + h.len + 90);
    hits.push({ ...(u.page ? { page: u.page } : {}), where: u.where, text: `${from ? '…' : ''}${h.u.text.slice(from, to).replace(/\s+/g, ' ').trim()}${to < h.u.text.length ? '…' : ''}` });
  }
  return { hits, more, noText: !units.some(u => u.text.trim()) };
}
