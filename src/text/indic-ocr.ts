// Bangla, Hindi and the other Indic scripts in a PDF whose text is stored wrongly. Word (with Vrinda or Nirmala UI) and
// some other makers write a table that turns the shapes on the page back into letters, and for joined letters it often
// gives other letters: copying from the PDF, or reading it here, gives words that are not the words shown ("পরর" for
// "পরে", "িাড়া" for "ভাড়া"). Such a page is read by eye instead: PDFBrick's own offline OCR, which knows Bangla.

import { misplaced } from './repair';

/** Scripts read by eye when broken, and the OCR language for each. */
const SCRIPTS: [RegExp, string][] = [
  /* (Marathi by its own letters ळ and ऱ, before Hindi) */
  [/[ঀ-৿]/, 'ben'], [/[\u0933\u0931]/, 'mar'], [/[ऀ-ॿ]/, 'hin'], [/[஀-௿]/, 'tam'], [/[ఀ-౿]/, 'tel'], [/[\u0A00-\u0A7F]/, 'pan'], [/[\u0E00-\u0E7F]/, 'tha'],
  /* (Urdu by its own letters (not ں or ھ, which a broken Persian line can show), then Persian by its own, before
     Arabic) */
  [/[\u0679\u0688\u0691\u06D2]/, 'urd'], [/[\u067E\u0686\u0698\u06AF\u06A9\u06CC]/, 'fas'], [/[\u0600-\u06FF]/, 'ara'],
  [/[\u0590-\u05FF]/, 'heb'], [/[\u0370-\u03FF\u1F00-\u1FFF]/, 'ell'],
];
const INDIC = /[ऀ-෿]/;
const CJK = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/u, NOSPACE = /[\u0E00-\u0EFF\u1000-\u109F\u1780-\u17FF]/u;

/** How tall a line's letters read best, in pixels, for a language (the Punjabi model reads nothing from big letters). */
export function letterPx(lang: string): number { return lang.startsWith('pan') ? 28 : 48; }

/** The OCR language for a piece of text in an Indic script (with English beside it), or null for other text. */
export function ocrLangOf(text: string): string | null {
  for (const [re, lang] of SCRIPTS) if (re.test(text)) return `${lang}+eng`;
  return null;
}

/** Whether the text of a page (its lines) is in an Indic script stored wrongly, so it must be read by eye. */
export function brokenIndic(lines: string[]): boolean {
  const text = lines.filter(l => INDIC.test(l)).join('\n');
  if (!text) return false;
  const letters = (text.match(/[ऀ-෿]/g) ?? []).length, stray = misplaced([text]);
  /* (a few stray signs can be typing slips or a list of signs; more, and about one in a hundred letters, is the PDF) */
  return stray >= Math.max(4, letters / 120);
}

export type Box = { x: number; y: number; w: number; h: number };
type Word = { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } };

export type Reader = { read(picture: HTMLCanvasElement, boxes: Box[], minConf?: number, line?: boolean): Promise<string[]>; done(): Promise<void> };

/** An OCR reader kept open for many pictures (a whole document): the language is loaded once. */
export async function openReader(lang: string): Promise<Reader> {
  const base = new URL('./ocr/', location.href).href;
  const { createWorker } = await import('tesseract.js');
  /* (a right-to-left language's words are read from the right) */
  const rtl = /^(ara|urd|fas|heb)/.test(lang);
  const worker = await createWorker(lang.split('+'), 1, { workerPath: `${base}worker.min.js`, corePath: base, langPath: base, gzip: true, workerBlobURL: false, cacheMethod: 'none' } as never);
  return {
    async read(picture, boxes, minConf = 20, line = false) {
      /* (one line: read as one line of text) */
      await worker.setParameters({ tessedit_pageseg_mode: (line ? '7' : '3') as never });
      const res = await worker.recognize(picture, {} as never, { blocks: true } as never);
      const blocks = (res.data as unknown as { blocks?: { paragraphs: { lines: { words: Word[] }[] }[] }[] }).blocks ?? [];
      const words: Word[] = [];
      for (const b of blocks) for (const p of b.paragraphs) for (const l of p.lines) for (const w of l.words) if (w.text.trim() && w.confidence > minConf) words.push(w);
      return boxes.map(b => {
        /* (a word belongs to the box its middle is in: across, a little either side; up and down, inside it) */
        const pad = b.h * 0.15;
        return words.filter(w => { const cx = (w.bbox.x0 + w.bbox.x1) / 2, cy = (w.bbox.y0 + w.bbox.y1) / 2; return cx >= b.x - b.h && cx <= b.x + b.w + b.h && cy >= b.y - pad && cy <= b.y + b.h + pad; })
          .sort((p, q) => rtl ? q.bbox.x1 - p.bbox.x1 : p.bbox.x0 - q.bbox.x0)
          /* (no space between Chinese or Japanese characters, or Thai letters close together, which the reader gives a
             word each) */
          .reduce((o, w) => {
            const t = w.text.trim(), last = o.last, close = last && w.bbox.x0 - last.bbox.x1 < (w.bbox.y1 - w.bbox.y0) * 0.8;
            const tight = last && ((CJK.test(o.text.slice(-1)) && CJK.test(t.charAt(0))) || (close && NOSPACE.test(o.text.slice(-1)) && NOSPACE.test(t.charAt(0))));
            return { text: o.text + (o.text && !tight ? ' ' : '') + t, last: w };
          }, { text: '', last: null as Word | null }).text
          /* (without the direction marks the reader puts in, or the joiners it puts in Tamil, Hindi, Marathi and Punjabi,
             which use none) */
          .replace(/[\u200E\u200F]/g, '').replace(/[\u200C\u200D]/g, m => (/^(tam|hin|mar|pan)/.test(lang) ? '' : m))
          /* (in the forms the text is searched in: Greek's μ, not the micro sign; Thai's ำ in one) */
          .replace(/\u00B5/g, lang.startsWith('ell') ? '\u03BC' : '\u00B5').replace(/\u0E4D\u0E32/g, '\u0E33').normalize('NFC');
      });
    },
    done: () => worker.terminate().then(() => undefined),
  };
}

/* readers kept warm between reads, a language each: loading one takes a second or more; let go after a while unused */
const pool = new Map<string, { reader: Promise<Reader>; queue: Promise<unknown>; busy: number; timer?: ReturnType<typeof setTimeout> }>();
const IDLE = 120_000;
function slot(lang: string) {
  let s = pool.get(lang);
  if (!s) {
    /* (two at most: each holds a model and the reader's memory; the one used longest ago goes) */
    if (pool.size >= 2) { const [old, o] = pool.entries().next().value!; pool.delete(old); clearTimeout(o.timer); void o.queue.then(() => o.reader).then(r => r.done()).catch(() => {}); }
    const made = { reader: openReader(lang), queue: Promise.resolve() as Promise<unknown>, busy: 0 };
    s = made;
    pool.set(lang, made);
    /* (one that cannot load is not kept) */
    made.reader.catch(() => { if (pool.get(lang) === made) pool.delete(lang); });
  }
  return s;
}
function idle(lang: string) {
  const s = pool.get(lang);
  if (!s) return;
  clearTimeout(s.timer);
  /* (not while it reads; let go after the reads queued) */
  if (s.busy) return;
  s.timer = setTimeout(() => { if (pool.get(lang) === s && !s.busy) { pool.delete(lang); void s.queue.then(() => s.reader).then(r => r.done()).catch(() => {}); } }, IDLE);
}

/** Starts loading the reader for a language, so a read soon after is quick. */
export function warmReader(lang: string) { slot(lang); idle(lang); }

/** A reader for a language, shared and kept warm: reads one picture at a time; done() only lets it rest. */
export function sharedReader(lang: string): Reader {
  return {
    read(picture, boxes, minConf, line) {
      const s = slot(lang);
      /* (the one used last goes to the end: kept longest) */
      pool.delete(lang); pool.set(lang, s);
      s.busy++; clearTimeout(s.timer);
      const run = s.queue.then(async () => { try { return await (await s.reader).read(picture, boxes, minConf, line); } finally { s.busy--; idle(lang); } });
      s.queue = run.catch(() => {});
      return run;
    },
    done: async () => { idle(lang); },
  };
}

/** The words on a picture read by eye, for each box (in the picture's pixels), with the language's shared reader. */
export async function readBoxes(picture: HTMLCanvasElement, boxes: Box[], lang: string, minConf = 20, line = false): Promise<string[]> {
  return sharedReader(lang).read(picture, boxes, minConf, line);
}
