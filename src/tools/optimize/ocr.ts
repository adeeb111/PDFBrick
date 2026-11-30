import { PDFDocument } from 'pdf-lib';
import { langFields, langOf } from './ocr-langs';
import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { parsePages } from '../../app/form';
import { Stamper } from '../_text';
import type { Renderer } from '../../engine/pdfium';

/** Makes scanned pages searchable: Tesseract reads each page offline, and the words go in as an invisible layer. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const v = await ctx.form('Make searchable (OCR)', [
    ...langFields(),
    { k: 'check', id: 'skip', label: 'Skip pages that already have any text', value: true },
    { k: 'pages', id: 'pages', label: 'Pages', value: '', total: rev.pageCount },
    { k: 'note', text: 'Runs on this computer; nothing is uploaded. About 2–6 seconds a page.' },
  ], 'Read pages');
  if (!v) return;
  const pages = parsePages(String(v.pages), rev.pageCount);
  const { progress, Cancelled } = await import('../../app/progress');
  const pg = progress('Reading pages…');
  let found: Words;
  try { found = await recognise(ctx.renderer, rev.bytes, langOf(v), pages, !!v.skip, (i, k, n) => pg.set(k / n, `Reading page ${i + 1} (${k + 1} of ${n})…`), 30, pg.signal); }
  catch (e) { pg.done(); if (e instanceof Cancelled) { ctx.toast('Stopped. Nothing was changed.'); return; } throw e; }
  pg.done();
  const n = [...found.values()].reduce((a, w) => a + w.length, 0);
  // no page read at all: each already had text and was skipped (a scan app's own text layer, as Adobe Scan adds)
  if (!found.size && v.skip) { ctx.toast('These pages already have text, so none was read again. To read them anyway, untick "Skip pages that already have any text".'); return; }
  if (!n) { ctx.toast('No text was found on those pages.'); return; }
  // pages are counted where words were found; the rest are said apart
  const withWords = [...found.values()].filter(w => w.length).length, none = found.size - withWords;
  await ctx.controller.apply(id, { kind: 'ocr', label: `OCR on ${withWords} page${withWords === 1 ? '' : 's'}`, run: bytes => addTextLayer(bytes, found) });
  const { showResult } = await import('../../ui/result');
  showResult(`${n.toLocaleString()} words found`, [{ label: 'With text', value: withWords, text: `${withWords} page${withWords === 1 ? '' : 's'}` }, ...(none ? [{ label: 'No text', value: none, text: `${none} page${none === 1 ? '' : 's'}`, tone: 'ghost' as const }] : [])], 'You can now search and copy them.');
}

type Words = Map<number, { s: string; x: number; y: number; w: number; h: number; c?: number }[]>;

export async function addTextLayer(bytes: Uint8Array, found: Words) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const st = new Stamper(doc);
  for (const [i, words] of found) await st.invisible(doc.getPage(i), words);
  await st.finish();
  return doc.save();
}

/** Reads pages with Tesseract (offline). Used by the tool and by Workflow Studio. */
export async function recognise(renderer: Renderer, bytes: Uint8Array, lang: string, pages: number[] | null, skip: boolean, progress?: (page: number, k: number, n: number) => void, minConf = 30, signal?: AbortSignal): Promise<Words> {
  const base = new URL('./ocr/', location.href).href;
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker(lang.split('+'), 1, { workerPath: `${base}worker.min.js`, corePath: base, langPath: base, gzip: true, workerBlobURL: false, cacheMethod: 'none' } as never);
  const found: Words = new Map();
  const key = `ocr-${Math.random().toString(36).slice(2)}`;
  // one canvas for every page
  const c = typeof document !== 'undefined' ? document.createElement('canvas') : (null as unknown as HTMLCanvasElement);
  try {
    await renderer.sync(key, 0, bytes);
    await renderer.withDoc(bytes, async (e, doc) => {
      const list = pages ?? doc.pages.map((_, i) => i);
      for (const [k, i] of list.entries()) {
        if (signal?.aborted) { const { Cancelled } = await import('../../app/progress'); throw new Cancelled(); }
        // a page with real text already is skipped (an OCR layer on top would double it); a scan carrying only a page
        // number or a running head (a few words) is read
        if (skip && (await renderer.pageText(key, i)).replace(/\s+/g, '').length > 80) continue;
        progress?.(i, k, list.length);
        // 300 dpi, but a very large page (a poster) is read at most 12 megapixels, not hundreds
        const sz = doc.pages[i].size, scale = Math.min(300 / 72, Math.sqrt(12e6 / Math.max(1, sz.width * sz.height)));
        {
          const px = await renderer.pixels(e, doc, i, scale);
          c.width = px.width; c.height = px.height;
          // the rendered pixels are used where they are, not copied again
          const raw = px.data as ArrayBufferView, data = raw instanceof Uint8ClampedArray ? raw : new Uint8ClampedArray(raw.buffer as ArrayBuffer, raw.byteOffset, raw.byteLength);
          c.getContext('2d')!.putImageData(new ImageData(data as Uint8ClampedArray<ArrayBuffer>, px.width, px.height), 0, 0);
        }
        // Stop works during a page too: the reader is shut down and the page abandoned
        const stopped = new Promise<never>((_, rej) => signal?.addEventListener('abort', () => rej(new Error('stopped')), { once: true }));
        let r: Awaited<ReturnType<typeof worker.recognize>>;
        try { r = await (signal ? Promise.race([worker.recognize(c, {}, { blocks: true } as never), stopped]) : worker.recognize(c, {}, { blocks: true } as never)); }
        catch (err) { if (signal?.aborted) { const { Cancelled } = await import('../../app/progress'); throw new Cancelled(); } throw err; }
        // the window gets a moment between pages
        await new Promise(res => setTimeout(res, 0));
        const words: { s: string; x: number; y: number; w: number; h: number; c?: number }[] = [];
        type W = { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } };
        const blocks = (r.data as unknown as { blocks?: { paragraphs: { lines: { words: W[] }[] }[] }[] }).blocks ?? [];
        for (const b of blocks) for (const p of b.paragraphs) for (const l of p.lines) for (const w of l.words)
          if (w.text.trim() && w.confidence >= minConf) words.push({ s: w.text, x: w.bbox.x0 / scale, y: w.bbox.y0 / scale, w: (w.bbox.x1 - w.bbox.x0) / scale, h: (w.bbox.y1 - w.bbox.y0) / scale, c: w.confidence });
        found.set(i, words);
      }
    });
  } finally { await worker.terminate(); await renderer.close(key); }
  return found;
}
