import { PDFDocument } from 'pdf-lib';
import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { parsePages } from '../../app/form';
import { Stamper } from '../_text';

/** Makes scanned pages searchable: Tesseract reads each page offline, and the words go in as an invisible layer. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const v = await ctx.form('Make searchable (OCR)', [
    { k: 'select', id: 'lang', label: 'Language of the text', value: 'eng', options: [['eng', 'English'], ['ben', 'Bengali'], ['eng+ben', 'English and Bengali']] },
    { k: 'check', id: 'skip', label: 'Skip pages that already have text', value: true },
    { k: 'pages', id: 'pages', label: 'Pages', value: '', total: rev.pageCount },
    { k: 'note', text: 'Runs on this computer; nothing is uploaded. About 2–6 seconds a page.' },
  ], 'Read pages');
  if (!v) return;
  const pages = parsePages(String(v.pages), rev.pageCount);
  const base = new URL('./ocr/', location.href).href;
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker(String(v.lang).split('+'), 1, { workerPath: `${base}worker.min.js`, corePath: base, langPath: base, gzip: true, workerBlobURL: false, cacheMethod: 'none' } as never);
  const found = new Map<number, { s: string; x: number; y: number; w: number; h: number }[]>();
  try {
    await ctx.renderer.sync(`${id}#ocr`, rev.id, rev.bytes);
    await ctx.renderer.withDoc(rev.bytes, async (e, doc) => {
      for (const [k, i] of pages.entries()) {
        if (v.skip && (await ctx.renderer.pageText(`${id}#ocr`, i)).trim().length > 20) continue;
        ctx.toast(`Reading page ${i + 1} (${k + 1} of ${pages.length})…`);
        const scale = 300 / 72, px = await ctx.renderer.pixels(e, doc, i, scale);
        const c = document.createElement('canvas'); c.width = px.width; c.height = px.height;
        c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0);
        const r = await worker.recognize(c, {}, { blocks: true } as never);
        const words: { s: string; x: number; y: number; w: number; h: number }[] = [];
        type W = { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } };
        const blocks = (r.data as unknown as { blocks?: { paragraphs: { lines: { words: W[] }[] }[] }[] }).blocks ?? [];
        for (const b of blocks) for (const p of b.paragraphs) for (const l of p.lines) for (const w of l.words)
          if (w.text.trim() && w.confidence > 30) words.push({ s: w.text, x: w.bbox.x0 / scale, y: w.bbox.y0 / scale, w: (w.bbox.x1 - w.bbox.x0) / scale, h: (w.bbox.y1 - w.bbox.y0) / scale });
        found.set(i, words);
      }
    });
  } finally { await worker.terminate(); await ctx.renderer.close(`${id}#ocr`); }
  const n = [...found.values()].reduce((a, w) => a + w.length, 0);
  if (!n) { ctx.toast('No text was found on those pages.'); return; }
  await ctx.controller.apply(id, {
    kind: 'ocr', label: `OCR on ${found.size} page${found.size === 1 ? '' : 's'}`,
    async run(bytes) {
      const doc = await PDFDocument.load(bytes, { updateMetadata: false });
      const st = new Stamper(doc);
      for (const [i, words] of found) await st.invisible(doc.getPage(i), words);
      await st.finish();
      return doc.save();
    },
  });
  ctx.toast(`Found ${n} words on ${found.size} page${found.size === 1 ? '' : 's'}. You can now search and copy them.`);
}
