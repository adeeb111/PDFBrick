// Bangla, Hindi and the other Indic scripts in a PDF whose text is stored wrongly. Word (with Vrinda or Nirmala UI) and
// some other makers write a table that turns the shapes on the page back into letters, and for joined letters it often
// gives other letters: copying from the PDF, or reading it here, gives words that are not the words shown ("পরর" for
// "পরে", "িাড়া" for "ভাড়া"). Such a page is read by eye instead: PDFBrick's own offline OCR, which knows Bangla.

/** Scripts read by eye when broken, and the OCR language for each. */
const SCRIPTS: [RegExp, string][] = [
  [/[ঀ-৿]/, 'ben'], [/[ऀ-ॿ]/, 'hin'], [/[஀-௿]/, 'tam'], [/[ఀ-౿]/, 'tel'],
];
const INDIC = /[ऀ-෿]/;

/** The OCR language for a piece of text in an Indic script (with English beside it), or null for other text. */
export function ocrLangOf(text: string): string | null {
  for (const [re, lang] of SCRIPTS) if (re.test(text)) return `${lang}+eng`;
  return null;
}

/* a sign that only goes on a letter, found where no letter is (at a word's start, or after another sign of the same
   kind): text a PDF stored wrongly; correct text never has it */
const STRAY = /(?:^|[\s\p{P}])\p{M}|(\p{M})\1/gu;

/** Whether the text of a page (its lines) is in an Indic script stored wrongly, so it must be read by eye. */
export function brokenIndic(lines: string[]): boolean {
  const text = lines.filter(l => INDIC.test(l)).join('\n');
  if (!text) return false;
  const letters = (text.match(/[ऀ-෿]/g) ?? []).length, stray = (text.match(STRAY) ?? []).length;
  /* (a stray sign or two in hundreds of letters can be a typing slip; more is the PDF) */
  return stray >= 2 && stray * 150 >= letters;
}

export type Box = { x: number; y: number; w: number; h: number };
type Word = { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } };

/** The words on a picture of a page read by eye, for each box (in the picture's pixels): the words whose middle is in
 *  it, left to right; '' where none were read. */
export async function readBoxes(picture: HTMLCanvasElement, boxes: Box[], lang: string, minConf = 20): Promise<string[]> {
  const base = new URL('./ocr/', location.href).href;
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker(lang.split('+'), 1, { workerPath: `${base}worker.min.js`, corePath: base, langPath: base, gzip: true, workerBlobURL: false, cacheMethod: 'none' } as never);
  try {
    const res = await worker.recognize(picture, {} as never, { blocks: true } as never);
    const blocks = (res.data as unknown as { blocks?: { paragraphs: { lines: { words: Word[] }[] }[] }[] }).blocks ?? [];
    const words: Word[] = [];
    for (const b of blocks) for (const p of b.paragraphs) for (const l of p.lines) for (const w of l.words) if (w.text.trim() && w.confidence > minConf) words.push(w);
    return boxes.map(b => {
      const pad = b.h * 0.35;
      return words.filter(w => { const cx = (w.bbox.x0 + w.bbox.x1) / 2, cy = (w.bbox.y0 + w.bbox.y1) / 2; return cx >= b.x - pad && cx <= b.x + b.w + pad && cy >= b.y - pad && cy <= b.y + b.h + pad; })
        .sort((p, q) => p.bbox.x0 - q.bbox.x0).map(w => w.text.trim()).join(' ');
    });
  } finally { await worker.terminate(); }
}
