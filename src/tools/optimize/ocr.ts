import { tidyOcr } from '../../text/indic-ocr';
import { PDFDocument, PDFDict, PDFName } from 'pdf-lib';
import { langFields, langOf } from './ocr-langs';
import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { parsePages } from '../../core/page-range';
import { Stamper } from '../_text';
import { quality, unsure, better, turned, pieceOf, putBack, kept, SURE, JUNK, type OcrBox, type Pixels } from '../../text/ocr-turn';
import { greyOf, paperShare, photoWords, PAPER } from '../../text/photo-text';
import { stopIfAborted } from '../../core/controller';
import { scanPage } from '../../core/content';
import type { Renderer } from '../../engine/pdfium';
import { t, tn, currentLang } from '../../i18n/i18n';

/** Makes scanned pages searchable: Tesseract reads each page offline, and the words go in as an invisible layer. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const v = await ctx.form('Make searchable (OCR)', [
    ...langFields(),
    { k: 'check', id: 'skip', label: 'Skip pages that already have text', value: true },
    { k: 'pages', id: 'pages', label: 'Pages', value: '', total: rev.pageCount },
    { k: 'note', text: 'A scan with only a few typed words on it, such as a page number, is still read.' },
    { k: 'note', text: 'Runs on this computer; nothing is uploaded. About 2–6 seconds a page.' },
  ], 'Read pages');
  if (!v) return;
  const pages = parsePages(String(v.pages), rev.pageCount);
  const { progress, Cancelled } = await import('../../app/progress');
  const pg = progress(t('Reading pages…'));
  let found: Words;
  try { found = await recognise(ctx.renderer, rev.bytes, langOf(v), pages, !!v.skip, (i, k, n) => pg.set(k / n, t('Reading page {page} ({k} of {n})…', { page: i + 1, k: k + 1, n })), 30, pg.signal, true); }
  catch (e) { pg.done(); if (e instanceof Cancelled) { ctx.toast(t('Stopped. Nothing was changed.')); return; } throw e; }
  pg.done();
  const n = [...found.values()].reduce((a, w) => a + w.length, 0);
  // no page read at all: each already had text and was skipped (a scan app's own text layer, as Adobe Scan adds)
  if (!found.size && v.skip) { ctx.toast(ctx.unattended ? t('These pages already have text, so none was read again. To read them anyway, add --no-skip.') : t('These pages already have text, so none was read again. To read them anyway, untick "Skip pages that already have text".')); return; }
  /* (a page no direction reads well is said, never passed off as read) */
  const badly = poorly(found); if (badly) ctx.toast(badly);
  if (!n) { if (!badly) ctx.toast(t('No text was found on those pages.')); return; }
  // pages are counted where words were found; the rest are said apart
  const withWords = [...found.values()].filter(w => w.length).length, none = found.size - withWords;
  await ctx.controller.apply(id, { kind: 'ocr', label: tn(withWords, 'OCR on {n} page', 'OCR on {n} pages'), run: (bytes, signal) => addTextLayer(bytes, found, signal) });
  const { showResult } = await import('../../ui/result');
  showResult(tn(n, '{count} word found', '{count} words found', { count: n.toLocaleString(currentLang()) }), [{ label: t('With text'), value: withWords, text: tn(withWords, '{n} page', '{n} pages') }, ...(none ? [{ label: t('No text'), value: none, text: tn(none, '{n} page', '{n} pages'), tone: 'ghost' as const }] : [])], t('You can now search and copy them.'));
}

/** The words of each page read; `poor`: the pages that read badly in every direction (only their sure words are kept). */
export type Words = Map<number, OcrBox[]> & { poor?: number[]; /** photos with no words in them */ none?: number[]; /** how crooked each page is, in degrees (its rows fall to the right when above 0) */ tilt?: Map<number, number> };
/** The pages that read badly, in one line ('' when none did). */
export const poorly = (w: Words): string => (w.poor?.length ? tn(w.poor.length, 'Page {pages} could not be read well: a sharper scan or another language may help.', 'Pages {pages} could not be read well: a sharper scan or another language may help.', { pages: w.poor.slice(0, 20).map(i => i + 1).join(', ') + (w.poor.length > 20 ? '…' : '') }) : '');

export async function addTextLayer(bytes: Uint8Array, found: Words, signal?: AbortSignal) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const st = new Stamper(doc);
  for (const [i, words] of found) { stopIfAborted(signal); await st.invisible(doc.getPage(i), words); }
  stopIfAborted(signal);
  await st.finish();
  return doc.save();
}

/** Whether a page carries the invisible layer PDFBrick's Make searchable writes: its fonts are named OrkO and OrkU
 *  (tools/_text.ts) and nothing else uses those names. The file is read once for all its pages. */
const layered = new WeakMap<Uint8Array, Promise<PDFDocument | null>>();
async function ocrdBefore(bytes: Uint8Array, i: number) {
  let d = layered.get(bytes);
  if (!d) { d = PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true }).catch(() => null); layered.set(bytes, d); }
  const doc = await d;
  if (!doc || i >= doc.getPageCount()) return false;
  const fonts = doc.getPage(i).node.Resources()?.lookupMaybe(PDFName.of('Font'), PDFDict);
  return !!fonts && fonts.keys().some(k => /^\/?Ork[OU]-/.test(k.asString()));
}
/** Whether a page shows a picture (a scan): one that has only text has nothing to read. */
async function pictured(bytes: Uint8Array, i: number): Promise<boolean> {
  await ocrdBefore(bytes, i);
  const doc = await layered.get(bytes);
  /* (a file this reader cannot open: read as before) */
  if (!doc || i >= doc.getPageCount()) return true;
  try { return scanPage(doc, doc.getPage(i)).images.length > 0; } catch { return true; }
}

type OcrWord = { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } };
const CJK = /^[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF\u3000-\u303F\u0E00-\u0EFF\u1000-\u109F\u1780-\u17FF]+$/u;
/** A line's Chinese or Japanese characters (or Thai, Lao, Khmer or Burmese letters close together), which the
 *  reader gives a word each, as one word: the text has no spaces between them (copied from the page, or read into a
 *  table). */
export function joinCjk(words: OcrWord[]): OcrWord[] {
  const out: OcrWord[] = [];
  for (const w of words) {
    const last = out[out.length - 1];
    if (last && CJK.test(last.text.trim()) && CJK.test(w.text.trim()) && w.bbox.x0 - last.bbox.x1 < (w.bbox.y1 - w.bbox.y0) * (/^[\u2E80-\uFFEF]/u.test(w.text.trim()) ? 1.2 : 0.8)) {
      out[out.length - 1] = { text: last.text.trim() + w.text.trim(), confidence: Math.min(last.confidence, w.confidence), bbox: { x0: last.bbox.x0, y0: Math.min(last.bbox.y0, w.bbox.y0), x1: w.bbox.x1, y1: Math.max(last.bbox.y1, w.bbox.y1) } };
    } else out.push(w);
  }
  return out;
}

/** Waits for `work`, or ends at once when Stop is pressed (what it was waiting for is shut down when it comes). */
async function untilStop<T extends { terminate: () => Promise<unknown> }>(work: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return work;
  let onStop = () => {};
  const stop = new Promise<never>((_, no) => { onStop = () => no(new Error('stopped')); if (signal.aborted) onStop(); else signal.addEventListener('abort', onStop, { once: true }); });
  try { return await Promise.race([work, stop]); }
  catch (e) { if (!signal.aborted) throw e; void work.then(w => w.terminate()).catch(() => undefined); const { Cancelled } = await import('../../app/progress'); throw new Cancelled(); }
  finally { signal.removeEventListener('abort', onStop); }
}

/** Reads pages with Tesseract (offline). Used by the tool and by Workflow Studio. */
/* (the words of three models are kept however unsure, or read in two passes: how sure they are says nothing) */
const UNTOLD = /\b(lao|mya|pan)\b/;
export async function recognise(renderer: Renderer, bytes: Uint8Array, lang: string, pages: number[] | null, skip: boolean, progress?: (page: number, k: number, n: number) => void, minConf = 30, signal?: AbortSignal, /** a page that reads badly is tried turned, as it may lie on its side */ turn = false, /** a crooked page is stood straight before it is read; its words are given where they show */ level = false): Promise<Words> {
  const base = new URL('./ocr/', location.href).href;
  const { createWorker } = await import('tesseract.js');
  const { startLimited, readLimited } = await import('../../text/ocr-limits');
  const worker = await untilStop(startLimited(createWorker(lang.split('+'), 1, { workerPath: `${base}worker.min.js`, corePath: base, langPath: base, gzip: true, workerBlobURL: false, cacheMethod: 'none' } as never)), signal);
  /* (Punjabi: the page's layout reader drops whole lines of it; read a second time as scattered words, the words it
     dropped are added, the page's columns kept in their order from the first reading) */
  const sparse = /\bpan\b/.test(lang);
  /* (the Lao and Burmese models are sure of little they read right: their words are kept however unsure) */
  if (/\b(lao|mya)\b/.test(lang)) minConf = 0;
  if (sparse) await worker.setParameters({ tessedit_pageseg_mode: '3' as never });
  const found: Words = new Map();
  /* (asked after every step that takes a while: a Stop pressed while a page is drawn is not lost) */
  const halt = async () => { if (signal?.aborted) { const { Cancelled } = await import('../../app/progress'); throw new Cancelled(); } };
  /* (the pages of a scan mostly lie the same way: the last one's turn is tried first) */
  let lay = 1;
  // one canvas for every page
  const c = typeof document !== 'undefined' ? document.createElement('canvas') : (null as unknown as HTMLCanvasElement);
  try {
    // the file is opened once: its text is read from the same open document as its pixels
    await renderer.withDoc(bytes, async (e, doc) => {
      const list = pages ?? doc.pages.map((_, i) => i);
      for (const [k, i] of list.entries()) {
        await halt();
        /* (the page's own text, so a scan's page number is not read a second time) */
        let own: { x: number; y: number; w: number; h: number }[] = [];
        // a page with real text already is skipped (an OCR layer on top would double it); a scan carrying only a page
        // number or a running head (a few words) is read
        if (skip) {
          const n = (await e.extractText(doc, [i]).toPromise()).replace(/\s+/g, '').length;
          /* (a page with a few words that PDFBrick read before carries its own invisible layer: read again, a second
             layer would double them) */
          if (n > 80 || (n > 0 && (await ocrdBefore(bytes, i) || !(await pictured(bytes, i))))) continue;
          if (n) own = (await e.getPageTextRuns(doc, doc.pages[i]).toPromise()).runs.filter(r => r.text.trim()).map(r => ({ x: r.rect.origin.x, y: r.rect.origin.y, w: r.rect.size.width, h: r.rect.size.height }));
        }
        progress?.(i, k, list.length);
        // 300 dpi (Punjabi 150: its model reads nothing from big letters), but a very large page (a poster) is read at most 12 megapixels, not hundreds
        const sz = doc.pages[i].size, scale = Math.min((sparse ? 150 : 300) / 72, Math.sqrt(12e6 / Math.max(1, sz.width * sz.height)));
        const pixels = async (at: number): Promise<Pixels> => {
          const px = await renderer.pixels(e, doc, i, at);
          await halt();
          // the rendered pixels are used where they are, not copied again
          const raw = px.data as ArrayBufferView;
          return { data: raw instanceof Uint8ClampedArray ? raw : new Uint8ClampedArray(raw.buffer as ArrayBuffer, raw.byteOffset, raw.byteLength), width: px.width, height: px.height };
        };
        /** The page stood straight on the canvas; back: where a word read there is on the page. */
        const straighten = async (px: Pixels, at: number) => {
          const { paperLevel, skewAngle } = await import('./clean-scans');
          const few = await pixels(100 / 72), n = few.width * few.height, g = new Float32Array(n);
          for (let k = 0; k < n; k++) g[k] = 0.299 * few.data[k * 4] + 0.587 * few.data[k * 4 + 1] + 0.114 * few.data[k * 4 + 2];
          const paper = paperLevel(g, few.width, few.height, 100), ink = new Float32Array(n);
          for (let k = 0; k < n; k++) ink[k] = (g[k] / paper(k)) * 255;
          /* (dark for more than a letter's stroke or two, across or down: the table under the paper, a picture, a rule;
             not the print whose rows are looked for) */
          const W1 = few.width, H1 = few.height, dark = ink.map(v => (v < 128 ? 1 : 0));
          const wide = (at0: number, step: number, len: number) => { for (let k = 0, from = 0; k <= len; k++) if (k === len || !dark[at0 + k * step]) { if (k - from > 24) for (let j = from; j < k; j++) ink[at0 + j * step] = 255; from = k + 1; } };
          for (let y = 0; y < H1; y++) wide(y * W1, 1, W1);
          for (let x = 0; x < W1; x++) wide(x, W1, H1);
          const deg = skewAngle(ink, W1, H1);
          (found.tilt ??= new Map()).set(i, deg);
          /* (up to 0.4 degrees the reader does as well by itself; at the last angle tried, the page is not a crooked one) */
          if (Math.abs(deg) < 0.4 || Math.abs(deg) > 3.9) { if (Math.abs(deg) > 3.9) found.tilt.delete(i); return null; }
          const a = (deg * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a), W = px.width, H = px.height, W2 = Math.ceil(W * cos + H * Math.abs(sin)), H2 = Math.ceil(H * cos + W * Math.abs(sin));
          const from = document.createElement('canvas'); from.width = W; from.height = H;
          from.getContext('2d')!.putImageData(new ImageData(px.data as Uint8ClampedArray<ArrayBuffer>, W, H), 0, 0);
          c.width = W2; c.height = H2;
          const to = c.getContext('2d')!;
          to.fillStyle = '#fff'; to.fillRect(0, 0, W2, H2); to.translate(W2 / 2, H2 / 2); to.rotate(-a); to.drawImage(from, -W / 2, -H / 2);
          return (w: OcrBox): OcrBox => { const x = w.x + w.w / 2 - W2 / 2 / at, y = w.y + w.h / 2 - H2 / 2 / at; return { ...w, x: x * cos - y * sin + W / 2 / at - w.w / 2, y: x * sin + y * cos + H / 2 / at - w.h / 2 }; };
        };
        const show = (px: Pixels) => { c.width = px.width; c.height = px.height; c.getContext('2d')!.putImageData(new ImageData(px.data as Uint8ClampedArray<ArrayBuffer>, px.width, px.height), 0, 0); };
        /** What the canvas says: every word, in points at this scale. */
        const read = async (at: number): Promise<OcrBox[]> => {
          // Stop works during a page too: the reader is shut down and the page abandoned
          let onStop = () => {};
          const stopped = new Promise<never>((_, rej) => { onStop = () => rej(new Error('stopped')); signal?.addEventListener('abort', onStop, { once: true }); });
          let r: Awaited<ReturnType<typeof worker.recognize>>;
          try { r = await (signal ? Promise.race([readLimited(worker, worker.recognize(c, {}, { blocks: true } as never)), stopped]) : readLimited(worker, worker.recognize(c, {}, { blocks: true } as never))); }
          catch (err) { if (signal?.aborted) { const { Cancelled } = await import('../../app/progress'); throw new Cancelled(); } throw err; }
          /* the page is done: its Stop listener goes with it */
          finally { signal?.removeEventListener('abort', onStop); }
          const out: OcrBox[] = [], blocks = (r.data as unknown as { blocks?: { paragraphs: { lines: { words: OcrWord[] }[] }[] }[] }).blocks ?? [];
          for (const b of blocks) for (const p of b.paragraphs) for (const l of p.lines) for (const w of joinCjk(l.words))
            if (w.text.trim()) out.push({ s: tidyOcr(w.text, lang), x: w.bbox.x0 / at, y: w.bbox.y0 / at, w: (w.bbox.x1 - w.bbox.x0) / at, h: (w.bbox.y1 - w.bbox.y0) / at, c: w.confidence });
          return out;
        };
        const full = await pixels(scale), told = turn && !UNTOLD.test(lang), grey = told ? greyOf(full) : null;
        const photo = !!grey && paperShare(grey) < PAPER;
        /* (a photo: only the pieces of it that may hold words are read. Nearly all of it print, a page photographed under
           uneven light say: read whole as any page) */
        const seen = photo ? await photoWords(full, scale, grey!, async (px, at) => { show(px); return read(at); }, () => new Promise<void>(r => setTimeout(r, 0)).then(halt)) : null;
        const back = level && !sparse ? await straighten(full, scale) : null;
        if (!seen && !back) show(full);
        let all = seen ?? await read(scale); if (back) all = all.map(back);
        let q = quality(all);
        if (seen) { if (!seen.length) (found.none ??= []).push(i); }
        else if (told && unsure(q)) {
          /* the piece with the words, at half the size, in the other three directions; then the whole page in the one that
             reads clearly better */
          const small = await pixels(scale / 2), piece = pieceOf(all, small, scale / 2);
          let best = 0, bestQ = q;
          for (const d of [lay, ...[1, 3, 2].filter(x => x !== lay)]) {
            show(turned(small, d, piece));
            const dq = quality(await read(scale / 2));
            if (better(dq, { mean: q.mean, good: 0 }) && (!best || dq.mean > bestQ.mean)) { best = d; bestQ = dq; }
            if (best && bestQ.mean >= 80) break;
          }
          if (best) {
            const page = await pixels(scale);
            show(turned(page, best));
            const again = await read(scale), aq = quality(again);
            if (better(aq, q)) { all = again.map(w => putBack(w, best, page.width / scale, page.height / scale)); q = aq; lay = best; }
          }
          if (unsure(q)) { (found.poor ??= []).push(i); if (q.mean < JUNK) all = all.filter(w => (w.c ?? 0) >= SURE); }
        }
        // the window gets a moment between pages
        await new Promise(res => setTimeout(res, 0));
        const words = kept(all, minConf);
        if (sparse) {
          await worker.setParameters({ tessedit_pageseg_mode: '11' as never });
          try {
            const r2 = await readLimited(worker, worker.recognize(c, {}, { blocks: true } as never));
            const more = ((r2.data as unknown as { blocks?: { paragraphs: { lines: { words: OcrWord[] }[] }[] }[] }).blocks ?? []).flatMap(b => b.paragraphs.flatMap(p => p.lines.flatMap(l => l.words)));
            /* (a word read both times: much of it over one of the first reading's) */
            const first = [...words], over = (w: OcrWord) => first.some(o => { const x0 = w.bbox.x0 / scale, x1 = w.bbox.x1 / scale, y0 = w.bbox.y0 / scale, y1 = w.bbox.y1 / scale; return Math.min(x1, o.x + o.w) - Math.max(x0, o.x) > Math.min(x1 - x0, o.w) * 0.5 && y0 < o.y + o.h && y1 > o.y; });
            /* (each added where it reads: after the word before it on its line, or by its place down the page) */
            for (const w of more) if (w.text.trim() && w.confidence >= minConf && !over(w)) {
              const nw: (typeof words)[number] = { s: tidyOcr(w.text, lang), x: w.bbox.x0 / scale, y: w.bbox.y0 / scale, w: (w.bbox.x1 - w.bbox.x0) / scale, h: (w.bbox.y1 - w.bbox.y0) / scale, c: w.confidence };
              const line = (o: typeof nw) => Math.abs(o.y - nw.y) < nw.h * 0.5;
              const left = words.reduce((b, o, j) => (line(o) && o.x < nw.x && (b < 0 || o.x > words[b].x) ? j : b), -1);
              const right = words.findIndex(o => line(o) && o.x > nw.x);
              /* (a line dropped whole goes before the first word under it in its own column) */
              const below = words.findIndex(o => o.y > nw.y && o.x < nw.x + nw.w * 2 && o.x + o.w > nw.x - nw.w);
              const k = left >= 0 ? left + 1 : right >= 0 ? right : below >= 0 ? below : words.length;
              words.splice(k, 0, nw);
            }
          } finally { await worker.setParameters({ tessedit_pageseg_mode: '3' as never }); }
        }
        await halt();
        const twice = (w: (typeof words)[number]) => own.some(o => { const a = Math.min(w.x + w.w, o.x + o.w) - Math.max(w.x, o.x), b = Math.min(w.y + w.h, o.y + o.h) - Math.max(w.y, o.y); return a > w.w * 0.5 && b > w.h * 0.5; });
        found.set(i, own.length ? words.filter(w => !twice(w)) : words);
      }
    });
  } finally { await worker.terminate().catch(() => {}); }
  return found;
}
