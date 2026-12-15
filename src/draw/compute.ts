// Draw ▸ Build from picture (TopoDraw's Compute): a picture of a diagram on the page becomes editable boxes, lines and
// text laid over it. The image maths is topogram's (compute-plan.js); the words come from PDFBrick's own offline OCR.
import { cpPlan, type CpWord } from './compute-plan.js';
import { uid, type DPage, type DPic } from './model';
import type { Clip } from './features';
import { t, currentLang } from '../i18n/i18n';
import { ocrLangOf } from '../text/indic-ocr';

type W = { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } };
type Rect = { x: number; y: number; w: number; h: number };
interface Ocr { read(r?: Rect): Promise<CpWord[]>; done(): Promise<void> }

/* the OCR model for each app language other than English */
const APP_OCR: Record<string, string> = { fr: 'fra', es: 'spa', ar: 'ara', bn: 'ben', zh: 'chi_sim' };

/** The OCR languages for a picture in a drawing: the script of the drawing's own text first (Bangla names read with
 *  the Bangla model), else the app's language, always with English beside it (diagram names are often English). */
export function pictureLang(pageText: string, appLang: string): string {
  const own = ocrLangOf(pageText) ?? APP_OCR[appLang];
  if (!own) return 'eng';
  const parts = own.split('+');
  return (parts.includes('eng') ? parts : [...parts, 'eng']).join('+');
}

/** PDFBrick's offline OCR kept open for the whole build: the picture first, then any box it found no name in. */
async function ocrOpen(canvas: HTMLCanvasElement, lang: string): Promise<Ocr | null> {
  try {
    const base = new URL('./ocr/', location.href).href;
    const { createWorker } = await import('tesseract.js');
    const opts = { workerPath: `${base}worker.min.js`, corePath: base, langPath: base, gzip: true, workerBlobURL: false, cacheMethod: 'none' } as never;
    /* (a model that cannot load falls back to English alone) */
    const { startLimited, readLimited } = await import('../text/ocr-limits');
    const worker = await startLimited(createWorker(lang.split('+'), 1, opts).catch(e => (lang === 'eng' ? Promise.reject(e) : createWorker(['eng'], 1, opts))));
    return {
      async read(r) {
        // a close-up read sends only that part of the picture to the OCR worker, not the whole picture each time
        let src: HTMLCanvasElement = canvas, dx = 0, dy = 0;
        if (r) {
          const x = Math.max(0, Math.round(r.x)), y = Math.max(0, Math.round(r.y)), w = Math.max(1, Math.min(canvas.width - x, Math.round(r.w))), h = Math.max(1, Math.min(canvas.height - y, Math.round(r.h)));
          src = document.createElement('canvas'); src.width = w; src.height = h;
          src.getContext('2d')!.drawImage(canvas, x, y, w, h, 0, 0, w, h); dx = x; dy = y;
        }
        const res = await readLimited(worker, worker.recognize(src, {} as never, { blocks: true } as never));
        const blocks = (res.data as unknown as { blocks?: { paragraphs: { lines: { words: W[] }[] }[] }[] }).blocks ?? [];
        const out: CpWord[] = [];
        for (const b of blocks) for (const p of b.paragraphs) for (const l of p.lines) for (const w of l.words)
          if (w.text.trim() && w.confidence > (r ? 30 : 45)) out.push({ x: w.bbox.x0 + dx, y: w.bbox.y0 + dy, w: w.bbox.x1 - w.bbox.x0, h: w.bbox.y1 - w.bbox.y0, text: w.text });
        return out;
      },
      done: () => worker.terminate().then(() => undefined),
    };
  } catch { return null; }
}

const hex = (c: string | undefined, dflt: string) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c.toUpperCase() : dflt);

/** The picture read into drawing items placed exactly over it, and a sentence saying what was found. pageText is the
 *  drawing's own text, which says the language the picture's names are likely in. */
export async function computePicture(pic: DPic, pageText = ''): Promise<{ clip: Clip; note: string } | { error: string }> {
  const im = new Image(); im.src = pic.src;
  try { await im.decode(); } catch { return { error: t('This picture cannot be read here.') }; }
  // read at 1000 to 1600 px: a small picture is made bigger first so thin lines survive
  const big = Math.max(im.naturalWidth, im.naturalHeight), k = big < 1000 ? 1400 / big : big > 1600 ? 1600 / big : 1;
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(im.naturalWidth * k)); cv.height = Math.max(1, Math.round(im.naturalHeight * k));
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(im, 0, 0, cv.width, cv.height);
  const ocr = await ocrOpen(cv, pictureLang(pageText, currentLang())), px = g.getImageData(0, 0, cv.width, cv.height).data;
  let plan, words: CpWord[] | null = null;
  try {
    words = ocr ? await ocr.read().catch(() => null) : null;
    plan = cpPlan(px, cv.width, cv.height, words ?? []);
   
    // A name the whole-picture pass missed leaves its letters' holes looking like small shapes, and its box then
    // like an area. Each box with no name and each area is read again on its own, and the plan made once more.
    if (ocr && words) {
      // up to 80 of them, and no longer than 25 s in all (a busy diagram reads its first ones, not just 24)
      const again = [...plan.boxes.filter(b => !b.text), ...plan.zones].slice(0, 80), until = Date.now() + 25_000;
      let more: CpWord[] = [];
      for (const r of again) { if (Date.now() > until) break; more = more.concat(await ocr.read({ x: r.x + 2, y: r.y + 2, w: Math.max(8, r.w - 4), h: Math.max(8, r.h - 4) }).catch(() => [])); }
      // a close-up read of a word replaces the whole-picture read at the same place when it says something different
      // (that is what the close-up is for); the same word twice is kept once. A shorter close-up read counts when it
      // covers the same width ("Routers" read again as "Router"); one cut short by the crop covers less and does not.
      const near = (w: CpWord, m: CpWord) => Math.abs(w.x - m.x) < 6 && Math.abs(w.y - m.y) < 6;
      const replaced = new Set<CpWord>();
      for (const m of more) for (const w of words) if (near(w, m) && w.text !== m.text && (m.text.length >= w.text.length || m.w >= w.w * 0.85)) replaced.add(w);
      more = more.filter(m => !words!.some(w => near(w, m) && !replaced.has(w)));
      if (more.length) { words = words.filter(w => !replaced.has(w)).concat(more); plan = cpPlan(px, cv.width, cv.height, words); }
    }
  } catch (e) {
    if (/cp-timeout|cp-busy/.test((e as Error).message)) return { error: t('There is too much in this picture to build it (a photo or a busy screenshot?). Crop it to the diagram and try again.') };
    return { error: t('The picture could not be read.') };
  } finally { await ocr?.done().catch(() => undefined); }
  if (!plan.boxes.length && !plan.lines.length && !plan.texts.length && !plan.zones.length) return { error: t('Nothing to build was found. Boxes and lines on a plain background read best.') };
  // the picture may be stretched more one way than the other: each direction has its own scale
  const sx = pic.w / cv.width, sy = pic.h / cv.height, s = Math.min(sx, sy), X = (v: number) => pic.x + v * sx, Y = (v: number) => pic.y + v * sy;
  const p: DPage = { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], frames: [], covers: [] };
  for (const z of plan.zones) {
    // one closed stroke drawn point to point (not smoothed into a rounded blob), so the area moves and deletes as one
    const c: [number, number, number][] = [[X(z.x), Y(z.y), 1.2], [X(z.x + z.w), Y(z.y), 1.2], [X(z.x + z.w), Y(z.y + z.h), 1.2], [X(z.x), Y(z.y + z.h), 1.2], [X(z.x), Y(z.y), 1.2]];
    p.ink.push({ id: uid('K:'), col: hex(z.color, '#5B6270'), kind: 'pen', straight: true, pts: c });
    if (z.label) p.texts.push({ id: uid('DT:'), text: z.label, x: X(z.x) + 4, y: Y(z.y) + 12, size: 10, color: '#3F4652', b: true });
  }
  const ids = new Map<string, string>();
  for (const b of plan.boxes) {
    const id = uid('DB:');
    ids.set(b.key, id);
    p.boxes.push({ id, text: b.text, shape: b.shape === 'ellipse' ? 'circle' : 'box', x: X(b.x + b.w / 2), y: Y(b.y + b.h / 2), w: b.w * sx, h: b.h * sy, color: hex(b.line, '#1F5FD6'), fill: hex(b.fill, '#FFFFFF'), fs: b.sz ? Math.max(7, Math.min(18, b.sz * s)) : undefined });
  }
  for (const l of plan.links) {
    const a = ids.get(l.a), b = ids.get(l.b);
    if (!a || !b) continue;
    p.links.push({ id: uid('DL:'), a, b, color: hex(l.color, '#16181D'), width: 1.5, curve: '', dash: l.dash === 'dash' ? 'dash' : '', arrow: l.arrow === 'to' ? 'to' : l.arrow === 'from' ? 'from' : l.arrow ? 'both' : '', ...(l.label ? { label: l.label } : {}) });
  }
  // a free line's arrow points the way the picture shows it: an arrow at the start is drawn from the other end
  for (const l of plan.lines) { const back = l.arrow === 'from'; const a = back ? l.b : l.a, b = back ? l.a : l.b; p.ink.push({ id: uid('K:'), col: hex(l.color, '#16181D'), kind: l.arrow ? 'arrow' : 'pen', pts: [[X(a[0]), Y(a[1]), 1.5], [X(b[0]), Y(b[1]), 1.5]] }); }
  for (const t of plan.texts) p.texts.push({ id: uid('DT:'), text: t.text, x: X(t.x), y: Y(t.y + t.h * 0.8), size: Math.max(7, Math.min(18, t.sz * s)), color: '#16181D' });
  const parts = [p.boxes.length && `${p.boxes.length} box${p.boxes.length === 1 ? '' : 'es'}`, p.links.length && `${p.links.length} line${p.links.length === 1 ? '' : 's'} between them`,
    plan.lines.length && `${plan.lines.length} other line${plan.lines.length === 1 ? '' : 's'}`, plan.zones.length && `${plan.zones.length} area${plan.zones.length === 1 ? '' : 's'}`, plan.texts.length && `${plan.texts.length} text${plan.texts.length === 1 ? '' : 's'}`].filter(Boolean);
  return { clip: { kind: 'pdfbrick-drawing', page: p }, note: `Built from the picture: ${parts.join(', ')}. Check them against the picture underneath; delete it when they match.${words ? '' : ' Text recognition was not available, so type the names in.'}` };
}
