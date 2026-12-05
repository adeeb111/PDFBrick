// Bangla, Hindi and the other Indic scripts in a PDF whose text is stored wrongly. Word (with Vrinda or Nirmala UI) and
// some other makers write a table that turns the shapes on the page back into letters, and for joined letters it often
// gives other letters: copying from the PDF, or reading it here, gives words that are not the words shown ("পরর" for
// "পরে", "িাড়া" for "ভাড়া"). Such a page is read by eye instead: PDFBrick's own offline OCR, which knows Bangla.

import { misplaced } from './repair';

/** Scripts read by eye when broken, and the OCR language for each. */
const SCRIPTS: [RegExp, string][] = [
  [/[ঀ-৿]/, 'ben'], [/[ऀ-ॿ]/, 'hin'], [/[஀-௿]/, 'tam'], [/[ఀ-౿]/, 'tel'],
  /* (Urdu by its own letters, before Arabic) */
  [/[\u0679\u0688\u0691\u06BA\u06BE\u06C1\u06D2\u06D4]/, 'urd'], [/[\u0600-\u06FF]/, 'ara'],
];
const INDIC = /[ऀ-෿]/;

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
          .sort((p, q) => rtl ? q.bbox.x1 - p.bbox.x1 : p.bbox.x0 - q.bbox.x0).map(w => w.text.trim()).join(' ')
          /* (without the direction marks the reader puts in, and the joiners it puts after Indic letters) */
          .replace(/[\u200E\u200F]/g, '').replace(/[\u200C\u200D]/g, m => (rtl ? m : ''));
      });
    },
    done: () => worker.terminate().then(() => undefined),
  };
}

/** The words on a picture read by eye, for each box (in the picture's pixels), with a reader of its own. */
export async function readBoxes(picture: HTMLCanvasElement, boxes: Box[], lang: string, minConf = 20, line = false): Promise<string[]> {
  const r = await openReader(lang);
  try { return await r.read(picture, boxes, minConf, line); } finally { await r.done(); }
}
