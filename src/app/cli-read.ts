// pdfbrick read FILE… (used by pdfbrick mcp's read_text and search_files): a file's words, a page at a time with the
// page's number, or the places that hold some words. Only reads; nothing is kept.
import { fold } from '../search/fold';
import { partOf, placesIn } from './cli-hidden';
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
  /* (a file cut short fails inside the reader, in words of its own; a locked one is told by its words: cli.ts) */
  let total = 0, answers = '';
  try { const doc = await PDFDocument.load(f.bytes, { updateMetadata: false }); total = doc.getPageCount(); answers = await (await import('../core/pages-tools')).formAnswers(doc); }
  catch (e) { throw /encrypted/.test(String(e)) ? e : new Error('the PDF is damaged or cut short.'); }
  const asked = want.pages ? [...new Set(parsePages(want.pages, total))] : Array.from({ length: total }, (_, i) => i);
  const out: Read = { file: f.name, pages: total, read: [], noText: [], text: '' };
  /* what is filled in in the form is no page text: given once, before the first page, and kept short of a whole answer */
  if (answers && asked[0] === 0) out.text = `[Filled in in the form]\n\n${answers.replace(/^([ \t]*)\[(?=Page \d+ of \d+\])/gm, '$1\\[').slice(0, Math.floor(want.most / 2))}${answers.length > want.most / 2 ? '\n[… more answers were left out]' : ''}`;
  /* read some pages at a time, so page 1 of a long file does not wait for all of it */
  const step = 20;
  for (let at = 0; at < asked.length; at += step) {
    const only = asked.slice(at, at + step), d = await extract(renderer, f.bytes, { pictures: false, pageImages: false, only });
    for (const [k, i] of only.entries()) {
      /* (a line of the file that looks like the page line below is not one: it cannot pass one page off as another) */
      const md = toMarkdown({ pages: [d.pages[k]], bodySize: d.bodySize }).trim().replace(/^([ \t]*)\[(?=Page \d+ of \d+\])/gm, '$1\\[');
      let part = `${out.text ? '\n\n' : ''}[Page ${i + 1} of ${total}]\n\n${md || '(no text on this page)'}`;
      if (out.text.length + part.length > want.most) {
        if (out.read.length) { out.next = i + 1; return out; }
        part = `${part.slice(0, want.most - out.text.length)}\n[… the rest of page ${i + 1} was left out]`; out.cut = i + 1;
      }
      out.text += part; out.read.push(i + 1); if (!md) out.noText.push(i + 1);
    }
  }
  return out;
}

/** Characters that are not words: control characters, and those that turn the direction text is shown in. */
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g;
/** The kinds of file whose words are read here (those search_files takes from a folder, in agents.rs). Any other is read
 *  as text, when it is text. */
const SEARCHED = /\.(pdf|docx|xlsx|xlsm|pptx|csv|tsv|txt|md|json|epub|html)$/i;
export interface Hit { page?: number; where: string; text: string }
/** The places in one file that hold the words, one a page (or sheet, slide), each with the words around it. */
export async function findWords(f: File, words: string, most = 200, /** the time this file may take, in ms */ ms = 150_000, /** words the AI app that asks does not see: a part of one is not found */ hidden: string[] = []): Promise<{ hits: Hit[]; more: number; noText: boolean; /** a long file: how far it was looked at */ partly?: string }> {
  const [{ wordsWithin, findIn }, { MAX_TEXT }] = await Promise.all([import('../search/folders'), import('../search/extract')]);
  /* (a picture or an old .doc has no words this reads: said, not "not found") */
  if (!SEARCHED.test(f.name) && f.bytes.subarray(0, 8192).includes(0)) throw new Error('not a kind of file that is searched (PDF, Word, Excel, PowerPoint, EPUB and text files are)');
  const all = await wordsWithin(f.name, f.bytes, ms), units = all.filter(u => u.where !== 'File name' && u.where !== 'Note'), hits: Hit[] = [];
  if (/\.pdf$/i.test(f.name)) { const answers = await (await import('../core/pages-tools')).formAnswers(f.bytes); if (answers) units.unshift({ where: 'Form answers', text: answers } as (typeof units)[number]); }
  let more = 0;
  const once = (u: (typeof units)[number]) => findIn([{ name: '', units: [u] }], words, false, false)[0]?.hits[0], part = partOf(hidden);
  const first = (u: (typeof units)[number], /** letters before it that are the line before's */ lent = 0) => {
    const h = once(u); if (!hidden.length || !h) return h;
    /* (a place inside a hidden word is covered, and the search goes on after it) */
    const text = fold(u.text); let left = text;
    for (let n: typeof h | undefined = h; n; n = once({ ...u, text: left })) { if (n.at >= lent && !part(text, n.at, n.len)) return { ...n, u: { ...u, text } }; left = left.slice(0, n.at) + '\uffff'.repeat(n.len) + left.slice(n.at + n.len); }
    return undefined;
  };
  /* (a text file is read a line at a time: words that go on on the next line are found where they start) */
  const line = (u?: { where: string }) => Number(/^Line (\d+)$/.exec(u?.where ?? '')?.[1] ?? NaN), several = /\S\s+\S/.test(words);
  /* (a long text file has 100,000 lines: 300 are looked at as one first, and one by one only when they hold it) */
  let held = false;
  /* (a hidden word that goes on over the end of a line is quoted whole, so that it is known and covered; its other half
     alone would be told) */
  const hides = placesIn(hidden), whole = (k: number): { u: (typeof units)[number]; lent: number } => {
    const u = units[k], at = line(u); if (!hidden.length || Number.isNaN(at)) return { u, lent: 0 };
    const before = line(units[k - 1]) === at - 1 ? `${units[k - 1].text}\n` : '', after = line(units[k + 1]) === at + 1 ? `\n${units[k + 1].text}` : '', a = before.length, b = a + u.text.length, all = before + u.text + after;
    let from = a, to = b; for (const p of hides(all)) { if (p.at < a && p.end > a) from = p.at; if (p.at < b && p.end > b) to = p.end; }
    return from === a && to === b ? { u, lent: 0 } : { u: { ...u, text: all.slice(from, to).replace(/\n/g, ' ') }, lent: a - from };
  };
  for (const [k, u] of units.entries()) {
    if (k % 300 === 0) held = !!first({ where: '', text: units.slice(k, k + 301).map(x => x.text).join('\n') });
    if (!held) continue;
    const n = units[k + 1], on = several && n && line(n) === line(u) + 1;
    const w = whole(k), h = first(w.u, w.lent) ?? (on && !first(n) ? first({ ...u, text: [u.text, n.text].join(' ') }) : undefined);
    if (!h) continue;
    if (hits.length >= most) { more++; continue; }
    const from = Math.max(0, h.at - 90), to = Math.min(h.u.text.length, h.at + h.len + 90);
    const quote = `${from ? '…' : ''}${h.u.text.slice(from, to).replace(CONTROL, ' ').replace(/\s+/g, ' ').trim()}${to < h.u.text.length ? '…' : ''}`;
    hits.push({ ...(u.page ? { page: u.page } : {}), where: u.where, text: quote });
  }
  /* (the reader stops at 1,000 pages or 2 million letters, and says so in a note of its own: a search says it too) */
  const plain = !/\.(pdf|docx|xlsx|xlsm|pptx|epub)$/i.test(f.name), long = !/\.pdf$/i.test(f.name) && (plain && f.bytes.length > MAX_TEXT || units.reduce((n, u) => n + u.text.length, 0) > MAX_TEXT);
  const cut = long || all.some(u => u.where === 'Note'), last = units[units.length - 1];
  return { hits, more, noText: !units.some(u => u.text.trim()), ...(cut ? { partly: last ? `looked at as far as ${last.where}` : 'not looked at to its end' } : {}) };
}
